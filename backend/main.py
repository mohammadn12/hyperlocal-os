"""FastAPI application for hyperlocal-os (Voice-First Hyperlocal Commerce OS).

Runs on port 8002 with CORS, lightweight IP rate-limiting middleware,
HMAC webhook signing helper, multi-country presets, Voice AI command execution,
order lifecycle management, khata ledger, and admin analytics.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import math
import os
import secrets
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from decimal import Decimal, ROUND_HALF_UP
from typing import Any

from fastapi import (
    Depends,
    FastAPI,
    Header,
    HTTPException,
    Query,
    Request,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, or_
from sqlalchemy.orm import Session
from starlette.middleware.base import BaseHTTPMiddleware

from auth import create_access_token, decode_access_token, generate_otp, verify_otp_code
from compliance import build_regional_invoice
from database import get_db, init_db
from models import (
    CatalogItem,
    KhataLedger,
    MissedSearch,
    Order,
    Shop,
    User,
    utc_now_iso,
)
from region_presets import get_region_preset, list_region_presets
from seed_global_demo import reset_and_seed
from voice_parser import parse_voice_command

PLATFORM_COMMISSION_RATE = Decimal("0.05")
WEBHOOK_SECRET = os.getenv("SECRET_KEY", "hyperlocal-os-dev-webhook-secret")
RATE_LIMIT_REQUESTS = int(os.getenv("RATE_LIMIT_REQUESTS", "180"))
RATE_LIMIT_WINDOW_SECONDS = int(os.getenv("RATE_LIMIT_WINDOW_SECONDS", "60"))


def _q(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _haversine_distance(
    lat1: float,
    lng1: float,
    lat2: float,
    lng2: float,
    unit: str = "km",
) -> float:
    """Compute real great-circle distance between two GPS coordinates."""
    r = 3958.8 if unit == "miles" else 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lng2 - lng1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return round(r * c, 2)


def _find_nearest_online_rider(
    db: Session,
    shop: Shop,
    exclude_ids: set[int] | None = None,
) -> User | None:
    """Select the nearest online rider (excluding any who rejected this order)."""
    excluded = exclude_ids or set()
    candidates = (
        db.query(User)
        .filter(User.role == "rider", User.is_online.is_(True))
        .all()
    )
    available = [u for u in candidates if u.id not in excluded]
    if not available:
        return None

    def _dist(u: User) -> float:
        if u.lat is None or u.lng is None:
            return 9999.0
        return _haversine_distance(shop.lat, shop.lng, u.lat, u.lng, "km")

    available.sort(key=_dist)
    return available[0]


# ---------------------------------------------------------------------------
# HMAC Webhook Signature Helper
# ---------------------------------------------------------------------------
def sign_webhook_payload(payload: str | bytes, secret: str = WEBHOOK_SECRET) -> str:
    """Generate an HMAC-SHA256 hex digest for outbound/inbound webhook verification."""
    body = payload.encode("utf-8") if isinstance(payload, str) else payload
    return hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()


def verify_webhook_signature(
    payload: str | bytes,
    signature: str,
    secret: str = WEBHOOK_SECRET,
) -> bool:
    """Constant-time verification of an HMAC-SHA256 webhook signature."""
    expected = sign_webhook_payload(payload, secret=secret)
    return hmac.compare_digest(expected, signature.strip())


# ---------------------------------------------------------------------------
# Lightweight IP Rate-Limiting Middleware
# ---------------------------------------------------------------------------
class IPRateLimitMiddleware(BaseHTTPMiddleware):
    def __init__(self, app: FastAPI, max_requests: int = 180, window_seconds: int = 60) -> None:
        super().__init__(app)
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    async def dispatch(self, request: Request, call_next):
        client_ip = request.client.host if request.client else "unknown"
        now = time.monotonic()
        bucket = self._hits[client_ip]

        while bucket and now - bucket[0] > self.window_seconds:
            bucket.popleft()

        if len(bucket) >= self.max_requests:
            return JSONResponse(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                content={"detail": "Rate limit exceeded. Please try again shortly."},
                headers={"Retry-After": str(self.window_seconds)},
            )

        bucket.append(now)
        response = await call_next(request)
        response.headers["X-RateLimit-Limit"] = str(self.max_requests)
        response.headers["X-RateLimit-Remaining"] = str(max(0, self.max_requests - len(bucket)))
        return response


# ---------------------------------------------------------------------------
# Real-Time WebSocket Broadcast Manager
# ---------------------------------------------------------------------------
class LiveEventHub:
    def __init__(self) -> None:
        self._connections: set[WebSocket] = set()

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self._connections.add(ws)

    def disconnect(self, ws: WebSocket) -> None:
        self._connections.discard(ws)

    async def broadcast(self, event_type: str, data: dict[str, Any]) -> None:
        if not self._connections:
            return
        message = json.dumps(
            {"type": event_type, "data": data, "timestamp_utc": utc_now_iso()},
            ensure_ascii=False,
        )
        dead: list[WebSocket] = []
        for ws in list(self._connections):
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self._connections.discard(ws)


live_hub = LiveEventHub()


# ---------------------------------------------------------------------------
# FastAPI App Initialization
# ---------------------------------------------------------------------------
@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    # Auto-seed global demo data if database is empty (ideal for Render ephemeral free tier)
    from database import SessionLocal
    with SessionLocal() as db:
        if db.query(Shop).count() == 0:
            reset_and_seed()
    yield


app = FastAPI(
    title="hyperlocal-os API",
    version="1.0.0",
    description="Standalone, Global, Open-Source Voice-First Hyperlocal Commerce OS",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(
    IPRateLimitMiddleware,
    max_requests=RATE_LIMIT_REQUESTS,
    window_seconds=RATE_LIMIT_WINDOW_SECONDS,
)


# ---------------------------------------------------------------------------
# Serialization Helpers
# ---------------------------------------------------------------------------
def _serialize_shop(shop: Shop) -> dict[str, Any]:
    preset = get_region_preset(shop.region_code)
    return {
        "id": shop.id,
        "owner_id": shop.owner_id,
        "name": shop.name,
        "category": shop.category,
        "region_code": shop.region_code,
        "currency_code": preset.currency_code,
        "currency_symbol": preset.currency_symbol,
        "direction": preset.direction,
        "address_line": shop.address_line,
        "city": shop.city,
        "postal_or_short_code": shop.postal_or_short_code,
        "landmark": shop.landmark,
        "lat": shop.lat,
        "lng": shop.lng,
        "max_delivery_radius": float(shop.max_delivery_radius),
        "min_order_amount": float(shop.min_order_amount),
        "per_unit_delivery_fee": float(shop.per_unit_delivery_fee),
        "opening_time": shop.opening_time,
        "closing_time": shop.closing_time,
        "is_open": shop.is_open,
        "verification_status": shop.verification_status,
        "license_number": shop.license_number,
        "rating": float(shop.rating),
    }


def _serialize_item(item: CatalogItem) -> dict[str, Any]:
    return {
        "id": item.id,
        "shop_id": item.shop_id,
        "name": item.name,
        "item_type": item.item_type,
        "price": float(item.price),
        "unit": item.unit,
        "stock_qty": item.stock_qty,
        "is_available": item.is_available,
        "image_url": item.image_url,
        "description": item.description,
        "brand_manufacturer": item.brand_manufacturer,
        "mfg_date": item.mfg_date,
        "expiry_date": item.expiry_date,
        "country_of_origin": item.country_of_origin,
        "mrp": float(item.mrp) if item.mrp is not None else None,
    }


def _serialize_order(order: Order, db: Session | None = None) -> dict[str, Any]:
    try:
        parsed_items = json.loads(order.items_json)
    except json.JSONDecodeError:
        parsed_items = []
    customer = order.customer if order.customer is not None else (db.get(User, order.customer_id) if db else None)
    shop = order.shop if order.shop is not None else (db.get(Shop, order.shop_id) if db else None)
    rider = order.rider if order.rider is not None else (db.get(User, order.rider_id) if (db and order.rider_id) else None)
    return {
        "id": order.id,
        "customer_id": order.customer_id,
        "customer_name": customer.name if customer else f"Customer #{order.customer_id}",
        "customer_phone": customer.phone if customer else "N/A",
        "shop_id": order.shop_id,
        "shop_name": shop.name if shop else f"Shop #{order.shop_id}",
        "shop_lat": shop.lat if shop else None,
        "shop_lng": shop.lng if shop else None,
        "rider_id": order.rider_id,
        "rider_name": rider.name if rider else None,
        "rider_phone": rider.phone if rider else None,
        "items": parsed_items,
        "subtotal": float(order.subtotal),
        "delivery_fee": float(order.delivery_fee),
        "surge_fee": float(order.surge_fee),
        "tax_amount": float(order.tax_amount),
        "platform_fee": float(order.platform_fee),
        "merchant_payout": float(order.merchant_payout),
        "total_amount": float(order.total_amount),
        "distance_units": float(order.distance_units),
        "eta_mins": order.eta_mins,
        "payment_method": order.payment_method,
        "payment_status": order.payment_status,
        "fulfillment_mode": order.fulfillment_mode,
        "substitution_preference": order.substitution_preference,
        "prep_time_mins": order.prep_time_mins,
        "pickup_pin": order.pickup_pin,
        "delivery_otp": order.delivery_otp,
        "reject_reason": order.reject_reason,
        "rider_offer_status": order.rider_offer_status,
        "rider_lat": order.rider_lat,
        "rider_lng": order.rider_lng,
        "rider_checkpoint": order.rider_checkpoint,
        "customer_rating": order.customer_rating,
        "status": order.status,
        "delivery_landmark": order.delivery_landmark,
        "substitution_note": order.substitution_note,
        "dispute_note": order.dispute_note,
        "created_at_utc": order.created_at_utc,
    }


def _serialize_khata(entry: KhataLedger) -> dict[str, Any]:
    return {
        "id": entry.id,
        "shop_id": entry.shop_id,
        "customer_name": entry.customer_name,
        "customer_phone": entry.customer_phone,
        "amount": float(entry.amount),
        "entry_type": entry.entry_type,
        "note": entry.note,
        "created_at_utc": entry.created_at_utc,
    }


# ---------------------------------------------------------------------------
# Pydantic Request Schemas
# ---------------------------------------------------------------------------
class CatalogItemCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=160)
    item_type: str = Field(default="product", pattern="^(product|service)$")
    price: Decimal = Field(..., ge=Decimal("0.00"))
    unit: str = Field(default="unit", max_length=32)
    stock_qty: int = Field(default=10, ge=0)
    is_available: bool = True
    image_url: str | None = Field(default=None, max_length=300)
    description: str | None = None
    brand_manufacturer: str | None = Field(default=None, max_length=120)
    mfg_date: str | None = Field(default=None, max_length=32)
    expiry_date: str | None = Field(default=None, max_length=32)
    country_of_origin: str | None = Field(default=None, max_length=80)
    mrp: Decimal | None = Field(default=None, ge=Decimal("0.00"))


class VoiceCommandRequest(BaseModel):
    transcript: str = Field(..., min_length=1, max_length=500)
    shop_id: int | None = None
    region_code: str | None = None
    language: str | None = None


class OrderItemInput(BaseModel):
    catalog_item_id: int | None = None
    name: str | None = None
    qty: int = Field(..., ge=1)
    unit_price: Decimal | None = Field(default=None, ge=Decimal("0.00"))


class CatalogItemPatch(BaseModel):
    name: str | None = Field(default=None, max_length=160)
    is_available: bool | None = None
    stock_qty: int | None = Field(default=None, ge=0)
    price: Decimal | None = Field(default=None, ge=Decimal("0.00"))
    image_url: str | None = Field(default=None, max_length=300)
    description: str | None = None
    brand_manufacturer: str | None = Field(default=None, max_length=120)
    mfg_date: str | None = Field(default=None, max_length=32)
    expiry_date: str | None = Field(default=None, max_length=32)
    country_of_origin: str | None = Field(default=None, max_length=80)
    mrp: Decimal | None = Field(default=None, ge=Decimal("0.00"))


class ShopSettingsPatch(BaseModel):
    per_unit_delivery_fee: Decimal | None = Field(default=None, ge=Decimal("0.00"))
    min_order_amount: Decimal | None = Field(default=None, ge=Decimal("0.00"))
    max_delivery_radius: Decimal | None = Field(default=None, gt=Decimal("0.00"))
    opening_time: str | None = Field(default=None, max_length=16)
    closing_time: str | None = Field(default=None, max_length=16)


class UserRegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    phone: str = Field(..., min_length=4, max_length=32)
    role: str = Field(default="customer", pattern="^(customer|rider)$")
    language: str = Field(default="en", max_length=16)
    dir: str = Field(default="ltr", pattern="^(ltr|rtl)$")
    lat: float | None = None
    lng: float | None = None


class MerchantRegisterRequest(BaseModel):
    owner_name: str = Field(..., min_length=2, max_length=120)
    phone: str = Field(..., min_length=4, max_length=32)
    shop_name: str = Field(..., min_length=2, max_length=160)
    category: str = Field(..., min_length=2, max_length=80)
    region_code: str = Field(default="SA", max_length=8)
    city: str = Field(..., min_length=2, max_length=100)
    address_line: str = Field(..., min_length=3, max_length=255)
    postal_or_short_code: str | None = Field(default=None, max_length=32)
    landmark: str | None = Field(default=None, max_length=160)
    license_number: str = Field(..., min_length=3, max_length=80)
    lat: float = 24.7136
    lng: float = 46.6753
    max_delivery_radius: Decimal = Field(default=Decimal("6.00"), gt=Decimal("0.00"))
    min_order_amount: Decimal = Field(default=Decimal("20.00"), ge=Decimal("0.00"))
    per_unit_delivery_fee: Decimal = Field(default=Decimal("3.00"), ge=Decimal("0.00"))


class RiderActionRequest(BaseModel):
    action: str = Field(..., pattern="^(accept|reject|update_location|manual_assign)$")
    rider_id: int | None = None
    lat: float | None = None
    lng: float | None = None
    checkpoint: str | None = Field(default=None, max_length=120)


class RiderShiftPatch(BaseModel):
    is_online: bool
    lat: float | None = None
    lng: float | None = None


class ShopStatusPatch(BaseModel):
    is_open: bool


class ShopVerifyPatch(BaseModel):
    verification_status: str = Field(..., pattern="^(verified|pending|suspended)$")


class DemoLoginRequest(BaseModel):
    role: str = Field(..., pattern="^(customer|merchant|rider|admin)$")
    region_code: str = Field(default="SA", max_length=8)


class OrderCreate(BaseModel):
    customer_id: int
    shop_id: int
    items: list[OrderItemInput] = Field(..., min_length=1)
    distance_units: Decimal | None = Field(default=None, ge=Decimal("0.0"))
    customer_lat: float | None = None
    customer_lng: float | None = None
    surge_fee: Decimal = Field(default=Decimal("0.00"), ge=Decimal("0.00"))
    payment_method: str = Field(default="cash_on_delivery", max_length=32)
    fulfillment_mode: str = Field(
        default="platform_rider",
        pattern="^(platform_rider|merchant_fleet|self_pickup)$",
    )
    substitution_preference: str = Field(
        default="call_me",
        pattern="^(auto_replace|call_me|remove_item)$",
    )
    delivery_landmark: str | None = Field(default=None, max_length=200)
    substitution_note: str | None = None


class OrderPatch(BaseModel):
    status: str | None = Field(default=None, max_length=32)
    rider_id: int | None = None
    prep_time_mins: int | None = Field(default=None, ge=5, le=120)
    fulfillment_mode: str | None = Field(
        default=None,
        pattern="^(platform_rider|merchant_fleet|self_pickup)$",
    )
    adjusted_subtotal: Decimal | None = Field(default=None, ge=Decimal("0.00"))
    reject_reason: str | None = None
    verify_pickup_pin: str | None = Field(default=None, max_length=8)
    verify_delivery_otp: str | None = Field(default=None, max_length=8)
    customer_rating: int | None = Field(default=None, ge=1, le=5)
    substitution_note: str | None = None
    dispute_note: str | None = None


class KhataEntryCreate(BaseModel):
    customer_name: str = Field(..., min_length=1, max_length=120)
    customer_phone: str = Field(default="N/A", max_length=32)
    amount: Decimal = Field(..., gt=Decimal("0.00"))
    entry_type: str = Field(default="credit", pattern="^(credit|debit)$")
    note: str | None = None


# ---------------------------------------------------------------------------
# Health & Global Region Presets
# ---------------------------------------------------------------------------
@app.get("/health")
def health_check() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "hyperlocal-os-backend",
        "timestamp_utc": utc_now_iso(),
    }


@app.get("/api/regions")
def get_regions() -> dict[str, Any]:
    return {
        "regions": list_region_presets(),
    }


# ---------------------------------------------------------------------------
# Shops Discovery & Missed-Search Logging
# ---------------------------------------------------------------------------
@app.get("/api/shops")
def list_shops(
    region_code: str | None = Query(default=None),
    category: str | None = Query(default=None),
    search: str | None = Query(default=None),
    q: str | None = Query(default=None),
    lat: float | None = Query(default=None),
    lng: float | None = Query(default=None),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    query_text = (search or q or "").strip()
    stmt = db.query(Shop)

    if region_code:
        stmt = stmt.filter(func.upper(Shop.region_code) == region_code.strip().upper())
    if category:
        stmt = stmt.filter(Shop.category.ilike(f"%{category.strip()}%"))

    if query_text:
        like_expr = f"%{query_text}%"
        matching_shop_ids = [
            row[0]
            for row in db.query(CatalogItem.shop_id)
            .filter(CatalogItem.name.ilike(like_expr))
            .distinct()
            .all()
        ]
        filters = [
            Shop.name.ilike(like_expr),
            Shop.category.ilike(like_expr),
            Shop.city.ilike(like_expr),
            Shop.landmark.ilike(like_expr),
        ]
        if matching_shop_ids:
            filters.append(Shop.id.in_(matching_shop_ids))
        stmt = stmt.filter(or_(*filters))

    shops = stmt.order_by(Shop.rating.desc(), Shop.id.asc()).all()

    # Log empty search results into missed_searches for demand-gap analytics
    if query_text and not shops:
        rc = (region_code or "US").strip().upper()
        existing = (
            db.query(MissedSearch)
            .filter(
                func.lower(MissedSearch.query_text) == query_text.lower(),
                func.upper(MissedSearch.region_code) == rc,
            )
            .first()
        )
        if existing:
            existing.count += 1
            existing.created_at_utc = utc_now_iso()
        else:
            db.add(
                MissedSearch(
                    query_text=query_text,
                    region_code=rc,
                    count=1,
                    created_at_utc=utc_now_iso(),
                )
            )
        db.commit()

    serialized_shops: list[dict[str, Any]] = []
    for s in shops:
        row = _serialize_shop(s)
        preset = get_region_preset(s.region_code)
        if lat is not None and lng is not None:
            dist = _haversine_distance(lat, lng, s.lat, s.lng, preset.distance_unit)
            row["distance_from_customer"] = dist
            row["distance_unit"] = preset.distance_unit
            row["estimated_eta_mins"] = max(8, int(round(10 + dist * 4)))
            row["within_delivery_radius"] = dist <= float(s.max_delivery_radius)
        else:
            row["distance_from_customer"] = None
            row["distance_unit"] = preset.distance_unit
            row["estimated_eta_mins"] = 14
            row["within_delivery_radius"] = True
        serialized_shops.append(row)

    if lat is not None and lng is not None:
        serialized_shops.sort(key=lambda x: x["distance_from_customer"] if x["distance_from_customer"] is not None else 9999)

    return {
        "count": len(serialized_shops),
        "shops": serialized_shops,
    }


@app.get("/api/search/items")
def search_items_across_shops(
    q: str = Query(..., min_length=1),
    region_code: str | None = Query(default=None),
    lat: float | None = Query(default=None),
    lng: float | None = Query(default=None),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Cross-shop item discovery: find which verified shop stocks an item + distance & ETA."""
    like_expr = f"%{q.strip()}%"
    stmt = (
        db.query(CatalogItem, Shop)
        .join(Shop, CatalogItem.shop_id == Shop.id)
        .filter(
            Shop.verification_status == "verified",
            CatalogItem.is_available.is_(True),
            or_(
                CatalogItem.name.ilike(like_expr),
                CatalogItem.description.ilike(like_expr),
                CatalogItem.brand_manufacturer.ilike(like_expr),
            ),
        )
    )
    if region_code:
        stmt = stmt.filter(func.upper(Shop.region_code) == region_code.strip().upper())

    matches = stmt.all()
    results: list[dict[str, Any]] = []
    for item, shop in matches:
        preset = get_region_preset(shop.region_code)
        dist = (
            _haversine_distance(lat, lng, shop.lat, shop.lng, preset.distance_unit)
            if (lat is not None and lng is not None)
            else 1.8
        )
        results.append(
            {
                "item": _serialize_item(item),
                "shop_id": shop.id,
                "shop_name": shop.name,
                "shop_city": shop.city,
                "shop_landmark": shop.landmark,
                "shop_is_open": shop.is_open,
                "distance": dist,
                "distance_unit": preset.distance_unit,
                "estimated_eta_mins": max(8, int(round(10 + dist * 4))),
                "within_delivery_radius": dist <= float(shop.max_delivery_radius),
                "estimated_delivery_fee": float(_q(shop.per_unit_delivery_fee * Decimal(str(max(1.0, dist))))),
            }
        )
    results.sort(key=lambda r: r["distance"])
    return {"query": q.strip(), "count": len(results), "results": results}


# ---------------------------------------------------------------------------
# Catalog Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/catalog/{shop_id}")
def get_catalog(shop_id: int, db: Session = Depends(get_db)) -> dict[str, Any]:
    shop = db.get(Shop, shop_id)
    if not shop:
        raise HTTPException(status_code=404, detail="Shop not found")
    items = (
        db.query(CatalogItem)
        .filter(CatalogItem.shop_id == shop_id)
        .order_by(CatalogItem.id.asc())
        .all()
    )
    return {
        "shop": _serialize_shop(shop),
        "items": [_serialize_item(i) for i in items],
    }


@app.post("/api/catalog/{shop_id}", status_code=status.HTTP_201_CREATED)
def add_catalog_item(
    shop_id: int,
    payload: CatalogItemCreate,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    shop = db.get(Shop, shop_id)
    if not shop:
        raise HTTPException(status_code=404, detail="Shop not found")

    item = CatalogItem(
        shop_id=shop_id,
        name=payload.name.strip(),
        item_type=payload.item_type,
        price=_q(payload.price),
        unit=payload.unit.strip(),
        stock_qty=payload.stock_qty,
        is_available=payload.is_available,
        image_url=payload.image_url,
        description=payload.description,
        brand_manufacturer=payload.brand_manufacturer,
        mfg_date=payload.mfg_date,
        expiry_date=payload.expiry_date,
        country_of_origin=payload.country_of_origin,
        mrp=_q(payload.mrp) if payload.mrp is not None else None,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return {"item": _serialize_item(item)}


@app.patch("/api/catalog/{shop_id}/{item_id}")
async def update_catalog_item(
    shop_id: int,
    item_id: int,
    payload: CatalogItemPatch,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    item = db.get(CatalogItem, item_id)
    if not item or item.shop_id != shop_id:
        raise HTTPException(status_code=404, detail="Catalog item not found")
    if payload.name is not None:
        item.name = payload.name.strip()
    if payload.is_available is not None:
        item.is_available = payload.is_available
    if payload.stock_qty is not None:
        item.stock_qty = payload.stock_qty
    if payload.price is not None:
        item.price = _q(payload.price)
    if payload.image_url is not None:
        item.image_url = payload.image_url
    if payload.description is not None:
        item.description = payload.description
    if payload.brand_manufacturer is not None:
        item.brand_manufacturer = payload.brand_manufacturer
    if payload.mfg_date is not None:
        item.mfg_date = payload.mfg_date
    if payload.expiry_date is not None:
        item.expiry_date = payload.expiry_date
    if payload.country_of_origin is not None:
        item.country_of_origin = payload.country_of_origin
    if payload.mrp is not None:
        item.mrp = _q(payload.mrp)
    db.commit()
    db.refresh(item)
    serialized = _serialize_item(item)
    await live_hub.broadcast("catalog_updated", {"shop_id": shop_id, "item": serialized})
    return {"item": serialized}


@app.patch("/api/shops/{shop_id}/settings")
async def update_shop_settings(
    shop_id: int,
    payload: ShopSettingsPatch,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    shop = db.get(Shop, shop_id)
    if not shop:
        raise HTTPException(status_code=404, detail="Shop not found")
    if payload.per_unit_delivery_fee is not None:
        shop.per_unit_delivery_fee = _q(payload.per_unit_delivery_fee)
    if payload.min_order_amount is not None:
        shop.min_order_amount = _q(payload.min_order_amount)
    if payload.max_delivery_radius is not None:
        shop.max_delivery_radius = _q(payload.max_delivery_radius)
    if payload.opening_time is not None:
        shop.opening_time = payload.opening_time
    if payload.closing_time is not None:
        shop.closing_time = payload.closing_time
    db.commit()
    db.refresh(shop)
    return {"shop": _serialize_shop(shop)}


@app.patch("/api/shops/{shop_id}/status")
async def update_shop_status(
    shop_id: int,
    payload: ShopStatusPatch,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    shop = db.get(Shop, shop_id)
    if not shop:
        raise HTTPException(status_code=404, detail="Shop not found")
    shop.is_open = payload.is_open
    db.commit()
    db.refresh(shop)
    serialized = _serialize_shop(shop)
    await live_hub.broadcast("shop_toggled", {"shop_id": shop.id, "is_open": shop.is_open})
    return {"shop": serialized}


# ---------------------------------------------------------------------------
# Voice AI Command Execution Endpoint
# ---------------------------------------------------------------------------
def _build_tts_message(intent: str, language: str, data: dict[str, Any], currency_symbol: str) -> str:
    if intent == "snooze_item":
        name = data.get("name", "item")
        if language == "ar":
            return f"تم إيقاف توفر {name} مؤقتاً في المتجر."
        if language == "hi":
            return f"{name} ko catalog mein out-of-stock mark kar diya gaya hai."
        return f"Marked {name} as out of stock in your catalog."

    if intent == "add_items_batch":
        count = data.get("count", 0)
        names = ", ".join(item["name"] for item in data.get("items", [])[:4])
        if language == "ar":
            return f"تمت إضافة {count} منتجات دفعة واحدة إلى المتجر: {names}."
        if language == "hi":
            return f"{count} items ek saath catalog mein jod diye gaye hain: {names}."
        return f"Added {count} items in one batch to your catalog: {names}."

    if intent == "add_item":
        name = data["name"]
        qty = data["stock_qty"]
        unit = data["unit"]
        price = data["price"]
        if language == "ar":
            return f"تمت إضافة {qty} {unit} من {name} بسعر {price} {currency_symbol} إلى المتجر."
        if language == "hi":
            return f"{qty} {unit} {name} {currency_symbol}{price} mein catalog mein jod diya gaya hai."
        return f"Added {qty} {unit} of {name} at {currency_symbol}{price} to your catalog."

    if intent == "update_khata":
        customer = data["customer_name"]
        amount = data["amount"]
        entry_type = data["entry_type"]
        if language == "ar":
            action_ar = "رصيد دائن" if entry_type == "credit" else "دفعة"
            return f"تم تسجيل {action_ar} بقيمة {amount} {currency_symbol} لحساب {customer}."
        if language == "hi":
            action_hi = "udhaar" if entry_type == "credit" else "jama"
            return f"{customer} ke khate mein {currency_symbol}{amount} {action_hi} likh diya gaya hai."
        return f"Recorded {entry_type} of {currency_symbol}{amount} for {customer} in the khata ledger."

    if intent == "toggle_shop":
        is_open = data["is_open"]
        shop_name = data["shop_name"]
        if language == "ar":
            state_ar = "مفتوح الآن" if is_open else "مغلق الآن"
            return f"متجر {shop_name} أصبح {state_ar}."
        if language == "hi":
            state_hi = "khul gayi hai" if is_open else "band kar di gayi hai"
            return f"{shop_name} ab {state_hi}."
        state_en = "now open" if is_open else "now closed"
        return f"{shop_name} is {state_en}."

    # search_shop
    count = data.get("count", 0)
    query = data.get("query", "")
    if language == "ar":
        return f"تم العثور على {count} متاجر مطابقة لبحثك عن {query}."
    if language == "hi":
        return f"{query} ke liye {count} dukaan mili hain."
    return f"Found {count} matching shops for {query}."


@app.post("/api/voice/command")
async def execute_voice_command(
    req: VoiceCommandRequest,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    parsed = await parse_voice_command(req.transcript, preferred_language=req.language)
    intent = parsed["intent"]
    language = parsed.get("language", "en")
    payload = parsed.get("payload", {})

    # Resolve target shop (explicit shop_id -> region default -> first available shop)
    shop: Shop | None = None
    if req.shop_id is not None:
        shop = db.get(Shop, req.shop_id)
    if shop is None and req.region_code:
        shop = (
            db.query(Shop)
            .filter(func.upper(Shop.region_code) == req.region_code.strip().upper())
            .first()
        )
    if shop is None:
        shop = db.query(Shop).order_by(Shop.id.asc()).first()

    preset = get_region_preset(shop.region_code if shop else (req.region_code or "US"))
    execution_result: dict[str, Any] = {}

    if intent == "snooze_item":
        if not shop:
            raise HTTPException(status_code=404, detail="No shop available to snooze item.")
        item_query = str(payload.get("item_name", "")).strip()
        target_item = (
            db.query(CatalogItem)
            .filter(
                CatalogItem.shop_id == shop.id,
                CatalogItem.name.ilike(f"%{item_query}%"),
            )
            .first()
        )
        if not target_item:
            first_token = item_query.split()[0] if item_query else ""
            if first_token:
                target_item = (
                    db.query(CatalogItem)
                    .filter(
                        CatalogItem.shop_id == shop.id,
                        CatalogItem.name.ilike(f"%{first_token}%"),
                    )
                    .first()
                )
        if not target_item:
            execution_result = {"matched": False, "name": item_query, "shop_id": shop.id}
            tts_message = (
                f"Could not find {item_query} in {shop.name} catalog."
                if language == "en"
                else f"{shop.name} mein {item_query} nahi mila."
            )
        else:
            target_item.is_available = False
            db.commit()
            db.refresh(target_item)
            execution_result = _serialize_item(target_item)
            tts_message = _build_tts_message("snooze_item", language, execution_result, preset.currency_symbol)
            await live_hub.broadcast("catalog_updated", {"shop_id": shop.id, "item": execution_result})

    elif intent == "add_items_batch":
        if not shop:
            raise HTTPException(status_code=404, detail="No shop available to add catalog items.")
        created_items: list[dict[str, Any]] = []
        for entry in payload.get("items", []):
            item = CatalogItem(
                shop_id=shop.id,
                name=str(entry.get("name", "New Item")).strip(),
                item_type=entry.get("item_type", "product")
                if entry.get("item_type") in {"product", "service"}
                else "product",
                price=_q(Decimal(str(entry.get("price", 0)))),
                unit=str(entry.get("unit", "unit")).strip(),
                stock_qty=max(0, int(entry.get("stock_qty", 10))),
                is_available=True,
            )
            db.add(item)
            db.flush()
            created_items.append(_serialize_item(item))
        db.commit()
        execution_result = {"count": len(created_items), "items": created_items, "shop_id": shop.id}
        tts_message = _build_tts_message("add_items_batch", language, execution_result, preset.currency_symbol)
        await live_hub.broadcast("catalog_updated", {"shop_id": shop.id, "items_added": len(created_items)})

    elif intent == "add_item":
        if not shop:
            raise HTTPException(status_code=404, detail="No shop available to add catalog item.")
        item = CatalogItem(
            shop_id=shop.id,
            name=str(payload.get("name", "New Item")).strip(),
            item_type=payload.get("item_type", "product")
            if payload.get("item_type") in {"product", "service"}
            else "product",
            price=_q(Decimal(str(payload.get("price", 0)))),
            unit=str(payload.get("unit", "unit")).strip(),
            stock_qty=max(0, int(payload.get("stock_qty", 10))),
            is_available=True,
        )
        db.add(item)
        db.commit()
        db.refresh(item)
        execution_result = _serialize_item(item)
        tts_message = _build_tts_message(intent, language, execution_result, preset.currency_symbol)
        await live_hub.broadcast("catalog_updated", {"shop_id": shop.id, "item": execution_result})

    elif intent == "update_khata":
        if not shop:
            raise HTTPException(status_code=404, detail="No shop available to record khata entry.")
        entry_type = payload.get("entry_type", "credit")
        if entry_type not in {"credit", "debit"}:
            entry_type = "credit"
        entry = KhataLedger(
            shop_id=shop.id,
            customer_name=str(payload.get("customer_name", "Walk-in Customer")).strip(),
            customer_phone=str(payload.get("customer_phone") or "N/A").strip(),
            amount=_q(Decimal(str(payload.get("amount", 0)))),
            entry_type=entry_type,
            note=str(payload.get("note") or req.transcript).strip(),
            created_at_utc=utc_now_iso(),
        )
        db.add(entry)
        db.commit()
        db.refresh(entry)
        execution_result = _serialize_khata(entry)
        tts_message = _build_tts_message(intent, language, execution_result, preset.currency_symbol)
        await live_hub.broadcast("khata_updated", {"shop_id": shop.id, "entry": execution_result})

    elif intent == "toggle_shop":
        if not shop:
            raise HTTPException(status_code=404, detail="No shop available to toggle status.")
        shop.is_open = bool(payload.get("is_open", True))
        db.commit()
        db.refresh(shop)
        execution_result = {
            "shop_id": shop.id,
            "shop_name": shop.name,
            "is_open": shop.is_open,
        }
        tts_message = _build_tts_message(intent, language, execution_result, preset.currency_symbol)
        await live_hub.broadcast("shop_toggled", execution_result)

    else:
        # search_shop
        query_text = str(payload.get("query") or req.transcript).strip()
        category = payload.get("category")
        search_res = list_shops(
            region_code=req.region_code,
            category=category,
            search=query_text,
            q=None,
            db=db,
        )
        execution_result = {
            "query": query_text,
            "category": category,
            "count": search_res["count"],
            "shops": search_res["shops"],
        }
        tts_message = _build_tts_message("search_shop", language, execution_result, preset.currency_symbol)

    return {
        "intent": intent,
        "language": language,
        "direction": "rtl" if language == "ar" else "ltr",
        "parser_source": parsed.get("source", "deterministic_fallback"),
        "confidence": parsed.get("confidence", 0.9),
        "parsed_payload": payload,
        "result": execution_result,
        "tts_confirmation": tts_message,
        "webhook_signature": sign_webhook_payload(json.dumps(execution_result, sort_keys=True)),
    }


# ---------------------------------------------------------------------------
# Orders Lifecycle Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/orders")
def list_orders(
    shop_id: int | None = Query(default=None),
    customer_id: int | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    stmt = db.query(Order)
    if shop_id is not None:
        stmt = stmt.filter(Order.shop_id == shop_id)
    if customer_id is not None:
        stmt = stmt.filter(Order.customer_id == customer_id)
    if status_filter:
        stmt = stmt.filter(Order.status == status_filter.strip())
    orders = stmt.order_by(Order.id.desc()).all()
    return {
        "count": len(orders),
        "orders": [_serialize_order(o) for o in orders],
    }


@app.post("/api/orders", status_code=status.HTTP_201_CREATED)
async def create_order(payload: OrderCreate, db: Session = Depends(get_db)) -> dict[str, Any]:
    shop = db.get(Shop, payload.shop_id)
    if not shop:
        raise HTTPException(status_code=404, detail="Shop not found")
    customer = db.get(User, payload.customer_id)
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")

    preset = get_region_preset(shop.region_code)
    normalized_items: list[dict[str, Any]] = []
    subtotal = Decimal("0.00")

    for line in payload.items:
        item_name = line.name
        unit_price = line.unit_price
        if line.catalog_item_id is not None:
            cat_item = db.get(CatalogItem, line.catalog_item_id)
            if not cat_item or cat_item.shop_id != shop.id:
                raise HTTPException(
                    status_code=404,
                    detail=f"Catalog item {line.catalog_item_id} not found in shop {shop.id}",
                )
            item_name = cat_item.name
            unit_price = cat_item.price
        if unit_price is None:
            raise HTTPException(
                status_code=400,
                detail="Each item must provide either catalog_item_id or unit_price.",
            )
        line_total = _q(unit_price * Decimal(line.qty))
        subtotal = _q(subtotal + line_total)
        normalized_items.append(
            {
                "catalog_item_id": line.catalog_item_id,
                "name": item_name or "Item",
                "qty": line.qty,
                "unit_price": str(_q(unit_price)),
            }
        )

    if payload.customer_lat is not None and payload.customer_lng is not None:
        real_dist = _haversine_distance(
            payload.customer_lat,
            payload.customer_lng,
            shop.lat,
            shop.lng,
            preset.distance_unit,
        )
        distance_units = Decimal(str(max(0.5, real_dist)))
    else:
        distance_units = payload.distance_units if payload.distance_units is not None else Decimal("2.0")

    delivery_fee = (
        Decimal("0.00")
        if payload.fulfillment_mode == "self_pickup"
        else _q(shop.per_unit_delivery_fee * distance_units)
    )
    surge_fee = Decimal("0.00") if payload.fulfillment_mode == "self_pickup" else _q(payload.surge_fee)
    tax_amount = _q(subtotal * preset.tax_rate)
    platform_fee = _q(subtotal * PLATFORM_COMMISSION_RATE)
    total_amount = _q(subtotal + delivery_fee + surge_fee + tax_amount + platform_fee)
    pickup_pin = f"{secrets.randbelow(9000) + 1000}"
    delivery_otp = f"{secrets.randbelow(9000) + 1000}"
    payment_status = "unpaid_cod" if payload.payment_method == "cash_on_delivery" else "paid_online"
    eta_mins = 10 if payload.fulfillment_mode == "self_pickup" else max(10, int(round(10 + float(distance_units) * 4)))

    order = Order(
        customer_id=customer.id,
        shop_id=shop.id,
        rider_id=None,
        items_json=json.dumps(normalized_items, ensure_ascii=False),
        subtotal=subtotal,
        delivery_fee=delivery_fee,
        surge_fee=surge_fee,
        tax_amount=tax_amount,
        platform_fee=platform_fee,
        merchant_payout=subtotal,
        total_amount=total_amount,
        distance_units=_q(distance_units),
        eta_mins=eta_mins,
        payment_method=payload.payment_method,
        payment_status=payment_status,
        fulfillment_mode=payload.fulfillment_mode,
        substitution_preference=payload.substitution_preference,
        prep_time_mins=15,
        pickup_pin=pickup_pin,
        delivery_otp=delivery_otp,
        rider_offer_status="unassigned",
        status="pending",
        delivery_landmark=payload.delivery_landmark,
        substitution_note=payload.substitution_note,
        dispute_note=None,
        created_at_utc=utc_now_iso(),
    )
    db.add(order)
    db.commit()
    db.refresh(order)

    serialized = _serialize_order(order)
    await live_hub.broadcast(
        "order_created",
        {
            "order": serialized,
            "shop_name": shop.name,
            "region_code": shop.region_code,
        },
    )
    return {
        "order": serialized,
        "region_tax_label": preset.tax_label,
        "currency_symbol": preset.currency_symbol,
        "webhook_signature": sign_webhook_payload(json.dumps(serialized, sort_keys=True)),
    }


@app.patch("/api/orders/{order_id}")
async def update_order(
    order_id: int,
    payload: OrderPatch,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    if payload.verify_pickup_pin is not None:
        if payload.verify_pickup_pin.strip() != order.pickup_pin:
            raise HTTPException(status_code=400, detail="Invalid 4-digit Pickup PIN.")
    if payload.verify_delivery_otp is not None:
        if payload.verify_delivery_otp.strip() != order.delivery_otp:
            raise HTTPException(status_code=400, detail="Invalid 4-digit Delivery OTP.")
    if payload.adjusted_subtotal is not None:
        shop = db.get(Shop, order.shop_id)
        preset = get_region_preset(shop.region_code if shop else "US")
        order.subtotal = _q(payload.adjusted_subtotal)
        order.tax_amount = _q(order.subtotal * preset.tax_rate)
        order.platform_fee = _q(order.subtotal * PLATFORM_COMMISSION_RATE)
        order.merchant_payout = order.subtotal
        order.total_amount = _q(
            order.subtotal + order.delivery_fee + order.surge_fee + order.tax_amount + order.platform_fee
        )
    if payload.prep_time_mins is not None:
        order.prep_time_mins = payload.prep_time_mins
        order.eta_mins = payload.prep_time_mins + max(5, int(round(float(order.distance_units) * 4)))
    if payload.fulfillment_mode is not None:
        order.fulfillment_mode = payload.fulfillment_mode
    if payload.reject_reason is not None:
        order.reject_reason = payload.reject_reason.strip()
    if payload.customer_rating is not None:
        order.customer_rating = payload.customer_rating
        shop = db.get(Shop, order.shop_id)
        if shop:
            shop.rating = _q((shop.rating * Decimal("4") + Decimal(str(payload.customer_rating))) / Decimal("5"))
    if payload.status is not None:
        new_status = payload.status.strip()
        order.status = new_status
        if new_status in {"rejected", "cancelled"} and order.payment_status == "paid_online":
            order.payment_status = "refunded"
            customer = db.get(User, order.customer_id)
            if customer:
                customer.wallet_balance = _q(customer.wallet_balance + order.total_amount)
        if new_status == "ready_for_pickup" and order.fulfillment_mode == "platform_rider" and order.rider_id is None:
            shop = db.get(Shop, order.shop_id)
            if shop:
                try:
                    rejected = set(json.loads(order.rejected_rider_ids_json or "[]"))
                except json.JSONDecodeError:
                    rejected = set()
                nearest = _find_nearest_online_rider(db, shop, exclude_ids=rejected)
                if nearest:
                    order.rider_id = nearest.id
                    order.rider_offer_status = "offered"
                    order.rider_lat = nearest.lat
                    order.rider_lng = nearest.lng
                    order.rider_checkpoint = f"Offered to {nearest.name}"
        if new_status == "out_for_delivery":
            order.rider_offer_status = "picked_up"
            order.rider_checkpoint = "Picked Up • En Route to Customer"
        if new_status == "delivered":
            order.rider_offer_status = "delivered"
            order.rider_checkpoint = "Delivered"
            if order.payment_method == "cash_on_delivery":
                order.payment_status = "paid_cod_collected"
            shop = db.get(Shop, order.shop_id)
            if shop:
                owner = db.get(User, shop.owner_id)
                if owner:
                    owner.wallet_balance = _q(owner.wallet_balance + order.merchant_payout)
    if payload.rider_id is not None:
        rider = db.get(User, payload.rider_id)
        if not rider:
            raise HTTPException(status_code=404, detail="Rider user not found")
        order.rider_id = rider.id
    if payload.substitution_note is not None:
        order.substitution_note = payload.substitution_note.strip()
    if payload.dispute_note is not None:
        order.dispute_note = payload.dispute_note.strip()
        if payload.status is None:
            order.status = "disputed"

    db.commit()
    db.refresh(order)
    serialized = _serialize_order(order, db)
    await live_hub.broadcast("order_updated", {"order": serialized})
    return {"order": serialized}


@app.post("/api/orders/{order_id}/rider-action")
async def rider_order_action(
    order_id: int,
    payload: RiderActionRequest,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Handle Rider Accept, Reject (Auto-Reassign to next nearest online rider), Live GPS, or Manual Assign."""
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    shop = db.get(Shop, order.shop_id)

    if payload.action == "accept":
        target_rider_id = payload.rider_id or order.rider_id
        rider = db.get(User, target_rider_id) if target_rider_id else None
        if not rider:
            raise HTTPException(status_code=404, detail="Rider not found")
        order.rider_id = rider.id
        order.rider_offer_status = "accepted"
        order.rider_lat = payload.lat if payload.lat is not None else rider.lat
        order.rider_lng = payload.lng if payload.lng is not None else rider.lng
        order.rider_checkpoint = f"{rider.name} accepted • Heading to {shop.name if shop else 'Shop'}"

    elif payload.action == "reject":
        rejecting_id = payload.rider_id or order.rider_id
        try:
            rejected = set(json.loads(order.rejected_rider_ids_json or "[]"))
        except json.JSONDecodeError:
            rejected = set()
        if rejecting_id:
            rejected.add(int(rejecting_id))
        order.rejected_rider_ids_json = json.dumps(sorted(rejected))
        next_rider = _find_nearest_online_rider(db, shop, exclude_ids=rejected) if shop else None
        if next_rider:
            order.rider_id = next_rider.id
            order.rider_offer_status = "offered"
            order.rider_lat = next_rider.lat
            order.rider_lng = next_rider.lng
            order.rider_checkpoint = f"Auto-reassigned to {next_rider.name}"
        else:
            order.rider_id = None
            order.rider_offer_status = "unassigned"
            order.rider_checkpoint = "Awaiting manual rider assignment"

    elif payload.action == "manual_assign":
        if not payload.rider_id:
            raise HTTPException(status_code=400, detail="rider_id required for manual_assign")
        rider = db.get(User, payload.rider_id)
        if not rider or rider.role != "rider":
            raise HTTPException(status_code=404, detail="Rider not found")
        order.rider_id = rider.id
        order.rider_offer_status = "offered"
        order.rider_lat = rider.lat
        order.rider_lng = rider.lng
        order.rider_checkpoint = f"Manually assigned to {rider.name}"

    elif payload.action == "update_location":
        if payload.lat is not None:
            order.rider_lat = payload.lat
        if payload.lng is not None:
            order.rider_lng = payload.lng
        if payload.checkpoint:
            order.rider_checkpoint = payload.checkpoint.strip()
        if order.rider_id:
            rider = db.get(User, order.rider_id)
            if rider and payload.lat is not None and payload.lng is not None:
                rider.lat = payload.lat
                rider.lng = payload.lng

    db.commit()
    db.refresh(order)
    serialized = _serialize_order(order, db)
    await live_hub.broadcast("order_updated", {"order": serialized, "rider_action": payload.action})
    return {"order": serialized}


@app.get("/api/riders")
def list_riders(db: Session = Depends(get_db)) -> dict[str, Any]:
    riders = db.query(User).filter(User.role == "rider").order_by(User.id.asc()).all()
    return {
        "riders": [
            {
                "id": r.id,
                "name": r.name,
                "phone": r.phone,
                "is_online": r.is_online,
                "lat": r.lat,
                "lng": r.lng,
                "trust_score": float(r.trust_score),
            }
            for r in riders
        ]
    }


@app.patch("/api/riders/{rider_id}/shift")
async def update_rider_shift(
    rider_id: int,
    payload: RiderShiftPatch,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    rider = db.get(User, rider_id)
    if not rider or rider.role != "rider":
        raise HTTPException(status_code=404, detail="Rider not found")
    rider.is_online = payload.is_online
    if payload.lat is not None:
        rider.lat = payload.lat
    if payload.lng is not None:
        rider.lng = payload.lng
    db.commit()
    db.refresh(rider)
    return {
        "rider": {
            "id": rider.id,
            "name": rider.name,
            "is_online": rider.is_online,
            "lat": rider.lat,
            "lng": rider.lng,
        }
    }


@app.post("/api/auth/register", status_code=status.HTTP_201_CREATED)
def auth_register_user(payload: UserRegisterRequest, db: Session = Depends(get_db)) -> dict[str, Any]:
    existing = db.query(User).filter(User.phone == payload.phone.strip()).first()
    if existing:
        raise HTTPException(status_code=409, detail="Phone number already registered.")
    user = User(
        name=payload.name.strip(),
        phone=payload.phone.strip(),
        role=payload.role,
        language=payload.language,
        dir=payload.dir,
        is_online=True,
        lat=payload.lat,
        lng=payload.lng,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(user.id, user.role, user.name, user.phone)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "name": user.name,
            "phone": user.phone,
            "role": user.role,
            "language": user.language,
            "dir": user.dir,
        },
    }


@app.post("/api/merchants/register", status_code=status.HTTP_201_CREATED)
async def merchant_self_register(
    payload: MerchantRegisterRequest,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Self-registration for new merchants -> creates pending shop for Admin KYC verification."""
    existing = db.query(User).filter(User.phone == payload.phone.strip()).first()
    if existing:
        raise HTTPException(status_code=409, detail="Phone number already registered.")
    preset = get_region_preset(payload.region_code)
    owner = User(
        name=payload.owner_name.strip(),
        phone=payload.phone.strip(),
        role="merchant",
        language=preset.default_language,
        dir=preset.direction,
    )
    db.add(owner)
    db.flush()

    shop = Shop(
        owner_id=owner.id,
        name=payload.shop_name.strip(),
        category=payload.category.strip(),
        region_code=preset.region_code,
        address_line=payload.address_line.strip(),
        city=payload.city.strip(),
        postal_or_short_code=payload.postal_or_short_code,
        landmark=payload.landmark,
        lat=payload.lat,
        lng=payload.lng,
        max_delivery_radius=_q(payload.max_delivery_radius),
        min_order_amount=_q(payload.min_order_amount),
        per_unit_delivery_fee=_q(payload.per_unit_delivery_fee),
        is_open=True,
        verification_status="pending",
        license_number=payload.license_number.strip(),
        rating=Decimal("5.00"),
    )
    db.add(shop)
    db.commit()
    db.refresh(owner)
    db.refresh(shop)

    token = create_access_token(owner.id, owner.role, owner.name, owner.phone)
    serialized_shop = _serialize_shop(shop)
    await live_hub.broadcast("merchant_registered", {"shop": serialized_shop})
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": owner.id,
            "name": owner.name,
            "phone": owner.phone,
            "role": owner.role,
            "language": owner.language,
            "dir": owner.dir,
        },
        "shop": serialized_shop,
    }


# ---------------------------------------------------------------------------
# Khata Ledger Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/khata/{shop_id}")
def get_khata_ledger(shop_id: int, db: Session = Depends(get_db)) -> dict[str, Any]:
    shop = db.get(Shop, shop_id)
    if not shop:
        raise HTTPException(status_code=404, detail="Shop not found")

    entries = (
        db.query(KhataLedger)
        .filter(KhataLedger.shop_id == shop_id)
        .order_by(KhataLedger.id.desc())
        .all()
    )

    total_credit = Decimal("0.00")
    total_debit = Decimal("0.00")
    for e in entries:
        if e.entry_type == "credit":
            total_credit += e.amount
        else:
            total_debit += e.amount

    preset = get_region_preset(shop.region_code)
    return {
        "shop_id": shop_id,
        "currency_symbol": preset.currency_symbol,
        "total_credit": float(_q(total_credit)),
        "total_debit": float(_q(total_debit)),
        "net_outstanding": float(_q(total_credit - total_debit)),
        "entries": [_serialize_khata(e) for e in entries],
    }


@app.post("/api/khata/{shop_id}", status_code=status.HTTP_201_CREATED)
def add_khata_entry(
    shop_id: int,
    payload: KhataEntryCreate,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    shop = db.get(Shop, shop_id)
    if not shop:
        raise HTTPException(status_code=404, detail="Shop not found")

    entry = KhataLedger(
        shop_id=shop_id,
        customer_name=payload.customer_name.strip(),
        customer_phone=payload.customer_phone.strip(),
        amount=_q(payload.amount),
        entry_type=payload.entry_type,
        note=payload.note.strip() if payload.note else None,
        created_at_utc=utc_now_iso(),
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return {"entry": _serialize_khata(entry)}


# ---------------------------------------------------------------------------
# Admin Analytics & Demo Reset Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/admin/analytics")
def admin_analytics(db: Session = Depends(get_db)) -> dict[str, Any]:
    total_gmv = db.query(func.coalesce(func.sum(Order.total_amount), Decimal("0.00"))).scalar()
    platform_revenue = db.query(
        func.coalesce(func.sum(Order.platform_fee), Decimal("0.00"))
    ).scalar()
    active_shops = db.query(func.count(Shop.id)).filter(Shop.is_open.is_(True)).scalar() or 0
    total_orders = db.query(func.count(Order.id)).scalar() or 0

    top_missed = (
        db.query(MissedSearch)
        .order_by(MissedSearch.count.desc(), MissedSearch.id.desc())
        .limit(10)
        .all()
    )

    return {
        "total_gmv": float(_q(Decimal(str(total_gmv)))),
        "platform_commission_revenue": float(_q(Decimal(str(platform_revenue)))),
        "active_shops_count": int(active_shops),
        "total_orders_count": int(total_orders),
        "top_missed_searches": [
            {
                "id": m.id,
                "query_text": m.query_text,
                "region_code": m.region_code,
                "count": m.count,
                "created_at_utc": m.created_at_utc,
            }
            for m in top_missed
        ],
        "generated_at_utc": utc_now_iso(),
    }


def _enforce_role_if_authenticated(authorization: str | None, allowed: set[str]) -> None:
    """Enforce RBAC whenever a Bearer JWT is present (blocks wrong-role tokens)."""
    if not authorization or not authorization.lower().startswith("bearer "):
        return
    claims = decode_access_token(authorization.split(" ", 1)[1])
    if not claims or claims.get("role") not in allowed:
        raise HTTPException(
            status_code=403,
            detail=f"Forbidden: requires role in {sorted(allowed)}.",
        )


@app.patch("/api/admin/shops/{shop_id}/verify")
async def admin_verify_shop(
    shop_id: int,
    payload: ShopVerifyPatch,
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _enforce_role_if_authenticated(authorization, {"admin"})
    shop = db.get(Shop, shop_id)
    if not shop:
        raise HTTPException(status_code=404, detail="Shop not found")
    shop.verification_status = payload.verification_status
    db.commit()
    db.refresh(shop)
    serialized = _serialize_shop(shop)
    await live_hub.broadcast("shop_verified", {"shop_id": shop.id, "verification_status": shop.verification_status})
    return {"shop": serialized}


@app.post("/api/admin/reset-demo")
async def admin_reset_demo(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    _enforce_role_if_authenticated(authorization, {"admin"})
    counts = reset_and_seed()
    await live_hub.broadcast("demo_reset", {"seeded_counts": counts})
    return {
        "status": "reset_complete",
        "seeded_counts": counts,
        "timestamp_utc": utc_now_iso(),
    }


@app.post("/api/auth/demo-login")
def auth_demo_login(payload: DemoLoginRequest, db: Session = Depends(get_db)) -> dict[str, Any]:
    """1-click demo role authentication for /demo showcase hub."""
    rc = payload.region_code.strip().upper()
    role_phone_map = {
        ("customer", "SA"): "+966-55-333-4401",
        ("merchant", "SA"): "+966-50-111-2201",
        ("rider", "SA"): "+966-54-777-8801",
        ("customer", "IN"): "+91-98204-55601",
        ("merchant", "IN"): "+91-98201-11201",
        ("rider", "IN"): "+91-98209-77801",
        ("customer", "GB"): "+44-7700-900201",
        ("merchant", "GB"): "+44-7700-900101",
        ("rider", "GB"): "+44-7700-900301",
        ("customer", "US"): "+1-212-555-0182",
        ("merchant", "US"): "+1-212-555-0141",
        ("rider", "US"): "+1-212-555-0199",
        ("admin", "SA"): "+1-555-000-0001",
    }
    phone = role_phone_map.get((payload.role, rc))
    user = db.query(User).filter(User.phone == phone).first() if phone else None
    if not user:
        user = db.query(User).filter(User.role == payload.role).first()
    if not user:
        raise HTTPException(status_code=404, detail=f"No demo user found for role {payload.role}")
    token = create_access_token(user.id, user.role, user.name, user.phone)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "name": user.name,
            "phone": user.phone,
            "role": user.role,
            "language": user.language,
            "dir": user.dir,
        },
    }


# ---------------------------------------------------------------------------
# Role-Based OTP + JWT Authentication
# ---------------------------------------------------------------------------
class OTPRequest(BaseModel):
    phone: str = Field(..., min_length=4, max_length=32)


class OTPVerifyRequest(BaseModel):
    phone: str = Field(..., min_length=4, max_length=32)
    otp: str = Field(..., min_length=4, max_length=8)


@app.post("/api/auth/request-otp")
def auth_request_otp(payload: OTPRequest, db: Session = Depends(get_db)) -> dict[str, Any]:
    user = db.query(User).filter(User.phone == payload.phone.strip()).first()
    if not user:
        raise HTTPException(
            status_code=404,
            detail="Phone not registered. Try a seeded demo phone (e.g. +966-50-111-2201).",
        )
    otp_code = generate_otp(user.phone)
    return {
        "status": "otp_sent",
        "phone": user.phone,
        "role": user.role,
        "name": user.name,
        "demo_otp": otp_code,
    }


@app.post("/api/auth/verify-otp")
def auth_verify_otp(payload: OTPVerifyRequest, db: Session = Depends(get_db)) -> dict[str, Any]:
    if not verify_otp_code(payload.phone, payload.otp):
        raise HTTPException(status_code=401, detail="Invalid or expired OTP code.")
    user = db.query(User).filter(User.phone == payload.phone.strip()).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    token = create_access_token(user.id, user.role, user.name, user.phone)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "name": user.name,
            "phone": user.phone,
            "role": user.role,
            "language": user.language,
            "dir": user.dir,
        },
    }


@app.get("/api/auth/me")
def auth_me(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer token.")
    token = authorization.split(" ", 1)[1]
    claims = decode_access_token(token)
    if not claims:
        raise HTTPException(status_code=401, detail="Invalid or expired token.")
    return {"user": claims}


# ---------------------------------------------------------------------------
# Regional Tax Compliance (ZATCA Phase-1 TLV QR & India GST Invoice)
# ---------------------------------------------------------------------------
@app.get("/api/compliance/invoice/{order_id}")
def get_compliance_invoice(order_id: int, db: Session = Depends(get_db)) -> dict[str, Any]:
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    shop = db.get(Shop, order.shop_id)
    if not shop:
        raise HTTPException(status_code=404, detail="Shop not found")

    try:
        items = json.loads(order.items_json)
    except json.JSONDecodeError:
        items = []

    invoice = build_regional_invoice(
        order_id=order.id,
        shop_name=shop.name,
        region_code=shop.region_code,
        license_number=shop.license_number,
        subtotal=order.subtotal,
        delivery_fee=order.delivery_fee,
        surge_fee=order.surge_fee,
        tax_amount=order.tax_amount,
        platform_fee=order.platform_fee,
        total_amount=order.total_amount,
        created_at_utc=order.created_at_utc,
        items=items,
    )
    return {"invoice": invoice}


# ---------------------------------------------------------------------------
# Smart Demand-Gap Alerts for Merchants
# ---------------------------------------------------------------------------
@app.get("/api/merchant/demand-alerts/{shop_id}")
def get_merchant_demand_alerts(shop_id: int, db: Session = Depends(get_db)) -> dict[str, Any]:
    shop = db.get(Shop, shop_id)
    if not shop:
        raise HTTPException(status_code=404, detail="Shop not found")

    missed = (
        db.query(MissedSearch)
        .filter(func.upper(MissedSearch.region_code) == shop.region_code.upper())
        .order_by(MissedSearch.count.desc(), MissedSearch.id.desc())
        .limit(5)
        .all()
    )
    preset = get_region_preset(shop.region_code)
    return {
        "shop_id": shop.id,
        "region_code": shop.region_code,
        "currency_symbol": preset.currency_symbol,
        "alerts": [
            {
                "id": m.id,
                "query_text": m.query_text,
                "count": m.count,
                "region_code": m.region_code,
                "suggested_price": 15.0 if shop.region_code == "SA" else (199.0 if shop.region_code == "IN" else 9.99),
                "created_at_utc": m.created_at_utc,
            }
            for m in missed
        ],
    }


# ---------------------------------------------------------------------------
# Real-Time WebSocket Endpoint
# ---------------------------------------------------------------------------
@app.websocket("/ws/events")
async def websocket_events(ws: WebSocket) -> None:
    await live_hub.connect(ws)
    try:
        await ws.send_text(
            json.dumps({"type": "connected", "timestamp_utc": utc_now_iso()})
        )
        while True:
            msg = await ws.receive_text()
            if msg.strip().lower() == "ping":
                await ws.send_text(json.dumps({"type": "pong", "timestamp_utc": utc_now_iso()}))
    except WebSocketDisconnect:
        live_hub.disconnect(ws)
    except Exception:
        live_hub.disconnect(ws)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8002, reload=False)
