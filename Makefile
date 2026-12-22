PY := backend/.venv/bin

.PHONY: install test lint format migrate ingest dev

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
