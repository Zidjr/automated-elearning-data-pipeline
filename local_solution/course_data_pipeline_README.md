# Course Data Pipeline for Recommendation Engines (Local Solution)

[![Airflow](https://img.shields.io/badge/Airflow-2.9.3-017CEE?style=flat&logo=Apache%20Airflow)](https://airflow.apache.org/)
[![dbt](https://img.shields.io/badge/dbt-1.9-FF694B?style=flat&logo=dbt)](https://www.getdbt.com/)
[![DuckDB](https://img.shields.io/badge/DuckDB-1.2-FFF000?style=flat&logo=DuckDB)](https://duckdb.org/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=flat&logo=Docker)](https://www.docker.com/)

A local data pipeline that consolidates online course catalogs from **Coursera**, **Udemy**, and **Udacity** (**237,073** full-catalog offerings, plus a **3.9 MB** committed stratified sample for out-of-the-box runs) into a standardized **Kimball Star Schema** and **5 semantic marts** powering downstream recommendation models and the **FastAPI + React / ECharts** dashboard.

---

## Table of Contents
1. [Project Overview](#project-overview)
2. [Importance for the Recommendation System](#importance-for-the-recommendation-system)
3. [System Architecture](#system-architecture)
4. [Data Engineering & Transformation (dbt)](#data-engineering--transformation-dbt)
5. [Orchestration (Airflow)](#orchestration-airflow)
6. [Database & Storage (DuckDB)](#database--storage-duckdb)
7. [How to Run the Project](#how-to-run-the-project)

---

## Project Overview

When pulling course data from multiple learning platforms, schemas disagree on difficulty labels, duration strings (`"45 mins"` vs. `"18 hours"`), language codes (`"en-US"` vs. `"English"`), and pricing models (one-time EGP purchases vs. monthly EGP subscriptions).

This local pipeline handles that alignment with **DuckDB** and **dbt**:
1. **Ingestion (`src/warehouse/load_raw.py`):** Loads either the committed stratified Parquet sample (`data/sample/*.parquet`) or full raw CSV exports (`coursera_final_data.csv`, `udacity_final_data.csv`, `udemy_final_data.csv`) while stripping empty `Unnamed:*` export columns.
2. **Standardizing:** Aligns difficulty levels, EGP pricing tiers, durations, and 32 languages through reusable dbt macros (`parse_duration.sql`, `standardize_language.sql`).
3. **Structuring:** Materializes a Kimball Star Schema (8 dimensions + `fact_offerings`) plus 5 query-ready semantic tables (`semantic.sem_*`).
4. **Tracking History:** Captures **SCD Type 2** history in `offering_snapshot` keyed by `platform::course_id`, tracking `title`, `description`, `skills`, `course_url`, and EGP `price`.

---

## Importance for the Recommendation System

1. **Cross-Platform Uniformity:** Normalizing `level`, `duration_hours`, `language`, and `estimated_total_cost` (EGP) makes cross-platform ranking and similarity scoring consistent.
2. **Feature Engineering Foundation:** Dimensions (`dim_instructor`, `dim_domain`, `dim_language`, `dim_level`) and derived metrics (`weighted_rating`, `value_score`, `popularity_score`, `engagement_rate_pct`) feed directly into downstream recommenders and the Course Explorer UI.
3. **Temporal Tracking (SCD Type 2):** `offering_snapshot` keeps historical course titles and prices (`effective_from`, `effective_to`, `is_current`) without overwriting earlier rows.
4. **Data Trust & Quality:** **93 automated dbt tests** (`not_null`, `unique`, `accepted_values`, `relationships`, range checks, composite uniqueness, and an SCD2 single-current guard) run on every build (`PASS=113 WARN=0 ERROR=0`).

---

## System Architecture

- **Extraction & Loading (EL):** `src/warehouse/load_raw.py` writes raw tables into DuckDB (`ELEARNING_DUCKDB_PATH`, defaulting to `data/warehouse/elearning.duckdb`).
- **Transformation (T):** `dbt-duckdb` processes raw tables through Staging → Intermediate → SCD2 Snapshot → Marts → Semantic layers.
- **Database:** **DuckDB** single-file OLAP warehouse (`data/warehouse/elearning.duckdb`).
- **Orchestration:** **Apache Airflow 2.9.3** in a pre-baked Docker image (`local_solution/airflow_home/Dockerfile`) backed by **Postgres 16** metadata storage.
- **Analytics UI:** **FastAPI** read-only API + **React 19 / Tailwind / Apache ECharts** 4-view dashboard (`dashboard/`).

---

## Data Engineering & Transformation (dbt)

### 1. Staging (`models/staging/`)
`stg_coursera`, `stg_udacity`, and `stg_udemy` handle safe type casting (`try_cast` / `try_strptime`), deduplication by latest update date, `parse_duration`, and `standardize_language`.

### 2. Intermediate (`models/intermediate/`)
- `int_courses_combined`: unions all three staging views (`union all by name`).
- `int_courses_standardized`: computes `offering_natural_key`, standardized `level`, `price_model`, `price_category` (EGP), `duration_category`, `popularity_score`, `engagement_rate_pct`, `weighted_rating`, `cost_per_hour`, `estimated_total_cost`, and `value_score`.

### 3. Snapshots (`snapshots/offering_snapshot.sql`)
Runs SCD Type 2 tracking keyed on `offering_natural_key` (`platform::course_id`), checking `['title', 'description', 'skills', 'course_url', 'price']`.

### 4. Marts (`models/marts/`)
- **Dimensions (8):** `dim_date`, `dim_domain`, `dim_instructor`, `dim_language`, `dim_level`, `dim_offering_type`, `dim_platform`, `dim_offering` (SCD Type 2).
- **Fact (1):** `fact_offerings` joined to current `dim_offering` (`is_current = true`) and all 7 analytical dimensions.

### 5. Semantic Layer (`models/semantic/`, schema `semantic`)
- `sem_platform_performance`
- `sem_domain_trends`
- `sem_pricing_analysis`
- `sem_course_quality_tiers`
- `sem_instructor_rankings`

### 6. Testing
**93 automated dbt data quality tests** verified with `WARN=0 ERROR=0` across double `dbt build` runs on both the 4,485-row sample and the full 237,073-course warehouse.

---

## Orchestration (Airflow)

The hardened `course_data_pipeline` DAG (`local_solution/airflow_home/dags/course_data_pipeline.py`) avoids the fresh-database snapshot dependency cycle by running:

```
dbt_deps → load_raw_tables → dbt_run_staging_intermediate → dbt_snapshot → dbt_run_marts_semantic → dbt_test
```

All Python dependencies (`dbt-core`, `dbt-duckdb`, `duckdb`, `pandas`, `pyarrow`) are baked into `local_solution/airflow_home/Dockerfile` at image build time, so there is no runtime `pip install` when containers start. Host ports bind strictly to `127.0.0.1`, and the port can be overridden via `AIRFLOW_PORT`.

---

## Database & Storage (DuckDB)

The database path is controlled by `ELEARNING_DUCKDB_PATH` in `profiles.yml` (defaulting to `data/warehouse/elearning.duckdb` at the repository root). CLI dbt commands, `pytest`, Airflow containers, and the FastAPI dashboard all share this setting.

---

## How to Run the Project

### Option A: CLI + Dashboard (Fastest)
```bash
# From the repository root:
make sync
make load-sample
make dbt-build
make dashboard-install && make dashboard-build
make dashboard
# Open http://127.0.0.1:8050
```

### Option B: Full Dockerized Airflow Stack
```bash
# From the repository root (or inside local_solution/airflow_home):
AIRFLOW_PORT=8080 make airflow-up
# Open http://127.0.0.1:8080 (default credentials: airflow / airflow)
# Trigger `course_data_pipeline`

# Tear down cleanly:
make airflow-down
```
