"""jobs full-text search (Postgres only)

Revision ID: 0004
Revises: 0003
"""

from collections.abc import Sequence

from alembic import op
from app.models import JOBS_SEARCH_DDL, SEARCH_COLUMN

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    if op.get_bind().dialect.name != "postgresql":
        return  # SQLite (local dev) searches with LIKE instead
    for statement in JOBS_SEARCH_DDL:
        op.execute(statement)


def downgrade() -> None:
    if op.get_bind().dialect.name != "postgresql":
        return
    op.execute(f"DROP INDEX IF EXISTS ix_jobs_{SEARCH_COLUMN}")
    op.execute(f"ALTER TABLE jobs DROP COLUMN IF EXISTS {SEARCH_COLUMN}")
