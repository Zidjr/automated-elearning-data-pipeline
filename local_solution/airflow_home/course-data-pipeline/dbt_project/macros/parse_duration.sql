{% macro parse_duration(column_name) %}
    case
        when {{ column_name }} is null then null
        when trim(cast({{ column_name }} as varchar)) = '' then null

        -- Compound or single hours + minutes (e.g. "1 hour 30 minutes", "45 mins", "18 hours")
        when lower(cast({{ column_name }} as varchar)) like '%hour%'
            or lower(cast({{ column_name }} as varchar)) like '%hr%'
            or lower(cast({{ column_name }} as varchar)) like '%minute%'
            or lower(cast({{ column_name }} as varchar)) like '%min%'
            then nullif(
                round(
                    coalesce(
                        try_cast(
                            regexp_extract(
                                lower(cast({{ column_name }} as varchar)),
                                '([0-9]+(?:\.[0-9]+)?)\s*(?:hours?|hrs?)',
                                1
                            ) as float
                        ),
                        0.0
                    )
                    + coalesce(
                        try_cast(
                            regexp_extract(
                                lower(cast({{ column_name }} as varchar)),
                                '([0-9]+(?:\.[0-9]+)?)\s*(?:minutes?|mins?)',
                                1
                            ) as float
                        ),
                        0.0
                    ) / 60.0,
                    2
                ),
                0.0
            )

        -- Plain numeric (assumed hours)
        when regexp_matches(trim(cast({{ column_name }} as varchar)), '^[0-9]+(?:\.[0-9]+)?$')
            then try_cast(trim(cast({{ column_name }} as varchar)) as float)

        else null
    end
{% endmacro %}
