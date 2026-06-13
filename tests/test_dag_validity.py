"""Airflow 2.9 Dockerfile, Docker Compose hardening, and DAG validity tests."""

from __future__ import annotations

import ast
from pathlib import Path

import yaml

REPO_ROOT = Path(__file__).resolve().parents[1]
AIRFLOW_DIR = REPO_ROOT / "local_solution" / "airflow_home"
DAGS_DIR = AIRFLOW_DIR / "dags"


def test_airflow_dockerfile_bakes_dbt_and_duckdb_at_build_time() -> None:
    dockerfile = AIRFLOW_DIR / "Dockerfile"
    assert dockerfile.is_file(), "Missing local_solution/airflow_home/Dockerfile"
    text = dockerfile.read_text(encoding="utf-8")
    assert "FROM apache/airflow:2.9.3" in text
    assert "dbt-duckdb" in text
    assert "dbt-core" in text
    assert "pyarrow" in text


def test_docker_compose_hardened_and_secure() -> None:
    compose_path = AIRFLOW_DIR / "docker-compose.yml"
    assert compose_path.is_file(), "Missing local_solution/airflow_home/docker-compose.yml"
    raw_text = compose_path.read_text(encoding="utf-8")
    cfg = yaml.safe_load(raw_text)

    assert "pip install" not in raw_text, "Dependencies must be baked into Dockerfile, not pip-installed at startup"
    assert "airflow db init" not in raw_text, "Use airflow db migrate instead of deprecated airflow db init"
    assert "airflow db migrate" in raw_text
    assert "wKWrZIvJ5L" not in raw_text, "Hardcoded Fernet key must never appear in docker-compose.yml"

    services = cfg["services"]
    assert services["postgres"]["image"].startswith("postgres:16")

    for svc_name, svc in services.items():
        for mapping in svc.get("ports", []):
            port_str = str(mapping)
            assert port_str.startswith("127.0.0.1:"), (
                f"Service {svc_name} port mapping '{port_str}' must bind strictly to 127.0.0.1"
            )

    init_cmd = " ".join(str(x) for x in services["airflow-init"].get("command", []))
    assert "--username \"${AIRFLOW_ADMIN_USER:-airflow}\"" in init_cmd or "AIRFLOW_ADMIN_USER" in init_cmd


def _extract_rshift_chains(tree: ast.AST) -> list[list[str]]:
    chains: list[list[str]] = []

    def _flatten(node: ast.AST) -> list[str]:
        if isinstance(node, ast.BinOp) and isinstance(node.op, ast.RShift):
            return _flatten(node.left) + _flatten(node.right)
        if isinstance(node, ast.Name):
            return [node.id]
        return []

    for node in ast.walk(tree):
        if isinstance(node, ast.Expr) and isinstance(node.value, ast.BinOp) and isinstance(node.value.op, ast.RShift):
            chain = _flatten(node.value)
            if chain:
                chains.append(chain)
    return chains


def test_course_data_pipeline_dag_fixes_fresh_db_snapshot_order() -> None:
    dag_path = DAGS_DIR / "course_data_pipeline.py"
    source = dag_path.read_text(encoding="utf-8")
    tree = ast.parse(source, filename=str(dag_path))

    chains = _extract_rshift_chains(tree)
    expected = [
        "dbt_deps",
        "load_raw_tables",
        "dbt_run_staging_intermediate",
        "dbt_snapshot",
        "dbt_run_marts_semantic",
        "dbt_test",
    ]
    assert expected in chains, f"Expected fresh-DB-safe task chain {expected}, found {chains}"


def test_scrape_and_transform_dag_has_clean_syntax_and_no_runtime_pip() -> None:
    dag_path = DAGS_DIR / "scrape_and_transform.py"
    source = dag_path.read_text(encoding="utf-8")
    ast.parse(source, filename=str(dag_path))

    assert "pip install" not in source, "Airflow tasks must not run pip install at task runtime"
    assert "dbt_seed >> dbt_snapshot" not in source, "Snapshot must run after staging+intermediate models"
    assert "UDEMY_COOKIE" in source, "Cookie validation must read from env var or mounted file, never hardcoded"


def test_align_and_copy_csv_matches_staging_schemas(tmp_path: Path) -> None:
    import pandas as pd

    from src.warehouse.align_scrapers import (
        align_coursera_df,
        align_udacity_df,
        align_udemy_df,
    )

    coursera_raw = pd.DataFrame(
        [
            {
                "course_id": "c-1",
                "Course_Title": "Data Engineering",
                "Course_URL": "https://www.coursera.org/learn/de",
                "Platform": "Coursera",
                "Language": "English",
                "Description": "Intro",
                "Skills": "SQL, Python",
                "Level": "Beginner",
                "Price": "1000",
                "No. of Reviews / Ratings": "1200 (avg 4.7)",
                "No. of Students enrolled": "50000",
                "Programming Instructor": "Jane Doe",
                "Last_Update": "06/01/2026",
                "Type_of_Course": "single course",
                "Duration": "12 hours",
            }
        ]
    )
    c_out = align_coursera_df(coursera_raw)
    required_coursera = {
        "course_id",
        "Course_Title",
        "Course_URL",
        "Platform",
        "Language",
        "Description",
        "Skill",
        "Domain_Name",
        "Level",
        "Price",
        "Price_Model",
        "Rating",
        "No. of Reviews",
        "No. of Students enrolled",
        "Instructor",
        "Last_Update",
        "Type_of_Course",
        "Duration",
    }
    assert required_coursera.issubset(set(c_out.columns))
    assert c_out.loc[0, "No. of Reviews"] == 1200
    assert c_out.loc[0, "Rating"] == 4.7
    assert c_out.loc[0, "Instructor"] == "Jane Doe"

    udacity_raw = pd.DataFrame(
        [
            {
                "course_id": "nd002",
                "Course_Title": "Data Analyst",
                "Course_URL": "https://www.udacity.com/course/nd002",
                "Platform": "Udacity",
                "Language": "en-us",
                "Description": "Nano",
                "Skill": "SQL",
                "Level": "Intermediate",
                "Price": "Subscription",
                "Programming Instructor": "Josh",
                "Last Update": "2026-01-01",
                "Type of Course": "Nanodegree",
                "Duration": "40 hours",
                "No. of Reviews / Ratings": "1295 (avg 4.8)",
                "No. of Students enrolled": "26584",
            }
        ]
    )
    u_out = align_udacity_df(udacity_raw)
    assert u_out.loc[0, "Review_Count"] == 1295
    assert u_out.loc[0, "Avg_Rating"] == 4.8

    udemy_raw = pd.DataFrame(
        [
            {
                "course_id": "12345",
                "Course_Title": "SQL Mastery",
                "Course_URL": "https://www.udemy.com/course/sql",
                "Platform": "Udemy",
                "Language": "en-US",
                "Description": "SQL",
                "Skills": "SQL",
                "Level": "All Levels",
                "Price": "350",
                "No_of_Reviews": "100",
                "No_of_Students_enrolled": "5000",
                "Programming_Instructor": "Instructor A",
                "Last_Update": "05/01/2026",
                "Type_of_Course": "Course",
                "Duration": "10 hours",
            }
        ]
    )
    ud_out = align_udemy_df(udemy_raw)
    assert "No_of_Students" in ud_out.columns
    assert "Domain_Name" in ud_out.columns


def test_udemy_scraper_config_checks_env_var_first() -> None:
    cfg_path = REPO_ROOT / "scrapers" / "udemy_scraper" / "config.py"
    text = cfg_path.read_text(encoding="utf-8")
    assert 'os.environ.get("UDEMY_COOKIE"' in text or "os.getenv(\"UDEMY_COOKIE\"" in text

