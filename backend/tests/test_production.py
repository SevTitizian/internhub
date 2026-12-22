import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config import Settings
from app.db import get_db
from app.main import APP_CSP, create_app
from app.ratelimit import RateLimiter

# ---------- settings ----------


@pytest.fixture(autouse=True)
def clean_settings_env(monkeypatch):
    """Settings tests must not see the CI or developer environment (CI sets DATABASE_URL)."""
    for var in ("DATABASE_URL", "SECRET_KEY", "ENVIRONMENT", "STATIC_DIR"):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setitem(Settings.model_config, "env_file", None)


@pytest.mark.parametrize(
    "url",
    [
        "postgres://u:p@host/db?sslmode=require",
        "postgresql://u:p@host/db?sslmode=require",
        "postgresql+psycopg://u:p@host/db?sslmode=require",
    ],
)
def test_database_url_uses_psycopg(url):
    assert Settings(database_url=url).database_url == "postgresql+psycopg://u:p@host/db?sslmode=require"


PG = "postgresql://u:p@host/db"


def test_production_requires_postgres():
    with pytest.raises(ValidationError, match="DATABASE_URL must be set"):
        Settings(environment="production", secret_key="x" * 32)
    assert Settings(environment="production", secret_key="x" * 32, database_url=PG).database_url.startswith(
        "postgresql"
    )


def test_production_requires_a_strong_secret_key():
    with pytest.raises(ValidationError, match="SECRET_KEY must be set"):
        Settings(environment="production", secret_key="", database_url=PG)
    with pytest.raises(ValidationError, match="at least 32"):
        Settings(environment="production", secret_key="short", database_url=PG)
    assert Settings(environment="production", secret_key="x" * 32, database_url=PG).secret_key == "x" * 32


def test_development_makes_a_random_key():
    assert len(Settings(secret_key="").secret_key) >= 32


# ---------- serving the frontend ----------


@pytest.fixture
def site(tmp_path, db):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<!doctype html><div id=root></div>")
    (tmp_path / "assets" / "index-abc123.js").write_text("console.log(1)")
    (tmp_path / "favicon.svg").write_text("<svg/>")
    (tmp_path.parent / "secret.txt").write_text("do not serve")
    app = create_app(static_dir=str(tmp_path))
    app.dependency_overrides[get_db] = lambda: db
    return TestClient(app)


def test_serves_index_for_client_routes(site):
    for path in ["/", "/board", "/login?next=/board"]:
        resp = site.get(path)
        assert resp.status_code == 200
        assert "id=root" in resp.text
        assert resp.headers["content-security-policy"] == APP_CSP
        assert resp.headers["cache-control"] == "no-cache"


def test_head_requests_work(site):
    assert site.head("/board").status_code == 200


def test_serves_assets_with_long_cache(site):
    resp = site.get("/assets/index-abc123.js")
    assert resp.text == "console.log(1)"
    assert "immutable" in resp.headers["cache-control"]
    assert site.get("/favicon.svg").text == "<svg/>"


def test_api_routes_win_and_unknown_api_paths_are_json_404(site):
    assert site.get("/api/health").json() == {"status": "ok"}
    resp = site.get("/api/nope")
    assert resp.status_code == 404
    assert resp.json() == {"detail": "Not Found"}


def test_does_not_serve_files_outside_the_build(site):
    for path in ["/../secret.txt", "/%2e%2e/secret.txt", "/assets/../../secret.txt"]:
        assert "do not serve" not in site.get(path).text


def test_security_headers(client):
    resp = client.get("/api/health")
    assert resp.headers["x-content-type-options"] == "nosniff"
    assert resp.headers["x-frame-options"] == "DENY"


# ---------- rate limiting ----------


def test_rate_limiter_window():
    now = [0.0]
    limiter = RateLimiter(limit=2, window_seconds=60, clock=lambda: now[0])
    limiter.check("k")
    limiter.check("k")
    with pytest.raises(Exception) as exc:
        limiter.check("k")
    assert exc.value.status_code == 429
    assert exc.value.headers["Retry-After"] == "60"
    limiter.check("other")  # keys are independent
    now[0] = 61
    limiter.check("k")  # window has passed


def test_login_is_rate_limited(client):
    client.post("/api/auth/register", json={"email": "ada@example.com", "password": "correct-horse"})
    for _ in range(10):
        resp = client.post("/api/auth/login", data={"username": "ada@example.com", "password": "wrong-guess"})
        assert resp.status_code == 401
    resp = client.post("/api/auth/login", data={"username": "ada@example.com", "password": "correct-horse"})
    assert resp.status_code == 429
    assert int(resp.headers["retry-after"]) > 0
    # A different account from the same address is still allowed.
    other = client.post("/api/auth/login", data={"username": "bob@example.com", "password": "whatever-1"})
    assert other.status_code == 401
