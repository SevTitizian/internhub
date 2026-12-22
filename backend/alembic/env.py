from logging.config import fileConfig

from alembic import context
from app.config import settings
from app.db import make_engine
from app.models import SEARCH_COLUMN, Base, UTCDateTime

if context.config.config_file_name:
    fileConfig(context.config.config_file_name)


def render_item(type_, obj, autogen_context):
    """Write UTCDateTime columns as plain timezone-aware DateTime: the same column in the database, and
    migrations then don't import app code that may change later."""
    if type_ == "type" and isinstance(obj, UTCDateTime):
        return "sa.DateTime(timezone=True)"
    return False


def include_object(obj, name, type_, reflected, compare_to):
    """The full-text column and index are managed by hand (Postgres only), so autogenerate leaves them be."""
    return name not in (SEARCH_COLUMN, f"ix_jobs_{SEARCH_COLUMN}")


def run_migrations_online() -> None:
    engine = make_engine(settings.database_url)
    with engine.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=Base.metadata,
            render_as_batch=True,
            render_item=render_item,
            include_object=include_object,
        )
        with context.begin_transaction():
            context.run_migrations()


run_migrations_online()
