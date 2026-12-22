from datetime import UTC, datetime

import pytest

from tests.conftest import TEST_DB_URL

postgres_only = pytest.mark.skipif(not TEST_DB_URL.startswith("postgres"), reason="full-text search is Postgres-only")


def test_health(client):
    assert client.get("/api/health").json() == {"status": "ok"}


def test_lists_active_jobs_newest_first(client, make_job):
    old = make_job(posted_at=datetime(2026, 8, 1, tzinfo=UTC))
    new = make_job(posted_at=datetime(2026, 10, 1, tzinfo=UTC))
    make_job(is_active=False)
    undated = make_job(posted_at=None)

    body = client.get("/api/jobs").json()
    assert body["total"] == 3
    assert [j["id"] for j in body["items"]] == [new.id, old.id, undated.id]


def test_search_matches_every_word_across_fields(client, make_job):
    hit = make_job(title="Backend Intern", company="Shopify", location="Ottawa, ON")
    make_job(title="Backend Intern", company="Stripe", location="Toronto, ON")
    make_job(title="Frontend Intern", company="Shopify")

    items = client.get("/api/jobs", params={"q": "backend shopify"}).json()["items"]
    assert [j["id"] for j in items] == [hit.id]


def test_search_treats_wildcards_literally(client, make_job):
    make_job(title="Software Intern")
    assert client.get("/api/jobs", params={"q": "%"}).json()["total"] == 0


def test_filters(client, make_job):
    us = make_job(country="US", source="Lever", salary="$50/hr", company="Acme")
    make_job(country="CA", company="Other")
    make_job(country="GB", company="Acme")

    def ids(**params):
        return {j["id"] for j in client.get("/api/jobs", params=params).json()["items"]}

    assert ids(country=["us"]) == {us.id}
    assert len(ids(country=["US", "CA"])) == 2
    assert ids(source="Lever") == {us.id}
    assert ids(has_salary=True) == {us.id}
    assert len(ids(company="acme")) == 2


def test_pagination(client, make_job):
    for _ in range(7):
        make_job()
    first = client.get("/api/jobs", params={"page_size": 5}).json()
    second = client.get("/api/jobs", params={"page_size": 5, "page": 2}).json()
    assert (first["total"], len(first["items"]), len(second["items"])) == (7, 5, 2)
    assert not {j["id"] for j in first["items"]} & {j["id"] for j in second["items"]}


def test_rejects_bad_params(client):
    assert client.get("/api/jobs", params={"page_size": 500}).status_code == 422
    assert client.get("/api/jobs", params={"sort": "random"}).status_code == 422


def test_get_job(client, make_job):
    job = make_job(title="Platform Intern")
    assert client.get(f"/api/jobs/{job.id}").json()["title"] == "Platform Intern"
    assert client.get("/api/jobs/99999").status_code == 404


@postgres_only
def test_full_text_search_matches_word_forms_and_prefixes(client, make_job):
    hit = make_job(title="Software Engineering Intern", company="Stripe")
    make_job(title="Marketing Intern", company="Stripe")
    # stemming: "engineer" finds "Engineering"; prefixes: "softw" finds "Software"
    assert [j["id"] for j in client.get("/api/jobs", params={"q": "engineer"}).json()["items"]] == [hit.id]
    assert [j["id"] for j in client.get("/api/jobs", params={"q": "softw stri"}).json()["items"]] == [hit.id]


@postgres_only
def test_relevance_puts_title_matches_above_location_matches(client, make_job):
    in_location = make_job(
        title="Software Intern", location="Backend Street, Toronto", posted_at=datetime(2026, 12, 1, tzinfo=UTC)
    )
    in_title = make_job(title="Backend Intern", location="Toronto, ON", posted_at=datetime(2026, 1, 1, tzinfo=UTC))
    items = client.get("/api/jobs", params={"q": "backend", "sort": "relevance"}).json()["items"]
    assert [j["id"] for j in items] == [in_title.id, in_location.id]  # despite being older


@postgres_only
def test_search_input_cannot_inject_tsquery_syntax(client, make_job):
    make_job(title="Software Intern")
    for q in ["software & !", "soft:* | (", "'; drop table jobs; --", "!!!"]:
        assert client.get("/api/jobs", params={"q": q}).status_code == 200


def test_relevance_without_a_query_is_newest(client, make_job):
    old = make_job(posted_at=datetime(2026, 1, 1, tzinfo=UTC))
    new = make_job(posted_at=datetime(2026, 12, 1, tzinfo=UTC))
    items = client.get("/api/jobs", params={"sort": "relevance"}).json()["items"]
    assert [j["id"] for j in items] == [new.id, old.id]


def test_prefix_tsquery():
    from app.api.jobs import prefix_tsquery

    assert prefix_tsquery("Backend  ENG") == "backend:* & eng:*"
    assert prefix_tsquery("c++ & | ! :*") == "c:*"
    assert prefix_tsquery("") == ""
