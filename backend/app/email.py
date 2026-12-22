"""Outgoing email. Uses Resend's HTTP API when RESEND_API_KEY is set."""

import logging

import httpx

from app.config import settings

log = logging.getLogger(__name__)


def send_email(to: str, subject: str, text: str) -> None:
    if not settings.resend_api_key:
        if settings.environment == "production":
            log.warning("Email is not set up (RESEND_API_KEY); a password-reset email was not sent")
        else:
            log.warning("Email is not set up; would have sent to %s:\n%s\n%s", to, subject, text)
        return
    try:
        resp = httpx.post(
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {settings.resend_api_key}"},
            json={"from": settings.email_from, "to": [to], "subject": subject, "text": text},
            timeout=15,
        )
        resp.raise_for_status()
    except httpx.HTTPError as exc:
        # Runs after the response was sent, so the user can't be told; the log has to carry it.
        log.error("Sending email failed: %s", exc)
