import logging
import secrets

from pydantic_settings import BaseSettings, SettingsConfigDict

log = logging.getLogger(__name__)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # SQLite keeps local setup to zero steps; production and CI use Postgres
    # (postgresql+psycopg://user:pass@host/db).
    database_url: str = "sqlite:///./internhub.db"
    cors_origins: list[str] = ["http://localhost:5173"]

    # Signs login tokens. Set it in production; without it a random key is made at startup,
    # so tokens stop working whenever the server restarts.
    secret_key: str = ""
    access_token_minutes: int = 60 * 24 * 7


settings = Settings()
if not settings.secret_key:
    log.warning("SECRET_KEY is not set; using a random key, so login tokens reset on restart")
    settings.secret_key = secrets.token_urlsafe(32)
