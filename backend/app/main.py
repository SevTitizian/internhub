from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from app.api import applications, auth, jobs, stats
from app.config import settings

# The app loads only its own scripts and styles; logos come from Google's favicon service.
APP_CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; "
    "img-src 'self' data: https://www.google.com https://*.gstatic.com; "
    "frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
)


def add_frontend(app: FastAPI, static_dir: Path) -> None:
    """Serve the built React app: real files when they exist, else index.html so client-side routes
    like /board work on reload. Unknown /api paths still get a JSON 404."""
    root = static_dir.resolve()
    index = root / "index.html"

    @app.api_route("/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    def frontend(path: str) -> FileResponse:
        if path == "api" or path.startswith("api/"):
            raise HTTPException(404, "Not Found")
        file = (root / path).resolve()
        if path and file.is_file() and file.is_relative_to(root):
            # Vite puts a content hash in asset names, so they can be cached for good.
            cache = "public, max-age=31536000, immutable" if path.startswith("assets/") else "public, max-age=3600"
            return FileResponse(file, headers={"Cache-Control": cache})
        return FileResponse(index, headers={"Cache-Control": "no-cache", "Content-Security-Policy": APP_CSP})


def create_app(static_dir: str | None = settings.static_dir) -> FastAPI:
    app = FastAPI(title="InternHub API", version="0.1.0")
    if settings.cors_origins and settings.environment == "development":
        app.add_middleware(
            CORSMiddleware, allow_origins=settings.cors_origins, allow_methods=["*"], allow_headers=["*"]
        )

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("X-Frame-Options", "DENY")
        if settings.environment == "production":
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        return response

    app.include_router(jobs.router)
    app.include_router(auth.router)
    app.include_router(applications.router)
    app.include_router(stats.router)

    @app.get("/api/health", tags=["meta"])
    def health() -> dict[str, str]:
        return {"status": "ok"}

    if static_dir:
        add_frontend(app, Path(static_dir))
    return app


app = create_app()
