{{ config(materialized='table') }}

select
    row_number() over (
        order by offering_natural_key, dbt_valid_from
    ) as offering_sk,
    offering_natural_key,
    course_id as offering_id,
    platform,
    title,
    description,
    skills,
    course_url,
    price,
    dbt_valid_from as effective_from,
    dbt_valid_to as effective_to,
    dbt_valid_to is null as is_current
from {{ ref('offering_snapshot') }}
