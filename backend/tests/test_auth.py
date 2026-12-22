from datetime import UTC, datetime, timedelta

from app.security import create_access_token


def register(client, email="ada@example.com", password="correct-horse"):
    return client.post("/api/auth/register", json={"email": email, "password": password})


def login(client, email="ada@example.com", password="correct-horse"):
    return client.post("/api/auth/login", data={"username": email, "password": password})


def test_register_returns_working_token(client):
    resp = register(client)
    assert resp.status_code == 201
    token = resp.json()["access_token"]
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.json()["email"] == "ada@example.com"
    assert "password_hash" not in me.json()


def test_register_rejects_duplicate_email_case_insensitively(client):
    register(client)
    assert register(client, email="ADA@example.com").status_code == 409


def test_register_validates_input(client):
    assert register(client, email="not-an-email").status_code == 422
    assert register(client, password="short").status_code == 422


def test_password_is_hashed(client, db):
    from app.models import User

    register(client)
    user = db.query(User).one()
    assert user.password_hash.startswith("$argon2id$")
    assert "correct-horse" not in user.password_hash


def test_login(client):
    register(client)
    assert login(client).status_code == 200
    assert login(client, email=" Ada@Example.com ").status_code == 200
    assert login(client, password="wrong-password").status_code == 401
    assert login(client, email="nobody@example.com").status_code == 401


def test_me_rejects_missing_bad_and_expired_tokens(client):
    register(client)
    client.cookies.clear()
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer garbage"}).status_code == 401
    expired = create_access_token(1, now=datetime.now(UTC) - timedelta(days=30))
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired}"}).status_code == 401


def test_token_signed_with_another_key_is_rejected(client):
    import jwt

    register(client)
    client.cookies.clear()
    forged = jwt.encode(
        {"sub": "1", "exp": datetime.now(UTC) + timedelta(hours=1)},
        "a-different-key-that-is-long-enough-for-hs256",
        algorithm="HS256",
    )
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401
