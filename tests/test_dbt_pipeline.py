"""Raw loader, stratified Parquet sample, and dbt warehouse pipeline tests."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

import duckdb
import pytest

REPO_ROOT = Path(__file__).resolve().parents[1]
DBT_DIR = REPO_ROOT / "local_solution" / "airflow_home" / "course-data-pipeline" / "dbt_project"
SAMPLE_DIR = REPO_ROOT / "data" / "sample"


def _run_dbt(args: list[str], db_path: Path) -> subprocess.CompletedProcess[str]:
    env = os.environ.copy()
    env["ELEARNING_DUCKDB_PATH"] = str(db_path)
    return subprocess.run(
        [
            "uv",
            "run",
            "dbt",
            *args,
            "--project-dir",
            str(DBT_DIR),
            "--profiles-dir",
            str(DBT_DIR),
        ],
        cwd=REPO_ROOT,
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )


def test_stratified_sample_parquet_files_exist_and_compact() -> None:
    expected = [
        SAMPLE_DIR / "coursera_sample.parquet",
        SAMPLE_DIR / "udacity_sample.parquet",
        SAMPLE_DIR / "udemy_sample.parquet",
    ]
    missing = [p.name for p in expected if not p.is_file()]
    assert not missing, f"Missing stratified sample files: {missing}"

    total_bytes = sum(p.stat().st_size for p in expected)
    assert total_bytes < 5 * 1024 * 1024, (
        f"Sample Parquet bundle should stay <5 MB for GitHub portability, got {total_bytes} bytes"
    )


def test_load_raw_from_sample_and_double_dbt_build_idempotency(tmp_path: Path) -> None:
    from src.warehouse.load_raw import load_raw_tables

    db_path = tmp_path / "test_warehouse.duckdb"
    counts = load_raw_tables(db_path=db_path, source="sample", sample_dir=SAMPLE_DIR)
    assert counts["coursera_final_data"] >= 500
    assert counts["udacity_final_data"] == 485
    assert counts["udemy_final_data"] >= 1500

    deps = _run_dbt(["deps"], db_path)
    assert deps.returncode == 0, f"dbt deps failed:\n{deps.stdout}\n{deps.stderr}"

    first_build = _run_dbt(["build"], db_path)
    assert first_build.returncode == 0, (
        f"First dbt build failed:\n{first_build.stdout}\n{first_build.stderr}"
    )
    assert "WARN=0" in first_build.stdout or "WARN=0" in first_build.stderr

    with duckdb.connect(str(db_path), read_only=True) as conn:
        fact_count_1 = conn.execute("SELECT COUNT(*) FROM main.fact_offerings").fetchone()[0]
        snap_count_1 = conn.execute("SELECT COUNT(*) FROM snapshots.offering_snapshot").fetchone()[0]
        platforms = conn.execute(
            "SELECT platform, total_courses FROM semantic.sem_platform_performance ORDER BY platform"
        ).fetchall()
        domains_cnt = conn.execute("SELECT COUNT(*) FROM semantic.sem_domain_trends").fetchone()[0]
        pricing_cnt = conn.execute("SELECT COUNT(*) FROM semantic.sem_pricing_analysis").fetchone()[0]
        tiers_cnt = conn.execute(
            "SELECT COUNT(*) FROM semantic.sem_course_quality_tiers"
        ).fetchone()[0]
        inst_cnt = conn.execute(
            "SELECT COUNT(*) FROM semantic.sem_instructor_rankings"
        ).fetchone()[0]

    assert fact_count_1 > 2000
    assert snap_count_1 == fact_count_1
    assert [p[0] for p in platforms] == ["Coursera", "Udacity", "Udemy"]
    assert domains_cnt >= 10
    assert pricing_cnt >= 4
    assert tiers_cnt >= 10
    assert inst_cnt >= 50

    second_build = _run_dbt(["build"], db_path)
    assert second_build.returncode == 0, (
        f"Second dbt build failed:\n{second_build.stdout}\n{second_build.stderr}"
    )

    with duckdb.connect(str(db_path), read_only=True) as conn:
        fact_count_2 = conn.execute("SELECT COUNT(*) FROM main.fact_offerings").fetchone()[0]
        snap_count_2 = conn.execute("SELECT COUNT(*) FROM snapshots.offering_snapshot").fetchone()[0]

    assert fact_count_2 == fact_count_1, "Double dbt build must preserve exact fact row count"
    assert snap_count_2 == snap_count_1, "Double dbt build with unchanged data must not add SCD2 rows"


def test_scd2_snapshot_tracks_title_and_price_changes(tmp_path: Path) -> None:
    from src.warehouse.load_raw import load_raw_tables

    db_path = tmp_path / "test_scd2.duckdb"
    load_raw_tables(db_path=db_path, source="sample", sample_dir=SAMPLE_DIR)

    assert _run_dbt(["deps"], db_path).returncode == 0
    assert _run_dbt(["build"], db_path).returncode == 0

    with duckdb.connect(str(db_path)) as conn:
        target_id = conn.execute(
            "SELECT course_id FROM main.coursera_final_data LIMIT 1"
        ).fetchone()[0]
        conn.execute(
            """
            UPDATE main.coursera_final_data
            SET "Course_Title" = "Course_Title" || ' (Updated Edition)',
                "Price" = '1499'
            WHERE course_id = ?
            """,
            [target_id],
        )

    rebuild = _run_dbt(["build"], db_path)
    assert rebuild.returncode == 0, f"Rebuild after change failed:\n{rebuild.stdout}\n{rebuild.stderr}"

    with duckdb.connect(str(db_path), read_only=True) as conn:
        versions = conn.execute(
            """
            SELECT title, price, is_current, effective_to
            FROM main.dim_offering
            WHERE offering_id = ? AND platform = 'Coursera'
            ORDER BY effective_from
            """,
            [str(target_id)],
        ).fetchall()
        fact_rows = conn.execute(
            """
            SELECT COUNT(*)
            FROM main.fact_offerings f
            JOIN main.dim_offering d ON f.offering_sk = d.offering_sk
            WHERE d.offering_id = ? AND d.platform = 'Coursera'
            """,
            [str(target_id)],
        ).fetchone()[0]

    assert len(versions) == 2, f"Expected 2 SCD2 versions after title+price change, got {versions}"
    assert versions[0][2] is False and versions[0][3] is not None
    assert versions[1][2] is True and versions[1][3] is None
    assert versions[1][0].endswith("(Updated Edition)")
    assert versions[1][1] == pytest.approx(1499.0)
    assert fact_rows == 1, "Fact table must join only to the active (is_current=TRUE) offering_sk"


def test_parse_duration_handles_compound_hours_and_minutes(tmp_path: Path) -> None:
    from src.warehouse.load_raw import load_raw_tables

    db_path = tmp_path / "test_duration.duckdb"
    load_raw_tables(db_path=db_path, source="sample", sample_dir=SAMPLE_DIR)

    with duckdb.connect(str(db_path)) as conn:
        target_id = conn.execute(
            "SELECT course_id FROM main.coursera_final_data LIMIT 1"
        ).fetchone()[0]
        conn.execute(
            """
            UPDATE main.coursera_final_data
            SET "Duration" = '1 hour 30 minutes'
            WHERE course_id = ?
            """,
            [target_id],
        )

    assert _run_dbt(["deps"], db_path).returncode == 0
    res = _run_dbt(["build"], db_path)
    assert res.returncode == 0, f"dbt build failed:\n{res.stdout}\n{res.stderr}"
    assert "unique_fact_offerings_offering_sk" in res.stdout
    assert "assert_single_current_offering" in res.stdout

    with duckdb.connect(str(db_path), read_only=True) as conn:
        parsed_hours = conn.execute(
            "SELECT duration_hours FROM main.stg_coursera WHERE course_id = ?",
            [str(target_id)],
        ).fetchone()[0]

    assert parsed_hours == pytest.approx(1.5, abs=1e-2)

