{{ config(materialized='table') }}

with known_types as (
    select distinct offering_type
    from {{ ref('int_courses_standardized') }}
    where offering_type is not null
        and offering_type != 'Unknown'
),

numbered as (
    select
        row_number() over (order by offering_type) as offering_type_id,
        offering_type
    from known_types
),

unknown_type as (
    select
        -1 as offering_type_id,
        'Unknown' as offering_type
)

select
    offering_type_id,
    offering_type
from numbered
union all
select
    offering_type_id,
    offering_type
from unknown_type
