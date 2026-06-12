{{ config(materialized='table') }}

with known_instructors as (
    select distinct instructor as instructor_name
    from {{ ref('int_courses_standardized') }}
    where instructor is not null
        and instructor != 'Unknown Instructor'
),

numbered as (
    select
        row_number() over (order by instructor_name) as instructor_id,
        instructor_name
    from known_instructors
),

unknown_instructor as (
    select
        -1 as instructor_id,
        'Unknown Instructor' as instructor_name
)

select
    instructor_id,
    instructor_name
from numbered
union all
select
    instructor_id,
    instructor_name
from unknown_instructor
