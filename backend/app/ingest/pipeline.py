"""Filter, de-duplicate and upsert postings into the database."""

import logging
from dataclasses import dataclass, field
from datetime import UTC, datetime

import httpx
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.ingest import sources
from app.ingest.parsing import COUNTRIES, bachelors_ok, country_of, dedupe_key, is_match, is_swe_title, parse_posted
from app.models import Job

log = logging.getLogger(__name__)
DESCRIPTION_LIMIT = 600


@dataclass
class IngestResult:
    fetched: int = 0
    kept: int = 0
    created: int = 0
    updated: int = 0
    closed: int = 0
    failed_sources: list[str] = field(default_factory=list)


def finalize(raw: dict) -> dict | None:
    """Pick an in-scope country and shape the dict like a Job row; None if outside US/CA/UK."""
    countries = [c for c in (country_of(loc) for loc in raw["locations"]) if c]
    hint = raw.get("country_hint")
    if hint in COUNTRIES and hint not in countries:
        countries.append(hint)
    if not countries:
        return None
    return dict(
        external_id=raw["external_id"],
        source=raw["source"],
        company=raw["company"],
        domain=raw["domain"],
        title=raw["title"],
        location=" · ".join([loc for loc in raw["locations"] if loc][:3]),
        country=countries[0],
        countries=sorted(set(countries)),
        salary=raw["salary"],
        description=raw["description"][:DESCRIPTION_LIMIT],
        url=raw["url"],
        category=raw["category"],
        bachelors=raw.get("bachelors", True),
        sponsorship=raw.get("sponsorship", ""),
        posted_at=parse_posted(raw["posted"]),
    )


def combine(board_jobs: list[dict], simplify_jobs: list[dict]) -> list[dict]:
    """Board postings first (they have salary and description), so they win over the SimplifyJobs copy."""
    matched = [j for j in board_jobs if is_match(j["title"], j["description"])]
    for j in matched:
        j["bachelors"] = bachelors_ok(f"{j['title']} {j['description']}")
    seen: set = set()
    out = []
    for raw in matched + simplify_jobs:
        if not is_swe_title(raw["title"]):
            continue
        key = dedupe_key(raw["company"], raw["title"])
        if key in seen or raw["url"] in seen or raw["external_id"] in seen:
            continue
        seen.update([key, raw["url"], raw["external_id"]])
        if job := finalize(raw):
            out.append(job)
    return out


def upsert(db: Session, jobs: list[dict], now: datetime, close_missing: bool = True) -> IngestResult:
    """Insert new postings, refresh existing ones, and mark postings that disappeared as closed."""
    result = IngestResult(kept=len(jobs))
    ids = [j["external_id"] for j in jobs]
    existing = {
        job.external_id: job
        for chunk in (ids[i : i + 500] for i in range(0, len(ids), 500))
        for job in db.scalars(select(Job).where(Job.external_id.in_(chunk)))
    }
    for data in jobs:
        row = existing.get(data["external_id"])
        if row is None:
            db.add(Job(**data, is_active=True, first_seen_at=now, last_seen_at=now))
            result.created += 1
        else:
            for key, value in data.items():
                setattr(row, key, value)
            row.is_active, row.last_seen_at = True, now
            result.updated += 1
    db.flush()
    if close_missing:
        closed = db.execute(update(Job).where(Job.is_active, Job.last_seen_at < now).values(is_active=False))
        result.closed = closed.rowcount
    db.commit()
    return result


def run(db: Session, client: httpx.Client | None = None) -> IngestResult:
    """Fetch every source and write the result. Closing is skipped if a source failed, so an outage
    on one board does not mark all of its postings as closed."""
    client = client or httpx.Client(timeout=30, headers={"User-Agent": "InternHub/0.1"})
    board_jobs, failed = sources.fetch_boards(client, sources.load_companies())
    try:
        simplify_jobs = sources.fetch_simplify(client)
    except (httpx.HTTPError, ValueError) as exc:
        log.warning("SimplifyJobs fetch failed: %s", exc)
        simplify_jobs, failed = [], [*failed, "simplify"]
    jobs = combine(board_jobs, simplify_jobs)
    result = upsert(db, jobs, datetime.now(UTC), close_missing=not failed)
    result.fetched, result.failed_sources = len(board_jobs) + len(simplify_jobs), failed
    return result
