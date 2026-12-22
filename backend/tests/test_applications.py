from datetime import UTC, datetime

TODAY_UTC = datetime.now(UTC).date().isoformat()


def test_requires_login(client):
    assert client.get("/api/applications").status_code == 401
    assert client.post("/api/applications", json={"company": "A", "title": "B"}).status_code == 401


def test_create_from_job_copies_details(client, auth, make_job):
    job = make_job(company="Shopify", title="Backend Intern", url="https://shopify.com/1")
    resp = client.post("/api/applications", json={"job_id": job.id}, headers=auth())
    assert resp.status_code == 201
    body = resp.json()
    assert (body["job_id"], body["company"], body["title"], body["url"]) == (
        job.id,
        "Shopify",
        "Backend Intern",
        "https://shopify.com/1",
    )
    assert body["status"] == "saved"
    assert body["applied_on"] is None
    assert [(e["from_status"], e["to_status"]) for e in body["events"]] == [(None, "saved")]


def test_create_custom_application(client, auth):
    resp = client.post(
        "/api/applications",
        json={"company": "  Tiny Startup ", "title": "SWE Intern", "status": "applied", "notes": "Referred by Sam"},
        headers=auth(),
    )
    body = resp.json()
    assert resp.status_code == 201
    assert body["job_id"] is None
    assert body["company"] == "Tiny Startup"
    assert body["applied_on"] == TODAY_UTC


def test_create_validation(client, auth, make_job):
    headers = auth()
    assert client.post("/api/applications", json={"company": "Only company"}, headers=headers).status_code == 422
    assert client.post("/api/applications", json={"company": "", "title": "x"}, headers=headers).status_code == 422
    assert client.post("/api/applications", json={"job_id": 999}, headers=headers).status_code == 404
    bad_status = {"company": "A", "title": "B", "status": "ghosted"}
    assert client.post("/api/applications", json=bad_status, headers=headers).status_code == 422


def test_same_job_twice_conflicts_but_other_users_can_track_it(client, auth, make_job):
    job = make_job()
    ada, bob = auth(), auth("bob@example.com")
    assert client.post("/api/applications", json={"job_id": job.id}, headers=ada).status_code == 201
    assert client.post("/api/applications", json={"job_id": job.id}, headers=ada).status_code == 409
    assert client.post("/api/applications", json={"job_id": job.id}, headers=bob).status_code == 201


def test_status_changes_are_recorded(client, auth):
    headers = auth()
    app_id = client.post("/api/applications", json={"company": "A", "title": "B"}, headers=headers).json()["id"]

    for status in ["applied", "applied", "oa", "interview"]:
        resp = client.patch(f"/api/applications/{app_id}", json={"status": status}, headers=headers)
        assert resp.status_code == 200

    body = resp.json()
    assert body["status"] == "interview"
    assert body["applied_on"] == TODAY_UTC
    assert [(e["from_status"], e["to_status"]) for e in body["events"]] == [
        (None, "saved"),
        ("saved", "applied"),
        ("applied", "oa"),
        ("oa", "interview"),
    ]  # the repeated "applied" was not recorded twice


def test_update_fields(client, auth):
    headers = auth()
    app_id = client.post("/api/applications", json={"company": "A", "title": "B"}, headers=headers).json()["id"]
    resp = client.patch(
        f"/api/applications/{app_id}", json={"notes": "Recruiter: Kim", "applied_on": "2026-11-03"}, headers=headers
    )
    assert (resp.json()["notes"], resp.json()["applied_on"]) == ("Recruiter: Kim", "2026-11-03")
    assert client.patch(f"/api/applications/{app_id}", json={"company": None}, headers=headers).status_code == 422
    assert (
        client.patch(f"/api/applications/{app_id}", json={"applied_on": None}, headers=headers).json()["applied_on"]
        is None
    )


def test_list_is_per_user_and_filterable(client, auth):
    ada, bob = auth(), auth("bob@example.com")
    client.post("/api/applications", json={"company": "A", "title": "1"}, headers=ada)
    client.post("/api/applications", json={"company": "B", "title": "2", "status": "applied"}, headers=ada)
    client.post("/api/applications", json={"company": "C", "title": "3"}, headers=bob)

    assert {a["company"] for a in client.get("/api/applications", headers=ada).json()} == {"A", "B"}
    assert [a["company"] for a in client.get("/api/applications?status=applied", headers=ada).json()] == ["B"]
    assert [a["company"] for a in client.get("/api/applications", headers=bob).json()] == ["C"]


def test_cannot_touch_another_users_application(client, auth):
    ada, bob = auth(), auth("bob@example.com")
    app_id = client.post("/api/applications", json={"company": "A", "title": "B"}, headers=ada).json()["id"]
    assert client.get(f"/api/applications/{app_id}", headers=bob).status_code == 404
    assert client.patch(f"/api/applications/{app_id}", json={"notes": "x"}, headers=bob).status_code == 404
    assert client.delete(f"/api/applications/{app_id}", headers=bob).status_code == 404
    assert client.get(f"/api/applications/{app_id}", headers=ada).status_code == 200


def test_delete(client, auth):
    headers = auth()
    app_id = client.post("/api/applications", json={"company": "A", "title": "B"}, headers=headers).json()["id"]
    assert client.delete(f"/api/applications/{app_id}", headers=headers).status_code == 204
    assert client.get(f"/api/applications/{app_id}", headers=headers).status_code == 404
    assert client.get("/api/applications", headers=headers).json() == []


def test_timestamps_are_utc_after_reload(client, auth, db):
    headers = auth()
    app_id = client.post("/api/applications", json={"company": "A", "title": "B"}, headers=headers).json()["id"]
    db.expire_all()  # force a fresh read from the database
    body = client.get(f"/api/applications/{app_id}", headers=headers).json()
    for stamp in [body["created_at"], body["updated_at"], body["events"][0]["changed_at"]]:
        assert datetime.fromisoformat(stamp).utcoffset().total_seconds() == 0, stamp


def test_next_step_can_be_set_and_cleared(client, auth):
    headers = auth()
    created = client.post("/api/applications", json={"company": "Acme", "title": "Intern"}, headers=headers).json()
    assert (created["next_step"], created["next_step_on"]) == ("", None)

    url = f"/api/applications/{created['id']}"
    updated = client.patch(url, json={"next_step": "  OA due ", "next_step_on": "2027-01-08"}, headers=headers).json()
    assert (updated["next_step"], updated["next_step_on"]) == ("OA due", "2027-01-08")

    cleared = client.patch(url, json={"next_step": "", "next_step_on": None}, headers=headers).json()
    assert (cleared["next_step"], cleared["next_step_on"]) == ("", None)
    assert client.patch(url, json={"next_step": None}, headers=headers).status_code == 422
    assert client.patch(url, json={"next_step": "x" * 101}, headers=headers).status_code == 422


def test_create_with_next_step_and_domain(client, auth, make_job):
    headers = auth()
    job = make_job(domain="stripe.com")
    tracked = client.post(
        "/api/applications", json={"job_id": job.id, "next_step": "OA", "next_step_on": "2027-01-02"}, headers=headers
    ).json()
    assert (tracked["domain"], tracked["next_step"], tracked["next_step_on"]) == ("stripe.com", "OA", "2027-01-02")
    custom = client.post("/api/applications", json={"company": "Acme", "title": "Intern"}, headers=headers).json()
    assert custom["domain"] == ""
    assert {a["domain"] for a in client.get("/api/applications", headers=headers).json()} == {"stripe.com", ""}
