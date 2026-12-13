# hyperlocal-os REST API Reference

Base URL: `http://localhost:8002` (configurable via `HYPERLOCAL_OS_URL`).

All responses include rate-limiting headers (`X-RateLimit-Limit`, `X-RateLimit-Remaining`). Mutating voice and order endpoints also include an HMAC-SHA256 `webhook_signature` computed with `SECRET_KEY`.

---

## Health & Global Regions

### `GET /health`
Returns service status and strict ISO-8601 UTC timestamp.

### `GET /api/regions`
Returns all supported global region presets (`US`, `SA`, `IN`, `GB`, `EU`, `AE`) including `currency_code`, `currency_symbol`, `tax_label`, `tax_rate`, `distance_unit`, `weight_unit`, `direction` (`ltr`/`rtl`), and `default_language`.

---

## Shop Discovery

### `GET /api/shops`
Query parameters:
- `region_code` (optional): Filter by 2-letter region code (`US`, `SA`, `IN`, `GB`, `EU`, `AE`).
- `category` (optional): Case-insensitive substring match on shop category.
- `search` or `q` (optional): Searches shop name, category, city, landmark, and catalog item names. If a query yields `0` results, it is automatically logged in `missed_searches` for merchant demand-gap analytics.

---

## Catalog Management

### `GET /api/catalog/{shop_id}`
Returns shop metadata and all catalog items (products & services) for `{shop_id}`.

### `POST /api/catalog/{shop_id}`
Creates a new catalog item.
```json
{
  "name": "Organic Honey 500g",
  "item_type": "product",
  "price": 18.50,
  "unit": "jar",
  "stock_qty": 20,
  "is_available": true
}
```

---

## Voice AI Command Execution

### `POST /api/voice/command`
Parses English, Hindi/Hinglish, or Arabic voice transcripts into structured intents (`add_item`, `add_items_batch`, `update_khata`, `search_shop`, `toggle_shop`), executes the database operation, broadcasts a real-time WebSocket event, and returns a localized TTS confirmation message.
```json
{
  "transcript": "أضف ٢ كيلو مانجو بـ ١٥ ريال",
  "shop_id": 1,
  "region_code": "SA",
  "language": "ar"
}
```
Multi-item batch example:
```json
{
  "transcript": "Add 5kg rice at 50, 2L milk at 12, and 1kg sugar at 8",
  "shop_id": 6
}
```

---

## Orders Lifecycle

### `GET /api/orders`
Optional query filters: `shop_id`, `customer_id`, `status`.

### `POST /api/orders`
Calculates exact `Decimal` subtotal, regional tax (using shop's `region_preset`), delivery fee (`per_unit_delivery_fee * distance_units`), surge fee, and 5% platform commission.
```json
{
  "customer_id": 4,
  "shop_id": 1,
  "items": [{"catalog_item_id": 1, "qty": 2}],
  "distance_units": 2.0,
  "surge_fee": 0.0,
  "payment_method": "mada_card",
  "delivery_landmark": "Olaya Tower A",
  "substitution_note": "Call if out of stock"
}
```

### `PATCH /api/orders/{order_id}`
Supports partial updates for `status`, `rider_id`, `substitution_note`, and `dispute_note` (automatically sets status to `disputed` if `dispute_note` is provided without an explicit status).

---

## Digital Khata Ledger

### `GET /api/khata/{shop_id}`
Returns `total_credit`, `total_debit`, `net_outstanding`, currency symbol, and all ledger entries.

### `POST /api/khata/{shop_id}`
Records a `credit` (customer owes) or `debit` (payment received) entry.
```json
{
  "customer_name": "Ramesh",
  "customer_phone": "+91-98204-55601",
  "amount": 250.00,
  "entry_type": "credit",
  "note": "Weekly staples"
}
```

---

## Admin Analytics & Demo Reset

### `GET /api/admin/analytics`
Returns `total_gmv`, `platform_commission_revenue`, `active_shops_count`, `total_orders_count`, and top 10 `top_missed_searches`.

### `POST /api/admin/reset-demo`
Invokes `reset_and_seed()` to restore clean global demo data across Riyadh, Mumbai, London, and New York.

---

## Role-Based OTP + JWT Authentication

- `POST /api/auth/request-otp` — Body `{"phone": "+966-50-111-2201"}`; returns `demo_otp` in dev mode.
- `POST /api/auth/verify-otp` — Body `{"phone": "...", "otp": "123456"}`; returns HS256 `access_token` (`bearer`) and user profile.
- `GET /api/auth/me` — Header `Authorization: Bearer <token>`; returns decoded user claims.

---

## Regional Tax Compliance & Demand-Gap Alerts

- `GET /api/compliance/invoice/{order_id}` — Returns structured tax invoice with Saudi **ZATCA Phase-1 TLV Base64 QR** (`SA`/`AE`) or **India GST CGST+SGST split** (`IN`).
- `GET /api/merchant/demand-alerts/{shop_id}` — Returns top regional `missed_searches` with suggested pricing for 1-tap stocking.

---

## Real-Time WebSocket Events

- `WS /ws/events` — Broadcasts live JSON events (`connected`, `order_created`, `order_updated`, `catalog_updated`, `khata_updated`, `shop_toggled`, `demo_reset`).

---

## v3.0 Production Commerce Endpoints

- `POST /api/auth/register` — Self-registration for `customer` or `rider` accounts (issues HS256 JWT).
- `POST /api/merchants/register` — Merchant self-registration creating a `pending` shop for Admin KYC approval (broadcasts `merchant_registered`).
- `PATCH /api/admin/shops/{shop_id}/verify` — Admin RBAC-protected KYC status update (`verified` | `pending` | `suspended`).
- `GET /api/shops?lat=&lng=` — Real Haversine distance (`km`/`miles`), dynamic ETA, and `within_delivery_radius` sorting.
- `GET /api/search/items?q=&region_code=&lat=&lng=` — Cross-shop item discovery across verified regional merchants sorted nearest first.
- `PATCH /api/catalog/{shop_id}/{item_id}` — 1-tap Item Snooze (`is_available`) & rich product metadata updates (`brand_manufacturer`, `mfg_date`, `expiry_date`, `country_of_origin`, `image_url`, `description`, `mrp`).
- `PATCH /api/shops/{shop_id}/status` & `PATCH /api/shops/{shop_id}/settings` — Live store Pause/Open toggle and delivery fee/radius/min-order configuration.
- `POST /api/orders/{order_id}/rider-action` — Rider `accept`, `reject` (instant auto-reassign to next nearest online rider), `update_location` (live GPS checkpoint), or `manual_assign`.
- `GET /api/riders` & `PATCH /api/riders/{rider_id}/shift` — Online rider directory & persistent Online/Offline shift toggle.
