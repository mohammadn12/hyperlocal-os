---
name: hyperlocal-commerce-os
description: Voice-first, multi-country hyperlocal commerce OS skill for discovering nearby shops, managing merchant catalogs via natural language voice commands, placing local orders, and updating digital khata ledgers across global regions.
license: MIT
---

# Hyperlocal Commerce OS Skill

Use this skill whenever the user wants to discover neighborhood shops, add or update merchant inventory via natural language or voice transcripts (English, Hindi/Hinglish, or Arabic), place local delivery/service orders with multi-country tax calculation, manage neighborhood credit (`khata_ledger`), or inspect hyperlocal marketplace analytics.

## Base URL Configuration

All CLI scripts and the MCP server connect to the running `hyperlocal-os` FastAPI backend via:

- Environment variable: `HYPERLOCAL_OS_URL`
- Default: `http://localhost:8002`

## When to Use Each Tool

| Goal | CLI Script (`scripts/`) | MCP Tool (`backend/mcp_server.py`) | REST Endpoint |
| :--- | :--- | :--- | :--- |
| Discover shops by region, category, or keyword | `scripts/search_shops.py` | `search_nearby_shops` | `GET /api/shops` |
| Execute voice/NLP commands (`add_item`, `update_khata`, `toggle_shop`, `search_shop`) | `scripts/voice_catalog_update.py` | `execute_voice_command` | `POST /api/voice/command` |
| Place an order with regional tax, delivery & platform fee | `scripts/place_order.py` | `create_hyperlocal_order` | `POST /api/orders` |
| View or record digital khata credit/debit entries | `scripts/manage_khata.py` | *(via `execute_voice_command` or REST)* | `GET/POST /api/khata/{shop_id}` |
| View GMV, commission revenue, and missed searches | *(REST or MCP)* | `get_admin_analytics` | `GET /api/admin/analytics` |

## CLI Script Usage Examples

All scripts use only the Python standard library and output clean JSON to `stdout`.

### 1. Search Nearby Shops
```bash
python scripts/search_shops.py --region SA
python scripts/search_shops.py --region IN --category Grocery --search milk
```

### 2. Execute Voice Command (Catalog, Khata, Shop Open/Close)
```bash
python scripts/voice_catalog_update.py --shop-id 6 --transcript "Add 5kg rice at 50"
python scripts/voice_catalog_update.py --shop-id 3 --transcript "2 kilo aam 80 rupaye add karo"
python scripts/voice_catalog_update.py --shop-id 1 --transcript "أضف ٢ كيلو مانجو بـ ١٥ ريال"
```

### 3. Place a Hyperlocal Order
```bash
python scripts/place_order.py --customer-id 4 --shop-id 1 --catalog-item-id 1 --qty 2 --landmark "Olaya Tower A"
```

### 4. Manage Digital Khata Ledger
```bash
# List khata entries and net balance
python scripts/manage_khata.py --shop-id 3 --list

# Record a credit or debit entry
python scripts/manage_khata.py --shop-id 3 --customer-name "Ramesh" --amount 250 --entry-type credit --note "Weekly groceries"
```

## MCP Server Integration

Start the stdio JSON-RPC 2.0 MCP server:
```bash
python backend/mcp_server.py
```

Exposed MCP tools:
- `search_nearby_shops`
- `execute_voice_command`
- `create_hyperlocal_order`
- `get_admin_analytics`

## Reference Documents & Assets

- API endpoints, schemas, and webhook signing: `references/API_REFERENCE.md`
- Database tables, money precision, and region presets: `references/DATABASE_SCHEMA.md`
- Multilingual voice examples: `assets/sample_commands.json`
- Multi-country currency/tax/LTR-RTL presets: `assets/region_presets.json`
