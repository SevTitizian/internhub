# InternHub

Search every open summer 2027 software engineering internship in the US, Canada and the UK in one place, and (soon) track your applications from saved to offer.

> **Status:** in progress. The ingestion pipeline and jobs API work; accounts, the application tracker and the React frontend are next. See [Roadmap](#roadmap).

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

## Stack

FastAPI · SQLAlchemy 2 · Alembic · PostgreSQL (SQLite for zero-setup local dev) · httpx · pytest · Ruff · Docker · GitHub Actions

## Run it locally

```bash
make install    # creates backend/.venv and installs dependencies
make migrate    # creates the database (SQLite by default; set DATABASE_URL for Postgres)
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
| GET | `/api/health` | Health check |

Example: `GET /api/jobs?q=backend&country=CA&country=US&page_size=10`

## Tests

```bash
make test   # 38 tests: parsers, pipeline (with mocked HTTP), API
make lint
```

CI runs lint, a migration up/down check, and the full test suite against a real Postgres service on every push and pull request.

## Roadmap

- [x] Ingestion pipeline with dedupe, upsert and closing
- [x] Jobs search API, tests, CI, Docker
- [ ] User accounts (JWT auth)
- [ ] Application tracker: Saved → Applied → OA → Interview → Offer / Rejected, with notes
- [ ] React + TypeScript frontend
- [ ] Scheduled ingestion and deployment
- [ ] Stats: applications per week, response rate by stage
