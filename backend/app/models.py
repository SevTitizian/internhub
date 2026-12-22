import enum
from datetime import UTC, date, datetime

from sqlalchemy import (
    DDL,
    JSON,
    Boolean,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    String,
    Text,
    TypeDecorator,
    UniqueConstraint,
    event,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


def utcnow() -> datetime:
    return datetime.now(UTC)


class UTCDateTime(TypeDecorator):
    """Timezone-aware UTC datetimes on every database. Postgres keeps the offset itself; SQLite drops it,
    so values read back from SQLite are marked UTC here. Naive values are rejected on write."""

    impl = DateTime(timezone=True)
    cache_ok = True

    def process_bind_param(self, value: datetime | None, dialect):
        if value is not None:
            if value.tzinfo is None:
                raise ValueError("naive datetime; use datetime.now(UTC)")
            value = value.astimezone(UTC)
        return value

    def process_result_value(self, value: datetime | None, dialect):
        if value is not None:
            value = value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)
        return value


class Base(DeclarativeBase):
    type_annotation_map = {datetime: UTCDateTime}


class Job(Base):
    """One internship posting, upserted by the ingestion worker."""

    __tablename__ = "jobs"

    id: Mapped[int] = mapped_column(primary_key=True)
    external_id: Mapped[str] = mapped_column(String(200), unique=True, index=True)
    source: Mapped[str] = mapped_column(String(40), index=True)
    company: Mapped[str] = mapped_column(String(200), index=True)
    domain: Mapped[str] = mapped_column(String(200), default="")
    title: Mapped[str] = mapped_column(String(300))
    location: Mapped[str] = mapped_column(String(500), default="")
    country: Mapped[str] = mapped_column(String(2), index=True)
    countries: Mapped[list[str]] = mapped_column(JSON, default=list)
    salary: Mapped[str] = mapped_column(String(200), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    url: Mapped[str] = mapped_column(String(1000))
    category: Mapped[str] = mapped_column(String(100), default="Software")
    bachelors: Mapped[bool] = mapped_column(Boolean, default=True)
    sponsorship: Mapped[str] = mapped_column(String(100), default="")
    posted_at: Mapped[datetime | None] = mapped_column(index=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    first_seen_at: Mapped[datetime] = mapped_column()
    last_seen_at: Mapped[datetime] = mapped_column()


# Postgres full-text search over jobs: a generated tsvector (title and company weigh more than location)
# with a GIN index. Not mapped on the model, so SQLite (local dev) creates the table without it.
# The same DDL runs in migration 0004 and after create_all in tests.
SEARCH_COLUMN = "search_vector"
SEARCH_CONFIG = "english"
JOBS_SEARCH_DDL = [
    f"""ALTER TABLE jobs ADD COLUMN {SEARCH_COLUMN} tsvector GENERATED ALWAYS AS (
        setweight(to_tsvector('{SEARCH_CONFIG}', coalesce(title, '')), 'A') ||
        setweight(to_tsvector('{SEARCH_CONFIG}', coalesce(company, '')), 'A') ||
        setweight(to_tsvector('{SEARCH_CONFIG}', coalesce(location, '')), 'B')
    ) STORED""",
    f"CREATE INDEX ix_jobs_{SEARCH_COLUMN} ON jobs USING GIN ({SEARCH_COLUMN})",
]
for statement in JOBS_SEARCH_DDL:
    event.listen(Job.__table__, "after_create", DDL(statement).execute_if(dialect="postgresql"))


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)  # stored lowercased
    password_hash: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(default=utcnow)
    # Every session carries this number; bumping it (on a password reset) logs out every existing session.
    session_version: Mapped[int] = mapped_column(default=0, server_default="0")

    applications: Mapped[list["Application"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    reset_tokens: Mapped[list["PasswordResetToken"]] = relationship(cascade="all, delete-orphan")


class PasswordResetToken(Base):
    """A one-time reset link. Only the SHA-256 of the token is stored, so a database leak can't be used to reset."""

    __tablename__ = "password_reset_tokens"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column()
    used_at: Mapped[datetime | None] = mapped_column()
    created_at: Mapped[datetime] = mapped_column(default=utcnow)


class Status(enum.StrEnum):
    """Board columns, in pipeline order."""

    saved = "saved"
    applied = "applied"
    oa = "oa"
    interview = "interview"
    offer = "offer"
    rejected = "rejected"
    withdrawn = "withdrawn"


STATUS_TYPE = Enum(Status, native_enum=False, length=20, values_callable=lambda e: [s.value for s in e])


class Application(Base):
    """A user's application. Linked to an ingested Job when there is one; company/title/url are copied
    so custom entries (jobs found elsewhere) and closed postings still display."""

    __tablename__ = "applications"
    __table_args__ = (UniqueConstraint("user_id", "job_id", name="uq_application_user_job"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    job_id: Mapped[int | None] = mapped_column(ForeignKey("jobs.id", ondelete="SET NULL"), index=True)
    company: Mapped[str] = mapped_column(String(200))
    title: Mapped[str] = mapped_column(String(300))
    url: Mapped[str] = mapped_column(String(1000), default="")
    status: Mapped[Status] = mapped_column(STATUS_TYPE, default=Status.saved, index=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    applied_on: Mapped[date | None] = mapped_column(Date)
    # What's coming up, e.g. "OA due" or "Final interview", and when: shown on the board card.
    next_step: Mapped[str] = mapped_column(String(100), default="", server_default="")
    next_step_on: Mapped[date | None] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(default=utcnow, onupdate=utcnow)

    user: Mapped[User] = relationship(back_populates="applications")
    job: Mapped[Job | None] = relationship()
    events: Mapped[list["StatusEvent"]] = relationship(
        back_populates="application", cascade="all, delete-orphan", order_by="StatusEvent.id"
    )

    @property
    def domain(self) -> str:
        """The company's website, for its logo; only known for tracked postings."""
        return self.job.domain if self.job else ""


class StatusEvent(Base):
    """One status change, kept so the stats page can measure time-to-response and stage conversion."""

    __tablename__ = "status_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[int] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), index=True)
    from_status: Mapped[Status | None] = mapped_column(STATUS_TYPE)
    to_status: Mapped[Status] = mapped_column(STATUS_TYPE)
    changed_at: Mapped[datetime] = mapped_column(default=utcnow)

    application: Mapped[Application] = relationship(back_populates="events")
