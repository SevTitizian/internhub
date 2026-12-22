from datetime import UTC, date, datetime

from app.api.stats import compute
from app.models import Application, Status, StatusEvent


def app_with(history: list[tuple[Status, str]], applied_on: str | None = None, id_: int = 0) -> Application:
    """An application whose status went through history: [(status, "YYYY-MM-DD"), ...]."""
    events, prev = [], None
    for status, day in history:
        changed = datetime.fromisoformat(day).replace(hour=12, tzinfo=UTC)
        events.append(StatusEvent(from_status=prev, to_status=status, changed_at=changed))
        prev = status
    return Application(
        id=id_,
        company="Acme",
        title="Intern",
        status=prev,
        events=events,
        applied_on=date.fromisoformat(applied_on) if applied_on else None,
    )


S = Status


def test_empty():
    stats = compute([])
    assert (stats.tracked, stats.applied, stats.response_rate, stats.median_days_to_response) == (0, 0, None, None)
    assert stats.weekly == []
    assert [f.count for f in stats.funnel] == [0, 0, 0, 0]


def test_funnel_counts_every_stage_an_application_reached():
    apps = [
        app_with([(S.saved, "2026-11-01")], id_=1),  # never applied
        app_with([(S.saved, "2026-11-01"), (S.applied, "2026-11-02")], "2026-11-02", id_=2),
        app_with([(S.applied, "2026-11-03"), (S.rejected, "2026-11-10")], "2026-11-03", id_=3),
        app_with([(S.applied, "2026-11-03"), (S.oa, "2026-11-05"), (S.rejected, "2026-11-12")], "2026-11-03", id_=4),
        # skipped the OA: still counts as a positive response
        app_with(
            [(S.applied, "2026-11-04"), (S.interview, "2026-11-14"), (S.offer, "2026-11-30")], "2026-11-04", id_=5
        ),
    ]
    stats = compute(apps)
    assert (stats.tracked, stats.applied, stats.responded, stats.offers) == (5, 4, 3, 1)
    assert stats.response_rate == 0.75
    assert [(f.stage, f.count) for f in stats.funnel] == [
        ("applied", 4),
        ("positive", 2),
        ("interview", 1),
        ("offer", 1),
    ]
    assert stats.by_status[S.rejected] == 2
    assert stats.by_status[S.saved] == 1


def test_median_days_to_first_response():
    apps = [
        app_with([(S.applied, "2026-11-02"), (S.oa, "2026-11-05"), (S.interview, "2026-11-20")], "2026-11-02", id_=1),
        app_with([(S.applied, "2026-11-02"), (S.rejected, "2026-11-12")], "2026-11-02", id_=2),
        app_with([(S.applied, "2026-11-02"), (S.rejected, "2026-11-09")], "2026-11-02", id_=3),
        app_with([(S.applied, "2026-11-02")], "2026-11-02", id_=4),  # no response yet: not counted
    ]
    assert compute(apps).median_days_to_response == 7  # 3, 7, 10 days


def test_a_backdated_applied_date_never_gives_negative_waits():
    app = app_with([(S.saved, "2026-11-01"), (S.oa, "2026-11-05")], applied_on="2026-11-09")
    assert compute([app]).median_days_to_response == 0


def test_weekly_groups_by_monday():
    apps = [
        app_with([(S.applied, "2026-11-02")], "2026-11-02", id_=1),  # Monday
        app_with([(S.applied, "2026-11-08")], "2026-11-08", id_=2),  # Sunday, same week
        app_with([(S.applied, "2026-11-09")], "2026-11-09", id_=3),  # next Monday
    ]
    assert [(w.week_start.isoformat(), w.count) for w in compute(apps).weekly] == [("2026-11-02", 2), ("2026-11-09", 1)]


def test_stats_endpoint_is_per_user(client, auth):
    ada, bob = auth(), auth("bob@example.com")
    client.post("/api/applications", json={"company": "A", "title": "1", "status": "applied"}, headers=ada)
    client.post("/api/applications", json={"company": "B", "title": "2"}, headers=ada)
    client.post("/api/applications", json={"company": "C", "title": "3", "status": "applied"}, headers=bob)

    body = client.get("/api/stats", headers=ada).json()
    assert (body["tracked"], body["applied"]) == (2, 1)
    assert client.get("/api/stats").status_code == 401
