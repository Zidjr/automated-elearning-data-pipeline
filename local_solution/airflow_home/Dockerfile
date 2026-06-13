FROM apache/airflow:2.9.3

USER airflow

RUN pip install --no-cache-dir \
    "dbt-core>=1.8,<1.10" \
    "dbt-duckdb>=1.8,<1.10" \
    "duckdb>=1.1,<1.3" \
    "pandas>=2.2,<3.0" \
    "pyarrow>=17.0,<21.0" \
    "tqdm>=4.66,<5.0"
