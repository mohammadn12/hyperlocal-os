#!/usr/bin/env python3
"""Model Context Protocol (MCP) JSON-RPC 2.0 stdio server for hyperlocal-os.

Zero heavy external dependencies: uses only Python's standard library to expose
hyperlocal-os tools to any MCP-compatible AI client over stdio.

Exposed tools:
  - search_nearby_shops
  - execute_voice_command
  - create_hyperlocal_order
  - get_admin_analytics
"""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

SERVER_NAME = os.getenv("MCP_SERVER_NAME", "hyperlocal-commerce-os")
SERVER_VERSION = "1.0.0"
PROTOCOL_VERSION = "2024-11-05"
BASE_URL = os.getenv("HYPERLOCAL_OS_URL", "http://localhost:8002").rstrip("/")

TOOLS: list[dict[str, Any]] = [
    {
        "name": "search_nearby_shops",
        "description": (
            "Search nearby hyperlocal shops by 2-letter region_code (US, SA, IN, GB, EU, AE), "
            "category, or keyword search."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "region_code": {
                    "type": "string",
                    "description": "Optional 2-letter region code (US, SA, IN, GB, EU, AE).",
                },
                "category": {
                    "type": "string",
                    "description": "Optional category filter (e.g. Grocery, Grooming, Healthcare).",
                },
                "search": {
                    "type": "string",
                    "description": "Optional search query matching shop name, city, landmark, or items.",
                },
            },
            "additionalProperties": False,
        },
    },
    {
        "name": "execute_voice_command",
        "description": (
            "Parse and execute a multilingual voice/NLP command (English, Hindi/Hinglish, Arabic) "
            "for adding catalog items, updating khata ledger, searching shops, or toggling shop open/closed status."
        ),
        "inputSchema": {
            "type": "object",
            "required": ["transcript"],
            "properties": {
                "transcript": {
                    "type": "string",
                    "description": "Natural language voice command transcript.",
                },
                "shop_id": {
                    "type": "integer",
                    "description": "Optional target shop ID.",
                },
                "region_code": {
                    "type": "string",
                    "description": "Optional 2-letter region code.",
                },
                "language": {
                    "type": "string",
                    "description": "Optional language hint (en, hi, ar).",
                },
            },
            "additionalProperties": False,
        },
    },
    {
        "name": "create_hyperlocal_order",
        "description": (
            "Create a local order with automatic regional tax, delivery fee, and platform commission calculation."
        ),
        "inputSchema": {
            "type": "object",
            "required": ["customer_id", "shop_id", "items"],
            "properties": {
                "customer_id": {"type": "integer", "description": "Customer user ID."},
                "shop_id": {"type": "integer", "description": "Shop ID."},
                "items": {
                    "type": "array",
                    "description": "List of order items with catalog_item_id (or name + unit_price) and qty.",
                    "items": {
                        "type": "object",
                        "required": ["qty"],
                        "properties": {
                            "catalog_item_id": {"type": "integer"},
                            "name": {"type": "string"},
                            "qty": {"type": "integer", "minimum": 1},
                            "unit_price": {"type": "number"},
                        },
                    },
                },
                "distance_units": {
                    "type": "number",
                    "description": "Delivery distance in region units (default 2.0).",
                },
                "surge_fee": {
                    "type": "number",
                    "description": "Optional surge fee (default 0.0).",
                },
                "payment_method": {
                    "type": "string",
                    "description": "Payment method (e.g. cash_on_delivery, upi, mada_card, card).",
                },
                "delivery_landmark": {
                    "type": "string",
                    "description": "Hyperlocal delivery landmark.",
                },
                "substitution_note": {
                    "type": "string",
                    "description": "Optional out-of-stock substitution instructions.",
                },
            },
            "additionalProperties": False,
        },
    },
    {
        "name": "get_admin_analytics",
        "description": (
            "Fetch global hyperlocal-os admin analytics including total GMV, platform commission revenue, "
            "active shops count, and top missed searches."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {},
            "additionalProperties": False,
        },
    },
]


def _http_request(method: str, path: str, params: dict[str, Any] | None = None, body: dict[str, Any] | None = None) -> Any:
    url = f"{BASE_URL}{path}"
    if params:
        clean_params = {k: v for k, v in params.items() if v is not None and str(v).strip() != ""}
        if clean_params:
            url = f"{url}?{urllib.parse.urlencode(clean_params)}"

    parsed = urllib.parse.urlparse(url)
    opener = (
        urllib.request.build_opener(urllib.request.ProxyHandler({}))
        if parsed.hostname in {"localhost", "127.0.0.1", "::1"}
        else urllib.request.build_opener()
    )

    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with opener.open(req, timeout=15) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _call_tool(name: str, arguments: dict[str, Any]) -> dict[str, Any]:
    try:
        if name == "search_nearby_shops":
            result = _http_request(
                "GET",
                "/api/shops",
                params={
                    "region_code": arguments.get("region_code"),
                    "category": arguments.get("category"),
                    "search": arguments.get("search"),
                },
            )
        elif name == "execute_voice_command":
            if not arguments.get("transcript"):
                raise ValueError("Missing required argument: transcript")
            result = _http_request("POST", "/api/voice/command", body=arguments)
        elif name == "create_hyperlocal_order":
            for req_key in ("customer_id", "shop_id", "items"):
                if req_key not in arguments:
                    raise ValueError(f"Missing required argument: {req_key}")
            result = _http_request("POST", "/api/orders", body=arguments)
        elif name == "get_admin_analytics":
            result = _http_request("GET", "/api/admin/analytics")
        else:
            return {
                "content": [{"type": "text", "text": json.dumps({"error": f"Unknown tool: {name}"})}],
                "isError": True,
            }

        return {
            "content": [{"type": "text", "text": json.dumps(result, ensure_ascii=False)}],
            "isError": False,
        }
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        return {
            "content": [{"type": "text", "text": json.dumps({"error": f"HTTP {exc.code}", "detail": detail})}],
            "isError": True,
        }
    except Exception as exc:
        return {
            "content": [{"type": "text", "text": json.dumps({"error": str(exc)})}],
            "isError": True,
        }


def _handle_request(msg: dict[str, Any]) -> dict[str, Any] | None:
    method = msg.get("method")
    req_id = msg.get("id")
    params = msg.get("params") or {}

    # JSON-RPC notifications have no "id" and require no response
    if req_id is None and method and method.startswith("notifications/"):
        return None

    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": PROTOCOL_VERSION,
                "capabilities": {"tools": {}},
                "serverInfo": {"name": SERVER_NAME, "version": SERVER_VERSION},
            },
        }
    if method == "ping":
        return {"jsonrpc": "2.0", "id": req_id, "result": {}}
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": req_id, "result": {"tools": TOOLS}}
    if method == "tools/call":
        tool_name = params.get("name", "")
        tool_args = params.get("arguments") or {}
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": _call_tool(tool_name, tool_args),
        }

    return {
        "jsonrpc": "2.0",
        "id": req_id,
        "error": {"code": -32601, "message": f"Method not found: {method}"},
    }


def _write_message(payload: dict[str, Any], use_content_length: bool = False) -> None:
    encoded = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    if use_content_length:
        header = f"Content-Length: {len(encoded)}\r\n\r\n".encode("ascii")
        sys.stdout.buffer.write(header + encoded)
    else:
        sys.stdout.buffer.write(encoded + b"\n")
    sys.stdout.buffer.flush()


def main() -> int:
    stdin = sys.stdin.buffer
    while True:
        line = stdin.readline()
        if not line:
            break
        stripped = line.strip()
        if not stripped:
            continue

        use_content_length = False
        if stripped.lower().startswith(b"content-length:"):
            use_content_length = True
            length = int(stripped.split(b":", 1)[1].strip())
            # Consume remaining headers until blank line
            while True:
                hdr = stdin.readline()
                if not hdr or hdr in (b"\r\n", b"\n"):
                    break
            raw = stdin.read(length)
        else:
            raw = stripped

        try:
            msg = json.loads(raw.decode("utf-8"))
        except json.JSONDecodeError as exc:
            _write_message(
                {
                    "jsonrpc": "2.0",
                    "id": None,
                    "error": {"code": -32700, "message": f"Parse error: {exc}"},
                },
                use_content_length=use_content_length,
            )
            continue

        resp = _handle_request(msg)
        if resp is not None:
            _write_message(resp, use_content_length=use_content_length)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
