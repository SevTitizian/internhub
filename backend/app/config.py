import logging
import secrets
from typing import Literal

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

log = logging.getLogger(__name__)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    environment: Literal["development", "production"] = "development"

    # SQLite keeps local setup to zero steps; production and CI use Postgres. Hosted providers hand out
    # postgres:// or postgresql:// URLs, which are rewritten to use the psycopg 3 driver.
    database_url: str = "sqlite:///./internhub.db"
    cors_origins: list[str] = ["http://localhost:5173"]

    # Signs login tokens. Required in production; in development a random key is made at startup,
    # so tokens stop working whenever the server restarts.
    secret_key: str = ""
    access_token_minutes: int = 60 * 24 * 7

    # Password-reset emails. Without a Resend key, development prints the link to the server log;
    # production logs only that email isn't set up (a reset link in the logs would be a way in).
    resend_api_key: str = ""
    email_from: str = "InternHub <onboarding@resend.dev>"
    # Where reset links point. Production defaults to the site's own address; development to the Vite server.
    public_url: str | None = None
    password_reset_minutes: int = 30

    # The built frontend (frontend/dist). When set, the API also serves the app, on the same origin.
    static_dir: str | None = None

    @field_validator("database_url")
    @classmethod
    def use_psycopg(cls, url: str) -> str:
        for prefix in ("postgres://", "postgresql://"):
            if url.startswith(prefix):
                return "postgresql+psycopg://" + url.removeprefix(prefix)
        return url

    @property
    def password_reset_enabled(self) -> bool:
        """Reset links need a way to reach the user: an email provider, or in development the server log."""
        return bool(self.resend_api_key) or self.environment == "development"

    @model_validator(mode="after")
    def database_for_production(self):
        if self.environment == "production" and self.database_url.startswith("sqlite"):
            raise ValueError("DATABASE_URL must be set to a Postgres URL in production")
        return self

    @model_validator(mode="after")
    def secret_key_for_production(self):
        if not self.secret_key:
            if self.environment == "production":
                raise ValueError("SECRET_KEY must be set in production")
            log.warning("SECRET_KEY is not set; using a random key, so login tokens reset on restart")
            self.secret_key = secrets.token_urlsafe(32)
        elif self.environment == "production" and len(self.secret_key) < 32:
            raise ValueError("SECRET_KEY must be at least 32 characters")
        return self


settings = Settings()
