.PHONY: sync load-sample load-full dbt-deps dbt-build dbt-test test lint dashboard-install dashboard-build dashboard airflow-up airflow-down all

REPO_ROOT := $(CURDIR)
DBT_DIR := $(REPO_ROOT)/local_solution/airflow_home/course-data-pipeline/dbt_project
DUCKDB_PATH ?= $(REPO_ROOT)/data/warehouse/elearning.duckdb
DASHBOARD_PORT ?= 8050
AIRFLOW_PORT ?= 8080

sync:
	uv sync --python 3.11

load-sample:
	uv run python -m src.warehouse.load_raw --source sample --db-path "$(DUCKDB_PATH)"

load-full:
	@if [ -z "$(CSV_DIR)" ]; then echo "Usage: make load-full CSV_DIR=/path/to/csv_dir"; exit 1; fi
	uv run python -m src.warehouse.load_raw --source full --csv-dir "$(CSV_DIR)" --db-path "$(DUCKDB_PATH)"

dbt-deps:
	ELEARNING_DUCKDB_PATH="$(DUCKDB_PATH)" uv run dbt deps --project-dir "$(DBT_DIR)" --profiles-dir "$(DBT_DIR)"

dbt-build: dbt-deps
	ELEARNING_DUCKDB_PATH="$(DUCKDB_PATH)" uv run dbt build --project-dir "$(DBT_DIR)" --profiles-dir "$(DBT_DIR)"

dbt-test:
	ELEARNING_DUCKDB_PATH="$(DUCKDB_PATH)" uv run dbt test --project-dir "$(DBT_DIR)" --profiles-dir "$(DBT_DIR)"

test:
	uv run pytest -v

lint:
	uv run ruff check src dashboard tests local_solution/airflow_home/dags
	uv run sqlfluff lint "$(DBT_DIR)/models" --config "$(REPO_ROOT)/.sqlfluff"

dashboard-install:
	cd dashboard/web && pnpm install --frozen-lockfile || pnpm install

dashboard-build:
	cd dashboard/web && pnpm run typecheck && pnpm run build

dashboard:
	ELEARNING_DUCKDB_PATH="$(DUCKDB_PATH)" uv run uvicorn dashboard.api.main:app --host 127.0.0.1 --port $(DASHBOARD_PORT)

airflow-up:
	cd local_solution/airflow_home && AIRFLOW_PORT=$(AIRFLOW_PORT) docker compose up -d --build

airflow-down:
	cd local_solution/airflow_home && docker compose down

all: sync load-sample dbt-build test lint dashboard-build
