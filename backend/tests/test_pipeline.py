from datetime import UTC, datetime, timedelta

import httpx
from sqlalchemy import select

from app.ingest import pipeline, sources
from app.models import Job
from tests.conftest import load_fixture

NOW = datetime(2026, 12, 1, tzinfo=UTC)


def sample_jobs() -> list[dict]:
    boards = sources.parse_greenhouse(load_fixture("greenhouse.json"), "stripe", "stripe.com")
    boards += sources.parse_lever(load_fixture("lever.json"), "acme", "acme.com")
    return pipeline.combine(boards, sources.parse_simplify(load_fixture("simplify.json")))


def test_parsers_normalize_fields():
    gh = sources.parse_greenhouse(load_fixture("greenhouse.json"), "stripe", "stripe.com")[0]
    assert gh["external_id"] == "gh-stripe-101"
    assert gh["salary"] == "$45 - $55 per hour"
    assert "<p>" not in gh["description"]
    lv = sources.parse_lever(load_fixture("lever.json"), "acme", "acme.com")[0]
    assert lv["salary"] == "8,000-9,000 USD (per-month-salary)"
    assert lv["country_hint"] == "US"


def test_simplify_filters_term_and_category():
    titles = [(j["company"], j["title"]) for j in sources.parse_simplify(load_fixture("simplify.json"))]
    assert ("Shopify", "Marketing Intern") not in titles
    assert ("Old Co", "Software Intern") not in titles
    assert len(titles) == 2


def test_combine_filters_dedupes_and_finalizes():
    jobs = {j["external_id"]: j for j in sample_jobs()}
    # Senior role (not intern) and Berlin role (out of scope) are dropped; Simplify's copy of gh-101 is a duplicate.
    assert set(jobs) == {"gh-stripe-101", "lv-acme-abc", "sj-s1"}
    assert jobs["gh-stripe-101"]["country"] == "CA"
    assert jobs["gh-stripe-101"]["posted_at"] == datetime(2026, 9, 1, 12, tzinfo=UTC)
    assert jobs["lv-acme-abc"]["country"] == "US"  # "Remote" resolved through the country hint
    assert jobs["lv-acme-abc"]["bachelors"] is False
    assert jobs["sj-s1"]["countries"] == ["CA", "US"]
    assert jobs["sj-s1"]["location"] == "Ottawa, ON · New York, NY"


def test_upsert_creates_updates_and_closes(db):
    jobs = sample_jobs()
    first = pipeline.upsert(db, jobs, NOW)
    assert (first.created, first.updated, first.closed) == (3, 0, 0)

    later = NOW + timedelta(hours=3)
    changed = [
        j | {"title": "Renamed"} if j["external_id"] == "sj-s1" else j
        for j in jobs
        if j["external_id"] != "lv-acme-abc"
    ]
    second = pipeline.upsert(db, changed, later)
    assert (second.created, second.updated, second.closed) == (0, 2, 1)

    rows = {j.external_id: j for j in db.scalars(select(Job))}
    assert rows["sj-s1"].title == "Renamed"
    assert rows["lv-acme-abc"].is_active is False
    assert rows["gh-stripe-101"].first_seen_at.replace(tzinfo=UTC) == NOW


def test_run_skips_closing_when_a_source_fails(db, make_job):
    stale = make_job(last_seen_at=NOW - timedelta(days=1))

    def handler(request: httpx.Request) -> httpx.Response:
        if "greenhouse" in request.url.host:
            return httpx.Response(200, json=load_fixture("greenhouse.json"))
        if "githubusercontent" in request.url.host:
            return httpx.Response(200, json=load_fixture("simplify.json"))
        return httpx.Response(503)

    sources_backup = sources.load_companies
    sources.load_companies = lambda: {"greenhouse": {"stripe": "stripe.com"}, "lever": {"acme": "acme.com"}}
    try:
        result = pipeline.run(db, httpx.Client(transport=httpx.MockTransport(handler)))
    finally:
        sources.load_companies = sources_backup

    assert result.failed_sources == ["lever:acme"]
    assert result.created == 2
    assert result.closed == 0
    db.refresh(stale)
    assert stale.is_active


def test_board_display_name_overrides_the_slug():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=load_fixture("greenhouse.json"))

    jobs, failed = sources.fetch_boards(
        httpx.Client(transport=httpx.MockTransport(handler)),
        {"greenhouse": {"payward": {"domain": "kraken.com", "name": "Kraken"}}},
    )
    assert not failed
    assert {j["company"] for j in jobs} == {"Kraken"}
    assert {j["domain"] for j in jobs} == {"kraken.com"}
