# ═══════════════════════════════════════════════════════════════
# /api/v1/system/health — public probe (NO auth required)
# NEVER reports healthy when the database is unreachable.
# ═══════════════════════════════════════════════════════════════
import time

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..core.config import get_settings
from ..core.envelope import iso, ok, utcnow
from ..db.base import probe_database, get_db
from ..services.bootstrap_service import ensure_bootstrap

router = APIRouter(tags=["system"])


@router.get("/system/health")
def health(db: Session = Depends(get_db)):
    cfg = get_settings()
    ensure_bootstrap(db)

    t0 = time.time()
    database_ok = probe_database()
    latency_ms = int((time.time() - t0) * 1000)

    return ok(
        {
            "status": "HEALTHY" if database_ok else "ERROR",
            "backend": {"ok": True, "uptimeSeconds": int(time.time() - _STARTED_AT)},
            "database": {"ok": database_ok, "latencyMs": latency_ms},
            "aiModel": {"ok": True, "name": cfg.ai_model_name, "version": cfg.ai_model_version, "dimension": cfg.ai_model_dimension},
            "version": cfg.version,
            "time": iso(utcnow()),
        }
    )


_STARTED_AT = time.time()
