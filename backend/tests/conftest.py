import json
import os
from datetime import UTC, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app import ratelimit
from app.db import get_db, make_engine
from app.main import app
from app.models import Base, Job

FIXTURES = Path(__file__).parent / "fixtures"
# CI sets TEST_DATABASE_URL to a Postgres service so the suite also runs against the production database.
TEST_DB_URL = os.environ.get("TEST_DATABASE_URL", "sqlite://")


@pytest.fixture(autouse=True)
def reset_rate_limits():
    for limiter in ratelimit.ALL:
        limiter.reset()


def load_fixture(name: str):
    return json.loads((FIXTURES / name).read_text())


@pytest.fixture
def db():
    kwargs = {"poolclass": StaticPool} if TEST_DB_URL.startswith("sqlite") else {}
    engine = make_engine(TEST_DB_URL, **kwargs)
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with Session(engine, expire_on_commit=False) as session:
        yield session
    Base.metadata.drop_all(engine)
    engine.dispose()


@pytest.fixture
def client(db):
    app.dependency_overrides[get_db] = lambda: db
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def make_job(db):
    counter = iter(range(1, 10_000))

    def make(**overrides) -> Job:
        n = next(counter)
        now = datetime(2026, 12, 1, tzinfo=UTC)
        data = dict(
            external_id=f"test-{n}",
            source="Greenhouse",
            company="Acme",
            domain="acme.com",
            title=f"Software Engineering Intern {n}",
            location="Toronto, ON",
            country="CA",
            countries=["CA"],
            salary="",
            description="",
            url=f"https://acme.com/jobs/{n}",
            category="Software",
            posted_at=datetime(2026, 9, n % 28 + 1, tzinfo=UTC),
            is_active=True,
            first_seen_at=now,
            last_seen_at=now,
        )
        job = Job(**(data | overrides))
        db.add(job)
        db.commit()
        return job

    return make


@pytest.fixture
def auth(client):
    """Register a user and return its Authorization header; call again with another email for a second user."""

    def make(email: str = "ada@example.com") -> dict[str, str]:
        resp = client.post("/api/auth/register", json={"email": email, "password": "correct-horse"})
        client.cookies.clear()  # these tests authenticate with the header; cookie sessions have their own tests
        return {"Authorization": f"Bearer {resp.json()['access_token']}"}

    return make
