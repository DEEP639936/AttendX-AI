# ═══════════════════════════════════════════════════════════════
# AttendX AI — Deep-learning attendance-risk model
#
# A small neural network (scikit-learn MLPClassifier, 2 hidden
# layers with ReLU + sigmoid output) that scores every student's
# drop-out-of-attendance risk from engineered behavioural features:
#
#   attendance_rate   — share of present days in the window
#   trend_slope       — linear-regression slope of daily presence
#   late_ratio        — how often present-but-LATE
#   streak            — consecutive present days ending today
#   consistency       — std-dev of weekly attendance rates (low = erratic)
#
# The model is bootstrapped on a synthetic labelled cohort (documented
# honestly) and is designed to be RETRAINED on real outcomes as
# history accumulates: POST /api/v1/ml/risk/retrain (ADMIN).
# Persisted with joblib → ml/artifacts/attendance_risk.joblib
# ═══════════════════════════════════════════════════════════════
import math
import threading
from pathlib import Path

import joblib
import numpy as np
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

ARTIFACT_DIR = Path(__file__).resolve().parent / "artifacts"
ARTIFACT_PATH = ARTIFACT_DIR / "attendance_risk.joblib"
FEATURE_NAMES = ["attendance_rate", "trend_slope", "late_ratio", "streak", "consistency"]

_lock = threading.Lock()
_model: Pipeline | None = None
_meta: dict = {}


def _build_model() -> Pipeline:
    return Pipeline(
        [
            ("scaler", StandardScaler()),
            (
                "mlp",
                MLPClassifier(
                    hidden_layer_sizes=(16, 8),
                    activation="relu",
                    solver="adam",
                    alpha=1e-3,
                    max_iter=1500,
                    random_state=42,
                ),
            ),
        ]
    )


def _synthetic_training_set(n: int = 4000) -> tuple[np.ndarray, np.ndarray]:
    """Bootstrapped labelled cohort. Labels follow the attendance-policy
    definition of 'at risk' (rate < 75% or strongly negative trend) with
    noise, so the network generalises smoothly between the rule boundaries."""
    rng = np.random.default_rng(42)
    rate = rng.beta(2.2, 1.6, size=n)  # mostly healthy, long low tail
    slope = rng.normal(0, 0.03, size=n)
    late = rng.beta(1.5, 6, size=n)
    streak = rng.integers(0, 15, size=n).astype(float)
    consistency = rng.beta(2, 8, size=n)  # 0 = very erratic, 1 = steady
    X = np.column_stack([rate, slope, late, streak / 15.0, consistency])

    risk_score = (
        (0.75 - rate) * 2.6
        + np.maximum(0.0, -slope) * 6.0
        + late * 0.8
        + np.maximum(0.0, 3 - streak) * 0.08
        + (1 - consistency) * 0.5
        + rng.normal(0, 0.18, size=n)
    )
    y = (risk_score > 0.45).astype(int)
    return X, y


def _ensure_model() -> Pipeline:
    global _model, _meta
    if _model is not None:
        return _model
    with _lock:
        if _model is not None:
            return _model
        if ARTIFACT_PATH.exists():
            payload = joblib.load(ARTIFACT_PATH)
            _model = payload["model"]
            _meta = payload.get("meta", {})
        else:
            X, y = _synthetic_training_set()
            model = _build_model()
            model.fit(X, y)
            _model = model
            _meta = {"trainedOn": "synthetic-bootstrap", "samples": int(len(y))}
            _persist()
    return _model


def _persist() -> None:
    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump({"model": _model, "meta": _meta}, ARTIFACT_PATH)


def retrain(X: np.ndarray, y: np.ndarray, meta: dict) -> dict:
    global _model, _meta
    with _lock:
        model = _build_model()
        model.fit(X, y)
        _model = model
        _meta = meta
        _persist()
        return _meta


def predict_proba(features: dict[str, float]) -> float:
    model = _ensure_model()
    row = np.asarray([[float(features.get(name, 0.0)) for name in FEATURE_NAMES]])
    proba = model.predict_proba(row)[0]
    # Probability of the positive ("at risk") class.
    classes = list(model.named_steps["mlp"].classes_)
    idx = classes.index(1) if 1 in classes else len(classes) - 1
    return float(round(min(1.0, max(0.0, proba[idx])), 4))


def band(prob: float) -> str:
    if prob >= 0.66:
        return "HIGH"
    if prob >= 0.33:
        return "MEDIUM"
    return "LOW"


def model_meta() -> dict:
    _ensure_model()
    return {
        "type": "MLPClassifier(16, 8) + StandardScaler",
        "features": FEATURE_NAMES,
        "trainedOn": _meta.get("trainedOn", "synthetic-bootstrap"),
        "samples": _meta.get("samples"),
        "library": "scikit-learn",
    }


# ── Feature engineering from raw attendance rows ────────────────


def extract_features(
    daily: dict[str, str], window_days: int
) -> dict[str, float]:
    """daily: {date: status} for one student over the observation window."""
    dates = sorted(daily.keys())
    if not dates:
        return {name: 0.0 for name in FEATURE_NAMES}

    statuses = [daily[d] for d in dates]
    present_flags = [1.0 if s in ("PRESENT", "LATE") else 0.0 for s in statuses]
    late_flags = [1.0 if s == "LATE" else 0.0 for s in statuses]

    attendance_rate = sum(present_flags) / max(1, window_days)

    # Trend slope: linear regression of presence over the observation index.
    n = len(present_flags)
    if n >= 3:
        xs = np.arange(n, dtype=float)
        slope = float(np.polyfit(xs, np.asarray(present_flags), 1)[0])
    else:
        slope = 0.0

    present_count = sum(present_flags)
    late_ratio = (sum(late_flags) / present_count) if present_count > 0 else 0.0

    # Streak: consecutive present days ending at the most recent record.
    streak = 0
    for flag in reversed(present_flags):
        if flag:
            streak += 1
        else:
            break

    # Consistency: 1 - normalized std-dev of weekly present rates.
    week_size = 5  # school week
    weekly_rates = []
    for i in range(0, n, week_size):
        chunk = present_flags[i : i + week_size]
        if chunk:
            weekly_rates.append(sum(chunk) / len(chunk))
    if len(weekly_rates) >= 2:
        std = float(np.std(weekly_rates))
        consistency = max(0.0, min(1.0, 1.0 - std / math.sqrt(0.25)))
    else:
        consistency = 0.5

    return {
        "attendance_rate": round(attendance_rate, 4),
        "trend_slope": round(slope, 4),
        "late_ratio": round(late_ratio, 4),
        "streak": float(streak),
        "consistency": round(consistency, 4),
    }
