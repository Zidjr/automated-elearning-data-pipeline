{{ config(materialized='view') }}

with combined as (

    select *
    from {{ ref('int_courses_combined') }}

),

enriched as (

    select

        -- Identifiers & descriptive fields
        concat(platform, '::', course_id) as offering_natural_key,
        course_id,
        platform,
        title,
        course_url,
        description,
        skills,
        nullif(trim(instructor), '') as instructor,
        coalesce(nullif(trim(language), ''), 'Other / Unknown') as language,
        coalesce(nullif(trim(domain_name), ''), 'Uncategorized') as domain_name,

        -- Level standardization
        case
            when lower(trim(level)) in ('beginner', 'beginner level', 'introductory') then 'Beginner'
            when lower(trim(level)) in ('intermediate', 'intermediate level') then 'Intermediate'
            when lower(trim(level)) in ('advanced', 'expert', 'advanced level') then 'Advanced'
            when lower(trim(level)) in ('all levels', 'all', 'mixed') then 'All Levels'
            else 'Unknown'
        end as level,

        -- Numeric fields
        rating,
        review_count,
        enrolled_students,
        price,

        -- Price model standardization
        case
            when lower(trim(price_model)) in ('subscription', 'monthly_subscription')
                then 'Subscription'
            when lower(trim(price_model)) = 'one time'
                then 'One Time'
            else 'Unknown'
        end as price_model,

        duration_hours,
        duration_raw,

        -- Price category (all prices in EGP)
        case
            when price is null then 'Unknown'
            when price = 0 then 'Free'
            when price < 500 then 'Cheap'
            when price < 2000 then 'Medium'
            when price < 5000 then 'Expensive'
            else 'Premium'
        end as price_category,

        -- Duration category
        case
            when duration_hours is null then 'Unknown'
            when duration_hours < 5 then 'Short'
            when duration_hours < 20 then 'Medium'
            when duration_hours < 50 then 'Long'
            else 'Extensive'
        end as duration_category,

        -- Popularity score
        case
            when rating is null or enrolled_students is null then null
            else round(rating * ln(enrolled_students + 1), 2)
        end as popularity_score,

        -- Engagement rate
        case
            when enrolled_students is null or enrolled_students = 0 then null
            when review_count is null then 0
            else round(
                (cast(review_count as float) / enrolled_students) * 100,
                2
            )
        end as engagement_rate_pct,

        -- Weighted rating
        case
            when rating is null then null
            else round(
                rating * ln(coalesce(review_count, 0) + 1),
                2
            )
        end as weighted_rating,

        -- Cost per learning hour (EGP / hr)
        case
            when price is null
                or duration_hours is null
                or duration_hours = 0
                then null
            else round(price / duration_hours, 2)
        end as cost_per_hour,

        -- Offering type
        coalesce(nullif(trim(offering_type), ''), 'Unknown') as offering_type,

        -- Estimated total cost (EGP)
        case
            when price is null
                or duration_hours is null
                then null
            when lower(trim(price_model)) = 'one time'
                then price
            when lower(trim(price_model)) in ('subscription', 'monthly_subscription')
                then round(
                    price * ceil(duration_hours / 40.0),
                    2
                )
            else price
        end as estimated_total_cost,

        last_updated

    from combined

),

final as (

    select
        *,
        -- Value score
        case
            when estimated_total_cost is null
                or estimated_total_cost = 0
                or rating is null
                or enrolled_students is null
                then null
            else round(
                (rating * ln(enrolled_students + 1)) / estimated_total_cost,
                2
            )
        end as value_score
    from enriched

)

select *
from final
