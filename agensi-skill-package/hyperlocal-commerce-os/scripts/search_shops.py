#!/usr/bin/env python3
"""CLI script to search hyperlocal shops via the hyperlocal-os REST API.

Uses only the Python standard library and prints clean JSON output.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request


def _build_opener(base_url: str) -> urllib.request.OpenerDirector:
    parsed = urllib.parse.urlparse(base_url)
    if parsed.hostname in {"localhost", "127.0.0.1", "::1"}:
        return urllib.request.build_opener(urllib.request.ProxyHandler({}))
    return urllib.request.build_opener()


def main() -> int:
    parser = argparse.ArgumentParser(description="Search nearby shops in hyperlocal-os.")
    parser.add_argument("--region", dest="region_code", help="2-letter region code (e.g. US, SA, IN, GB, EU, AE).")
    parser.add_argument("--category", help="Optional shop category filter (e.g. Grocery, Grooming).")
    parser.add_argument("--search", "--query", dest="search", help="Optional search keyword for shop or item.")
    parser.add_argument(
        "--url",
        default=os.getenv("HYPERLOCAL_OS_URL", "http://localhost:8002"),
        help="Base URL of hyperlocal-os backend (default: http://localhost:8002).",
    )
    args = parser.parse_args()

    params: dict[str, str] = {}
    if args.region_code:
        params["region_code"] = args.region_code.strip().upper()
    if args.category:
        params["category"] = args.category.strip()
    if args.search:
        params["search"] = args.search.strip()

    base = args.url.rstrip("/")
    query_str = urllib.parse.urlencode(params)
    endpoint = f"{base}/api/shops" + (f"?{query_str}" if query_str else "")

    opener = _build_opener(base)
    req = urllib.request.Request(endpoint, headers={"Accept": "application/json"}, method="GET")
    try:
        with opener.open(req, timeout=10) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        print(json.dumps(data, indent=2, ensure_ascii=False))
        return 0
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        print(json.dumps({"error": f"HTTP {exc.code}", "detail": body}, indent=2), file=sys.stderr)
        return 1
    except urllib.error.URLError as exc:
        print(json.dumps({"error": "Connection failed", "detail": str(exc.reason)}, indent=2), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
