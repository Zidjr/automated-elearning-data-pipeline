{{ config(materialized='table') }}

with source as (
    select *
    from {{ ref('int_courses_standardized') }}
    where instructor is not null and trim(instructor) != ''
),

instructor_stats as (
    select
        instructor,
        count(*) as course_count,
        count(distinct platform) as platforms_count,
        string_agg(distinct platform, ', ' order by platform) as platforms,
        string_agg(distinct domain_name, ', ' order by domain_name) as domains,
        round(avg(rating), 2) as avg_rating,
        sum(enrolled_students) as total_students,
        round(avg(enrolled_students), 0) as avg_students_per_course,
        sum(review_count) as total_reviews,
        round(avg(engagement_rate_pct), 2) as avg_engagement_pct,
        round(avg(value_score), 2) as avg_value_score,
        round(avg(weighted_rating), 2) as avg_weighted_rating,
        round(
            (coalesce(avg(rating), 0) * 0.4)
            + (ln(coalesce(sum(enrolled_students), 0) + 1) * 0.3)
            + (coalesce(avg(engagement_rate_pct), 0) * 0.3),
            2
        ) as composite_score
    from source
    group by instructor
    having count(*) >= 2
),

ranked as (
    select
        *,
        row_number() over (
            order by composite_score desc, total_students desc nulls last, instructor asc
        ) as overall_rank,
        ntile(10) over (
            order by composite_score desc, total_students desc nulls last, instructor asc
        ) as decile
    from instructor_stats
)

select * from ranked
