# InternHub

Search every open summer 2027 software engineering internship in the US, Canada and the UK in one place, and track your applications from saved to offer.

> **Status:** in progress. The ingestion pipeline, jobs API, accounts and application tracker API work; the React frontend is next. See [Roadmap](#roadmap).

## How it works

```
 Greenhouse ─┐
 Lever ──────┼─► ingestion worker ──► PostgreSQL ──► FastAPI REST API ──► React app (planned)
 Ashby ──────┤   fetch · filter ·
 SimplifyJobs┘   dedupe · upsert
```

- **Ingestion** (`backend/app/ingest/`) pulls the public job-board APIs of ~80 companies (listed in `companies.json`) in parallel, plus the community [SimplifyJobs](https://github.com/SimplifyJobs/Summer2027-Internships) list. Each run filters about 20,000 postings down to the summer 2027 SWE internships (about 1,700 right now), finds the country and pay range in free-text fields, removes postings that show up on more than one source, and upserts them. Postings that disappear are marked closed. If any source fails, closing is skipped, so one board's outage doesn't wipe its listings. A full run takes about 20 seconds.
- **Parsers are pure functions**, kept apart from the HTTP calls, so they are unit-tested against saved API payloads.
- **API** (`backend/app/api/`) gives paginated search across title, company and location, with filters for country, company, source and salary.
- **Accounts**: passwords are hashed with Argon2id, and login returns a signed JWT (OAuth2 password flow, so the "Authorize" button in `/docs` works). Unknown emails take as long to reject as wrong passwords, so login timing doesn't reveal who has an account.
- **Application tracker**: users track ingested postings or jobs found elsewhere. Every status change is stored as an event, which is what the stats page will measure response rates from. One user's applications are invisible to another: they return 404, not 403.

## Stack

FastAPI · SQLAlchemy 2 · Alembic · JWT (PyJWT) · Argon2 · PostgreSQL (SQLite for zero-setup local dev) · httpx · pytest · Ruff · Docker · GitHub Actions

## Run it locally

```bash
make install    # creates backend/.venv and installs dependencies
make migrate    # creates the database (SQLite by default; set DATABASE_URL for Postgres)
                # set SECRET_KEY in backend/.env, or login tokens reset when the server restarts
make ingest     # fetches postings
make dev        # API at http://localhost:8000, interactive docs at /docs
```

Or with Docker and Postgres:

```bash
docker compose up --build
docker compose exec api python -m app.ingest
```

## API

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/jobs` | Search and filter. Query params: `q`, `country` (repeatable), `company`, `source`, `has_salary`, `include_closed`, `sort` (`newest`, `oldest`, `company`), `page`, `page_size` |
| GET | `/api/jobs/{id}` | One posting |
| POST | `/api/auth/register` | Create an account (`email`, `password`); returns a token |
| POST | `/api/auth/login` | Form fields `username` (email) and `password`; returns a token |
| GET | `/api/auth/me` | The signed-in user |
| GET | `/api/applications` | Your applications, newest activity first; optional `status` filter |
| POST | `/api/applications` | Track a job: `job_id`, or `company` + `title` (+ `url`) for one found elsewhere |
| GET / PATCH / DELETE | `/api/applications/{id}` | Read, update (status, notes, applied date…) or remove one |
| GET | `/api/health` | Health check |

Tracker statuses: `saved`, `applied`, `oa`, `interview`, `offer`, `rejected`, `withdrawn`. The `/api/applications` routes need an `Authorization: Bearer <token>` header.

Example: `GET /api/jobs?q=backend&country=CA&country=US&page_size=10`

## Tests

```bash
make test   # 56 tests: parsers, pipeline (with mocked HTTP), jobs API, auth, tracker
make lint
```

CI runs lint, a migration up/down check, and the full test suite against a real Postgres service on every push and pull request.

## Roadmap

- [x] Ingestion pipeline with dedupe, upsert and closing
- [x] Jobs search API, tests, CI, Docker
- [x] User accounts (Argon2 + JWT)
- [x] Application tracker API: Saved → Applied → OA → Interview → Offer / Rejected, with notes and status history
- [ ] React + TypeScript frontend
- [ ] Scheduled ingestion and deployment
- [ ] Stats: applications per week, response rate by stage
