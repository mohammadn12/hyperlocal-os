#!/usr/bin/env python3
"""CLI script to execute multilingual Voice AI commands against hyperlocal-os.

Supports English, Hindi/Hinglish, and Arabic transcripts for add_item,
update_khata, search_shop, and toggle_shop. Prints clean JSON output.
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
    parser = argparse.ArgumentParser(
        description="Execute a multilingual voice command in hyperlocal-os."
    )
    parser.add_argument(
        "--transcript",
        required=True,
        help='Natural language voice command (e.g. "Add 5kg rice at 50").',
    )
    parser.add_argument("--shop-id", type=int, default=None, help="Target shop ID.")
    parser.add_argument("--region", dest="region_code", default=None, help="Optional 2-letter region code.")
    parser.add_argument("--language", default=None, help="Optional language hint (en, hi, ar).")
    parser.add_argument(
        "--url",
        default=os.getenv("HYPERLOCAL_OS_URL", "http://localhost:8002"),
        help="Base URL of hyperlocal-os backend (default: http://localhost:8002).",
    )
    args = parser.parse_args()

    payload: dict[str, object] = {"transcript": args.transcript}
    if args.shop_id is not None:
        payload["shop_id"] = args.shop_id
    if args.region_code:
        payload["region_code"] = args.region_code.strip().upper()
    if args.language:
        payload["language"] = args.language.strip().lower()

    base = args.url.rstrip("/")
    endpoint = f"{base}/api/voice/command"
    body = json.dumps(payload).encode("utf-8")

    opener = _build_opener(base)
    req = urllib.request.Request(
        endpoint,
        data=body,
        headers={"Content-Type": "application/json", "Accept": "application/json"},
        method="POST",
    )
    try:
        with opener.open(req, timeout=15) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        print(json.dumps(data, indent=2, ensure_ascii=False))
        return 0
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="replace")
        print(json.dumps({"error": f"HTTP {exc.code}", "detail": err_body}, indent=2), file=sys.stderr)
        return 1
    except urllib.error.URLError as exc:
        print(json.dumps({"error": "Connection failed", "detail": str(exc.reason)}, indent=2), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
