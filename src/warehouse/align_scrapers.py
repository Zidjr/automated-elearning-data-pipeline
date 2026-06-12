"""Schema alignment helpers mapping raw scraper CSVs to dbt staging schemas."""

from __future__ import annotations

import re

import pandas as pd

_REVIEWS_RATING_RE = re.compile(
    r"^\s*([0-9][0-9,]*)\s*(?:\(\s*avg\s+([0-9]+(?:\.[0-9]+)?)\s*\))?",
    re.IGNORECASE,
)


def _parse_reviews_and_rating(value: object) -> tuple[int | None, float | None]:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return None, None
    text = str(value).strip()
    if not text:
        return None, None
    match = _REVIEWS_RATING_RE.match(text)
    if not match:
        return None, None
    reviews = int(match.group(1).replace(",", ""))
    rating = float(match.group(2)) if match.group(2) is not None else None
    return reviews, rating


def _drop_unnamed(df: pd.DataFrame) -> pd.DataFrame:
    return df.loc[:, ~df.columns.str.startswith("Unnamed")].copy()


def align_coursera_df(df: pd.DataFrame) -> pd.DataFrame:
    """Align Coursera scraper output strictly to ``stg_coursera.sql`` input columns."""
    out = _drop_unnamed(df)
    out = out.rename(
        columns={
            "Skills": "Skill",
            "Programming Instructor": "Instructor",
            "Last Update": "Last_Update",
            "Type of Course": "Type_of_Course",
            "No. of Reviews": "No. of Reviews",
        }
    )

    if "No. of Reviews / Ratings" in out.columns:
        parsed = out["No. of Reviews / Ratings"].apply(_parse_reviews_and_rating)
        if "No. of Reviews" not in out.columns:
            out["No. of Reviews"] = [p[0] for p in parsed]
        if "Rating" not in out.columns:
            out["Rating"] = [p[1] for p in parsed]

    defaults: dict[str, object] = {
        "Skill": "",
        "Domain_Name": "Other",
        "Price": "1000",
        "Price_Model": "Monthly_Subscription",
        "Rating": None,
        "No. of Reviews": None,
        "No. of Students enrolled": None,
        "Instructor": "",
        "Last_Update": "",
        "Type_of_Course": "single course",
        "Duration": "",
    }
    for col, default in defaults.items():
        if col not in out.columns:
            out[col] = default

    if "course_id" in out.columns:
        out = out.drop_duplicates(subset=["course_id"], keep="last").reset_index(drop=True)
    return out


def align_udacity_df(df: pd.DataFrame) -> pd.DataFrame:
    """Align Udacity scraper output strictly to ``stg_udacity.sql`` input columns."""
    out = _drop_unnamed(df)

    if "No. of Reviews / Ratings" in out.columns:
        parsed = out["No. of Reviews / Ratings"].apply(_parse_reviews_and_rating)
        out["Review_Count"] = [p[0] for p in parsed]
        out["Avg_Rating"] = [p[1] for p in parsed]

    out = out.rename(
        columns={
            "Skills": "Skill",
            "No. of Students enrolled": "enrolled_students",
            "Type of Course": "offering_type",
            "Duration": "Duration_Hours",
            "Price": "Price_Model",
        }
    )

    defaults: dict[str, object] = {
        "monthly_price": "12700",
        "offering_type": "Course",
        "Avg_Rating": None,
        "Review_Count": None,
        "Best_Category": "Other",
        "enrolled_students": None,
    }
    for col, default in defaults.items():
        if col not in out.columns:
            out[col] = default

    if "course_id" in out.columns:
        out = out.drop_duplicates(subset=["course_id"], keep="last").reset_index(drop=True)
    return out


def align_udemy_df(df: pd.DataFrame) -> pd.DataFrame:
    """Align Udemy scraper output strictly to ``stg_udemy.sql`` input columns."""
    out = _drop_unnamed(df)
    out = out.rename(columns={"No_of_Students_enrolled": "No_of_Students"})

    if "offering_Type" not in out.columns:
        out["offering_Type"] = "Course"
    if "rate" not in out.columns:
        out["rate"] = None
    if "Domain_Name" not in out.columns:
        out["Domain_Name"] = out["Type_of_Course"] if "Type_of_Course" in out.columns else "Other"
    if "price model" not in out.columns:
        price_col = out["Price"] if "Price" in out.columns else pd.Series([""] * len(out))
        out["price model"] = price_col.apply(
            lambda p: "Free" if str(p).strip().lower() in ("free", "0", "0.0", "") else "One Time"
        )

    if "course_id" in out.columns:
        out = out.drop_duplicates(subset=["course_id"], keep="last").reset_index(drop=True)
    return out
