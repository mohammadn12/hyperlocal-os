"""SQLAlchemy ORM models for hyperlocal-os.

Uses strict ISO-8601 UTC timestamps and exact Numeric/Decimal money columns.
"""

from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Float,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database import Base

MONEY_TYPE = Numeric(12, 2, asdecimal=True)


def utc_now_iso() -> str:
    """Return current UTC timestamp in strict ISO-8601 format (YYYY-MM-DDTHH:MM:SSZ)."""
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            "role IN ('customer', 'merchant', 'rider', 'admin')",
            name="ck_users_role",
        ),
        CheckConstraint("dir IN ('ltr', 'rtl')", name="ck_users_dir"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    phone: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False, default="customer")
    language: Mapped[str] = mapped_column(String(16), nullable=False, default="en")
    dir: Mapped[str] = mapped_column(String(3), nullable=False, default="ltr")
    wallet_balance: Mapped[Decimal] = mapped_column(
        MONEY_TYPE, nullable=False, default=Decimal("0.00")
    )
    trust_score: Mapped[Decimal] = mapped_column(
        Numeric(5, 2, asdecimal=True), nullable=False, default=Decimal("5.00")
    )
    is_online: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lng: Mapped[float | None] = mapped_column(Float, nullable=True)

    owned_shops: Mapped[list[Shop]] = relationship("Shop", back_populates="owner")


class Shop(Base):
    __tablename__ = "shops"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    owner_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    region_code: Mapped[str] = mapped_column(String(8), nullable=False, index=True, default="US")
    address_line: Mapped[str] = mapped_column(String(255), nullable=False)
    city: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    postal_or_short_code: Mapped[str | None] = mapped_column(String(32), nullable=True)
    landmark: Mapped[str | None] = mapped_column(String(160), nullable=True)
    lat: Mapped[float] = mapped_column(Float, nullable=False)
    lng: Mapped[float] = mapped_column(Float, nullable=False)
    max_delivery_radius: Mapped[Decimal] = mapped_column(
        Numeric(8, 2, asdecimal=True), nullable=False, default=Decimal("5.00")
    )
    min_order_amount: Mapped[Decimal] = mapped_column(
        MONEY_TYPE, nullable=False, default=Decimal("0.00")
    )
    per_unit_delivery_fee: Mapped[Decimal] = mapped_column(
        MONEY_TYPE, nullable=False, default=Decimal("1.50")
    )
    opening_time: Mapped[str] = mapped_column(String(16), nullable=False, default="08:00")
    closing_time: Mapped[str] = mapped_column(String(16), nullable=False, default="22:00")
    is_open: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    verification_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="verified"
    )
    license_number: Mapped[str | None] = mapped_column(String(80), nullable=True)
    rating: Mapped[Decimal] = mapped_column(
        Numeric(3, 2, asdecimal=True), nullable=False, default=Decimal("4.80")
    )

    owner: Mapped[User] = relationship("User", back_populates="owned_shops")
    catalog_items: Mapped[list[CatalogItem]] = relationship(
        "CatalogItem", back_populates="shop", cascade="all, delete-orphan"
    )
    orders: Mapped[list[Order]] = relationship("Order", back_populates="shop")
    khata_entries: Mapped[list[KhataLedger]] = relationship(
        "KhataLedger", back_populates="shop", cascade="all, delete-orphan"
    )


class CatalogItem(Base):
    __tablename__ = "catalog_items"
    __table_args__ = (
        CheckConstraint(
            "item_type IN ('product', 'service')",
            name="ck_catalog_items_item_type",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    shop_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("shops.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    item_type: Mapped[str] = mapped_column(String(20), nullable=False, default="product")
    price: Mapped[Decimal] = mapped_column(MONEY_TYPE, nullable=False)
    unit: Mapped[str] = mapped_column(String(32), nullable=False, default="unit")
    stock_qty: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_available: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    image_url: Mapped[str | None] = mapped_column(String(300), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    brand_manufacturer: Mapped[str | None] = mapped_column(String(120), nullable=True)
    mfg_date: Mapped[str | None] = mapped_column(String(32), nullable=True)
    expiry_date: Mapped[str | None] = mapped_column(String(32), nullable=True)
    country_of_origin: Mapped[str | None] = mapped_column(String(80), nullable=True)
    mrp: Mapped[Decimal | None] = mapped_column(MONEY_TYPE, nullable=True)

    shop: Mapped[Shop] = relationship("Shop", back_populates="catalog_items")


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    customer_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id"), nullable=False, index=True
    )
    shop_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("shops.id"), nullable=False, index=True
    )
    rider_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id"), nullable=True, index=True
    )
    items_json: Mapped[str] = mapped_column(Text, nullable=False)
    subtotal: Mapped[Decimal] = mapped_column(
        MONEY_TYPE, nullable=False, default=Decimal("0.00")
    )
    delivery_fee: Mapped[Decimal] = mapped_column(
        MONEY_TYPE, nullable=False, default=Decimal("0.00")
    )
    surge_fee: Mapped[Decimal] = mapped_column(
        MONEY_TYPE, nullable=False, default=Decimal("0.00")
    )
    tax_amount: Mapped[Decimal] = mapped_column(
        MONEY_TYPE, nullable=False, default=Decimal("0.00")
    )
    platform_fee: Mapped[Decimal] = mapped_column(
        MONEY_TYPE, nullable=False, default=Decimal("0.00")
    )
    total_amount: Mapped[Decimal] = mapped_column(
        MONEY_TYPE, nullable=False, default=Decimal("0.00")
    )
    payment_method: Mapped[str] = mapped_column(
        String(32), nullable=False, default="cash_on_delivery"
    )
    payment_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="unpaid_cod"
    )
    merchant_payout: Mapped[Decimal] = mapped_column(
        MONEY_TYPE, nullable=False, default=Decimal("0.00")
    )
    distance_units: Mapped[Decimal] = mapped_column(
        Numeric(8, 2, asdecimal=True), nullable=False, default=Decimal("2.00")
    )
    eta_mins: Mapped[int] = mapped_column(Integer, nullable=False, default=15)
    fulfillment_mode: Mapped[str] = mapped_column(
        String(32), nullable=False, default="platform_rider"
    )
    substitution_preference: Mapped[str] = mapped_column(
        String(32), nullable=False, default="call_me"
    )
    prep_time_mins: Mapped[int] = mapped_column(Integer, nullable=False, default=15)
    pickup_pin: Mapped[str] = mapped_column(String(8), nullable=False, default="1024")
    delivery_otp: Mapped[str] = mapped_column(String(8), nullable=False, default="4821")
    reject_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    rider_offer_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="unassigned"
    )
    rejected_rider_ids_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    rider_lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    rider_lng: Mapped[float | None] = mapped_column(Float, nullable=True)
    rider_checkpoint: Mapped[str | None] = mapped_column(String(120), nullable=True)
    customer_rating: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="pending", index=True
    )
    delivery_landmark: Mapped[str | None] = mapped_column(String(200), nullable=True)
    substitution_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    dispute_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at_utc: Mapped[str] = mapped_column(
        String(32), nullable=False, default=utc_now_iso
    )

    shop: Mapped[Shop] = relationship("Shop", back_populates="orders")
    customer: Mapped[User] = relationship("User", foreign_keys=[customer_id])
    rider: Mapped[User | None] = relationship("User", foreign_keys=[rider_id])


class KhataLedger(Base):
    __tablename__ = "khata_ledger"
    __table_args__ = (
        CheckConstraint(
            "entry_type IN ('credit', 'debit')",
            name="ck_khata_ledger_entry_type",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    shop_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("shops.id", ondelete="CASCADE"), nullable=False, index=True
    )
    customer_name: Mapped[str] = mapped_column(String(120), nullable=False)
    customer_phone: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    amount: Mapped[Decimal] = mapped_column(MONEY_TYPE, nullable=False)
    entry_type: Mapped[str] = mapped_column(String(16), nullable=False)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at_utc: Mapped[str] = mapped_column(
        String(32), nullable=False, default=utc_now_iso
    )

    shop: Mapped[Shop] = relationship("Shop", back_populates="khata_entries")


class MissedSearch(Base):
    __tablename__ = "missed_searches"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    query_text: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    region_code: Mapped[str] = mapped_column(String(8), nullable=False, index=True)
    count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at_utc: Mapped[str] = mapped_column(
        String(32), nullable=False, default=utc_now_iso
    )
