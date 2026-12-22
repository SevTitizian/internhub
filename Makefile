PY := backend/.venv/bin

.PHONY: install test lint format migrate ingest dev prod-local e2e

install:
	cd backend && python3 -m venv .venv && .venv/bin/pip install -e ".[dev]"

test:
	cd backend && .venv/bin/pytest -q

lint:
	cd backend && .venv/bin/ruff check . && .venv/bin/ruff format --check .

format:
	cd backend && .venv/bin/ruff check --fix . && .venv/bin/ruff format .

migrate:
	cd backend && .venv/bin/alembic upgrade head

ingest:
	cd backend && .venv/bin/python -m app.ingest

dev:
	cd backend && .venv/bin/uvicorn app.main:app --reload

# Build the frontend and serve it from the API, the way production does.
prod-local:
	cd frontend && npm run build
	cd backend && STATIC_DIR=../frontend/dist .venv/bin/uvicorn app.main:app --port 8000

# Browser tests against the production build, on a throwaway SQLite database.
e2e:
	cd frontend && npm run build
	cd e2e && npm ci && npx playwright install chromium && npx playwright test
