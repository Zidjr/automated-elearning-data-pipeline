"""Scrape & Transform Pipeline DAG (Experimental / Opt-In).

Optional full-refresh DAG that runs the Coursera, Udacity, and Udemy scrapers,
aligns the scraped CSV outputs to the dbt staging schemas via
``src.warehouse.align_scrapers``, loads them into DuckDB, and runs the
dbt warehouse build.

Prerequisites for live scraping (not baked into the default warehouse image):
- Set ``UDEMY_COOKIE`` via environment variable (never commit cookies).
- Install scraper extras (``curl_cffi``, ``cloudscraper``, ``beautifulsoup4``)
  and mount writable scraper output directories.
"""

from __future__ import annotations

import logging
import os
import shlex
from datetime import datetime, timedelta
from pathlib import Path

import pandas as pd
from airflow import DAG
from airflow.operators.bash import BashOperator
from airflow.operators.python import PythonOperator

from src.warehouse.align_scrapers import (
    align_coursera_df,
    align_udacity_df,
    align_udemy_df,
)

logger = logging.getLogger(__name__)

AIRFLOW_HOME = os.environ.get("AIRFLOW_HOME", "/opt/airflow")
SCRAPERS_ROOT = os.environ.get("SCRAPERS_ROOT", os.path.join(AIRFLOW_HOME, "scrapers"))
UDEMY_SCRAPER_DIR = os.path.join(SCRAPERS_ROOT, "udemy_scraper")
UDACITY_SCRAPER_DIR = os.path.join(SCRAPERS_ROOT, "udacity_scraper")
COURSERA_SCRAPER_DIR = os.path.join(SCRAPERS_ROOT, "coursera_scraper")

UDEMY_OUTPUT_CSV = os.path.join(UDEMY_SCRAPER_DIR, "data", "udemy_courses.csv")
UDACITY_OUTPUT_CSV = os.path.join(UDACITY_SCRAPER_DIR, "udacity_courses_complete.csv")
COURSERA_OUTPUT_CSV = os.path.join(COURSERA_SCRAPER_DIR, "output", "coursera_courses.csv")

DBT_PROJECT_DIR = os.environ.get(
    "DBT_PROJECT_DIR",
    os.path.join(AIRFLOW_HOME, "course-data-pipeline", "dbt_project"),
)
DBT_PROFILES_DIR = os.environ.get("DBT_PROFILES_DIR", DBT_PROJECT_DIR)
DBT_EXECUTABLE = os.environ.get("DBT_EXECUTABLE", "dbt")
RAW_EXPORT_DIR = os.environ.get(
    "ELEARNING_RAW_CSV_DIR",
    os.path.join(AIRFLOW_HOME, "data", "raw"),
)
DUCKDB_PATH = os.environ.get(
    "ELEARNING_DUCKDB_PATH",
    os.path.join(AIRFLOW_HOME, "data", "warehouse", "airflow_elearning.duckdb"),
)


def dbt_command(subcommand: str) -> str:
    """Build a safe dbt CLI command string."""
    return (
        f"cd {shlex.quote(DBT_PROJECT_DIR)} && "
        f"ELEARNING_DUCKDB_PATH={shlex.quote(DUCKDB_PATH)} "
        f"{shlex.quote(DBT_EXECUTABLE)} {subcommand} "
        f"--project-dir {shlex.quote(DBT_PROJECT_DIR)} "
        f"--profiles-dir {shlex.quote(DBT_PROFILES_DIR)} "
    )


def validate_udemy_cookie() -> None:
    """Verify UDEMY_COOKIE is set via environment variable before scraping Udemy."""
    cookie = os.environ.get("UDEMY_COOKIE", "").strip()
    if not cookie:
        raise ValueError(
            "UDEMY_COOKIE environment variable is empty. Set UDEMY_COOKIE in local .env "
            "(never commit secrets) before triggering scrape_and_transform."
        )
    logger.info("UDEMY_COOKIE is configured (%d characters).", len(cookie))


def align_and_copy_csv(**context: dict) -> None:
    """Align scraper CSV outputs to the exact dbt staging schemas and deduplicate."""
    export_dir = Path(RAW_EXPORT_DIR)
    export_dir.mkdir(parents=True, exist_ok=True)
    counts = {"udemy_rows": 0, "udacity_rows": 0, "coursera_rows": 0}

    jobs = [
        (UDEMY_OUTPUT_CSV, align_udemy_df, "udemy_final_data.csv", "udemy_rows"),
        (UDACITY_OUTPUT_CSV, align_udacity_df, "udacity_final_data.csv", "udacity_rows"),
        (COURSERA_OUTPUT_CSV, align_coursera_df, "coursera_final_data.csv", "coursera_rows"),
    ]
    for src_csv, align_fn, dest_name, key in jobs:
        if os.path.exists(src_csv):
            df_aligned = align_fn(pd.read_csv(src_csv, encoding="utf-8-sig"))
            df_aligned.to_csv(export_dir / dest_name, index=False, encoding="utf-8-sig")
            counts[key] = len(df_aligned)
        else:
            logger.warning("Scraper output CSV missing (%s); skipping %s.", src_csv, dest_name)

    ti = context.get("ti")
    if ti is not None:
        for key, value in counts.items():
            ti.xcom_push(key=key, value=value)


default_args = {
    "owner": "course_data_team",
    "depends_on_past": False,
    "start_date": datetime(2025, 1, 1),
    "email_on_failure": False,
    "email_on_retry": False,
    "retries": 0,
    "retry_delay": timedelta(minutes=5),
}

with DAG(
    dag_id="scrape_and_transform",
    default_args=default_args,
    description=(
        "Full refresh pipeline: scrape Coursera/Udemy/Udacity -> align CSVs -> "
        "DuckDB load -> staging/intermediate -> SCD2 snapshot -> marts/semantic -> tests."
    ),
    schedule=None,
    catchup=False,
    is_paused_upon_creation=True,
    tags=["scraper", "experimental", "dbt", "duckdb", "etl"],
    doc_md=__doc__,
) as dag:
    validate_cookie = PythonOperator(
        task_id="validate_cookie",
        python_callable=validate_udemy_cookie,
        doc_md="Ensure UDEMY_COOKIE environment variable is present before scraping.",
    )

    scrape_udemy = BashOperator(
        task_id="scrape_udemy",
        bash_command=f"cd {shlex.quote(UDEMY_SCRAPER_DIR)} && python3 main.py ",
        execution_timeout=timedelta(hours=8),
    )

    scrape_udacity = BashOperator(
        task_id="scrape_udacity",
        bash_command=f"cd {shlex.quote(UDACITY_SCRAPER_DIR)} && python3 main.py ",
        execution_timeout=timedelta(hours=8),
    )

    scrape_coursera = BashOperator(
        task_id="scrape_coursera",
        bash_command=f"cd {shlex.quote(COURSERA_SCRAPER_DIR)} && python3 main.py ",
        execution_timeout=timedelta(hours=8),
    )

    align_and_copy = PythonOperator(
        task_id="align_and_copy_csvs",
        python_callable=align_and_copy_csv,
    )

    dbt_deps = BashOperator(
        task_id="dbt_deps",
        bash_command=dbt_command("deps"),
    )

    load_raw_tables = BashOperator(
        task_id="load_raw_tables",
        bash_command=(
            "python3 -m src.warehouse.load_raw --source full "
            f"--csv-dir {shlex.quote(RAW_EXPORT_DIR)} "
            f"--db-path {shlex.quote(DUCKDB_PATH)} "
        ),
    )

    dbt_run_staging_intermediate = BashOperator(
        task_id="dbt_run_staging_intermediate",
        bash_command=dbt_command("run --select staging intermediate"),
    )

    dbt_snapshot = BashOperator(
        task_id="dbt_snapshot",
        bash_command=dbt_command("snapshot"),
    )

    dbt_run_marts_semantic = BashOperator(
        task_id="dbt_run_marts_semantic",
        bash_command=dbt_command("run --select marts semantic"),
    )

    dbt_test = BashOperator(
        task_id="dbt_test",
        bash_command=dbt_command("test"),
    )

    validate_cookie >> scrape_udemy
    (
        [scrape_udemy, scrape_udacity, scrape_coursera]
        >> align_and_copy
        >> dbt_deps
        >> load_raw_tables
        >> dbt_run_staging_intermediate
        >> dbt_snapshot
        >> dbt_run_marts_semantic
        >> dbt_test
    )
