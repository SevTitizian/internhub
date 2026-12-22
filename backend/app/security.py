from datetime import UTC, datetime, timedelta
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, Request, Response, status
from fastapi.security import OAuth2PasswordBearer
from pwdlib import PasswordHash
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.models import User

ALGORITHM = "HS256"
password_hash = PasswordHash.recommended()  # Argon2id
# Browsers use the httpOnly session cookie; API clients and the /docs page can still send a Bearer token.
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)
SESSION_COOKIE = "internhub_session"
CSRF_HEADER = "x-requested-with"

# Verifying against a dummy hash when the email is unknown keeps login time the same either way,
# so response timing doesn't reveal which emails have accounts.
_DUMMY_HASH = password_hash.hash("not-a-real-password")


def hash_password(password: str) -> str:
    return password_hash.hash(password)


def verify_password(password: str, hashed: str | None) -> bool:
    if hashed is None:
        password_hash.verify(password, _DUMMY_HASH)
        return False
    return password_hash.verify(password, hashed)


def create_access_token(user_id: int, now: datetime | None = None, version: int = 0) -> str:
    now = now or datetime.now(UTC)
    payload = {
        "sub": str(user_id),
        "ver": version,
        "iat": now,
        "exp": now + timedelta(minutes=settings.access_token_minutes),
    }
    return jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM)


def set_session(response: Response, user: User) -> str:
    token = create_access_token(user.id, version=user.session_version)
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=settings.access_token_minutes * 60,
        httponly=True,  # page scripts can't read it, so an injected script can't steal the session
        secure=settings.environment == "production",
        samesite="lax",  # not sent on cross-site POSTs
        path="/",
    )
    return token


def clear_session(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE, path="/", secure=settings.environment == "production", httponly=True)


def get_optional_user(
    request: Request,
    bearer: Annotated[str | None, Depends(oauth2_scheme)],
    db: Annotated[Session, Depends(get_db)],
) -> User | None:
    """The signed-in user, or None: for read-only routes that also work logged out."""
    try:
        return get_current_user(request, bearer, db)
    except HTTPException:
        return None


def get_current_user(
    request: Request,
    bearer: Annotated[str | None, Depends(oauth2_scheme)],
    db: Annotated[Session, Depends(get_db)],
) -> User:
    unauthorized = HTTPException(
        status.HTTP_401_UNAUTHORIZED, "Not logged in or session expired", headers={"WWW-Authenticate": "Bearer"}
    )
    cookie = request.cookies.get(SESSION_COOKIE)
    token = bearer or cookie
    if not token:
        raise unauthorized
    # Cookie sessions must send a custom header on changes. Another site's form or link can't add one,
    # so a forged cross-site request is refused even if the browser attaches the cookie.
    if not bearer and request.method not in ("GET", "HEAD", "OPTIONS") and not request.headers.get(CSRF_HEADER):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Missing X-Requested-With header")
    try:
        payload = jwt.decode(
            token, settings.secret_key, algorithms=[ALGORITHM], options={"require": ["exp", "sub", "iat"]}
        )
        user_id = int(payload["sub"])
    except (jwt.InvalidTokenError, ValueError):
        raise unauthorized from None
    user = db.get(User, user_id)
    if user is None:
        raise unauthorized
    if payload.get("ver", 0) != user.session_version:
        raise unauthorized  # issued before the last password reset
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
OptionalUser = Annotated[User | None, Depends(get_optional_user)]
