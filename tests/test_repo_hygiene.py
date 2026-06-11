"""Repository hygiene and secret-sanitization checks."""

from __future__ import annotations

import re
import subprocess
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]

FORBIDDEN_FILENAMES = {
    ".env",
    "cookie.txt",
    "airflow.db",
    "airflow.cfg",
    "CoffeeData.sql",
    "GeneratedScript.sql",
    "etl_toll_data.py",
    ".DS_Store",
    ".user.yml",
    "tandardize_language.sql",
}

REQUIRED_FILES = [
    ".gitignore",
    ".env.example",
    "LICENSE",
    "Makefile",
    "pyproject.toml",
    ".github/workflows/ci.yml",
    "local_solution/airflow_home/course-data-pipeline/dbt_project/macros/standardize_language.sql",
]

SECRET_PATTERNS = [
    re.compile(r"FERNET_KEY:\s*[A-Za-z0-9_\-]{20,}="),
    re.compile(r"AKIA[0-9A-Z]{16}"),
    re.compile(r"ghp_[A-Za-z0-9]{20,}"),
    re.compile(r"dj_session_id=[A-Za-z0-9]+"),
    re.compile(r"cf_clearance=[A-Za-z0-9._\-]{10,}"),
]


def _iter_repo_files() -> list[Path]:
    result = subprocess.run(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard"],
        cwd=REPO_ROOT,
        check=True,
        capture_output=True,
        text=True,
    )
    paths: list[Path] = []
    for line in result.stdout.splitlines():
        if not line.strip():
            continue
        p = REPO_ROOT / line
        if p.is_file():
            paths.append(p)
    return paths


def test_required_scaffolding_files_exist() -> None:
    missing = [rel for rel in REQUIRED_FILES if not (REPO_ROOT / rel).is_file()]
    assert not missing, f"Missing required scaffolding files: {missing}"


def test_no_forbidden_secrets_or_lab_artifacts() -> None:
    offenders = [
        str(p.relative_to(REPO_ROOT))
        for p in _iter_repo_files()
        if p.name in FORBIDDEN_FILENAMES
    ]
    assert not offenders, f"Forbidden artifacts found in repository: {offenders}"


def test_no_tracked_hardcoded_secret_tokens() -> None:
    hits: list[str] = []
    for path in _iter_repo_files():
        if path.suffix.lower() in {".png", ".jpg", ".jpeg", ".pdf", ".parquet", ".duckdb", ".pbix"}:
            continue
        if "documents" in path.parts or "PowerBI_Dashboard.pbix" in path.parts:
            continue
        if path.name == "test_repo_hygiene.py":
            continue
        text = path.read_text(encoding="utf-8", errors="ignore")
        for pat in SECRET_PATTERNS:
            if pat.search(text):
                hits.append(f"{path.relative_to(REPO_ROOT)} matched {pat.pattern}")
    assert not hits, f"Potential secret material detected: {hits}"


def test_preserved_team_credits_and_documents() -> None:
    readme = (REPO_ROOT / "README.md").read_text(encoding="utf-8")
    for member in [
        "Mahmoud Ehab",
        "Marwan Abdelmenuem",
        "Amin Ashraf",
        "Mariam Ibrahim",
        "Yomna Mohamed",
        "Abdullah Zidan",
    ]:
        assert member in readme, f"Team credit missing from README.md: {member}"
    assert (REPO_ROOT / "documents").is_dir()
    assert (REPO_ROOT / "cloud_solution").is_dir()
