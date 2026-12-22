"""Per-user application stats, computed from the status history.

Computed in Python rather than SQL: one user tracks tens to hundreds of applications, and the stage
rules below read more clearly as code than as a query.
"""

from collections import Counter
from datetime import date, timedelta
from statistics import median

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.db import DB
from app.models import Application, Status
from app.security import CurrentUser

router = APIRouter(prefix="/api/stats", tags=["stats"])

APPLIED = {Status.applied, Status.oa, Status.interview, Status.offer, Status.rejected}
RESPONDED = {Status.oa, Status.interview, Status.offer, Status.rejected}
FUNNEL = [
    ("applied", "Applied", APPLIED),
    ("positive", "Got an OA or interview", {Status.oa, Status.interview, Status.offer}),
    ("interview", "Interviewed", {Status.interview, Status.offer}),
    ("offer", "Offer", {Status.offer}),
]


class WeekCount(BaseModel):
    week_start: date  # Monday
    count: int


class FunnelStage(BaseModel):
    stage: str
    label: str
    count: int


class StatsOut(BaseModel):
    tracked: int
    applied: int
    responded: int
    response_rate: float | None  # responded / applied; None before anything is applied to
    median_days_to_response: float | None
    offers: int
    by_status: dict[Status, int]
    weekly: list[WeekCount]
    funnel: list[FunnelStage]


def reached(app: Application) -> set[Status]:
    """Every status the application has ever had, so moving on (or back) doesn't erase a stage."""
    return {e.to_status for e in app.events} | {app.status}


def days_to_response(app: Application) -> int | None:
    if app.applied_on is None:
        return None
    first = next((e for e in app.events if e.to_status in RESPONDED), None)
    if first is None:
        return None
    return max(0, (first.changed_at.date() - app.applied_on).days)


def compute(apps: list[Application]) -> StatsOut:
    stages = {app.id: reached(app) for app in apps}
    applied = [a for a in apps if a.applied_on is not None or stages[a.id] & APPLIED]
    responded = [a for a in applied if stages[a.id] & RESPONDED]
    waits = [d for a in responded if (d := days_to_response(a)) is not None]
    weeks = Counter(a.applied_on - timedelta(days=a.applied_on.weekday()) for a in applied if a.applied_on)
    return StatsOut(
        tracked=len(apps),
        applied=len(applied),
        responded=len(responded),
        response_rate=len(responded) / len(applied) if applied else None,
        median_days_to_response=median(waits) if waits else None,
        offers=sum(Status.offer in stages[a.id] for a in apps),
        by_status={s: sum(a.status == s for a in apps) for s in Status},
        weekly=[WeekCount(week_start=w, count=n) for w, n in sorted(weeks.items())],
        funnel=[
            FunnelStage(stage=key, label=label, count=sum(bool(stages[a.id] & want) for a in applied))
            for key, label, want in FUNNEL
        ],
    )


@router.get("", response_model=StatsOut)
def get_stats(db: DB, user: CurrentUser) -> StatsOut:
    apps = db.scalars(
        select(Application).where(Application.user_id == user.id).options(selectinload(Application.events))
    ).all()
    return compute(list(apps))
