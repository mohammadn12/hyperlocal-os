#!/usr/bin/env python3
"""CLI script to place a hyperlocal order via the hyperlocal-os REST API.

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
    parser = argparse.ArgumentParser(description="Place a local order in hyperlocal-os.")
    parser.add_argument("--customer-id", type=int, required=True, help="Customer user ID.")
    parser.add_argument("--shop-id", type=int, required=True, help="Shop ID.")
    parser.add_argument(
        "--items",
        default=None,
        help='JSON array of items, e.g. \'[{"catalog_item_id": 1, "qty": 2}]\'.',
    )
    parser.add_argument("--catalog-item-id", type=int, default=None, help="Single catalog item ID shortcut.")
    parser.add_argument("--qty", type=int, default=1, help="Quantity for --catalog-item-id shortcut.")
    parser.add_argument("--distance-units", type=float, default=2.0, help="Delivery distance in region units.")
    parser.add_argument("--surge-fee", type=float, default=0.0, help="Optional surge fee.")
    parser.add_argument("--payment-method", default="cash_on_delivery", help="Payment method.")
    parser.add_argument("--landmark", dest="delivery_landmark", default=None, help="Delivery landmark.")
    parser.add_argument("--substitution-note", default=None, help="Out-of-stock substitution note.")
    parser.add_argument(
        "--url",
        default=os.getenv("HYPERLOCAL_OS_URL", "http://localhost:8002"),
        help="Base URL of hyperlocal-os backend (default: http://localhost:8002).",
    )
    args = parser.parse_args()

    if args.items:
        try:
            items = json.loads(args.items)
        except json.JSONDecodeError as exc:
            print(json.dumps({"error": "Invalid --items JSON", "detail": str(exc)}, indent=2), file=sys.stderr)
            return 1
    elif args.catalog_item_id is not None:
        items = [{"catalog_item_id": args.catalog_item_id, "qty": args.qty}]
    else:
        print(
            json.dumps({"error": "Provide either --items JSON or --catalog-item-id."}, indent=2),
            file=sys.stderr,
        )
        return 1

    payload: dict[str, object] = {
        "customer_id": args.customer_id,
        "shop_id": args.shop_id,
        "items": items,
        "distance_units": args.distance_units,
        "surge_fee": args.surge_fee,
        "payment_method": args.payment_method,
        "delivery_landmark": args.delivery_landmark,
        "substitution_note": args.substitution_note,
    }

    base = args.url.rstrip("/")
    endpoint = f"{base}/api/orders"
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
