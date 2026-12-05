# ═══════════════════════════════════════════════════════════════
# /api/v1/ml — machine-learning endpoints
#
#   GET  /ml/risk-scores     — deep-learning attendance-risk scores
#   POST /ml/risk/retrain    — retrain the neural risk model (ADMIN)
#
# The risk model is a scikit-learn MLPClassifier neural network over
# engineered behavioural features (rate, trend, late ratio, streak,
# consistency). When real outcome data is thin, training is augmented
# with the documented synthetic bootstrap cohort.
# ═══════════════════════════════════════════════════════════════
from datetime import datetime, timedelta

import numpy as np
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..core.audit import AUDIT_ACTIONS, AuditInput, write_audit
from ..core.deps import AuthContext, get_db, require_admin, require_staff_or_auditor
from ..core.envelope import ok, utcnow
from ..db.models import Attendance, Student
from ml import risk_model
from ml.risk_model import FEATURE_NAMES, band, extract_features, model_meta, predict_proba

router = APIRouter(tags=["ml"])

_WINDOW_DAYS = 30


def _daily_by_student(db: Session) -> dict[str, dict[str, str]]:
    start = (datetime.now() - timedelta(days=_WINDOW_DAYS - 1)).strftime("%Y-%m-%d")
    today = datetime.now().strftime("%Y-%m-%d")
    rows = (
        db.query(Attendance.student_id, Attendance.date, Attendance.status)
        .filter(Attendance.date >= start, Attendance.date <= today)
        .all()
    )
    by_student: dict[str, dict[str, str]] = {}
    for sid, date, status in rows:
        by_student.setdefault(sid, {})[date] = status
    return by_student


def _score_students(db: Session) -> list[dict]:
    by_student = _daily_by_student(db)
    actives = (
        db.query(Student)
        .filter(Student.status == "ACTIVE")
        .with_entities(Student.id, Student.student_id, Student.full_name, Student.department, Student.year)
        .all()
    )
    scored = []
    for s in actives:
        daily = by_student.get(s.id, {})
        features = extract_features(daily, window_days=_WINDOW_DAYS)
        prob = predict_proba(features)
        scored.append(
            {
                "studentId": s.id,
                "studentCode": s.student_id,
                "fullName": s.full_name,
                "department": s.department,
                "year": s.year,
                "riskProbability": prob,
                "riskBand": band(prob),
                "features": {k: features[k] for k in FEATURE_NAMES},
                "daysObserved": len(daily),
            }
        )
    scored.sort(key=lambda x: -x["riskProbability"])
    return scored


@router.get("/ml/risk-scores")
def risk_scores(auth: AuthContext = Depends(require_staff_or_auditor), db: Session = Depends(get_db)):
    scored = _score_students(db)
    flagged = [s for s in scored if s["riskProbability"] >= 0.33]
    return ok(
        {
            "model": model_meta(),
            "windowDays": _WINDOW_DAYS,
            "flaggedCount": len(flagged),
            "students": scored,
        }
    )


@router.post("/ml/risk/retrain")
def retrain(auth: AuthContext = Depends(require_admin), db: Session = Depends(get_db)):
    """Retrain on real outcomes: label = attendance fell below 75% in the
    most recent school week (observed outcome). Augmented with the
    synthetic bootstrap cohort when real samples are scarce."""
    start = (datetime.now() - timedelta(days=_WINDOW_DAYS - 1)).strftime("%Y-%m-%d")
    today = datetime.now().strftime("%Y-%m-%d")
    rows = (
        db.query(Attendance.student_id, Attendance.date, Attendance.status)
        .filter(Attendance.date >= start, Attendance.date <= today)
        .all()
    )
    by_student: dict[str, dict[str, str]] = {}
    for sid, date, status in rows:
        by_student.setdefault(sid, {})[date] = status

    X_real, y_real = [], []
    for sid, daily in by_student.items():
        if len(daily) < 20:
            continue  # not enough history
        dates = sorted(daily.keys())
        history, latest_week = dates[:-5], dates[-5:]
        features = risk_model.extract_features({d: daily[d] for d in history}, window_days=max(1, _WINDOW_DAYS - 5))
        latest_present = sum(1 for d in latest_week if daily[d] in ("PRESENT", "LATE"))
        label = 1 if (latest_present / len(latest_week)) < 0.75 else 0
        X_real.append([features[k] for k in FEATURE_NAMES])
        y_real.append(label)

    n_real = len(y_real)
    if n_real >= 30:
        X = np.asarray(X_real)
        y = np.asarray(y_real)
        trained_on = "observed-outcomes"
    else:
        X_boot, y_boot = risk_model._synthetic_training_set()
        if n_real > 0:
            X = np.vstack([X_boot, np.asarray(X_real)])
            y = np.concatenate([y_boot, np.asarray(y_real)])
            trained_on = f"synthetic-bootstrap+{n_real}-observed"
        else:
            X, y = X_boot, y_boot
            trained_on = "synthetic-bootstrap"

    meta = risk_model.retrain(X, y, {"trainedOn": trained_on, "samples": int(len(y)), "retrainedAt": utcnow().isoformat()})

    write_audit(
        db,
        AuditInput(
            actor_name=auth.name,
            action=AUDIT_ACTIONS["AI_MODEL_TRAINED"],
            resource="RiskModel",
            user_id=auth.id,
            actor_role=auth.role,
            detail=f"Neural risk model retrained ({trained_on}, {len(y)} samples)",
            metadata=meta,
        ),
    )
    return ok({"retrained": True, "model": model_meta(), "realSamples": n_real})
