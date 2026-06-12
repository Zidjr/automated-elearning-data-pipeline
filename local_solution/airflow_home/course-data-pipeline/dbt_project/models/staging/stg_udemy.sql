{{ config(materialized='view') }}

with source as (
    select * from {{ source('raw_data', 'udemy_final_data') }}
),

transformed as (
    select
        cast(course_id as varchar) as course_id,
        trim(cast("Course_Title" as varchar)) as title,
        cast("Course_URL" as varchar) as course_url,
        'Udemy' as platform,

        -- Language standardization using macro
        {{ standardize_language('cast("Language" as varchar)') }} as language,

        trim(cast("Description" as varchar)) as description,
        replace(trim(cast("Skills" as varchar)), ' | ', ', ') as skills,
        cast("Level" as varchar) as level,
        trim(cast("Programming_Instructor" as varchar)) as instructor,
        cast("Domain_Name" as varchar) as domain_name,
        coalesce(
            try_cast("Last_Update" as date),
            cast(try_strptime(cast("Last_Update" as varchar), '%m/%d/%Y') as date)
        ) as last_updated,

        -- Duration: keep raw + parsed
        cast("Duration" as varchar) as duration_raw,
        {{ parse_duration('cast("Duration" as varchar)') }} as duration_hours,

        try_cast("No_of_Reviews" as integer) as review_count,
        try_cast("rate" as float) as rating,
        try_cast("Price" as float) as price,
        cast("price model" as varchar) as price_model,
        try_cast("No_of_Students" as integer) as enrolled_students,
        cast("offering_Type" as varchar) as offering_type,
        row_number() over (
            partition by cast(course_id as varchar)
            order by
                coalesce(
                    try_cast("Last_Update" as date),
                    cast(try_strptime(cast("Last_Update" as varchar), '%m/%d/%Y') as date)
                ) desc nulls last,
                trim(cast("Course_Title" as varchar)) asc
        ) as rn
    from source
    where try_cast(course_id as integer) is not null
)

select
    course_id,
    title,
    course_url,
    platform,
    language,
    description,
    skills,
    level,
    instructor,
    domain_name,
    offering_type,
    last_updated,
    duration_raw,
    duration_hours,
    review_count,
    rating,
    price,
    price_model,
    enrolled_students
from transformed
where rn = 1
