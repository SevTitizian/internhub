from logging.config import fileConfig

from alembic import context
from app.config import settings
from app.db import make_engine
from app.models import Base, UTCDateTime

if context.config.config_file_name:
    fileConfig(context.config.config_file_name)


def render_item(type_, obj, autogen_context):
    """Write UTCDateTime columns as plain timezone-aware DateTime: the same column in the database, and
    migrations then don't import app code that may change later."""
    if type_ == "type" and isinstance(obj, UTCDateTime):
        return "sa.DateTime(timezone=True)"
    return False


def run_migrations_online() -> None:
    engine = make_engine(settings.database_url)
    with engine.connect() as connection:
        context.configure(
            connection=connection, target_metadata=Base.metadata, render_as_batch=True, render_item=render_item
        )
        with context.begin_transaction():
            context.run_migrations()


run_migrations_online()
