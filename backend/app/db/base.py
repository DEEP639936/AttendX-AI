# ═══════════════════════════════════════════════════════════════
# AttendX AI — SQLAlchemy engine & session management
# Primary target: MySQL 8 (utf8mb4). Portable fallback: SQLite.
# ═══════════════════════════════════════════════════════════════
from collections.abc import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from ..core.config import get_settings


class Base(DeclarativeBase):
    pass


_settings = get_settings()

_connect_args: dict = {}
_engine_kwargs: dict = {
    "pool_pre_ping": True,
    "pool_recycle": 3600,
    "echo": False,
}

if _settings.database_url.startswith("sqlite"):
    # Ensure the SQLite parent directory exists (SQLite won't create it).
    import os
    from urllib.parse import unquote

    _raw_path = _settings.database_url.split("sqlite:///")[-1]
    if _raw_path and _raw_path != ":memory:":
        _path = unquote(_raw_path)
        if not _path.startswith("/"):
            _path = os.path.join(os.getcwd(), _path)
        os.makedirs(os.path.dirname(_path), exist_ok=True)
    # SQLite: allow cross-thread usage (FastAPI threadpool), no pooling quirks.
    _engine_kwargs.update({"connect_args": {"check_same_thread": False}, "pool_pre_ping": False})
else:
    # MySQL: charSet via URL query; ping stale connections.
    _engine_kwargs.update({"pool_size": 10, "max_overflow": 20})

engine = create_engine(_settings.database_url, **_engine_kwargs, **({"connect_args": _connect_args} if _connect_args else {}))

SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def probe_database() -> bool:
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


def create_all() -> None:
    from . import models  # noqa: F401 — register mappers

    Base.metadata.create_all(bind=engine)
