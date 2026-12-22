import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError

from app.config import settings
from app.db import DB
from app.email import send_email
from app.models import PasswordResetToken, User
from app.ratelimit import (
    client_ip,
    forgot_per_account,
    forgot_per_ip,
    login_per_account,
    login_per_ip,
    register_per_ip,
)
from app.schemas import RegisterIn, Token, UserOut
from app.security import CurrentUser, clear_session, hash_password, set_session, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])
Password = Annotated[str, Field(min_length=8, max_length=128)]


@router.post("/register", response_model=Token, status_code=status.HTTP_201_CREATED)
def register(body: RegisterIn, db: DB, request: Request, response: Response) -> Token:
    register_per_ip.check(client_ip(request))
    user = User(email=body.email.lower(), password_hash=hash_password(body.password))
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists") from None
    return Token(access_token=set_session(response, user))


@router.post("/login", response_model=Token)
def login(form: Annotated[OAuth2PasswordRequestForm, Depends()], db: DB, request: Request, response: Response) -> Token:
    """OAuth2 password flow: send `username` (the email) and `password` as form fields. Sets the session
    cookie; the token in the body is for API clients and the /docs page."""
    email, ip = form.username.strip().lower(), client_ip(request)
    login_per_ip.check(ip)
    login_per_account.check(f"{ip}|{email}")
    user = db.scalar(select(User).where(User.email == email))
    if not verify_password(form.password, user.password_hash if user else None):
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED, "Wrong email or password", headers={"WWW-Authenticate": "Bearer"}
        )
    return Token(access_token=set_session(response, user))


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout() -> Response:
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    clear_session(response)
    return response


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> User:
    return user


class DeleteAccountIn(BaseModel):
    password: str


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(body: DeleteAccountIn, db: DB, user: CurrentUser) -> Response:
    """Delete the account and everything in it. Asks for the password again, so a session left open
    on a shared computer can't be used to wipe the account."""
    if not verify_password(body.password, user.password_hash):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Wrong password")
    db.delete(user)
    db.commit()
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    clear_session(response)
    return response


# ---------- password reset ----------


class ForgotIn(BaseModel):
    email: EmailStr


class ResetIn(BaseModel):
    token: Annotated[str, Field(min_length=20, max_length=200)]
    password: Password


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def reset_link_base(request: Request) -> str:
    if settings.public_url:
        return settings.public_url.rstrip("/")
    if settings.environment == "production":
        return str(request.base_url).rstrip("/")  # the app is served from the same origin
    return "http://localhost:5173"


@router.get("/options")
def options() -> dict[str, bool]:
    """Which account features this deployment supports, so the app only offers what works."""
    return {"password_reset": settings.password_reset_enabled}


@router.post("/forgot-password", status_code=status.HTTP_202_ACCEPTED)
def forgot_password(body: ForgotIn, db: DB, request: Request, background: BackgroundTasks) -> dict[str, str]:
    """Always answers the same way, whether or not the email has an account, so it can't be used to find
    out who is signed up. The email is sent after the response, which also keeps the timing the same."""
    if not settings.password_reset_enabled:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Password reset isn't available on this site")
    email = body.email.lower()
    forgot_per_ip.check(client_ip(request))
    forgot_per_account.check(email)
    user = db.scalar(select(User).where(User.email == email))
    if user:
        token = secrets.token_urlsafe(32)
        now = datetime.now(UTC)
        db.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=token_hash(token),
                expires_at=now + timedelta(minutes=settings.password_reset_minutes),
            )
        )
        db.commit()
        link = f"{reset_link_base(request)}/reset-password?token={token}"
        background.add_task(
            send_email,
            user.email,
            "Reset your InternHub password",
            f"Someone asked to reset the password for this InternHub account.\n\n"
            f"Choose a new password here (the link works once, for {settings.password_reset_minutes} minutes):\n"
            f"{link}\n\nIf it wasn't you, ignore this email; your password stays the same.",
        )
    return {"detail": "If that email has an account, a reset link is on its way."}


@router.post("/reset-password", response_model=Token)
def reset_password(body: ResetIn, db: DB, response: Response) -> Token:
    now = datetime.now(UTC)
    row = db.scalar(select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash(body.token)))
    if row is None or row.used_at is not None or row.expires_at < now:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This reset link is invalid or has expired")
    user = db.get(User, row.user_id)
    user.password_hash = hash_password(body.password)
    user.session_version += 1  # logs out every session issued before now
    row.used_at = now
    db.execute(delete(PasswordResetToken).where(PasswordResetToken.user_id == user.id, PasswordResetToken.id != row.id))
    db.commit()
    return Token(access_token=set_session(response, user))
