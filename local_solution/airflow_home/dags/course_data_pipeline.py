"""Course Data Pipeline DAG.

Runs the end-to-end DuckDB and dbt warehouse build for Coursera, Udemy, and Udacity:
    1. dbt_deps: install dbt packages (dbt_utils)
    2. load_raw_tables: load raw platform tables from Parquet sample or full CSVs
    3. dbt_run_staging_intermediate: build staging and intermediate standardization views
    4. dbt_snapshot: capture SCD Type 2 history (offering_snapshot)
    5. dbt_run_marts_semantic: materialize Star Schema dimensions, fact, and 5 semantic marts
    6. dbt_test: run all 93 dbt data quality tests
"""

from __future__ import annotations

import os
import shlex
from datetime import datetime, timedelta

from airflow import DAG
from airflow.operators.bash import BashOperator

AIRFLOW_HOME = os.environ.get("AIRFLOW_HOME", "/opt/airflow")
DBT_PROJECT_DIR = os.environ.get(
    "DBT_PROJECT_DIR",
    os.path.join(AIRFLOW_HOME, "course-data-pipeline", "dbt_project"),
)
DBT_PROFILES_DIR = os.environ.get("DBT_PROFILES_DIR", DBT_PROJECT_DIR)
DBT_EXECUTABLE = os.environ.get("DBT_EXECUTABLE", "dbt")
DUCKDB_PATH = os.environ.get(
    "ELEARNING_DUCKDB_PATH",
    os.path.join(AIRFLOW_HOME, "data", "warehouse", "airflow_elearning.duckdb"),
)
DATA_SOURCE = os.environ.get("ELEARNING_DATA_SOURCE", "sample")
SAMPLE_DIR = os.environ.get(
    "ELEARNING_SAMPLE_DIR",
    os.path.join(AIRFLOW_HOME, "data", "sample"),
)
RAW_CSV_DIR = os.environ.get("ELEARNING_RAW_CSV_DIR", "")


def dbt_command(subcommand: str) -> str:
    """Build a safe dbt CLI command string with trailing space for BashOperator."""
    return (
        f"cd {shlex.quote(DBT_PROJECT_DIR)} && "
        f"ELEARNING_DUCKDB_PATH={shlex.quote(DUCKDB_PATH)} "
        f"{shlex.quote(DBT_EXECUTABLE)} {subcommand} "
        f"--project-dir {shlex.quote(DBT_PROJECT_DIR)} "
        f"--profiles-dir {shlex.quote(DBT_PROFILES_DIR)} "
    )


def load_raw_command() -> str:
    """Build the DuckDB raw loader command honoring ELEARNING_DATA_SOURCE."""
    cmd = (
        f"python3 -m src.warehouse.load_raw "
        f"--source {shlex.quote(DATA_SOURCE)} "
        f"--db-path {shlex.quote(DUCKDB_PATH)} "
        f"--sample-dir {shlex.quote(SAMPLE_DIR)} "
    )
    if DATA_SOURCE == "full" and RAW_CSV_DIR:
        cmd += f"--csv-dir {shlex.quote(RAW_CSV_DIR)} "
    return cmd


default_args = {
    "owner": "course_data_team",
    "depends_on_past": False,
    "start_date": datetime(2025, 1, 1),
    "email_on_failure": False,
    "email_on_retry": False,
    "retries": 1,
    "retry_delay": timedelta(minutes=2),
}

with DAG(
    dag_id="course_data_pipeline",
    default_args=default_args,
    description=(
        "End-to-end DuckDB + dbt warehouse pipeline for Coursera, Udemy, and Udacity "
        "(deps -> load_raw -> staging/intermediate -> SCD2 snapshot -> marts/semantic -> tests)."
    ),
    schedule=None,
    catchup=False,
    tags=["dbt", "duckdb", "courses", "etl", "semantic", "scd2"],
    doc_md=__doc__,
) as dag:
    dbt_deps = BashOperator(
        task_id="dbt_deps",
        bash_command=dbt_command("deps"),
        doc_md="Install dbt packages pinned in packages.yml (dbt_utils 1.4.0).",
    )

    load_raw_tables = BashOperator(
        task_id="load_raw_tables",
        bash_command=load_raw_command(),
        doc_md=(
            "Idempotently load raw Coursera, Udacity, and Udemy tables into DuckDB "
            "from the committed stratified Parquet sample or full CSV exports."
        ),
    )

    dbt_run_staging_intermediate = BashOperator(
        task_id="dbt_run_staging_intermediate",
        bash_command=dbt_command("run --select staging intermediate"),
        doc_md=(
            "Build staging and intermediate views (including int_courses_standardized) "
            "before executing the SCD Type 2 snapshot."
        ),
    )

    dbt_snapshot = BashOperator(
        task_id="dbt_snapshot",
        bash_command=dbt_command("snapshot"),
        doc_md=(
            "Run offering_snapshot (SCD Type 2) tracking title, description, skills, "
            "course_url, and EGP price changes across offerings."
        ),
    )

    dbt_run_marts_semantic = BashOperator(
        task_id="dbt_run_marts_semantic",
        bash_command=dbt_command("run --select marts semantic"),
        doc_md=(
            "Materialize the Star Schema (8 dimensions + fact_offerings) and all "
            "5 semantic marts consumed by the analytics dashboard."
        ),
    )

    dbt_test = BashOperator(
        task_id="dbt_test",
        bash_command=dbt_command("test"),
        doc_md="Run all 93 dbt data quality tests across staging, intermediate, marts, and semantic.",
    )

    (
        dbt_deps
        >> load_raw_tables
        >> dbt_run_staging_intermediate
        >> dbt_snapshot
        >> dbt_run_marts_semantic
        >> dbt_test
    )
