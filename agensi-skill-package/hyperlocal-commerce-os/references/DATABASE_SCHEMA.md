# hyperlocal-os Database Schema & Multi-Country Presets

Database Engine: SQLite (`backend/hyperlocal_os.db`, with `PRAGMA foreign_keys=ON`; PostgreSQL-compatible via SQLAlchemy 2.0).

## Conventions
- **Money Precision**: All monetary columns use exact `Numeric(12, 2, asdecimal=True)` (`Decimal`, never binary float).
- **Timestamps**: All timestamps are stored as strict ISO-8601 UTC strings (`YYYY-MM-DDTHH:MM:SSZ`).

---

## Tables

### 1. `users`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `INTEGER` PK | Auto-increment ID |
| `name` | `VARCHAR(120)` | Full name |
| `phone` | `VARCHAR(32)` UNIQUE | Indexed phone identifier |
| `role` | `VARCHAR(20)` | Check: `customer`, `merchant`, `rider`, `admin` |
| `language` | `VARCHAR(16)` | Default `en` (`ar`, `hi`, etc.) |
| `dir` | `VARCHAR(3)` | Check: `ltr` or `rtl` |
| `wallet_balance` | `NUMERIC(12,2)` | Exact Decimal balance |
| `trust_score` | `NUMERIC(5,2)` | Default `5.00` |

### 2. `shops`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `INTEGER` PK | Auto-increment ID |
| `owner_id` | `INTEGER` FK -> `users.id` | Merchant owner |
| `name` | `VARCHAR(160)` | Shop name |
| `category` | `VARCHAR(80)` | e.g., `Grocery`, `Grooming & Services`, `Healthcare & Pharmacy` |
| `region_code` | `VARCHAR(8)` | `US`, `SA`, `IN`, `GB`, `EU`, `AE` |
| `address_line` | `VARCHAR(255)` | Street address |
| `city` | `VARCHAR(100)` | City name |
| `postal_or_short_code` | `VARCHAR(32)` | Postal code or Saudi National Short Address (e.g. `RRRD2929`) |
| `landmark` | `VARCHAR(160)` | Hyperlocal navigation landmark |
| `lat`, `lng` | `FLOAT` | Geographic coordinates |
| `max_delivery_radius` | `NUMERIC(8,2)` | In region's `distance_unit` |
| `min_order_amount` | `NUMERIC(12,2)` | Minimum basket value |
| `per_unit_delivery_fee` | `NUMERIC(12,2)` | Fee per km/mile |
| `opening_time`, `closing_time` | `VARCHAR(16)` | 24h local time strings |
| `is_open` | `BOOLEAN` | Live open/closed toggle |
| `verification_status` | `VARCHAR(32)` | e.g., `verified`, `pending` |
| `license_number` | `VARCHAR(80)` | Local commercial/FSSAI/FSA license |
| `rating` | `NUMERIC(3,2)` | Average rating |

### 3. `catalog_items`
`id`, `shop_id` (FK -> `shops.id` CASCADE), `name`, `item_type` (`product` | `service`), `price` (`NUMERIC(12,2)`), `unit`, `stock_qty`, `is_available`.

### 4. `orders`
`id`, `customer_id` (FK -> `users.id`), `shop_id` (FK -> `shops.id`), `rider_id` (nullable FK -> `users.id`), `items_json`, `subtotal`, `delivery_fee`, `surge_fee`, `tax_amount`, `platform_fee`, `total_amount`, `payment_method`, `status`, `delivery_landmark`, `substitution_note`, `dispute_note`, `created_at_utc`.

### 5. `khata_ledger`
`id`, `shop_id` (FK -> `shops.id` CASCADE), `customer_name`, `customer_phone`, `amount` (`NUMERIC(12,2)`), `entry_type` (`credit` | `debit`), `note`, `created_at_utc`.

### 6. `missed_searches`
`id`, `query_text`, `region_code`, `count`, `created_at_utc`.

---

## Global Region Presets

| Region | Currency | Symbol | Tax Label | Tax Rate | Distance | Weight | Direction |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `US` | USD | `$` | Sales Tax | 8% (`0.08`) | miles | lb | `ltr` |
| `SA` | SAR | `SAR` | VAT | 15% (`0.15`) | km | kg | `rtl` |
| `IN` | INR | `₹` | GST | 5% (`0.05`) | km | kg | `ltr` |
| `GB` | GBP | `£` | VAT | 20% (`0.20`) | miles | kg | `ltr` |
| `EU` | EUR | `€` | VAT | 19% (`0.19`) | km | kg | `ltr` |
| `AE` | AED | `AED` | VAT | 5% (`0.05`) | km | kg | `rtl` |
