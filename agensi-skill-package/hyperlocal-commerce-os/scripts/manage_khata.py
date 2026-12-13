#!/usr/bin/env python3
"""CLI script to read or update a shop's digital khata ledger in hyperlocal-os.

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
    parser = argparse.ArgumentParser(description="Manage digital khata ledger in hyperlocal-os.")
    parser.add_argument("--shop-id", type=int, required=True, help="Shop ID.")
    parser.add_argument("--list", action="store_true", help="List khata entries and balances for the shop.")
    parser.add_argument("--customer-name", help="Customer name (required when adding an entry).")
    parser.add_argument("--customer-phone", default="N/A", help="Customer phone number.")
    parser.add_argument("--amount", type=float, help="Transaction amount (> 0).")
    parser.add_argument(
        "--entry-type",
        choices=["credit", "debit"],
        default="credit",
        help="Entry type: credit (customer owes) or debit (payment received).",
    )
    parser.add_argument("--note", default=None, help="Optional ledger note.")
    parser.add_argument(
        "--url",
        default=os.getenv("HYPERLOCAL_OS_URL", "http://localhost:8002"),
        help="Base URL of hyperlocal-os backend (default: http://localhost:8002).",
    )
    args = parser.parse_args()

    base = args.url.rstrip("/")
    endpoint = f"{base}/api/khata/{args.shop_id}"
    opener = _build_opener(base)

    if args.list or (args.customer_name is None and args.amount is None):
        req = urllib.request.Request(endpoint, headers={"Accept": "application/json"}, method="GET")
    else:
        if not args.customer_name or args.amount is None:
            print(
                json.dumps(
                    {"error": "Both --customer-name and --amount are required to add a khata entry."},
                    indent=2,
                ),
                file=sys.stderr,
            )
            return 1
        payload = {
            "customer_name": args.customer_name,
            "customer_phone": args.customer_phone,
            "amount": args.amount,
            "entry_type": args.entry_type,
            "note": args.note,
        }
        req = urllib.request.Request(
            endpoint,
            data=json.dumps(payload).encode("utf-8"),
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
