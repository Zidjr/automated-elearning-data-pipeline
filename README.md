# Automated E-Learning Data Pipeline

End-to-end DEPI graduation data engineering project covering multi-platform course scraping (**Coursera**, **Udemy**, and **Udacity**), an analytics-ready Kimball **Star Schema**, **SCD Type 2** history tracking, **5 dbt semantic marts**, **93 automated data quality tests**, **Apache Airflow** and **Microsoft Fabric** orchestration, and an interactive **FastAPI + React / Apache ECharts** Course Intelligence Dashboard.

**Live Interactive Demos (GitHub Pages, no server required):**
- **Interactive 4-View Course Intelligence Dashboard** (backed by the 237,073-offering catalog snapshot): [https://abdullahzidan.me/automated-elearning-data-pipeline/](https://abdullahzidan.me/automated-elearning-data-pipeline/)
- **Interactive dbt Lineage & Model Docs**: [https://abdullahzidan.me/automated-elearning-data-pipeline/dbt-docs/](https://abdullahzidan.me/automated-elearning-data-pipeline/dbt-docs/)

> **Local Pipeline & UI Update:** Keeps the original DEPI team architecture, graduation documentation PDFs, data models, cloud Microsoft Fabric pipeline, and Power BI archive intact while hardening the local stack (portable DuckDB raw loader, stratified `<5 MB` Parquet sample for CI, fresh-DB-safe Airflow DAG snapshot ordering, pre-baked ARM64/AMD64 Docker image, secret sanitization, `pytest`/`ruff`/`sqlfluff` CI) and replacing the original local BI view with a 4-view web dashboard querying DuckDB directly.

---

## Architecture

### Local Solution
```
Raw Course Data (Scrapers / Stratified Parquet Sample / Full CSV Exports)
            ↓
   DuckDB Raw Ingestion (`src/warehouse/load_raw.py`)
            ↓
   dbt-duckdb Transformations (93 automated quality tests)
   Staging → Intermediate → SCD Type 2 Snapshot → Star Schema → 5 Semantic Marts
            ↓
   Apache Airflow 2.9.3 (Docker Compose + Postgres 16)
            ↓
   Course Intelligence Dashboard (FastAPI Read-Only API + React 19 / ECharts)
```

### Cloud Solution
```
Raw Course Data (Scraped CSVs)
            ↓
   Fabric Notebook1 (Ingestion)
   Load → Fabric Warehouse (Lakehouse)
            ↓
   dbt Fabric Data Build Tool
   Staging → Intermediate → Snapshot → Marts
            ↓
   Power BI Semantic Model & Dashboard (`cloud_solution/PowerBI_Dashboard.pbix`)
```

---

## Stack

| Layer | Local | Cloud |
|---|---|---|
| **Orchestration** | Apache Airflow 2.9.3 (Docker + Postgres 16) | Microsoft Fabric |
| **Storage** | DuckDB 1.2 (in-process OLAP) | Fabric Warehouse |
| **Transformation** | `dbt-core` 1.9 + `dbt-duckdb` 1.9 | dbt (Fabric Job) |
| **Data Quality** | 93 dbt tests + 24 pytest / CI checks | dbt tests |
| **Dashboard / UI** | FastAPI + React 19 + Tailwind + Apache ECharts | Power BI (`.pbix` archive) |

---

## Data Model

**Kimball Star Schema** built around **8 dimensions**, **1 central fact table**, **1 SCD Type 2 snapshot**, and **5 semantic marts**:

```
                  dim_platform
                       │
              dim_domain─┼─dim_level
                       │
   dim_instructor──fact_offerings──dim_offering_type
         │              │              │
    dim_date       dim_language   dim_offering (SCD2)
```

- **Dimensions (`main.dim_*`):** `dim_platform`, `dim_domain`, `dim_level`, `dim_language`, `dim_instructor`, `dim_offering_type`, `dim_date`, `dim_offering` (SCD Type 2)
- **Fact Table (`main.fact_offerings`):** `price` (EGP), `rating`, `review_count`, `enrolled_students`, `duration_hours`, `popularity_score`, `engagement_rate_pct`, `weighted_rating`, `cost_per_hour`, `estimated_total_cost`, `value_score`
- **Semantic Marts (`semantic.sem_*`):** `sem_platform_performance`, `sem_domain_trends`, `sem_pricing_analysis`, `sem_course_quality_tiers`, `sem_instructor_rankings`

---

## Project Structure

```
automated-elearning-data-pipeline/
├── README.md
├── Makefile
├── pyproject.toml
├── .env.example
├── .github/workflows/ci.yml
├── data/
│   └── sample/                             # Committed 3.9 MB ZSTD stratified 3-platform Parquet sample
│       ├── coursera_sample.parquet         # 1,000 rows
│       ├── udacity_sample.parquet          #   485 rows (complete Udacity catalog)
│       └── udemy_sample.parquet            # 3,000 rows
├── src/
│   └── warehouse/
│       └── load_raw.py                     # Fast DuckDB raw loader (sample Parquet or full 237k CSVs)
├── dashboard/
│   ├── api/
│   │   ├── main.py                         # FastAPI read-only API + static SPA server
│   │   └── queries.py                      # Parameterized DuckDB Star Schema & semantic mart queries
│   └── web/                                # Reworked 4-view React 19 + TypeScript + Tailwind + ECharts UI
├── docs/
│   ├── demo/                               # Static GitHub Pages interactive dashboard demo
│   └── dbt-docs/                           # Static self-contained dbt lineage site
├── local_solution/
│   ├── USER_GUIDE.md
│   ├── course_data_pipeline_README.md
│   └── airflow_home/
│       ├── Dockerfile                      # Baked apache/airflow:2.9.3 + dbt-duckdb + duckdb + pyarrow
│       ├── docker-compose.yml              # Postgres 16, airflow db migrate, 127.0.0.1-bound ports
│       ├── dags/
│       │   ├── course_data_pipeline.py     # Fresh-DB-safe dbt + SCD2 DAG
│       │   └── scrape_and_transform.py     # Optional env-authenticated scraper + warehouse refresh DAG
│       └── course-data-pipeline/
│           └── dbt_project/                # dbt models, snapshots, macros, portable profiles.yml
├── cloud_solution/
│   ├── Pipelining/
│   ├── PowerBI_Dashboard.pbix/             # Preserved original DEPI Power BI project archive
│   └── ...                                 # Microsoft Fabric dbt project & docs
├── scrapers/                               # Deduplicated Coursera, Udacity, and Udemy scrapers (secret-free)
├── documents/
│   ├── presentation/                       # Preserved original DEPI PDFs (Tech Doc, Cloud Doc, User Manual, Proposal, Slides)
│   ├── modeling/                           # Conceptual, Logical, and Physical Star Schema models
│   ├── diagrams/                           # Local & Cloud DFDs, Activity, and Sequence diagrams
│   └── screenshots/                        # Live 2x Retina dashboard + Airflow + pipeline captures
└── tests/                                  # pytest suite (repo hygiene, dbt idempotency + SCD2, Airflow DAGs, FastAPI API)
```

---

## ETL Flow

| Step | Description |
|---|---|
| **Extract** | Scrape Coursera, Udemy, and Udacity (`scrapers/`) or load stratified sample Parquet / full CSV exports |
| **Load** | `python -m src.warehouse.load_raw` ingests raw tables into DuckDB (`main.*`), stripping blank export columns |
| **Stage** | `stg_coursera`, `stg_udemy`, `stg_udacity`: deduplicate, parse durations (`parse_duration`), normalize 32 languages (`standardize_language`) |
| **Combine** | `int_courses_combined`: unions all 3 platforms into one canonical schema |
| **Standardize** | `int_courses_standardized`: difficulty levels, EGP price tiers, duration buckets, `value_score`, `weighted_rating`, composite natural key |
| **Snapshot** | `offering_snapshot`: SCD Type 2 tracking `title`, `description`, `skills`, `course_url`, and EGP `price` |
| **Marts** | 8 Star Schema dimensions + `fact_offerings` + 5 `semantic.sem_*` analytics marts |
| **Test** | 93 automated dbt tests (`PASS=113 WARN=0 ERROR=0` across double `dbt build`) + pytest suite |
| **Serve** | FastAPI + React/ECharts web dashboard (`http://127.0.0.1:8050`), static GitHub Pages demo, and archived Power BI cloud model |

---

## Raw Ingestion & Datasets

All course prices in the warehouse are denominated in **Egyptian Pounds (EGP)**.

| Platform | Full Raw CSV Rows | Deduplicated Warehouse Offerings | Committed Sample Parquet |
|---|---:|---:|---:|
| **Udemy** | 228,618 | 228,541 | 3,000 rows (`3.4 MB`) |
| **Coursera** | 8,205 | 8,047 | 1,000 rows (`383 KB`) |
| **Udacity** | 485 | 485 | 485 rows (`130 KB`) |
| **Total** | **237,308** | **237,073** | **4,485 rows (`3.9 MB`)** |

Because `udemy_final_data.csv` is 658.7 MB (well past GitHub's 100 MB file limit), the repo ships a deterministic **3.9 MB stratified ZSTD Parquet sample** (`data/sample/*.parquet`) covering all 3 platforms, knowledge domains, difficulty levels, and EGP price tiers so `make all` and CI work out of the box anywhere. When you have the full CSV exports locally, load the complete **237,073-offering** catalog with:

```bash
make load-full CSV_DIR=/path/to/csv_directory && make dbt-build
```

![dbt Seeds](documents/screenshots/seeds.png)

---

## Data Modeling

**Kimball Star Schema** designed for BI analytics and course recommendation workloads. All Conceptual, Logical, and Physical modeling diagrams are preserved in [`documents/modeling/`](documents/modeling/).

![Star Schema Modeling 1](documents/screenshots/modling.png)
![Star Schema Modeling 2](documents/screenshots/modling2.png)

---

## dbt Warehouse & Automated Quality Gates

Build every model, run the SCD Type 2 snapshot, materialize all 5 semantic marts, and run all **93 dbt data quality tests** in dependency order:

```bash
make load-sample
make dbt-build
```

**Verified full-catalog double-run execution (`237,073` offerings):**
- **Models & Snapshots:** 3 staging views + 2 intermediate views + 1 SCD Type 2 snapshot + 8 dimension tables + 1 fact table + 5 semantic mart tables (20 dbt nodes total)
- **Data Quality Tests:** **93 tests** (`not_null`, `unique`, `accepted_values`, `relationships`, `dbt_utils.accepted_range`, `dbt_utils.unique_combination_of_columns`, singular SCD2 active-version uniqueness)
- **Double `dbt build` result:** `PASS=113 WARN=0 ERROR=0 SKIP=0 TOTAL=113` (identical `237,073` fact and snapshot row counts on re-run)

![dbt Run](documents/screenshots/run.png)
![dbt Tests Results 1](documents/screenshots/test.png)
![dbt Tests Results 2](documents/screenshots/test2.png)
![dbt Tests Results 3](documents/screenshots/test3.png)
![dbt Tests Results 4](documents/screenshots/test4.png)

---

## dbt Lineage Graph

Generate local interactive lineage docs or browse the published [static dbt docs](https://abdullahzidan.me/automated-elearning-data-pipeline/dbt-docs/):

```bash
ELEARNING_DUCKDB_PATH="$(pwd)/data/warehouse/elearning.duckdb" \
  uv run dbt docs generate \
  --project-dir local_solution/airflow_home/course-data-pipeline/dbt_project \
  --profiles-dir local_solution/airflow_home/course-data-pipeline/dbt_project
```

![Lineage Graph](documents/screenshots/Lineage_Graph.png)

---

## Reworked Interactive Dashboard (FastAPI + React 19 + Apache ECharts)

The original local BI report (two static Power BI pages archived in `cloud_solution/PowerBI_Dashboard.pbix`) did not expose any of the 5 dbt semantic marts (`sem_*`), had no cross-catalog search, and required Power BI Desktop on Windows. The reworked **Course Intelligence Dashboard** runs locally on macOS, Linux, or Windows on top of a read-only **FastAPI + DuckDB** backend and a **React 19 + Tailwind + Apache ECharts** frontend. All screenshots below were captured live at 2x Retina against the full **237,073-offering / 1.04B-enrollment** DuckDB warehouse.

Launch locally in one command:
```bash
make dashboard-install && make dashboard-build
make dashboard
# Open http://127.0.0.1:8050
```

### 1. Executive Catalog Overview (`#overview`)
Global cross-filters (Platform, Domain, Level, Language, EGP Price Tier) update KPIs, top knowledge domains (click any bar to cross-filter), platform performance comparison, offering formats, and rating distribution in real time.

![Course Intelligence: Executive Catalog Overview](documents/screenshots/ui_overview.png)

### 2. Pricing Economics & Quality Tiers (`#pricing`)
Surfaces `sem_pricing_analysis` and `sem_course_quality_tiers` with EGP tier volume vs. average rating, 100% stacked quality tier shares across platforms, a log-scale EGP price-vs-rating bubble scatter plot, and an hourly-cost breakdown table.

![Course Intelligence: Pricing & Quality Tiers](documents/screenshots/ui_pricing_quality.png)

### 3. Instructors & Domain Intelligence (`#instructors`)
Surfaces `sem_instructor_rankings` (**31,808** multi-course instructors, including **65** cross-platform authors) paired with a log-scaled Domain x Difficulty catalog density heatmap and a sortable, searchable leaderboard.

![Course Intelligence: Instructors & Domain Intelligence](documents/screenshots/ui_instructors.png)

### 4. Course Catalog Explorer & Warehouse Lineage (`#explorer`)
Live faceted search across all **237,073** courses (keyword, platform, domain, level, max EGP budget, min rating), Best-Value Recommendations, and a live DuckDB **Warehouse Lineage & SCD Type 2** view displaying row counts and dbt test counts per table.

![Course Intelligence: Course Catalog & Warehouse Lineage](documents/screenshots/ui_course_explorer.png)

---

## Orchestration with Apache Airflow (Hardened Docker Stack)

The original Airflow DAG ran `dbt_seed >> dbt_snapshot >> dbt_run >> dbt_test`, which broke on an empty database because `offering_snapshot` reads `int_courses_standardized` (created by `dbt_run`). The hardened stack (`local_solution/airflow_home/Dockerfile` and `docker-compose.yml`) pre-bakes `dbt-core`, `dbt-duckdb`, `duckdb`, and `pyarrow` into `apache/airflow:2.9.3`, moves metadata storage to `postgres:16` with `airflow db migrate`, binds host ports strictly to `127.0.0.1`, and runs a fresh-DB-safe task chain:

```
dbt_deps → load_raw_tables → dbt_run_staging_intermediate → dbt_snapshot → dbt_run_marts_semantic → dbt_test
```

Verified live inside Docker via `airflow dags test course_data_pipeline` (`state=success`, `PASS=91 WARN=0 ERROR=0`):

![Hardened Airflow DAG Graph](documents/screenshots/airflow_dag_reworked.png)

---

## Cloud Pipeline (Microsoft Fabric + Power BI)

The original Microsoft Fabric cloud implementation stays intact under [`cloud_solution/`](cloud_solution/):

```
Notebook1 (Ingestion)
    ↓
dbt job1 (Transformation)
    ↓
Semantic model refresh (Power BI)
    ↓
PowerBI_Dashboard (`cloud_solution/PowerBI_Dashboard.pbix`)
```

![Fabric Pipeline](documents/screenshots/Pipelining.png)

---

## Quick Start

### 1. Local Warehouse + Reworked Dashboard (Fastest, No Docker Required)
```bash
# Install Python 3.11 + dbt-duckdb + FastAPI dependencies via uv
make sync

# Load the committed 3.9 MB stratified Parquet sample & build all dbt models + 93 tests
make load-sample
make dbt-build

# (Optional) Load the full 237,073-course catalog from local CSV exports instead:
# make load-full CSV_DIR=/path/to/csv_dir && make dbt-build

# Build and launch the interactive 4-view dashboard on http://127.0.0.1:8050
make dashboard-install
make dashboard-build
make dashboard
```

### 2. Local Orchestration with Airflow + Docker Compose
```bash
cp .env.example .env
AIRFLOW_PORT=8080 make airflow-up
# Open http://127.0.0.1:8080 (default credentials: airflow / airflow)
# Trigger `course_data_pipeline`

# Shut down cleanly when finished
make airflow-down
```

### 3. Run Automated Tests & Linters
```bash
make test   # pytest (hygiene, dbt idempotency + SCD2, Airflow DAG AST/security, FastAPI API)
make lint   # ruff + sqlfluff
```

---

## Verified Full-Catalog Results

| Metric | Verified Value (Full Warehouse) |
|---|---|
| **Platforms unified** | 3 (`Udemy`, `Coursera`, `Udacity`) |
| **Unified offerings (`fact_offerings`)** | **237,073** (`228,541` Udemy · `8,047` Coursera · `485` Udacity) |
| **Total learner enrollments** | **1,040,680,111** (`1.04B`) |
| **Enrollment-weighted avg rating** | **4.13 / 5.00** (`32.1%` rated 4.5+) |
| **Price currency & median** | **EGP**: Udemy `EGP 350` (one-time), Coursera `EGP 1,000/mo`, Udacity `EGP 12,700/mo` |
| **Knowledge domains / languages** | **17** domains · **32** standardized languages |
| **Ranked instructors (`>= 2` courses)** | **31,808** (`65` multi-platform instructors) |
| **Star Schema + Semantic Marts** | **8** dimensions · **1** fact · **1** SCD2 snapshot · **5** semantic marts |
| **Automated dbt data quality tests** | **93** tests (`PASS=113 WARN=0 ERROR=0` across double `dbt build`) |

---

## Preserved DEPI Documentation Archive

All original graduation documentation PDFs, architecture diagrams, and data models are kept under [`documents/`](documents/):

| Document | Purpose |
|---|---|
| [Technical Documentation](./documents/presentation/Technical_Documentation.pdf) | Architecture, dbt layers, and schema design |
| [Cloud Pipeline Documentation](./documents/presentation/Cloud_Pipeline_Documentation.pdf) | Microsoft Fabric deployment guide |
| [User Manual](./documents/presentation/User_Manual.pdf) | Step-by-step operations guide |
| [Data Flow & System Behavior](./documents/presentation/Data_Flow_System_Behavior.pdf) | DFDs, activity, and sequence diagrams |
| [Project Proposal](./documents/presentation/Project_Proposal.pdf) | Business case and objectives |
| [Project Presentation](./documents/presentation/Project_Presentation.pdf) | Final DEPI graduation deck |
| [Power BI Documentation](./documents/presentation/Power%20BI%20documentation.pdf) | Legacy Power BI cloud report guide |
| [Local Pipeline README](./local_solution/course_data_pipeline_README.md) | Deep dive into local DuckDB, dbt, and Airflow |
| [Beginner User Guide](./local_solution/USER_GUIDE.md) | Plain-language walkthrough |

---

## Challenges & Solutions

| Challenge | Solution |
|---|---|
| Inconsistent formats across 3 platforms | Standardization macros (`parse_duration`, `standardize_language`) + `int_courses_standardized` |
| Fresh-DB dbt snapshot dependency cycle | Ordered Airflow DAG (`load_raw_tables → staging/intermediate → snapshot → marts/semantic → test`) and `dbt build` |
| 658.7 MB Udemy CSV exceeding GitHub limits + blank export columns | DuckDB loader strips `Unnamed:*` columns + commits a deterministic 3.9 MB stratified ZSTD Parquet sample for CI |
| UTF-8 / Latin-1 mojibake in scraped course titles | Safe `clean_mojibake` decoder at the API read layer (tested against raw byte fixtures) |
| Course change tracking over time | SCD Type 2 `offering_snapshot` keyed by `platform::course_id` tracking title, description, skills, URL, and EGP price |
| Leaked scraper cookies & runtime `pip install` in containers | Stripped all secrets from git history, env-only `UDEMY_COOKIE`, baked `Dockerfile`, localhost-only ports (`127.0.0.1`) |
| Legacy 2-page static Power BI report missing semantic marts | Reworked 4-view FastAPI + React 19 + Apache ECharts web dashboard querying live DuckDB Star Schema & all 5 `sem_*` marts |

---

## Team

Original **DEPI Data Engineering Graduation Team** behind this project:

| Name | LinkedIn |
| :--- | :--- |
| Mahmoud Ehab | [LinkedIn](https://www.linkedin.com/in/mahmoud-ehab-data) |
| Marwan Abdelmenuem | [LinkedIn](https://www.linkedin.com/in/marwan--abdelmenuem) |
| Amin Ashraf | [LinkedIn](https://www.linkedin.com/in/amin-ashraf) |
| Mariam Ibrahim | [LinkedIn](https://www.linkedin.com/in/mariam--ibrahim) |
| Yomna Mohamed | [LinkedIn](https://www.linkedin.com/in/yomna-mohamed-b357492a7) |
| Abdullah Zidan | [LinkedIn](https://www.linkedin.com/in/abdullah-de) |

**Upstream Original DEPI Repository:** [Mahmoud-E-28/Automated_E-Learning_Data_Pipeline](https://github.com/Mahmoud-E-28/Automated_E-Learning_Data_Pipeline)

---

## Next Steps

- [ ] Automate scheduled weekly scraping refresh with cookie health alerts
- [ ] Add hybrid content/collaborative ML course recommendation model on top of `fact_offerings`
- [ ] Expand ingestion to additional MOOC providers (edX, Pluralsight)
- [ ] Add OpenLineage / OpenMetadata catalog integration

---

## License

MIT License. See [LICENSE](./LICENSE) for details.
