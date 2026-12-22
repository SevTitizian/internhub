"""Reset the database to a few known jobs for the end-to-end tests. Run from backend/ with PYTHONPATH=."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import delete

from app.db import SessionLocal
from app.models import Application, Job, PasswordResetToken, StatusEvent, User

JOBS = [
    ("Shopify", "Backend Developer Intern", "Toronto, ON", "CA", "$45/hr"),
    ("Stripe", "Software Engineering Intern, Payments", "San Francisco, CA", "US", ""),
    ("Monzo", "Machine Learning Engineer Intern", "London, UK", "GB", ""),
]

now = datetime.now(UTC)
with SessionLocal() as db:
    for model in (StatusEvent, Application, PasswordResetToken, User, Job):
        db.execute(delete(model))
    for n, (company, title, location, country, salary) in enumerate(JOBS):
        db.add(
            Job(
                external_id=f"e2e-{n}",
                source="Greenhouse",
                company=company,
                domain="",  # no favicon request: the tests stay offline
                title=title,
                location=location,
                country=country,
                countries=[country],
                salary=salary,
                url=f"https://example.com/jobs/{n}",
                posted_at=now - timedelta(days=n),
                first_seen_at=now,
                last_seen_at=now,
            )
        )
    db.commit()
print(f"Seeded {len(JOBS)} jobs")
