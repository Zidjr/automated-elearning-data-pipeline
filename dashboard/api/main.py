"""FastAPI app serving the E-Learning Warehouse Analytics API and built React SPA."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from dashboard.api import queries

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DB_PATH = REPO_ROOT / "data" / "warehouse" / "elearning.duckdb"
DEFAULT_STATIC_DIR = REPO_ROOT / "dashboard" / "web" / "dist"


def _resolve_db_path(explicit: Path | None) -> Path:
    if explicit is not None:
        return Path(explicit)
    env_val = os.environ.get("ELEARNING_DUCKDB_PATH", "").strip()
    if env_val:
        p = Path(env_val)
        return p if p.is_absolute() else (REPO_ROOT / p).resolve()
    return DEFAULT_DB_PATH


def create_app(
    db_path: Path | None = None,
    static_dir: Path | None = None,
) -> FastAPI:
    resolved_db = _resolve_db_path(db_path)
    resolved_static = Path(static_dir) if static_dir is not None else DEFAULT_STATIC_DIR

    app = FastAPI(
        title="Automated E-Learning Course Intelligence API",
        version="2.0.0",
        description="Read-only DuckDB API powering the DEPI E-Learning Star Schema & Semantic Marts dashboard.",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://127.0.0.1:5173",
            "http://localhost:5173",
            "http://127.0.0.1:8050",
            "http://localhost:8050",
        ],
        allow_credentials=False,
        allow_methods=["GET"],
        allow_headers=["*"],
    )

    def _require_db() -> Path:
        if not resolved_db.is_file():
            raise HTTPException(
                status_code=503,
                detail=(
                    f"DuckDB warehouse not found at '{resolved_db}'. "
                    "Run `make load-sample && make dbt-build` (or `make load-full CSV_DIR=...`) first."
                ),
            )
        return resolved_db

    @app.get("/api/health")
    def api_health() -> dict[str, Any]:
        return queries.get_health(_require_db())

    @app.get("/api/filters")
    def api_filters() -> dict[str, list[str]]:
        return queries.get_filters(_require_db())

    @app.get("/api/overview")
    def api_overview(
        platform: str | None = Query(default=None),
        domain: str | None = Query(default=None),
        level: str | None = Query(default=None),
        language: str | None = Query(default=None),
        price_category: str | None = Query(default=None),
    ) -> dict[str, Any]:
        return queries.get_overview(
            _require_db(),
            platform=platform,
            domain=domain,
            level=level,
            language=language,
            price_category=price_category,
        )

    @app.get("/api/pricing-quality")
    def api_pricing_quality(
        platform: str | None = Query(default=None),
        domain: str | None = Query(default=None),
        level: str | None = Query(default=None),
    ) -> dict[str, Any]:
        return queries.get_pricing_quality(
            _require_db(),
            platform=platform,
            domain=domain,
            level=level,
        )

    @app.get("/api/instructors")
    def api_instructors(
        search: str | None = Query(default=None, max_length=120),
        platform: str | None = Query(default=None),
        min_courses: int = Query(default=2, ge=2, le=500),
        sort_by: Literal[
            "composite_score",
            "total_students",
            "avg_rating",
            "course_count",
            "avg_value_score",
        ] = Query(default="composite_score"),
        page: int = Query(default=1, ge=1, le=5000),
        page_size: int = Query(default=20, ge=5, le=100),
    ) -> dict[str, Any]:
        return queries.get_instructors(
            _require_db(),
            search=search,
            platform=platform,
            min_courses=min_courses,
            sort_by=sort_by,
            page=page,
            page_size=page_size,
        )

    @app.get("/api/courses")
    def api_courses(
        search: str | None = Query(default=None, max_length=120),
        platform: str | None = Query(default=None),
        domain: str | None = Query(default=None),
        level: str | None = Query(default=None),
        language: str | None = Query(default=None),
        max_price: float | None = Query(default=None, ge=0),
        min_rating: float | None = Query(default=None, ge=0, le=5),
        max_hours: float | None = Query(default=None, ge=0),
        sort_by: Literal[
            "value_score",
            "weighted_rating",
            "enrolled_students",
            "rating",
            "price_asc",
            "price_desc",
        ] = Query(default="value_score"),
        page: int = Query(default=1, ge=1, le=10000),
        page_size: int = Query(default=25, ge=5, le=100),
    ) -> dict[str, Any]:
        return queries.get_courses(
            _require_db(),
            search=search,
            platform=platform,
            domain=domain,
            level=level,
            language=language,
            max_price=max_price,
            min_rating=min_rating,
            max_hours=max_hours,
            sort_by=sort_by,
            page=page,
            page_size=page_size,
        )

    @app.get("/api/warehouse-lineage")
    def api_warehouse_lineage() -> dict[str, Any]:
        return queries.get_warehouse_lineage(_require_db())

    # Serve built Vite frontend cleanly if available
    index_html = resolved_static / "index.html"
    assets_dir = resolved_static / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    if index_html.is_file():
        @app.get("/", include_in_schema=False)
        def serve_root() -> FileResponse:
            return FileResponse(index_html)

        @app.get("/{full_path:path}", include_in_schema=False)
        def serve_spa(full_path: str) -> FileResponse:
            if full_path.startswith("api/"):
                raise HTTPException(status_code=404, detail="API route not found")
            candidate = (resolved_static / full_path).resolve()
            if candidate.is_file() and resolved_static.resolve() in candidate.parents:
                return FileResponse(candidate)
            return FileResponse(index_html)

    return app


app = create_app()
