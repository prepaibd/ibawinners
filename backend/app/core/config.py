from functools import lru_cache
from typing import Literal

from pydantic import Field, computed_field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    environment: Literal["development", "test", "production"] = "development"

    database_url: str = "postgresql+asyncpg://iba:iba@localhost:5432/iba_winners"

    jwt_secret: str = "dev-only-jwt-secret-change-me-0123456789"
    session_secret: str = "dev-only-session-secret-change-me-0123456789"
    access_token_ttl_min: int = 15
    refresh_token_ttl_days: int = 30

    frontend_url: str = "http://localhost:3000"
    frontend_origin: str = "http://localhost:3000"

    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = "http://localhost:8000/api/v1/auth/google/callback"

    smtp_host: str = "localhost"
    smtp_port: int = 1025
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_starttls: bool = False
    email_from: str = "IBA Winners <no-reply@ibawinners.local>"

    # Ask AI (Gemini). Empty key = the feature reports itself unavailable.
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    gemini_timeout_sec: float = 30.0
    # Typed follow-up messages per user per day (UTC). Starter chips are cached and don't count.
    ai_free_daily_messages: int = 5
    ai_premium_daily_messages: int = 60
    # Safety cap on fresh (uncached) chip generations per user per day, against abuse.
    ai_free_daily_generations: int = 40
    ai_premium_daily_generations: int = 300

    # Media files (figures for questions, groups and solutions).
    # In dev, set MEDIA_ROOT=../export so FastAPI mounts <media_root>/media at /media.
    # In prod, Nginx (or a CDN) serves /media directly and MEDIA_BASE_URL can point there.
    media_root: str = ""
    media_base_url: str = "/media"

    # Manual bKash / Nagad Send Money payment configuration and admin access.
    bkash_number: str = ""
    bkash_account_type: str = "Personal"
    nagad_number: str = ""
    nagad_account_type: str = "Personal"
    # Comma-separated list of admin email addresses (case-insensitive).
    admin_emails: str = ""

    rate_limit_enabled: bool = True
    log_level: str = Field(default="INFO")

    @computed_field  # type: ignore[prop-decorator]
    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    def admin_email_set(self) -> set[str]:
        return {e.strip().lower() for e in self.admin_emails.split(",") if e.strip()}

    def is_admin_email(self, email: str) -> bool:
        return email.strip().lower() in self.admin_email_set()

    def validate_production(self) -> None:
        if not self.is_production:
            return
        if "change-me" in self.jwt_secret or "change-me" in self.session_secret:
            raise RuntimeError("JWT_SECRET and SESSION_SECRET must be set in production")


@lru_cache
def get_settings() -> Settings:
    return Settings()
