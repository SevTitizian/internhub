# InternHub

Search every open summer 2027 software engineering internship in the US, Canada and the UK in one place, and track your applications from saved to offer.

> **Status:** in progress. Search, accounts and the application board work end to end; deployment and stats are next. See [Roadmap](#roadmap).

![Jobs search, filtered to Canada](docs/jobs.png)

![Application board](docs/board.png)

## How it works

```
 Greenhouse ─┐
 Lever ──────┼─► ingestion worker ──► PostgreSQL ──► FastAPI REST API ──► React app
 Ashby ──────┤   fetch · filter ·
 SimplifyJobs┘   dedupe · upsert
```

- **Ingestion** (`backend/app/ingest/`) pulls the public job-board APIs of ~80 companies (listed in `companies.json`) in parallel, plus the community [SimplifyJobs](https://github.com/SimplifyJobs/Summer2027-Internships) list. Each run filters about 20,000 postings down to the summer 2027 SWE internships (about 1,700 right now), finds the country and pay range in free-text fields, removes postings that show up on more than one source, and upserts them. Postings that disappear are marked closed. If any source fails, closing is skipped, so one board's outage doesn't wipe its listings. A full run takes about 20 seconds.
- **Parsers are pure functions**, kept apart from the HTTP calls, so they are unit-tested against saved API payloads.
- **API** (`backend/app/api/`) gives paginated search across title, company and location, with filters for country, company, source and salary.
- **Accounts**: passwords are hashed with Argon2id, and login returns a signed JWT (OAuth2 password flow, so the "Authorize" button in `/docs` works). Unknown emails take as long to reject as wrong passwords, so login timing doesn't reveal who has an account.
- **Frontend** (`frontend/`): React and TypeScript. The jobs search keeps its filters in the URL, so a search can be bookmarked or shared. On the drag-and-drop board, moves show at once and roll back if the server refuses them. Every action also works from the keyboard, through the card's detail panel.
- **Application tracker**: users track ingested postings or jobs found elsewhere. Every status change is stored as an event, which is what the stats page will measure response rates from. One user's applications are invisible to another: they return 404, not 403.

## Stack

**Backend:** FastAPI · SQLAlchemy 2 · Alembic · JWT (PyJWT) · Argon2 · PostgreSQL (SQLite for zero-setup local dev) · httpx · pytest · Ruff

**Frontend:** React 19 · TypeScript · Vite · Tailwind CSS · TanStack Query · React Router · dnd-kit · Vitest · Testing Library

**Infra:** Docker · GitHub Actions

## Run it locally

```bash
make install    # creates backend/.venv and installs dependencies
make migrate    # creates the database (SQLite by default; set DATABASE_URL for Postgres)
                # set SECRET_KEY in backend/.env, or login tokens reset when the server restarts
make ingest     # fetches postings
make dev        # API at http://localhost:8000, interactive docs at /docs

cd frontend && npm install && npm run dev   # app at http://localhost:5173 (forwards /api to the API)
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
make test                  # backend: 56 tests: parsers, pipeline (with mocked HTTP), jobs API, auth, tracker
make lint
cd frontend && npm test    # frontend: 22 tests: API client, search, login, board
```

On every push and pull request, CI runs the backend lint, a migration up/down check and the test suite against a real Postgres service. It also runs the frontend lint, typecheck, tests and production build.

## Roadmap

- [x] Ingestion pipeline with dedupe, upsert and closing
- [x] Jobs search API, tests, CI, Docker
- [x] User accounts (Argon2 + JWT)
- [x] Application tracker API: Saved → Applied → OA → Interview → Offer / Rejected, with notes and status history
- [x] React + TypeScript frontend: search, login, drag-and-drop board
- [ ] Scheduled ingestion and deployment
- [ ] Stats: applications per week, response rate by stage
