# ═══════════════════════════════════════════════════════════════
# Export the API contract artifacts from the live FastAPI app:
#
#   api/openapi.json            — full OpenAPI 3.1 spec
#   api/ENDPOINTS.md            — human-readable endpoint reference
#   api/postman_collection.json — Postman v2.1 collection
#
# Run from the repository root:
#   cd backend && env -u DATABASE_URL python3 scripts/export_api_artifacts.py
# (or with the backend venv: backend/.venv/bin/python3 ...)
# ═══════════════════════════════════════════════════════════════
import json
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent
API_DIR = PROJECT_ROOT / "api"

sys.path.insert(0, str(PROJECT_ROOT))  # ml/
sys.path.insert(0, str(BACKEND_DIR))   # app/

from app.main import app  # noqa: E402


def first_line(text: str) -> str:
    if not text:
        return ""
    line = text.strip().splitlines()[0].strip()
    return line


def main() -> None:
    API_DIR.mkdir(parents=True, exist_ok=True)
    spec = app.openapi()

    # ── 1. openapi.json ─────────────────────────────────────────
    (API_DIR / "openapi.json").write_text(json.dumps(spec, indent=2) + "\n", encoding="utf-8")

    # ── 2. ENDPOINTS.md ─────────────────────────────────────────
    by_tag: dict[str, list[dict]] = {}
    for path, methods in spec.get("paths", {}).items():
        for method, op in methods.items():
            if method not in {"get", "post", "put", "patch", "delete"}:
                continue
            tags = op.get("tags") or ["other"]
            for tag in tags:
                by_tag.setdefault(tag, []).append(
                    {
                        "method": method.upper(),
                        "path": path,
                        "summary": first_line(op.get("summary") or op.get("description") or ""),
                    }
                )

    lines = [
        "# AttendX AI — API Endpoint Reference",
        "",
        "> Generated from the FastAPI OpenAPI spec (`api/openapi.json`).",
        "> Interactive docs: `GET /api/docs` (Swagger UI) · `GET /api/openapi.json`.",
        "",
        "All endpoints live under `/api/v1` and speak the JSON envelope",
        "`{ \"success\": true, \"data\": ... }` or `{ \"success\": false, \"error\": { \"code\", \"message\" } }`.",
        "",
        "Authentication: httpOnly cookie `attendx_token` (JWT, HS256) issued by",
        "`POST /api/v1/auth/login`. Every route except `auth/login` and `system/health`",
        "requires it, and each route enforces its own RBAC role set server-side.",
        "",
        "Portal matrix: the **Admin portal** accepts SUPER_ADMIN / INSTITUTION_ADMIN /",
        "HOD / AUDITOR; the **User portal** accepts FACULTY / STUDENT.",
        "",
        "| Method | Endpoint | Description |",
        "|--------|----------|-------------|",
    ]
    for tag in sorted(by_tag):
        lines.append(f"")
        lines.append(f"## {tag}")
        lines.append("")
        lines.append("| Method | Endpoint | Description |")
        lines.append("|--------|----------|-------------|")
        for op in by_tag[tag]:
            lines.append(f"| `{op['method']}` | `{op['path']}` | {op['summary']} |")
    (API_DIR / "ENDPOINTS.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

    # ── 3. postman_collection.json ──────────────────────────────
    folders: dict[str, dict] = {}
    for tag in sorted(by_tag):
        folders[tag] = {"name": tag, "item": []}
    for tag, ops in by_tag.items():
        for op in ops:
            item: dict = {
                "name": f"{op['method']} {op['path']}" + (f" — {op['summary']}" if op["summary"] else ""),
                "request": {
                    "method": op["method"],
                    "header": [{"key": "Content-Type", "value": "application/json"}]
                    if op["method"] in {"POST", "PUT", "PATCH"}
                    else [],
                    "url": {
                        "raw": "{{baseUrl}}" + op["path"],
                        "host": ["{{baseUrl}}"],
                        "path": [p for p in op["path"].split("/") if p],
                    },
                    "description": "Cookie auth: send POST /api/v1/auth/login first (cookie jar).",
                },
            }
            if op["method"] in {"POST", "PUT", "PATCH"}:
                item["request"]["body"] = {
                    "mode": "raw",
                    "raw": "{}",
                    "options": {"raw": {"language": "json"}},
                }
            folders[tag]["item"].append(item)

    collection = {
        "info": {
            "name": "AttendX AI API",
            "description": "Python (FastAPI) backend for the AttendX smart-attendance platform. "
            "Run POST /api/v1/auth/login first — the httpOnly session cookie is stored automatically.",
            "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
        },
        "variable": [{"key": "baseUrl", "value": "http://127.0.0.1:8000"}],
        "item": list(folders.values()),
    }
    (API_DIR / "postman_collection.json").write_text(json.dumps(collection, indent=2) + "\n", encoding="utf-8")

    total = sum(len(v) for v in by_tag.values())
    print(f"openapi.json: {len(json.dumps(spec))} bytes")
    print(f"ENDPOINTS.md: {total} operations in {len(by_tag)} tags")
    print(f"postman_collection.json: {len(by_tag)} folders")


if __name__ == "__main__":
    main()
