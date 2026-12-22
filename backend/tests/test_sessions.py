"""Cookie sessions, logout, account deletion and password reset."""

import re
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.api import auth as auth_api
from app.config import settings
from app.models import Application, PasswordResetToken, User
from app.security import SESSION_COOKIE

CSRF = {"X-Requested-With": "InternHub"}


def register(client, email="ada@example.com", password="correct-horse"):
    return client.post("/api/auth/register", json={"email": email, "password": password})


@pytest.fixture
def outbox(monkeypatch):
    sent = []
    monkeypatch.setattr(auth_api, "send_email", lambda to, subject, text: sent.append((to, subject, text)))
    return sent


def reset_token_from(outbox) -> str:
    return re.search(r"token=([\w-]+)", outbox[-1][2]).group(1)


# ---------- cookies ----------


def test_register_sets_an_httponly_session_cookie(client):
    resp = register(client)
    cookie = resp.headers["set-cookie"]
    assert cookie.startswith(f"{SESSION_COOKIE}=")
    assert "HttpOnly" in cookie
    assert "SameSite=lax" in cookie
    assert client.get("/api/auth/me").json()["email"] == "ada@example.com"


def test_cookie_changes_need_the_csrf_header(client):
    register(client)
    body = {"company": "A", "title": "B"}
    assert client.post("/api/applications", json=body).status_code == 403  # a forged cross-site request looks like this
    assert client.post("/api/applications", json=body, headers=CSRF).status_code == 201
    assert client.get("/api/applications").status_code == 200  # reads don't need it


def test_logout_clears_the_cookie(client):
    register(client)
    assert client.post("/api/auth/logout").status_code == 204
    assert client.get("/api/auth/me").status_code == 401


# ---------- delete account ----------


def test_delete_account_needs_the_password_and_removes_everything(client, db):
    register(client)
    client.post("/api/applications", json={"company": "A", "title": "B"}, headers=CSRF)
    wrong = client.request("DELETE", "/api/auth/me", json={"password": "nope-nope"}, headers=CSRF)
    assert wrong.status_code == 403

    resp = client.request("DELETE", "/api/auth/me", json={"password": "correct-horse"}, headers=CSRF)
    assert resp.status_code == 204
    assert db.scalar(select(User)) is None
    assert db.scalar(select(Application)) is None
    assert client.get("/api/auth/me").status_code == 401
    assert register(client).status_code == 201  # the email is free again


# ---------- password reset ----------


def test_forgot_password_answers_the_same_for_unknown_emails(client, outbox):
    register(client)
    known = client.post("/api/auth/forgot-password", json={"email": "ADA@example.com"})
    unknown = client.post("/api/auth/forgot-password", json={"email": "nobody@example.com"})
    assert known.status_code == unknown.status_code == 202
    assert known.json() == unknown.json()
    assert [to for to, _, _ in outbox] == ["ada@example.com"]
    assert "http://localhost:5173/reset-password?token=" in outbox[0][2]


def test_only_a_hash_of_the_token_is_stored(client, outbox, db):
    register(client)
    client.post("/api/auth/forgot-password", json={"email": "ada@example.com"})
    token = reset_token_from(outbox)
    stored = db.scalar(select(PasswordResetToken))
    assert stored.token_hash != token
    assert len(stored.token_hash) == 64


def test_reset_password_flow(client, outbox):
    register(client)
    old_session = client.cookies.get(SESSION_COOKIE)
    client.cookies.clear()
    client.post("/api/auth/forgot-password", json={"email": "ada@example.com"})
    token = reset_token_from(outbox)

    resp = client.post("/api/auth/reset-password", json={"token": token, "password": "brand-new-pass"})
    assert resp.status_code == 200
    assert client.get("/api/auth/me").status_code == 200  # logged in with the new session

    # the link works once
    again = client.post("/api/auth/reset-password", json={"token": token, "password": "another-pass-1"})
    assert again.status_code == 400
    # old password is gone, new one works
    assert (
        client.post("/api/auth/login", data={"username": "ada@example.com", "password": "correct-horse"}).status_code
        == 401
    )
    assert (
        client.post("/api/auth/login", data={"username": "ada@example.com", "password": "brand-new-pass"}).status_code
        == 200
    )
    # sessions from before the reset are logged out
    client.cookies.clear()
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {old_session}"}).status_code == 401


def test_reset_links_expire(client, outbox, db):
    register(client)
    client.post("/api/auth/forgot-password", json={"email": "ada@example.com"})
    row = db.scalar(select(PasswordResetToken))
    row.expires_at = datetime.now(UTC) - timedelta(minutes=1)
    db.commit()
    resp = client.post(
        "/api/auth/reset-password", json={"token": reset_token_from(outbox), "password": "brand-new-pass"}
    )
    assert resp.status_code == 400


def test_reset_rejects_made_up_tokens_and_short_passwords(client):
    assert (
        client.post("/api/auth/reset-password", json={"token": "x" * 43, "password": "brand-new-pass"}).status_code
        == 400
    )
    assert client.post("/api/auth/reset-password", json={"token": "x" * 43, "password": "short"}).status_code == 422


def test_forgot_password_is_rate_limited_per_address(client, outbox):
    register(client)
    for _ in range(3):
        assert client.post("/api/auth/forgot-password", json={"email": "ada@example.com"}).status_code == 202
    assert client.post("/api/auth/forgot-password", json={"email": "ada@example.com"}).status_code == 429
    assert len(outbox) == 3


def test_password_reset_is_offered_in_development(client):
    assert client.get("/api/auth/options").json() == {"password_reset": True}


def test_password_reset_is_off_without_an_email_provider(client, outbox, monkeypatch):
    """In production with no email provider a reset link could never arrive, so the app doesn't offer one."""
    monkeypatch.setattr(settings, "environment", "production")
    monkeypatch.setattr(settings, "resend_api_key", "")
    register(client)
    assert client.get("/api/auth/options").json() == {"password_reset": False}
    response = client.post("/api/auth/forgot-password", json={"email": "ada@example.com"}, headers=CSRF)
    assert response.status_code == 503
    assert outbox == []

    monkeypatch.setattr(settings, "resend_api_key", "re_test")
    assert client.get("/api/auth/options").json() == {"password_reset": True}
