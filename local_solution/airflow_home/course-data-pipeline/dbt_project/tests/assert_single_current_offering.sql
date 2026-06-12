-- Guard SCD Type 2 invariant: at most one active (is_current = true) version per offering_natural_key
select
    offering_natural_key,
    count(*) as active_versions
from {{ ref('dim_offering') }}
where is_current = true
group by offering_natural_key
having count(*) > 1
