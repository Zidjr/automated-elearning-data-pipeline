"""Load raw Coursera, Udacity, and Udemy tables into DuckDB.

Two reproducible modes:
- ``sample``: loads the committed stratified Parquet bundle in ``data/sample/`` (<5 MB)
  for fast local runs and CI without a 659 MB raw CSV.
- ``full``: loads the full raw CSV exports (237,073 unified offerings) directly via
  DuckDB ``read_csv_auto`` while stripping blank ``Unnamed:*`` columns.
"""

from __future__ import annotations

import argparse
from pathlib import Path
from typing import Literal

import duckdb

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SAMPLE_DIR = REPO_ROOT / "data" / "sample"
DEFAULT_DB_PATH = REPO_ROOT / "data" / "warehouse" / "elearning.duckdb"

PLATFORM_FILES: dict[str, tuple[str, str]] = {
    "coursera_final_data": ("coursera_final_data.csv", "coursera_sample.parquet"),
    "udacity_final_data": ("udacity_final_data.csv", "udacity_sample.parquet"),
    "udemy_final_data": ("udemy_final_data.csv", "udemy_sample.parquet"),
}


def _quote_ident(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def _sql_literal(value: str | Path) -> str:
    return "'" + str(value).replace("'", "''") + "'"


def _clean_columns(conn: duckdb.DuckDBPyConnection, csv_path: Path) -> list[str]:
    rel = conn.execute(
        f"SELECT * FROM read_csv_auto({_sql_literal(csv_path)}, all_varchar=true, sample_size=50000) LIMIT 0"
    )
    return [desc[0] for desc in rel.description if not desc[0].startswith("Unnamed")]


def build_stratified_sample(
    csv_dir: Path,
    sample_dir: Path = DEFAULT_SAMPLE_DIR,
    coursera_limit: int = 1000,
    udemy_limit: int = 3000,
) -> dict[str, int]:
    """Generate compact deterministic ZSTD Parquet samples preserving all strata."""
    sample_dir.mkdir(parents=True, exist_ok=True)
    counts: dict[str, int] = {}

    with duckdb.connect(":memory:") as conn:
        # 1. Udacity: keep all rows (~485 rows, <300 KB compressed)
        udacity_csv = csv_dir / PLATFORM_FILES["udacity_final_data"][0]
        udacity_pq = sample_dir / PLATFORM_FILES["udacity_final_data"][1]
        cols = ", ".join(_quote_ident(c) for c in _clean_columns(conn, udacity_csv))
        conn.execute(
            f"""
            COPY (
                SELECT {cols}
                FROM read_csv_auto({_sql_literal(udacity_csv)}, all_varchar=true, sample_size=50000)
                WHERE course_id IS NOT NULL AND TRIM(course_id) != ''
            ) TO {_sql_literal(udacity_pq)} (FORMAT PARQUET, COMPRESSION ZSTD)
            """
        )
        counts["udacity_final_data"] = conn.execute(
            f"SELECT COUNT(*) FROM read_parquet({_sql_literal(udacity_pq)})"
        ).fetchone()[0]

        # 2. Coursera: stratified across (Domain_Name, Level) ordered deterministically
        coursera_csv = csv_dir / PLATFORM_FILES["coursera_final_data"][0]
        coursera_pq = sample_dir / PLATFORM_FILES["coursera_final_data"][1]
        c_cols = _clean_columns(conn, coursera_csv)
        c_select = ", ".join(_quote_ident(c) for c in c_cols)
        conn.execute(
            f"""
            COPY (
                WITH raw AS (
                    SELECT {c_select},
                           ROW_NUMBER() OVER (
                               PARTITION BY COALESCE("Domain_Name", 'Unknown'), COALESCE("Level", 'Unknown')
                               ORDER BY COALESCE(TRY_CAST("No. of Students enrolled" AS BIGINT), 0) DESC, course_id ASC
                           ) AS stratum_rn
                    FROM read_csv_auto({_sql_literal(coursera_csv)}, all_varchar=true, sample_size=50000)
                    WHERE course_id IS NOT NULL AND TRIM(course_id) != ''
                )
                SELECT {c_select}
                FROM raw
                ORDER BY stratum_rn ASC, COALESCE(TRY_CAST("No. of Students enrolled" AS BIGINT), 0) DESC, course_id ASC
                LIMIT {int(coursera_limit)}
            ) TO {_sql_literal(coursera_pq)} (FORMAT PARQUET, COMPRESSION ZSTD)
            """
        )
        counts["coursera_final_data"] = conn.execute(
            f"SELECT COUNT(*) FROM read_parquet({_sql_literal(coursera_pq)})"
        ).fetchone()[0]

        # 3. Udemy: stratified across (Domain_Name, Level, price_bucket) with valid integer IDs
        udemy_csv = csv_dir / PLATFORM_FILES["udemy_final_data"][0]
        udemy_pq = sample_dir / PLATFORM_FILES["udemy_final_data"][1]
        u_cols = _clean_columns(conn, udemy_csv)
        u_select = ", ".join(_quote_ident(c) for c in u_cols)
        conn.execute(
            f"""
            COPY (
                WITH raw AS (
                    SELECT {u_select},
                           CASE
                               WHEN TRY_CAST("Price" AS DOUBLE) IS NULL THEN 'Unknown'
                               WHEN TRY_CAST("Price" AS DOUBLE) = 0 THEN 'Free'
                               WHEN TRY_CAST("Price" AS DOUBLE) < 500 THEN 'Cheap'
                               WHEN TRY_CAST("Price" AS DOUBLE) < 2000 THEN 'Medium'
                               WHEN TRY_CAST("Price" AS DOUBLE) < 5000 THEN 'Expensive'
                               ELSE 'Premium'
                           END AS _price_bucket
                    FROM read_csv_auto({_sql_literal(udemy_csv)}, all_varchar=true, sample_size=50000)
                    WHERE TRY_CAST(course_id AS INTEGER) IS NOT NULL
                ),
                ranked AS (
                    SELECT *,
                           ROW_NUMBER() OVER (
                               PARTITION BY COALESCE("Domain_Name", 'Unknown'),
                                            COALESCE("Level", 'Unknown'),
                                            _price_bucket
                               ORDER BY COALESCE(TRY_CAST("No_of_Students" AS BIGINT), 0) DESC, course_id ASC
                           ) AS stratum_rn
                    FROM raw
                )
                SELECT {u_select}
                FROM ranked
                ORDER BY stratum_rn ASC, COALESCE(TRY_CAST("No_of_Students" AS BIGINT), 0) DESC, course_id ASC
                LIMIT {int(udemy_limit)}
            ) TO {_sql_literal(udemy_pq)} (FORMAT PARQUET, COMPRESSION ZSTD)
            """
        )
        counts["udemy_final_data"] = conn.execute(
            f"SELECT COUNT(*) FROM read_parquet({_sql_literal(udemy_pq)})"
        ).fetchone()[0]

    return counts


def load_raw_tables(
    db_path: Path = DEFAULT_DB_PATH,
    source: Literal["sample", "full"] = "sample",
    sample_dir: Path | None = None,
    csv_dir: Path | None = None,
) -> dict[str, int]:
    """Load the 3 raw platform tables into DuckDB ``main.*`` idempotently."""
    db_path = Path(db_path)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    resolved_sample_dir = Path(sample_dir) if sample_dir is not None else DEFAULT_SAMPLE_DIR

    counts: dict[str, int] = {}
    with duckdb.connect(str(db_path)) as conn:
        for table_name, (csv_name, pq_name) in PLATFORM_FILES.items():
            if source == "sample":
                pq_path = resolved_sample_dir / pq_name
                if not pq_path.is_file():
                    raise FileNotFoundError(f"Sample Parquet not found: {pq_path}")
                conn.execute(
                    f"CREATE OR REPLACE TABLE main.{table_name} AS SELECT * FROM read_parquet({_sql_literal(pq_path)})"
                )
            elif source == "full":
                if csv_dir is None:
                    raise ValueError("--csv-dir is required when --source=full")
                csv_path = Path(csv_dir) / csv_name
                if not csv_path.is_file():
                    raise FileNotFoundError(f"Raw CSV not found: {csv_path}")
                cols = ", ".join(_quote_ident(c) for c in _clean_columns(conn, csv_path))
                conn.execute(
                    f"""
                    CREATE OR REPLACE TABLE main.{table_name} AS
                    SELECT {cols}
                    FROM read_csv_auto({_sql_literal(csv_path)}, all_varchar=true, sample_size=50000)
                    """
                )
            else:
                raise ValueError(f"Unsupported source mode: {source}")

            counts[table_name] = conn.execute(
                f"SELECT COUNT(*) FROM main.{table_name}"
            ).fetchone()[0]

    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description="Load raw e-learning datasets into DuckDB.")
    parser.add_argument(
        "--source",
        choices=["sample", "full", "build-sample"],
        default="sample",
        help="Load committed Parquet sample, load full CSVs, or build the Parquet sample.",
    )
    parser.add_argument("--db-path", type=Path, default=DEFAULT_DB_PATH)
    parser.add_argument("--sample-dir", type=Path, default=DEFAULT_SAMPLE_DIR)
    parser.add_argument("--csv-dir", type=Path, default=None)
    parser.add_argument("--coursera-limit", type=int, default=1000)
    parser.add_argument("--udemy-limit", type=int, default=3000)
    args = parser.parse_args()

    if args.source == "build-sample":
        if args.csv_dir is None:
            raise SystemExit("--csv-dir is required for --source build-sample")
        counts = build_stratified_sample(
            csv_dir=args.csv_dir,
            sample_dir=args.sample_dir,
            coursera_limit=args.coursera_limit,
            udemy_limit=args.udemy_limit,
        )
        print(f"Built stratified sample in {args.sample_dir}: {counts}")
        return

    counts = load_raw_tables(
        db_path=args.db_path,
        source=args.source,
        sample_dir=args.sample_dir,
        csv_dir=args.csv_dir,
    )
    print(f"Loaded raw tables into {args.db_path} ({args.source}): {counts}")


if __name__ == "__main__":
    main()
