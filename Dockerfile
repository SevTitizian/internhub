# One image: build the React app, then serve it and the API from FastAPI on the same origin.

FROM node:lts-slim AS frontend
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    ENVIRONMENT=production STATIC_DIR=/app/static

COPY backend/pyproject.toml ./
COPY backend/app ./app
RUN pip install --no-cache-dir . && useradd --system --no-create-home app
COPY backend/alembic.ini ./
COPY backend/alembic ./alembic
COPY --from=frontend /web/dist ./static

USER app
EXPOSE 8000
# Migrations run on each deploy before the server starts. --proxy-headers takes the client IP from the
# hosting platform's proxy, which the login rate limit needs; the app is only reachable through that proxy.
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
