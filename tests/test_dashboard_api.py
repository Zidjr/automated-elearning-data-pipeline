"""FastAPI read-only DuckDB dashboard API tests."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parents[1]
DBT_DIR = REPO_ROOT / "local_solution" / "airflow_home" / "course-data-pipeline" / "dbt_project"
SAMPLE_DIR = REPO_ROOT / "data" / "sample"


@pytest.fixture(scope="module")
def built_sample_db(tmp_path_factory: pytest.TempPathFactory) -> Path:
    from src.warehouse.load_raw import load_raw_tables

    db_path = tmp_path_factory.mktemp("api_warehouse") / "api_test.duckdb"
    load_raw_tables(db_path=db_path, source="sample", sample_dir=SAMPLE_DIR)
    env = os.environ.copy()
    env["ELEARNING_DUCKDB_PATH"] = str(db_path)
    for subcmd in (["deps"], ["build"]):
        res = subprocess.run(
            ["uv", "run", "dbt", *subcmd, "--project-dir", str(DBT_DIR), "--profiles-dir", str(DBT_DIR)],
            cwd=REPO_ROOT,
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )
        assert res.returncode == 0, f"dbt {subcmd} failed: {res.stdout}\n{res.stderr}"
    return db_path


@pytest.fixture(scope="module")
def client(built_sample_db: Path) -> TestClient:
    from dashboard.api.main import create_app

    app = create_app(db_path=built_sample_db)
    return TestClient(app)


def test_health_and_filters_endpoints(client: TestClient) -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["currency"] == "EGP"
    assert body["total_offerings"] > 2000
    assert body["platforms_count"] == 3
    assert body["snapshot_rows"] == body["total_offerings"]

    f_resp = client.get("/api/filters")
    assert f_resp.status_code == 200
    filters = f_resp.json()
    assert set(filters["platforms"]) == {"Coursera", "Udacity", "Udemy"}
    assert len(filters["domains"]) >= 10
    assert "Beginner" in filters["levels"]
    assert "English" in filters["languages"]
    assert "Free" in filters["price_categories"]


def test_overview_reconciles_totals_unfiltered_and_filtered(client: TestClient) -> None:
    unfiltered = client.get("/api/overview").json()
    kpis = unfiltered["kpis"]
    assert kpis["currency"] == "EGP"
    assert sum(p["total_courses"] for p in unfiltered["platforms"]) == kpis["total_courses"]
    assert sum(d["total_courses"] for d in unfiltered["domains"]) == kpis["total_courses"]
    assert sum(o["total_courses"] for o in unfiltered["offering_types"]) == kpis["total_courses"]
    assert sum(b["count"] for b in unfiltered["rating_distribution"]) == kpis["total_courses"]

    filtered = client.get("/api/overview", params={"platform": "Coursera", "level": "Beginner"}).json()
    fk = filtered["kpis"]
    assert 0 < fk["total_courses"] < kpis["total_courses"]
    assert len(filtered["platforms"]) == 1
    assert filtered["platforms"][0]["platform"] == "Coursera"
    assert filtered["platforms"][0]["total_courses"] == fk["total_courses"]
    assert sum(d["total_courses"] for d in filtered["domains"]) == fk["total_courses"]


def test_overview_empty_filter_match_returns_clean_zeros(client: TestClient) -> None:
    resp = client.get("/api/overview", params={"platform": "NonExistentPlatform"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["kpis"]["total_courses"] == 0
    assert body["kpis"]["total_enrolled"] == 0
    assert body["platforms"] == []
    assert body["domains"] == []


def test_pricing_quality_endpoint_and_filtering(client: TestClient) -> None:
    resp = client.get("/api/pricing-quality")
    assert resp.status_code == 200
    body = resp.json()
    assert len(body["pricing_tiers"]) >= 4
    assert len(body["quality_by_platform"]) >= 6
    assert len(body["value_scatter"]) > 0

    filtered = client.get("/api/pricing-quality", params={"platform": "Udemy"}).json()
    assert all(row["platform"] == "Udemy" for row in filtered["quality_by_platform"])
    assert all(pt["platform"] == "Udemy" for pt in filtered["value_scatter"])


def test_instructors_search_sort_pagination_and_sql_injection_safety(client: TestClient) -> None:
    resp = client.get("/api/instructors", params={"page": 1, "page_size": 10, "sort_by": "total_students"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] > 0
    assert len(body["items"]) <= 10
    students = [item["total_students"] or 0 for item in body["items"]]
    assert students == sorted(students, reverse=True)
    assert len(body["domain_level_matrix"]) > 0

    # Invalid sort_by must be rejected cleanly with 422
    bad_sort = client.get("/api/instructors", params={"sort_by": "1; DROP TABLE main.fact_offerings;--"})
    assert bad_sort.status_code == 422

    # SQL injection payload in search stays parameterized and returns 200 with 0 items
    sqli = client.get("/api/instructors", params={"search": "' OR '1'='1'; DROP TABLE main.fact_offerings;--"})
    assert sqli.status_code == 200
    assert sqli.json()["total"] == 0
    assert client.get("/api/health").json()["total_offerings"] > 2000


def test_courses_faceted_search_and_warehouse_lineage(client: TestClient) -> None:
    resp = client.get(
        "/api/courses",
        params={"search": "python", "max_price": 1500, "min_rating": 4.0, "sort_by": "value_score", "page_size": 12},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] > 0
    assert len(body["items"]) <= 12
    for item in body["items"]:
        assert item["price_egp"] is None or item["price_egp"] <= 1500.0
        assert item["rating"] is None or item["rating"] >= 4.0

    lineage = client.get("/api/warehouse-lineage")
    assert lineage.status_code == 200
    ldata = lineage.json()
    table_names = {f"{t['schema']}.{t['table']}" for t in ldata["tables"]}
    assert "main.fact_offerings" in table_names
    assert "snapshots.offering_snapshot" in table_names
    assert "semantic.sem_platform_performance" in table_names
    assert ldata["scd2"]["current_offerings"] > 2000


def test_clean_mojibake_repairs_double_encoded_utf8() -> None:
    from dashboard.api.queries import clean_mojibake

    assert clean_mojibake("100 Days of Code\u00e2\x84\u00a2: Python") == "100 Days of Code™: Python"
    assert clean_mojibake("Kyle Pew \u00e2\x80\u00a2 2,000,000+ Students") == "Kyle Pew • 2,000,000+ Students"
    assert clean_mojibake("100 Days of Code\u00e2\u201e\u00a2") == "100 Days of Code™"
    assert clean_mojibake("Kyle Pew \u00e2\u20ac\u00a2 2,000,000+ Students") == "Kyle Pew • 2,000,000+ Students"
    assert clean_mojibake("Serkan karay\u00c4\u00b1lan") == "Serkan karayılan"
    assert clean_mojibake("Clean ASCII Title") == "Clean ASCII Title"


def test_free_courses_and_filtered_price_model_reconcile(client: TestClient, built_sample_db: Path) -> None:
    import duckdb

    overview = client.get("/api/overview").json()
    pricing = client.get("/api/pricing-quality").json()
    free_tier = next(t for t in pricing["pricing_tiers"] if t["price_category"] == "Free")
    # free_courses counts only price == 0 (never NULL or Unknown prices)
    with duckdb.connect(str(built_sample_db), read_only=True) as conn:
        exact_free = conn.execute("SELECT COUNT(*) FROM main.fact_offerings WHERE price = 0").fetchone()[0]
        sem_free = conn.execute(
            "SELECT SUM(free_courses) FROM semantic.sem_platform_performance"
        ).fetchone()[0]
    assert overview["kpis"]["free_courses"] == exact_free == free_tier["course_count"]
    assert int(sem_free) == exact_free

    # Filtered pricing_tiers reads the real price_model column rather than inferring from platform_name
    udemy_pricing = client.get("/api/pricing-quality", params={"platform": "Udemy"}).json()
    with duckdb.connect(str(built_sample_db), read_only=True) as conn:
        expected_free_one_time = conn.execute(
            """
            SELECT COUNT(*)
            FROM main.int_courses_standardized
            WHERE platform = 'Udemy' AND price_category = 'Free' AND price_model = 'One Time'
            """
        ).fetchone()[0]
    udemy_free_tier = next(
        t for t in udemy_pricing["pricing_tiers"] if t["price_category"] == "Free"
    )
    assert udemy_free_tier["one_time_count"] == expected_free_one_time


