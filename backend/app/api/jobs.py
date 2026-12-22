import re
from datetime import UTC, datetime, timedelta
from enum import StrEnum
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import false, func, literal_column, or_, select

from app.db import DB
from app.models import SEARCH_COLUMN, SEARCH_CONFIG, Application, Job
from app.schemas import JobOut, JobPage
from app.security import OptionalUser

router = APIRouter(prefix="/api/jobs", tags=["jobs"])


class Sort(StrEnum):
    relevance = "relevance"  # needs a search; otherwise newest
    newest = "newest"
    oldest = "oldest"
    company = "company"


ORDER = {
    Sort.newest: (Job.posted_at.desc().nulls_last(), Job.id),
    Sort.oldest: (Job.posted_at.asc().nulls_last(), Job.id),
    Sort.company: (func.lower(Job.company), Job.id),
}


def prefix_tsquery(q: str) -> str:
    """'backend eng' -> 'backend:* & eng:*': every word must match, each as a prefix, so results show up
    while the user is still typing. Only letters and digits get through, so input can't inject tsquery
    operators."""
    words = re.findall(r"[^\W_]+", q.lower())
    return " & ".join(f"{w}:*" for w in words[:10])


@router.get("", response_model=JobPage)
def list_jobs(
    db: DB,
    user: OptionalUser,
    q: Annotated[str | None, Query(max_length=200, description="Words to match in title, company or location")] = None,
    country: Annotated[list[str] | None, Query(description="US, CA or GB; repeat for several")] = None,
    company: str | None = None,
    source: str | None = None,
    has_salary: bool = False,
    posted_within_days: Annotated[int | None, Query(ge=1, le=365, description="Only postings this recent")] = None,
    hide_tracked: Annotated[bool, Query(description="Leave out jobs you already track (needs a session)")] = False,
    include_closed: bool = False,
    sort: Sort = Sort.newest,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 25,
) -> JobPage:
    stmt = select(Job)
    if not include_closed:
        stmt = stmt.where(Job.is_active)
    rank = None
    if db.get_bind().dialect.name == "postgresql":
        if tsq := prefix_tsquery(q or ""):
            query = func.to_tsquery(SEARCH_CONFIG, tsq)
            vector = literal_column(f"jobs.{SEARCH_COLUMN}")
            stmt = stmt.where(vector.op("@@")(query))
            rank = func.ts_rank_cd(vector, query)
        elif q and q.strip():  # only punctuation, like "%": nothing can match
            stmt = stmt.where(false())
    else:  # SQLite in local development: plain substring match on each word
        for term in (q or "").split():
            term = term.lower()
            stmt = stmt.where(
                or_(
                    *(func.lower(col).contains(term, autoescape=True) for col in (Job.title, Job.company, Job.location))
                )
            )
    if country:
        stmt = stmt.where(Job.country.in_([c.upper() for c in country]))
    if company:
        stmt = stmt.where(func.lower(Job.company) == company.lower())
    if source:
        stmt = stmt.where(Job.source == source)
    if has_salary:
        stmt = stmt.where(Job.salary != "")
    if posted_within_days:
        cutoff = datetime.now(UTC) - timedelta(days=posted_within_days)
        # Some sources have no posting date; for those, when we first saw it is the best guess.
        stmt = stmt.where(func.coalesce(Job.posted_at, Job.first_seen_at) >= cutoff)
    if hide_tracked and user is not None:
        tracked = select(Application.job_id).where(Application.user_id == user.id, Application.job_id.is_not(None))
        stmt = stmt.where(Job.id.not_in(tracked))

    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    if sort == Sort.relevance:
        # Best match first, newest breaking ties. Without full-text search (no query, or SQLite) it's newest.
        order = (rank.desc(), *ORDER[Sort.newest]) if rank is not None else ORDER[Sort.newest]
    else:
        order = ORDER[sort]
    rows = db.scalars(stmt.order_by(*order).offset((page - 1) * page_size).limit(page_size)).all()
    updated_at = db.scalar(select(func.max(Job.last_seen_at)))
    return JobPage(items=rows, total=total or 0, page=page, page_size=page_size, updated_at=updated_at)


@router.get("/{job_id}", response_model=JobOut)
def get_job(job_id: int, db: DB) -> Job:
    job = db.get(Job, job_id)
    if job is None:
        raise HTTPException(404, "Job not found")
    return job
