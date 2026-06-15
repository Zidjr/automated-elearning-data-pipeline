# Course Data Pipeline: Beginner's User Guide

This guide explains what the Automated E-Learning Data Pipeline does in plain language and shows how to run both the **Interactive Course Intelligence Dashboard** and the **Apache Airflow** pipeline locally.

---

## What Is This Project?

If you pull course data from **Coursera**, **Udemy**, and **Udacity**, each site structures it differently:
- Udemy lists durations in minutes or hours with one-time EGP course prices.
- Coursera and Udacity use monthly EGP subscriptions and different level/category labels.

This project cleans and aligns all three catalogs (**237,073** full-catalog offerings) into a single DuckDB warehouse. It checks the output with **93 automated quality tests**, tracks price and title changes over time (SCD Type 2), and powers an interactive 4-view web dashboard.

---

## What Does the Pipeline Do?

1. **The Loader (`load_raw_tables`):** Loads either the built-in 3-platform sample (`data/sample/*.parquet`) or full CSV exports into DuckDB.
2. **The Translator (`staging` & `intermediate`):** Converts durations into hours, standardizes 32 languages and 5 difficulty levels, and groups EGP prices from `Free` up to `Premium`.
3. **The Historian (`offering_snapshot`):** Tracks changes to course titles, descriptions, skills, URLs, and EGP prices without erasing past versions.
4. **The Organizer (`marts` & `semantic`):** Builds an 8-dimension Star Schema plus 5 ready-to-query analytics tables.
5. **The Quality Inspector (`dbt test`):** Runs **93 automated checks** to catch broken links, missing keys, or out-of-range ratings.

---

## How to Run the Dashboard (Recommended First Step)

From the project root folder:

```bash
# 1. Install Python dependencies
make sync

# 2. Load the built-in sample dataset and build the warehouse
make load-sample
make dbt-build

# 3. Build and launch the interactive 4-view web dashboard
make dashboard-install
make dashboard-build
make dashboard
```

Open **[http://127.0.0.1:8050](http://127.0.0.1:8050)** in your browser to explore:
- **Overview:** Cross-filtered catalog KPIs, top domains, and platform comparison.
- **Pricing & Quality:** EGP pricing brackets, quality tier breakdowns, and price-vs-rating value scatter.
- **Instructors & Domains:** Ranked instructor leaderboard and domain-by-difficulty density heatmap.
- **Course Explorer:** Keyword and budget search across the catalog plus live DuckDB Warehouse Lineage and SCD Type 2 status.

---

## How to Run the Apache Airflow Control Panel (Docker)

### Step 1: Start the Engine
Make sure Docker Desktop is running, then from the repository root run:
```bash
AIRFLOW_PORT=8080 make airflow-up
```
*(If port 8080 is already busy on your machine, pick another port such as `AIRFLOW_PORT=8081 make airflow-up`.)*

### Step 2: Open Airflow
1. Visit **[http://127.0.0.1:8080](http://127.0.0.1:8080)** in your browser.
2. Sign in with the default local credentials (`airflow` / `airflow`, configurable in `.env`).

### Step 3: Trigger the Pipeline
1. Locate **`course_data_pipeline`**.
2. Click the **Play** button and select **Trigger DAG**.
3. Wait for all 6 stages to turn dark green: `dbt_deps` → `load_raw_tables` → `dbt_run_staging_intermediate` → `dbt_snapshot` → `dbt_run_marts_semantic` → `dbt_test`.

### Step 4: Shut Down Cleanly
```bash
make airflow-down
```
