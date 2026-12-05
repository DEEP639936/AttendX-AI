# ═══════════════════════════════════════════════════════════════
# AttendX AI — runtime system settings (SystemSetting key/value store)
# Port of src/lib/settings.ts — same keys, same defaults, same env
# fallbacks so the deployed configuration keeps working.
# ═══════════════════════════════════════════════════════════════
from sqlalchemy.orm import Session

from ..core.config import get_settings
from ..db.models import SystemSetting

_env = get_settings()

DEFAULTS: dict[str, float | bool | str] = {
    "recognitionThreshold": _env.recognition_threshold,
    "livenessEnabled": _env.liveness_enabled,
    "livenessMinScore": 0.35,
    "attendanceCooldownSeconds": _env.attendance_cooldown_seconds,
    "frameProcessIntervalMs": _env.frame_process_interval_ms,
    "attendanceCutoffTime": "09:30",
    "demoMode": _env.demo_mode,
}

KEYS = {
    "recognitionThreshold": "recognition.threshold",
    "livenessEnabled": "liveness.enabled",
    "livenessMinScore": "liveness.minScore",
    "attendanceCooldownSeconds": "attendance.cooldownSeconds",
    "frameProcessIntervalMs": "recognition.frameIntervalMs",
    "attendanceCutoffTime": "attendance.cutoffTime",
    "demoMode": "app.demoMode",
}

DESCRIPTORS = {
    "recognitionThreshold": ("recognition", "Cosine similarity threshold for face matching"),
    "livenessEnabled": ("liveness", "Require liveness check before attendance"),
    "livenessMinScore": ("liveness", "Minimum motion-based liveness score"),
    "attendanceCooldownSeconds": ("attendance", "Duplicate-attendance cooldown window"),
    "frameProcessIntervalMs": ("recognition", "Client frame processing interval"),
    "attendanceCutoffTime": ("attendance", "Recognition after this time is marked LATE"),
    "demoMode": ("app", "Enable demo-data tools"),
}


def get_settings(db: Session) -> dict:
    rows = db.query(SystemSetting).all()
    raw = {r.key: r.value for r in rows}

    def num(k: str) -> float:
        if KEYS[k] not in raw:
            return float(DEFAULTS[k])
        try:
            return float(raw[KEYS[k]])
        except (TypeError, ValueError):
            return float(DEFAULTS[k])

    def boolean(k: str) -> bool:
        if KEYS[k] not in raw:
            return bool(DEFAULTS[k])
        return raw[KEYS[k]] == "true"

    cutoff = raw.get(KEYS["attendanceCutoffTime"]) or str(DEFAULTS["attendanceCutoffTime"])

    return {
        "recognitionThreshold": num("recognitionThreshold"),
        "livenessEnabled": boolean("livenessEnabled"),
        "livenessMinScore": num("livenessMinScore"),
        "attendanceCooldownSeconds": int(num("attendanceCooldownSeconds")),
        "frameProcessIntervalMs": int(num("frameProcessIntervalMs")),
        "attendanceCutoffTime": cutoff,
        "demoMode": boolean("demoMode"),
    }


def update_settings(db: Session, patch: dict, updated_by: str) -> dict:
    for field, value in patch.items():
        if field not in KEYS or value is None:
            continue
        key = KEYS[field]
        category, description = DESCRIPTORS[field]
        row = db.get(SystemSetting, key)
        if row is None:
            row = SystemSetting(
                key=key,
                value=str(value).lower() if isinstance(value, bool) else str(value),
                category=category,
                description=description,
                updated_by=updated_by,
            )
            db.add(row)
        else:
            row.value = str(value).lower() if isinstance(value, bool) else str(value)
            row.updated_by = updated_by
    db.commit()
    return get_settings(db)


def ensure_default_settings(db: Session) -> None:
    if db.query(SystemSetting).count() > 0:
        return
    for field, (category, description) in DESCRIPTORS.items():
        value = DEFAULTS[field]
        db.add(
            SystemSetting(
                key=KEYS[field],
                value=str(value).lower() if isinstance(value, bool) else str(value),
                category=category,
                description=description,
            )
        )
    db.commit()
