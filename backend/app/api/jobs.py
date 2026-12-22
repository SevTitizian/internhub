from enum import StrEnum
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Job
from app.schemas import JobOut, JobPage

router = APIRouter(prefix="/api/jobs", tags=["jobs"])
DB = Annotated[Session, Depends(get_db)]


class Sort(StrEnum):
    newest = "newest"
    oldest = "oldest"
    company = "company"


ORDER = {
    Sort.newest: (Job.posted_at.desc().nulls_last(), Job.id),
    Sort.oldest: (Job.posted_at.asc().nulls_last(), Job.id),
    Sort.company: (func.lower(Job.company), Job.id),
}


@router.get("", response_model=JobPage)
def list_jobs(
    db: DB,
    q: Annotated[str | None, Query(max_length=200, description="Words to match in title, company or location")] = None,
    country: Annotated[list[str] | None, Query(description="US, CA or GB; repeat for several")] = None,
    company: str | None = None,
    source: str | None = None,
    has_salary: bool = False,
    include_closed: bool = False,
    sort: Sort = Sort.newest,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 25,
) -> JobPage:
    stmt = select(Job)
    if not include_closed:
        stmt = stmt.where(Job.is_active)
    for term in (q or "").split():
        term = term.lower()
        stmt = stmt.where(
            or_(*(func.lower(col).contains(term, autoescape=True) for col in (Job.title, Job.company, Job.location)))
        )
    if country:
        stmt = stmt.where(Job.country.in_([c.upper() for c in country]))
    if company:
        stmt = stmt.where(func.lower(Job.company) == company.lower())
    if source:
        stmt = stmt.where(Job.source == source)
    if has_salary:
        stmt = stmt.where(Job.salary != "")

    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = db.scalars(stmt.order_by(*ORDER[sort]).offset((page - 1) * page_size).limit(page_size)).all()
    return JobPage(items=rows, total=total or 0, page=page, page_size=page_size)


@router.get("/{job_id}", response_model=JobOut)
def get_job(job_id: int, db: DB) -> Job:
    job = db.get(Job, job_id)
    if job is None:
        raise HTTPException(404, "Job not found")
    return job
