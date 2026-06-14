"""Frontend XSS escaping, URL validation, and sidebar error-handling tests."""

from __future__ import annotations

import subprocess
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
WEB_SRC = REPO_ROOT / "dashboard" / "web" / "src"


def test_escape_html_and_safe_http_url_helpers() -> None:
    api_ts = WEB_SRC / "api.ts"
    script = f"""
    import {{ escapeHtml, safeHttpUrl }} from {str(api_ts)!r};
    const xss = escapeHtml('<img src=x onerror="alert(1)"> & \\'test\\'');
    if (xss.includes('<img') || xss.includes('"') || !xss.includes('&lt;img')) {{
      throw new Error('escapeHtml failed: ' + xss);
    }}
    if (safeHttpUrl('javascript:alert(1)') !== null) throw new Error('javascript: allowed');
    if (safeHttpUrl('data:text/html,<script>alert(1)</script>') !== null) throw new Error('data: allowed');
    if (safeHttpUrl('https://www.udemy.com/course/python') !== 'https://www.udemy.com/course/python') {{
      throw new Error('valid https rejected');
    }}
    if (safeHttpUrl('http://example.org/a') !== 'http://example.org/a') {{
      throw new Error('valid http rejected');
    }}
    console.log('FRONTEND_SECURITY_OK');
    """
    res = subprocess.run(
        ["node", "--input-type=module", "-e", script],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, f"Frontend helper check failed:\n{res.stdout}\n{res.stderr}"
    assert "FRONTEND_SECURITY_OK" in res.stdout


def test_views_escape_tooltips_validate_urls_and_handle_sidebar_errors() -> None:
    overview = (WEB_SRC / "views" / "OverviewView.tsx").read_text(encoding="utf-8")
    pricing = (WEB_SRC / "views" / "PricingQualityView.tsx").read_text(encoding="utf-8")
    instructors = (WEB_SRC / "views" / "InstructorsView.tsx").read_text(encoding="utf-8")
    explorer = (WEB_SRC / "views" / "CourseExplorerView.tsx").read_text(encoding="utf-8")
    app = (WEB_SRC / "App.tsx").read_text(encoding="utf-8")

    assert "escapeHtml(" in overview
    assert "escapeHtml(" in pricing
    assert "escapeHtml(" in instructors
    assert "safeHttpUrl(" in explorer
    assert 'rel="noopener noreferrer"' in explorer
    assert "min: 100" not in pricing, "Scatter xAxis must not hard-clip paid courses below EGP 100"
    assert "min: 2.5" not in pricing, "Scatter yAxis must not hard-clip courses rated below 2.5"
    assert "connectionError" in app, "Sidebar must surface /api/health & /api/filters errors with retry"
