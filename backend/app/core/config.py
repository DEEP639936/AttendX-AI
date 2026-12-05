# ═══════════════════════════════════════════════════════════════
# AttendX AI — backend configuration (env-driven)
# Defaults target MySQL (production); override DATABASE_URL for a
# portable SQLite demo. All values can be set via backend/.env.
# ═══════════════════════════════════════════════════════════════
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # ── Database ────────────────────────────────────────────────
    # MySQL (production):  mysql+pymysql://user:pass@host:3306/attendx?charset=utf8mb4
    # SQLite (quick demo): sqlite:///./db/attendx.db
    database_url: str = "mysql+pymysql://attendx:attendx@127.0.0.1:3306/attendx?charset=utf8mb4"

    # ── Auth ────────────────────────────────────────────────────
    jwt_secret: str = "attendxai-dev-secret-do-not-use-in-production"
    jwt_expiration_minutes: int = 720

    # ── Recognition defaults (runtime values stored in SystemSetting) ──
    recognition_threshold: float = 0.82
    liveness_enabled: bool = True
    attendance_cooldown_seconds: int = 180
    frame_process_interval_ms: int = 900
    demo_mode: bool = False

    # ── Bootstrap accounts ──────────────────────────────────────
    default_admin_username: str = "admin"
    default_admin_email: str = "admin@attendxai.local"
    default_admin_password: str = "Admin@123"
    default_teacher_username: str = "teacher"
    default_teacher_email: str = "teacher@attendxai.local"
    default_teacher_password: str = "Teacher@123"
    default_student_username: str = "student"
    default_student_email: str = "student@attendxai.local"
    default_student_password: str = "Student@123"

    # ── LLM provider (AI Assistant / RAG) ───────────────────────
    # ai-gateway | openai | none
    llm_provider: str = "ai-gateway"
    ai_gateway_url: str = "http://127.0.0.1:3000/api/ai/chat"
    openai_base_url: str = ""
    openai_api_key: str = ""
    openai_model: str = "gpt-4o-mini"
    llm_timeout_seconds: float = 45.0

    # ── Misc ────────────────────────────────────────────────────
    version: str = "1.0.0"
    ai_model_name: str = "facenet128-resnet"
    ai_model_version: str = "v1"
    ai_model_dimension: int = 128


@lru_cache
def get_settings() -> Settings:
    return Settings()
