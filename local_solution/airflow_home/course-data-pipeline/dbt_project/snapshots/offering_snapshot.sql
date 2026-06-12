{% snapshot offering_snapshot %}

{{
    config(
        target_schema='snapshots',
        unique_key='offering_natural_key',
        strategy='check',
        check_cols=['title', 'description', 'skills', 'course_url', 'price']
    )
}}

select
    offering_natural_key,
    course_id,
    platform,
    title,
    description,
    skills,
    course_url,
    price
from {{ ref('int_courses_standardized') }}

{% endsnapshot %}
