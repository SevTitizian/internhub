# InternHub

[![CI](https://github.com/SevTitizian/internhub/actions/workflows/ci.yml/badge.svg)](https://github.com/SevTitizian/internhub/actions/workflows/ci.yml)
[![Keep alive](https://github.com/SevTitizian/internhub/actions/workflows/keepalive.yml/badge.svg)](https://github.com/SevTitizian/internhub/actions/workflows/keepalive.yml)
[![Ingest postings](https://github.com/SevTitizian/internhub/actions/workflows/ingest.yml/badge.svg)](https://github.com/SevTitizian/internhub/actions/workflows/ingest.yml)

**Live: [internhub-dzer.onrender.com](https://internhub-dzer.onrender.com)**

Search every open summer 2027 software engineering internship in the US, Canada and the UK in one place, and track your applications from saved to offer.

> **Status:** live. Search, accounts, the application board and the stats page all work end to end. See [Roadmap](#roadmap).

![Jobs search, filtered to Canada](docs/jobs.png)

![Application board](docs/board.png)

![Stats page](docs/stats.png)

## How it works

```
 Greenhouse ─┐
 Lever ──────┼─► ingestion worker ──► PostgreSQL ──► FastAPI REST API ──► React app
 Ashby ──────┤   fetch · filter ·
 SimplifyJobs┘   dedupe · upsert
```

- **Ingestion** (`backend/app/ingest/`) pulls the public job-board APIs of ~80 companies (94 boards, listed in `companies.json`) in parallel, plus the community [SimplifyJobs](https://github.com/SimplifyJobs/Summer2027-Internships) list. Each run filters about 20,000 postings down to the summer 2027 SWE internships (about 1,400 right now; titles like IT support, hardware or flight test are dropped), finds the country and pay range in free-text fields, removes postings that show up on more than one source, and upserts them. Postings that disappear are marked closed. If any source fails, closing is skipped, so one board's outage doesn't wipe its listings. A full run takes about 20 seconds.
- **Parsers are pure functions**, kept apart from the HTTP calls, so they are unit-tested against saved API payloads.
- **Search** (`backend/app/api/jobs.py`) uses Postgres full-text search: a generated `tsvector` column (title and company weighted above location) with a GIN index. Every word must match as a prefix, so `backe toronto` finds results while you're still typing, and results are ranked by `ts_rank_cd`. Only letters and digits reach the query, so user input can't inject tsquery operators. Filters cover country, company, source and salary. Local SQLite falls back to a substring match.
  - Measured with `EXPLAIN ANALYZE` on Neon (median of 9 runs), compared with the previous per-word `ILIKE` scan. On today's ~1,700 rows, multi-word queries run 6–9× faster (0.9 ms → 0.1 ms). On 200,000 rows they run about 11× faster (~110 ms → ~10 ms). A broad one-word query such as `software`, which matches a quarter of the table, gains only 1.4×, because Postgres rightly picks a full scan over the index.
- **Accounts**: passwords are hashed with Argon2id. The session is a signed JWT in an `httpOnly`, `SameSite=Lax` cookie (`Secure` in production), so page scripts can't read it. Cookie-authenticated writes also need an `X-Requested-With` header, which a cross-site form can't send. API clients can still use a Bearer token (the OAuth2 "Authorize" button in `/docs` works). Unknown emails take as long to reject as wrong passwords, so login timing doesn't reveal who has an account.
- **Password reset**: an emailed one-time link valid for 30 minutes. Only a SHA-256 hash of the token is stored. The response is the same whether or not the email has an account, and requests are rate-limited. Resetting the password signs out every other session, through a session version stored in each token. Reset only switches on when an email provider is configured. Otherwise the app hides it rather than promise an email that never arrives (the live site runs without one).
- **Account deletion** needs the password and removes the user's applications and history with them.
- **Frontend** (`frontend/`): React and TypeScript.
  - **Jobs search:** filters live in the URL, so a search can be bookmarked or shared. Filter by country, salary, the past week, one company (click its name), or hide jobs you already track. Postings under 3 days old get a New badge. `/` jumps to the search box. On phones each row becomes a card.
  - **Board:** drag and drop, where moves show at once and roll back if the server refuses them. Every action also works from the keyboard, through the card's detail panel.
  - **Next steps and follow-ups:** each application can carry a next step with a date ("OA due", "Final round"). Cards turn amber when it's within 3 days and red when overdue, and a Coming up strip lists the next two weeks. Cards in Applied show how long you've waited, and after 3 weeks they say there's been no reply.
  - **Board tools:** filter the board, or export it to CSV for a spreadsheet. Cells that would run as spreadsheet formulas are defused.
- **Stats**: applications per week, response rate, the median wait for a first reply, and how far applications get (applied → OA or interview → interviewed → offer). They are computed from the status history, so an application that was later rejected still counts as having had its interview. Every chart has a table view, keyboard-reachable tooltips and screen-reader labels.
- **Application tracker**: users track ingested postings or jobs found elsewhere. Every status change is stored as an event, which is what the stats page measures response rates from. One user's applications are invisible to another: they return 404, not 403.

## Stack

**Backend:** FastAPI · SQLAlchemy 2 · Alembic · JWT (PyJWT) · Argon2 · PostgreSQL (SQLite for zero-setup local dev) · httpx · pytest · Ruff

**Frontend:** React 19 · TypeScript · Vite · Tailwind CSS · TanStack Query · React Router · dnd-kit · Vitest · Testing Library

**Infra:** Docker · GitHub Actions · Render · Neon · Resend (email) · Playwright

## Run it locally

```bash
make install    # creates backend/.venv and installs dependencies
make migrate    # creates the database (SQLite by default; set DATABASE_URL for Postgres)
                # set SECRET_KEY in backend/.env, or sessions reset when the server restarts
make ingest     # fetches postings
make dev        # API at http://localhost:8000, interactive docs at /docs

cd frontend && npm install && npm run dev   # app at http://localhost:5173 (forwards /api to the API)
```

Or run the production image against Postgres:

```bash
docker compose up --build                     # http://localhost:8000
docker compose exec app python -m app.ingest
```

## API

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/jobs` | Search and filter. Query params: `q`, `country` (repeatable), `company`, `source`, `has_salary`, `include_closed`, `sort` (`relevance`, the default with `q`; `newest`; `oldest`; `company`), `posted_within_days`, `hide_tracked` (with a session), `page`, `page_size`. Also returns `total` and `updated_at` (the last ingest) |
| GET | `/api/jobs/{id}` | One posting |
| POST | `/api/auth/register` | Create an account (`email`, `password`); sets the session cookie and returns a token |
| POST | `/api/auth/login` | Form fields `username` (email) and `password`; sets the session cookie and returns a token |
| POST | `/api/auth/logout` | Clear the session cookie |
| GET / DELETE | `/api/auth/me` | The signed-in user; `DELETE` with `{"password"}` deletes the account |
| GET | `/api/auth/options` | Which account features this deployment supports (`password_reset` needs an email provider) |
| POST | `/api/auth/forgot-password` | Email a reset link (`email`); always answers 202, or 503 when reset is off |
| POST | `/api/auth/reset-password` | `token` + new `password`; signs out other sessions |
| GET | `/api/applications` | Your applications, newest activity first; optional `status` filter |
| POST | `/api/applications` | Track a job: `job_id`, or `company` + `title` (+ `url`) for one found elsewhere; optional `notes`, `next_step`, `next_step_on` |
| GET / PATCH / DELETE | `/api/applications/{id}` | Read, update (status, notes, applied date…) or remove one |
| GET | `/api/stats` | Your stats: totals, response rate, median days to a reply, weekly counts, funnel |
| GET | `/api/health` | Health check |

Tracker statuses: `saved`, `applied`, `oa`, `interview`, `offer`, `rejected`, `withdrawn`. The `/api/applications` and `/api/stats` routes need the session cookie (plus `X-Requested-With` on writes) or an `Authorization: Bearer <token>` header.

Example: `GET /api/jobs?q=backend&country=CA&country=US&page_size=10`

## Tests

```bash
make test                  # backend: 130 tests: parsers, pipeline (mocked HTTP), search, auth, sessions, password reset, tracker, stats, production config
make lint
cd frontend && npm test    # frontend: 62 tests: API client, search and filters, login, password reset, account, board, next steps, CSV, stats
make e2e                   # 5 Playwright tests in a real browser (see below)
```

The end-to-end tests (`e2e/`) run the production build served by FastAPI on a fresh, seeded database. They search and filter jobs, sign up, track a job, drag it across the board, check it survived a reload and shows in stats, log out and back in, delete the account, and check the layout on a phone screen. They also check that the session cookie is `httpOnly`.

On every push and pull request, CI runs:
- backend: lint, a migration up/down check, and the test suite against a real Postgres service (3 full-text tests only run there)
- frontend: lint, typecheck, tests and the production build
- the end-to-end tests on Postgres. A failing run uploads the Playwright report with traces.

## Deployment

The app ships as one Docker image ([`Dockerfile`](Dockerfile)). It builds the React app, then FastAPI serves it alongside the API on the same origin, so there's no CORS setup. That also keeps the content security policy tight: only the app's own scripts, styles and API calls are allowed.

- **Web:** a Render free web service, from [`render.yaml`](render.yaml). Database migrations run on every deploy before the server starts.
- **Database:** Neon serverless Postgres. Connections are checked before use, because Neon closes them when it scales to zero.
- **Ingestion:** a scheduled GitHub Actions workflow ([`ingest.yml`](.github/workflows/ingest.yml)) runs every 6 hours and writes straight to the database. A run fails if it keeps no postings, so a broken source shows up as a failed run.
- **Production settings:** the server won't start without a `SECRET_KEY` of at least 32 characters. Login, sign-up and password reset are rate-limited per IP and per account, and responses include HSTS and other security headers.
- **Email (optional):** to turn on password reset, set `RESEND_API_KEY`, `EMAIL_FROM` (an address on a domain verified with [Resend](https://resend.com)) and `PUBLIC_URL` (the site's URL, used in the link). Without a key, development prints reset links to the server log, and production turns reset off.
- **Keep-alive:** Render's free plan sleeps after 15 idle minutes, and the next visitor then waits about a minute. A scheduled workflow ([`keepalive.yml`](.github/workflows/keepalive.yml)) pings `/api/health` every 10 minutes. One always-on service fits in the free 750 hours a month.

Rate limits are kept in memory, which is right for the single instance this runs on. Running several instances would need a shared store such as Redis.

## Roadmap

- [x] Ingestion pipeline with dedupe, upsert and closing
- [x] Jobs search API, tests, CI, Docker
- [x] User accounts (Argon2 + JWT)
- [x] Application tracker API: Saved → Applied → OA → Interview → Offer / Rejected, with notes and status history
- [x] React + TypeScript frontend: search, login, drag-and-drop board
- [x] Production setup: single image, scheduled ingestion, rate limiting, security headers
- [x] Live deployment (Render + Neon)
- [x] Stats: applications per week, response rate, time to reply, stage funnel
- [x] Postgres full-text search with relevance ranking
- [x] httpOnly cookie sessions, password reset by email, account deletion
- [x] Playwright end-to-end tests in CI
- [x] Next steps with due dates, follow-up hints, board filter and CSV export
- [x] Phone layout for the jobs list; past-week, company and hide-tracked filters
