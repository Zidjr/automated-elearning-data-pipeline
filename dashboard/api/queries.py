"""Parameterized read-only DuckDB queries for the E-Learning Analytics Dashboard."""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import duckdb

CURRENCY = "EGP"

PRICE_CATEGORY_SQL = """
CASE
    WHEN f.price IS NULL THEN 'Unknown'
    WHEN f.price = 0 THEN 'Free'
    WHEN f.price < 500 THEN 'Cheap'
    WHEN f.price < 2000 THEN 'Medium'
    WHEN f.price < 5000 THEN 'Expensive'
    ELSE 'Premium'
END
"""

PRICE_CATEGORY_ORDER_SQL = """
CASE price_category
    WHEN 'Free' THEN 1
    WHEN 'Cheap' THEN 2
    WHEN 'Medium' THEN 3
    WHEN 'Expensive' THEN 4
    WHEN 'Premium' THEN 5
    ELSE 6
END
"""

QUALITY_TIER_SQL = """
CASE
    WHEN f.rating IS NULL THEN 'Unrated'
    WHEN f.rating >= 4.5 AND f.enrolled_students >= 1000 AND f.engagement_rate_pct >= 1.0 THEN 'Premium'
    WHEN f.rating >= 4.0 AND f.enrolled_students >= 500 THEN 'High'
    WHEN f.rating >= 3.0 THEN 'Medium'
    ELSE 'Low'
END
"""

QUALITY_TIER_ORDER_SQL = """
CASE quality_tier
    WHEN 'Premium' THEN 1
    WHEN 'High' THEN 2
    WHEN 'Medium' THEN 3
    WHEN 'Low' THEN 4
    ELSE 5
END
"""

INSTRUCTOR_SORT_COLUMNS: dict[str, str] = {
    "composite_score": "composite_score DESC, total_students DESC NULLS LAST, instructor ASC",
    "total_students": "total_students DESC NULLS LAST, composite_score DESC, instructor ASC",
    "avg_rating": "avg_rating DESC NULLS LAST, total_students DESC NULLS LAST, instructor ASC",
    "course_count": "course_count DESC, total_students DESC NULLS LAST, instructor ASC",
    "avg_value_score": "avg_value_score DESC NULLS LAST, total_students DESC NULLS LAST, instructor ASC",
}

COURSE_SORT_COLUMNS: dict[str, str] = {
    "value_score": "f.value_score DESC NULLS LAST, f.enrolled_students DESC NULLS LAST, dof.offering_id ASC",
    "weighted_rating": "f.weighted_rating DESC NULLS LAST, f.enrolled_students DESC NULLS LAST, dof.offering_id ASC",
    "enrolled_students": "f.enrolled_students DESC NULLS LAST, f.rating DESC NULLS LAST, dof.offering_id ASC",
    "rating": "f.rating DESC NULLS LAST, f.review_count DESC NULLS LAST, dof.offering_id ASC",
    "price_asc": "f.price ASC NULLS LAST, f.rating DESC NULLS LAST, dof.offering_id ASC",
    "price_desc": "f.price DESC NULLS LAST, f.rating DESC NULLS LAST, dof.offering_id ASC",
}


def _to_number(value: Any, as_int: bool = False) -> int | float | None:
    if value is None:
        return None
    return int(value) if as_int else round(float(value), 2)


_MOJIBAKE_MARKERS = ("â\x80", "â\x84", "â€", "â„", "Ã", "Ä", "Å", "Â")


def clean_mojibake(value: str) -> str:
    """Repair common UTF-8-decoded-as-Latin-1/CP1252 sequences in scraped titles/names."""
    if not any(m in value for m in _MOJIBAKE_MARKERS):
        return value
    for enc in ("latin-1", "cp1252"):
        try:
            repaired = value.encode(enc).decode("utf-8")
            if repaired != value:
                return repaired
        except (UnicodeEncodeError, UnicodeDecodeError):
            continue
    return value


def _rows_to_dicts(cursor: duckdb.DuckDBPyConnection) -> list[dict[str, Any]]:
    cols = [d[0] for d in cursor.description]
    out: list[dict[str, Any]] = []
    for row in cursor.fetchall():
        cleaned = [clean_mojibake(v) if isinstance(v, str) else v for v in row]
        out.append(dict(zip(cols, cleaned, strict=True)))
    return out


@contextmanager
def open_readonly(db_path: Path) -> Iterator[duckdb.DuckDBPyConnection]:
    conn = duckdb.connect(str(db_path), read_only=True)
    try:
        yield conn
    finally:
        conn.close()


def _build_fact_filters(
    platform: str | None = None,
    domain: str | None = None,
    level: str | None = None,
    language: str | None = None,
    price_category: str | None = None,
) -> tuple[str, list[Any]]:
    clauses: list[str] = []
    params: list[Any] = []
    if platform and platform != "All":
        clauses.append("dp.platform_name = ?")
        params.append(platform)
    if domain and domain != "All":
        clauses.append("dd.domain_name = ?")
        params.append(domain)
    if level and level != "All":
        clauses.append("dl.level_name = ?")
        params.append(level)
    if language and language != "All":
        clauses.append("dlang.language_name = ?")
        params.append(language)
    if price_category and price_category != "All":
        clauses.append(f"({PRICE_CATEGORY_SQL}) = ?")
        params.append(price_category)
    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    return where_sql, params


FACT_JOIN_SQL = """
FROM main.fact_offerings f
JOIN main.dim_offering dof ON f.offering_sk = dof.offering_sk
JOIN main.dim_platform dp ON f.platform_id = dp.platform_id
JOIN main.dim_domain dd ON f.domain_id = dd.domain_id
JOIN main.dim_level dl ON f.level_id = dl.level_id
JOIN main.dim_language dlang ON f.language_id = dlang.language_id
JOIN main.dim_instructor di ON f.instructor_id = di.instructor_id
JOIN main.dim_offering_type dot ON f.offering_type_id = dot.offering_type_id
JOIN main.dim_date dt ON f.date_id = dt.date_id
"""


def get_health(db_path: Path) -> dict[str, Any]:
    with open_readonly(db_path) as conn:
        fact_row = conn.execute(
            """
            SELECT
                COUNT(*) AS total_offerings,
                COALESCE(SUM(enrolled_students), 0) AS total_enrolled
            FROM main.fact_offerings
            """
        ).fetchone()
        snap_row = conn.execute(
            """
            SELECT
                COUNT(*) AS snapshot_rows,
                COUNT(*) FILTER (WHERE dbt_valid_to IS NULL) AS active_offerings,
                COUNT(*) FILTER (WHERE dbt_valid_to IS NOT NULL) AS historical_versions,
                CAST(MAX(dbt_valid_from) AS VARCHAR) AS last_snapshot_at
            FROM snapshots.offering_snapshot
            """
        ).fetchone()
        platforms_count = conn.execute("SELECT COUNT(*) FROM main.dim_platform").fetchone()[0]
        domains_count = conn.execute("SELECT COUNT(*) FROM main.dim_domain").fetchone()[0]
        instructors_ranked = conn.execute(
            "SELECT COUNT(*) FROM semantic.sem_instructor_rankings"
        ).fetchone()[0]

    return {
        "status": "ok",
        "currency": CURRENCY,
        "warehouse_name": db_path.name,
        "total_offerings": int(fact_row[0]),
        "total_enrolled": int(fact_row[1]),
        "snapshot_rows": int(snap_row[0]),
        "active_offerings": int(snap_row[1]),
        "historical_versions": int(snap_row[2]),
        "last_snapshot_at": snap_row[3],
        "platforms_count": int(platforms_count),
        "domains_count": int(domains_count),
        "instructors_ranked": int(instructors_ranked),
    }


def get_filters(db_path: Path) -> dict[str, list[str]]:
    with open_readonly(db_path) as conn:
        platforms = [
            r[0]
            for r in conn.execute(
                "SELECT platform_name FROM main.dim_platform ORDER BY platform_name"
            ).fetchall()
        ]
        domains = [
            r[0]
            for r in conn.execute(
                "SELECT domain_name FROM semantic.sem_domain_trends ORDER BY total_enrolled DESC"
            ).fetchall()
        ]
        levels = [
            r[0]
            for r in conn.execute(
                """
                SELECT level_name FROM main.dim_level
                ORDER BY CASE level_name
                    WHEN 'Beginner' THEN 1
                    WHEN 'Intermediate' THEN 2
                    WHEN 'Advanced' THEN 3
                    WHEN 'All Levels' THEN 4
                    ELSE 5
                END
                """
            ).fetchall()
        ]
        languages = [
            r[0]
            for r in conn.execute(
                """
                SELECT dlang.language_name
                FROM main.fact_offerings f
                JOIN main.dim_language dlang ON f.language_id = dlang.language_id
                GROUP BY dlang.language_name
                ORDER BY COUNT(*) DESC, dlang.language_name ASC
                """
            ).fetchall()
        ]
        price_categories = [
            r[0]
            for r in conn.execute(
                f"SELECT price_category FROM semantic.sem_pricing_analysis ORDER BY {PRICE_CATEGORY_ORDER_SQL}"
            ).fetchall()
        ]
        offering_types = [
            r[0]
            for r in conn.execute(
                "SELECT offering_type FROM main.dim_offering_type ORDER BY offering_type"
            ).fetchall()
        ]

    return {
        "platforms": platforms,
        "domains": domains,
        "levels": levels,
        "languages": languages,
        "price_categories": price_categories,
        "offering_types": offering_types,
    }


def get_overview(
    db_path: Path,
    platform: str | None = None,
    domain: str | None = None,
    level: str | None = None,
    language: str | None = None,
    price_category: str | None = None,
) -> dict[str, Any]:
    where_sql, params = _build_fact_filters(platform, domain, level, language, price_category)

    with open_readonly(db_path) as conn:
        kpi_row = conn.execute(
            f"""
            SELECT
                COUNT(*) AS total_courses,
                COALESCE(SUM(f.enrolled_students), 0) AS total_enrolled,
                ROUND(
                    SUM(CASE WHEN f.rating IS NOT NULL AND f.enrolled_students > 0 THEN f.rating * f.enrolled_students END)
                    / NULLIF(SUM(CASE WHEN f.rating IS NOT NULL AND f.enrolled_students > 0 THEN f.enrolled_students END), 0),
                    2
                ) AS weighted_avg_rating,
                ROUND(AVG(f.rating), 2) AS avg_rating,
                ROUND(MEDIAN(f.price), 2) AS median_price_egp,
                ROUND(MEDIAN(f.cost_per_hour), 2) AS median_cost_per_hour_egp,
                COUNT(*) FILTER (WHERE f.price = 0) AS free_courses,
                ROUND(
                    COUNT(*) FILTER (WHERE f.rating >= 4.5) * 100.0 / NULLIF(COUNT(*), 0),
                    1
                ) AS pct_high_rated,
                ROUND(AVG(f.duration_hours), 1) AS avg_duration_hours
            {FACT_JOIN_SQL}
            {where_sql}
            """,
            params,
        ).fetchone()

        platforms = _rows_to_dicts(
            conn.execute(
                f"""
                SELECT
                    dp.platform_name AS platform,
                    COUNT(*) AS total_courses,
                    COALESCE(SUM(f.enrolled_students), 0) AS total_enrolled,
                    ROUND(AVG(f.rating), 2) AS avg_rating,
                    ROUND(MEDIAN(f.rating), 2) AS median_rating,
                    ROUND(AVG(f.price), 2) AS avg_price_egp,
                    ROUND(MEDIAN(f.price), 2) AS median_price_egp,
                    ROUND(AVG(f.duration_hours), 1) AS avg_duration_hours,
                    ROUND(AVG(f.cost_per_hour), 2) AS avg_cost_per_hour_egp,
                    ROUND(AVG(f.value_score), 2) AS avg_value_score,
                    COUNT(*) FILTER (WHERE f.price = 0) AS free_courses,
                    ROUND(COUNT(*) FILTER (WHERE f.rating >= 4.5) * 100.0 / NULLIF(COUNT(*), 0), 1) AS pct_high_rated
                {FACT_JOIN_SQL}
                {where_sql}
                GROUP BY dp.platform_name
                ORDER BY total_courses DESC
                """,
                params,
            )
        )

        domains = _rows_to_dicts(
            conn.execute(
                f"""
                SELECT
                    dd.domain_name,
                    COUNT(*) AS total_courses,
                    COUNT(DISTINCT dp.platform_name) AS platforms_offering,
                    COALESCE(SUM(f.enrolled_students), 0) AS total_enrolled,
                    ROUND(AVG(f.rating), 2) AS avg_rating,
                    ROUND(AVG(f.price), 2) AS avg_price_egp,
                    ROUND(AVG(f.duration_hours), 1) AS avg_duration_hours,
                    ROUND(AVG(f.value_score), 2) AS avg_value_score,
                    ROUND(COUNT(*) FILTER (WHERE f.rating >= 4.0) * 100.0 / NULLIF(COUNT(*), 0), 1) AS pct_rated_4_plus
                {FACT_JOIN_SQL}
                {where_sql}
                GROUP BY dd.domain_name
                ORDER BY total_enrolled DESC, total_courses DESC
                """,
                params,
            )
        )

        offering_types = _rows_to_dicts(
            conn.execute(
                f"""
                SELECT
                    dot.offering_type,
                    COUNT(*) AS total_courses,
                    COALESCE(SUM(f.enrolled_students), 0) AS total_enrolled,
                    ROUND(AVG(f.rating), 2) AS avg_rating,
                    ROUND(AVG(f.price), 2) AS avg_price_egp
                {FACT_JOIN_SQL}
                {where_sql}
                GROUP BY dot.offering_type
                ORDER BY total_enrolled DESC, total_courses DESC
                """,
                params,
            )
        )

        rating_distribution = _rows_to_dicts(
            conn.execute(
                f"""
                WITH bucketed AS (
                    SELECT
                        CASE
                            WHEN f.rating IS NULL THEN 'Unrated'
                            WHEN f.rating < 3.0 THEN '< 3.0'
                            WHEN f.rating < 3.5 THEN '3.0-3.5'
                            WHEN f.rating < 4.0 THEN '3.5-4.0'
                            WHEN f.rating < 4.5 THEN '4.0-4.5'
                            ELSE '4.5-5.0'
                        END AS bucket,
                        CASE
                            WHEN f.rating IS NULL THEN 6
                            WHEN f.rating < 3.0 THEN 1
                            WHEN f.rating < 3.5 THEN 2
                            WHEN f.rating < 4.0 THEN 3
                            WHEN f.rating < 4.5 THEN 4
                            ELSE 5
                        END AS sort_order
                    {FACT_JOIN_SQL}
                    {where_sql}
                )
                SELECT bucket, COUNT(*) AS count
                FROM bucketed
                GROUP BY bucket, sort_order
                ORDER BY sort_order ASC
                """,
                params,
            )
        )

    return {
        "kpis": {
            "currency": CURRENCY,
            "total_courses": int(kpi_row[0]),
            "total_enrolled": int(kpi_row[1]),
            "weighted_avg_rating": _to_number(kpi_row[2]),
            "avg_rating": _to_number(kpi_row[3]),
            "median_price_egp": _to_number(kpi_row[4]),
            "median_cost_per_hour_egp": _to_number(kpi_row[5]),
            "free_courses": int(kpi_row[6]),
            "pct_high_rated": _to_number(kpi_row[7]) or 0.0,
            "avg_duration_hours": _to_number(kpi_row[8]),
        },
        "platforms": platforms,
        "domains": domains,
        "offering_types": offering_types,
        "rating_distribution": rating_distribution,
    }


def get_pricing_quality(
    db_path: Path,
    platform: str | None = None,
    domain: str | None = None,
    level: str | None = None,
) -> dict[str, Any]:
    where_sql, params = _build_fact_filters(platform=platform, domain=domain, level=level)

    with open_readonly(db_path) as conn:
        if not where_sql:
            pricing_tiers = _rows_to_dicts(
                conn.execute(
                    f"""
                    SELECT
                        price_category,
                        course_count,
                        pct_of_total,
                        avg_rating,
                        avg_price AS avg_price_egp,
                        min_price AS min_price_egp,
                        max_price AS max_price_egp,
                        total_enrolled,
                        avg_enrolled,
                        avg_duration_hours,
                        avg_cost_per_hour AS avg_cost_per_hour_egp,
                        avg_value_score,
                        avg_engagement_pct,
                        subscription_count,
                        one_time_count
                    FROM semantic.sem_pricing_analysis
                    ORDER BY {PRICE_CATEGORY_ORDER_SQL}
                    """
                )
            )
        else:
            pricing_tiers = _rows_to_dicts(
                conn.execute(
                    f"""
                    WITH categorized AS (
                        SELECT
                            {PRICE_CATEGORY_SQL} AS price_category,
                            f.rating,
                            f.price,
                            f.enrolled_students,
                            f.duration_hours,
                            f.cost_per_hour,
                            f.value_score,
                            f.engagement_rate_pct,
                            f.price_model
                        {FACT_JOIN_SQL}
                        {where_sql}
                    ),
                    grouped AS (
                        SELECT
                            price_category,
                            COUNT(*) AS course_count,
                            ROUND(AVG(rating), 2) AS avg_rating,
                            ROUND(AVG(price), 2) AS avg_price_egp,
                            ROUND(MIN(price), 2) AS min_price_egp,
                            ROUND(MAX(price), 2) AS max_price_egp,
                            COALESCE(SUM(enrolled_students), 0) AS total_enrolled,
                            ROUND(AVG(enrolled_students), 0) AS avg_enrolled,
                            ROUND(AVG(duration_hours), 1) AS avg_duration_hours,
                            ROUND(AVG(cost_per_hour), 2) AS avg_cost_per_hour_egp,
                            ROUND(AVG(value_score), 2) AS avg_value_score,
                            ROUND(AVG(engagement_rate_pct), 2) AS avg_engagement_pct,
                            COUNT(*) FILTER (WHERE price_model = 'Subscription') AS subscription_count,
                            COUNT(*) FILTER (WHERE price_model = 'One Time') AS one_time_count
                        FROM categorized
                        GROUP BY price_category
                    )
                    SELECT
                        g.*,
                        ROUND(g.course_count * 100.0 / NULLIF(SUM(g.course_count) OVER (), 0), 1) AS pct_of_total
                    FROM grouped g
                    ORDER BY {PRICE_CATEGORY_ORDER_SQL}
                    """,
                    params,
                )
            )

        quality_by_platform = _rows_to_dicts(
            conn.execute(
                f"""
                WITH tiered AS (
                    SELECT
                        dp.platform_name AS platform,
                        {QUALITY_TIER_SQL} AS quality_tier,
                        f.rating,
                        f.price,
                        f.enrolled_students,
                        f.value_score,
                        f.duration_hours
                    {FACT_JOIN_SQL}
                    {where_sql}
                ),
                grouped AS (
                    SELECT
                        platform,
                        quality_tier,
                        COUNT(*) AS course_count,
                        ROUND(AVG(rating), 2) AS avg_rating,
                        ROUND(AVG(price), 2) AS avg_price_egp,
                        COALESCE(SUM(enrolled_students), 0) AS total_enrolled,
                        ROUND(AVG(value_score), 2) AS avg_value_score,
                        ROUND(AVG(duration_hours), 1) AS avg_duration_hours
                    FROM tiered
                    GROUP BY platform, quality_tier
                )
                SELECT
                    g.*,
                    ROUND(
                        g.course_count * 100.0 / NULLIF(SUM(g.course_count) OVER (PARTITION BY g.platform), 0),
                        1
                    ) AS pct_of_platform
                FROM grouped g
                ORDER BY g.platform ASC, {QUALITY_TIER_ORDER_SQL} ASC
                """,
                params,
            )
        )

        # Deterministic top-enrolled sample across platforms for Price vs Rating scatter
        scatter_where = f"{where_sql} AND " if where_sql else "WHERE "
        value_scatter = _rows_to_dicts(
            conn.execute(
                f"""
                WITH ranked AS (
                    SELECT
                        dof.title,
                        dp.platform_name AS platform,
                        dd.domain_name,
                        ROUND(f.price, 2) AS price_egp,
                        ROUND(f.rating, 2) AS rating,
                        f.enrolled_students,
                        ROUND(f.duration_hours, 1) AS duration_hours,
                        ROUND(f.value_score, 2) AS value_score,
                        ROUND(f.cost_per_hour, 2) AS cost_per_hour_egp,
                        ROW_NUMBER() OVER (
                            PARTITION BY dp.platform_name
                            ORDER BY f.enrolled_students DESC NULLS LAST, dof.offering_id ASC
                        ) AS platform_rn
                    {FACT_JOIN_SQL}
                    {scatter_where} f.rating IS NOT NULL
                        AND f.price IS NOT NULL
                        AND f.price > 0
                        AND f.enrolled_students > 0
                )
                SELECT
                    title,
                    platform,
                    domain_name,
                    price_egp,
                    rating,
                    enrolled_students,
                    duration_hours,
                    value_score,
                    cost_per_hour_egp
                FROM ranked
                WHERE platform_rn <= 60
                ORDER BY enrolled_students DESC
                LIMIT 180
                """,
                params,
            )
        )

    return {
        "currency": CURRENCY,
        "pricing_tiers": pricing_tiers,
        "quality_by_platform": quality_by_platform,
        "value_scatter": value_scatter,
    }


def get_instructors(
    db_path: Path,
    search: str | None = None,
    platform: str | None = None,
    min_courses: int = 2,
    sort_by: str = "composite_score",
    page: int = 1,
    page_size: int = 20,
) -> dict[str, Any]:
    order_clause = INSTRUCTOR_SORT_COLUMNS[sort_by]
    clauses: list[str] = ["course_count >= ?"]
    params: list[Any] = [min_courses]

    if search and search.strip():
        clauses.append("(LOWER(instructor) LIKE ? OR LOWER(domains) LIKE ?)")
        like_term = f"%{search.strip().lower()}%"
        params.extend([like_term, like_term])
    if platform and platform != "All":
        clauses.append("LOWER(platforms) LIKE ?")
        params.append(f"%{platform.lower()}%")

    where_sql = f"WHERE {' AND '.join(clauses)}"
    offset = (page - 1) * page_size

    with open_readonly(db_path) as conn:
        summary_row = conn.execute(
            f"""
            SELECT
                COUNT(*) AS total_ranked_instructors,
                COUNT(*) FILTER (WHERE platforms_count > 1) AS multi_platform_instructors,
                ROUND(MIN(composite_score) FILTER (WHERE decile = 1), 2) AS top_decile_cutoff,
                COALESCE(SUM(total_students), 0) AS total_students_covered
            FROM semantic.sem_instructor_rankings
            {where_sql}
            """,
            params,
        ).fetchone()

        items = _rows_to_dicts(
            conn.execute(
                f"""
                SELECT
                    overall_rank,
                    decile,
                    instructor,
                    course_count,
                    platforms_count,
                    platforms,
                    domains,
                    avg_rating,
                    total_students,
                    avg_students_per_course,
                    total_reviews,
                    avg_engagement_pct,
                    avg_value_score,
                    avg_weighted_rating,
                    composite_score
                FROM semantic.sem_instructor_rankings
                {where_sql}
                ORDER BY {order_clause}
                LIMIT ? OFFSET ?
                """,
                [*params, page_size, offset],
            )
        )

        # Domain x Difficulty matrix for intelligence heatmap
        matrix_where = "WHERE dp.platform_name = ?" if platform and platform != "All" else ""
        matrix_params = [platform] if platform and platform != "All" else []
        domain_level_matrix = _rows_to_dicts(
            conn.execute(
                f"""
                SELECT
                    dd.domain_name,
                    dl.level_name AS level,
                    COUNT(*) AS course_count,
                    COALESCE(SUM(f.enrolled_students), 0) AS total_enrolled,
                    ROUND(AVG(f.rating), 2) AS avg_rating,
                    ROUND(AVG(f.price), 2) AS avg_price_egp
                {FACT_JOIN_SQL}
                {matrix_where}
                GROUP BY dd.domain_name, dl.level_name
                ORDER BY dd.domain_name ASC, dl.level_name ASC
                """,
                matrix_params,
            )
        )

    return {
        "currency": CURRENCY,
        "total": int(summary_row[0]),
        "page": page,
        "page_size": page_size,
        "summary": {
            "total_ranked_instructors": int(summary_row[0]),
            "multi_platform_instructors": int(summary_row[1]),
            "top_decile_cutoff": _to_number(summary_row[2]),
            "total_students_covered": int(summary_row[3]),
        },
        "items": items,
        "domain_level_matrix": domain_level_matrix,
    }


def get_courses(
    db_path: Path,
    search: str | None = None,
    platform: str | None = None,
    domain: str | None = None,
    level: str | None = None,
    language: str | None = None,
    max_price: float | None = None,
    min_rating: float | None = None,
    max_hours: float | None = None,
    sort_by: str = "value_score",
    page: int = 1,
    page_size: int = 25,
) -> dict[str, Any]:
    order_clause = COURSE_SORT_COLUMNS[sort_by]
    clauses: list[str] = []
    params: list[Any] = []

    if search and search.strip():
        clauses.append(
            "(LOWER(dof.title) LIKE ? OR LOWER(COALESCE(dof.skills, '')) LIKE ? OR LOWER(di.instructor_name) LIKE ?)"
        )
        like_term = f"%{search.strip().lower()}%"
        params.extend([like_term, like_term, like_term])
    if platform and platform != "All":
        clauses.append("dp.platform_name = ?")
        params.append(platform)
    if domain and domain != "All":
        clauses.append("dd.domain_name = ?")
        params.append(domain)
    if level and level != "All":
        clauses.append("dl.level_name = ?")
        params.append(level)
    if language and language != "All":
        clauses.append("dlang.language_name = ?")
        params.append(language)
    if max_price is not None:
        clauses.append("(f.price IS NULL OR f.price <= ?)")
        params.append(max_price)
    if min_rating is not None:
        clauses.append("f.rating >= ?")
        params.append(min_rating)
    if max_hours is not None:
        clauses.append("(f.duration_hours IS NULL OR f.duration_hours <= ?)")
        params.append(max_hours)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    offset = (page - 1) * page_size

    select_cols = f"""
        dof.offering_id,
        dof.title,
        dof.course_url,
        dof.skills,
        dp.platform_name AS platform,
        dd.domain_name,
        dl.level_name AS level,
        dlang.language_name AS language,
        di.instructor_name AS instructor,
        dot.offering_type,
        CAST(dt.full_date AS VARCHAR) AS last_updated,
        ROUND(f.price, 2) AS price_egp,
        {PRICE_CATEGORY_SQL} AS price_category,
        ROUND(f.rating, 2) AS rating,
        f.review_count,
        f.enrolled_students,
        ROUND(f.duration_hours, 1) AS duration_hours,
        ROUND(f.cost_per_hour, 2) AS cost_per_hour_egp,
        ROUND(f.weighted_rating, 2) AS weighted_rating,
        ROUND(f.value_score, 2) AS value_score
    """

    with open_readonly(db_path) as conn:
        total = conn.execute(
            f"SELECT COUNT(*) {FACT_JOIN_SQL} {where_sql}",
            params,
        ).fetchone()[0]

        items = _rows_to_dicts(
            conn.execute(
                f"""
                SELECT {select_cols}
                {FACT_JOIN_SQL}
                {where_sql}
                ORDER BY {order_clause}
                LIMIT ? OFFSET ?
                """,
                [*params, page_size, offset],
            )
        )

        bv_extra = "f.rating >= 4.3 AND f.enrolled_students >= 1000 AND f.value_score IS NOT NULL"
        bv_where = f"{where_sql} AND {bv_extra}" if where_sql else f"WHERE {bv_extra}"
        best_value = _rows_to_dicts(
            conn.execute(
                f"""
                SELECT {select_cols}
                {FACT_JOIN_SQL}
                {bv_where}
                ORDER BY f.value_score DESC, f.weighted_rating DESC, dof.offering_id ASC
                LIMIT 4
                """,
                params,
            )
        )

    return {
        "currency": CURRENCY,
        "total": int(total),
        "page": page,
        "page_size": page_size,
        "items": items,
        "best_value": best_value,
    }


def get_warehouse_lineage(db_path: Path) -> dict[str, Any]:
    with open_readonly(db_path) as conn:
        catalog = conn.execute(
            """
            SELECT table_schema, table_name, table_type
            FROM information_schema.tables
            WHERE table_schema IN ('main', 'snapshots', 'semantic')
            ORDER BY
                CASE table_schema
                    WHEN 'main' THEN 1
                    WHEN 'snapshots' THEN 2
                    WHEN 'semantic' THEN 3
                END,
                table_type ASC,
                table_name ASC
            """
        ).fetchall()

        tables: list[dict[str, Any]] = []
        for schema_name, table_name, table_type in catalog:
            row_count = conn.execute(
                f'SELECT COUNT(*) FROM "{schema_name}"."{table_name}"'
            ).fetchone()[0]
            if table_name.endswith("_final_data"):
                layer = "Raw"
            elif table_name.startswith("stg_"):
                layer = "Staging"
            elif table_name.startswith("int_"):
                layer = "Intermediate"
            elif schema_name == "snapshots":
                layer = "SCD Type 2 Snapshot"
            elif table_name.startswith("dim_"):
                layer = "Star Dimension"
            elif table_name.startswith("fact_"):
                layer = "Star Fact"
            elif schema_name == "semantic":
                layer = "Semantic Mart"
            else:
                layer = "Other"

            tables.append(
                {
                    "schema": schema_name,
                    "table": table_name,
                    "type": "VIEW" if "VIEW" in table_type else "TABLE",
                    "layer": layer,
                    "row_count": int(row_count),
                }
            )

        scd_row = conn.execute(
            """
            SELECT
                COUNT(*) AS total_snapshot_rows,
                COUNT(*) FILTER (WHERE is_current) AS current_offerings,
                COUNT(*) FILTER (WHERE NOT is_current) AS historical_versions,
                COUNT(DISTINCT offering_natural_key) AS distinct_tracked_offerings,
                CAST(MAX(effective_from) AS VARCHAR) AS latest_valid_from
            FROM main.dim_offering
            """
        ).fetchone()

    return {
        "warehouse_name": db_path.name,
        "tables": tables,
        "scd2": {
            "total_snapshot_rows": int(scd_row[0]),
            "current_offerings": int(scd_row[1]),
            "historical_versions": int(scd_row[2]),
            "distinct_tracked_offerings": int(scd_row[3]),
            "latest_valid_from": scd_row[4],
        },
        "dbt_tests_configured": 93,
    }
