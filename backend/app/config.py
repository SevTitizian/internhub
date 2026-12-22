from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # SQLite keeps local setup to zero steps; production and CI use Postgres
    # (postgresql+psycopg://user:pass@host/db).
    database_url: str = "sqlite:///./internhub.db"
    cors_origins: list[str] = ["http://localhost:5173"]


settings = Settings()
