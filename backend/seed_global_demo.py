"""Global demo database seeder for hyperlocal-os.

Populates realistic multi-country demo shops, catalog items, orders,
khata ledger entries, and missed searches across Riyadh, Mumbai, London,
and New York using exact Decimal math and ISO-8601 UTC timestamps.
"""

from __future__ import annotations

import json
from decimal import Decimal, ROUND_HALF_UP

from database import Base, SessionLocal, engine
from models import (
    CatalogItem,
    KhataLedger,
    MissedSearch,
    Order,
    Shop,
    User,
    utc_now_iso,
)
from region_presets import get_region_preset


def _q(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _build_order(
    *,
    customer_id: int,
    shop: Shop,
    rider_id: int | None,
    items: list[dict[str, str | int]],
    delivery_fee: Decimal,
    surge_fee: Decimal,
    platform_fee: Decimal,
    payment_method: str,
    status: str,
    delivery_landmark: str,
    fulfillment_mode: str = "platform_rider",
    substitution_preference: str = "call_me",
    prep_time_mins: int = 15,
    pickup_pin: str = "1024",
    delivery_otp: str = "4821",
    substitution_note: str | None = None,
    dispute_note: str | None = None,
) -> Order:
    preset = get_region_preset(shop.region_code)
    subtotal = _q(
        sum(
            Decimal(str(item["unit_price"])) * Decimal(str(item["qty"]))
            for item in items
        )
    )
    tax_amount = _q(subtotal * preset.tax_rate)
    total_amount = _q(subtotal + delivery_fee + surge_fee + tax_amount + platform_fee)
    payment_status = (
        "paid_online"
        if payment_method != "cash_on_delivery"
        else ("paid_cod_collected" if status == "delivered" else "unpaid_cod")
    )
    rider_offer_status = (
        "delivered"
        if status == "delivered"
        else ("picked_up" if status == "out_for_delivery" else ("offered" if rider_id else "unassigned"))
    )
    return Order(
        customer_id=customer_id,
        shop_id=shop.id,
        rider_id=rider_id,
        items_json=json.dumps(items, ensure_ascii=False),
        subtotal=subtotal,
        delivery_fee=_q(delivery_fee),
        surge_fee=_q(surge_fee),
        tax_amount=tax_amount,
        platform_fee=_q(platform_fee),
        total_amount=total_amount,
        payment_method=payment_method,
        payment_status=payment_status,
        merchant_payout=subtotal,
        distance_units=Decimal("2.00"),
        eta_mins=15,
        fulfillment_mode=fulfillment_mode,
        substitution_preference=substitution_preference,
        prep_time_mins=prep_time_mins,
        pickup_pin=pickup_pin,
        delivery_otp=delivery_otp,
        rider_offer_status=rider_offer_status,
        rider_lat=shop.lat if rider_id else None,
        rider_lng=shop.lng if rider_id else None,
        rider_checkpoint="Delivered" if status == "delivered" else ("En Route" if status == "out_for_delivery" else "Ready for Dispatch"),
        status=status,
        delivery_landmark=delivery_landmark,
        substitution_note=substitution_note,
        dispute_note=dispute_note,
        created_at_utc=utc_now_iso(),
    )


def reset_and_seed() -> dict[str, int]:
    """Drop and recreate all tables, then seed global hyperlocal demo data."""
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)

    with SessionLocal() as db:
        # 1. Users (Merchants, Customers, Riders, Admin)
        users = {
            "admin": User(
                name="Global Ops Admin",
                phone="+1-555-000-0001",
                role="admin",
                language="en",
                dir="ltr",
                wallet_balance=Decimal("0.00"),
                trust_score=Decimal("5.00"),
            ),
            # Riyadh (SA - RTL)
            "merchant_riyadh_mart": User(
                name="Tariq Al-Otaibi",
                phone="+966-50-111-2201",
                role="merchant",
                language="ar",
                dir="rtl",
                wallet_balance=Decimal("1420.50"),
                trust_score=Decimal("4.95"),
            ),
            "merchant_riyadh_barber": User(
                name="Faisal Al-Harbi",
                phone="+966-50-111-2202",
                role="merchant",
                language="ar",
                dir="rtl",
                wallet_balance=Decimal("860.00"),
                trust_score=Decimal("4.90"),
            ),
            "customer_riyadh": User(
                name="Noura Al-Qahtani",
                phone="+966-55-333-4401",
                role="customer",
                language="ar",
                dir="rtl",
                wallet_balance=Decimal("250.00"),
                trust_score=Decimal("4.92"),
            ),
            "rider_riyadh": User(
                name="Khalid Al-Mutairi",
                phone="+966-54-777-8801",
                role="rider",
                language="ar",
                dir="rtl",
                wallet_balance=Decimal("310.75"),
                trust_score=Decimal("4.88"),
                is_online=True,
                lat=24.7155,
                lng=46.6780,
            ),
            "rider_riyadh_2": User(
                name="Omar Al-Zahrani",
                phone="+966-54-777-8802",
                role="rider",
                language="ar",
                dir="rtl",
                wallet_balance=Decimal("185.00"),
                trust_score=Decimal("4.92"),
                is_online=True,
                lat=24.7310,
                lng=46.6620,
            ),
            # Mumbai (IN - LTR)
            "merchant_mumbai_kirana": User(
                name="Rajesh Sharma",
                phone="+91-98201-11201",
                role="merchant",
                language="hi",
                dir="ltr",
                wallet_balance=Decimal("18450.00"),
                trust_score=Decimal("4.94"),
            ),
            "merchant_mumbai_clinic": User(
                name="Dr. Meera Deshmukh",
                phone="+91-98201-11202",
                role="merchant",
                language="en",
                dir="ltr",
                wallet_balance=Decimal("12900.00"),
                trust_score=Decimal("4.98"),
            ),
            "customer_mumbai": User(
                name="Ananya Kulkarni",
                phone="+91-98204-55601",
                role="customer",
                language="en",
                dir="ltr",
                wallet_balance=Decimal("1500.00"),
                trust_score=Decimal("4.91"),
            ),
            "rider_mumbai": User(
                name="Vikram Patil",
                phone="+91-98209-77801",
                role="rider",
                language="hi",
                dir="ltr",
                wallet_balance=Decimal("2450.00"),
                trust_score=Decimal("4.86"),
                is_online=True,
                lat=19.0640,
                lng=72.8310,
            ),
            "rider_mumbai_2": User(
                name="Suresh Jadhav",
                phone="+91-98209-77802",
                role="rider",
                language="hi",
                dir="ltr",
                wallet_balance=Decimal("1620.00"),
                trust_score=Decimal("4.90"),
                is_online=True,
                lat=19.0750,
                lng=72.8420,
            ),
            # London (GB - LTR)
            "merchant_london": User(
                name="Oliver Bennett",
                phone="+44-7700-900101",
                role="merchant",
                language="en",
                dir="ltr",
                wallet_balance=Decimal("640.25"),
                trust_score=Decimal("4.89"),
            ),
            "customer_london": User(
                name="Amelia Clarke",
                phone="+44-7700-900201",
                role="customer",
                language="en",
                dir="ltr",
                wallet_balance=Decimal("85.00"),
                trust_score=Decimal("4.95"),
            ),
            "rider_london": User(
                name="Liam O'Connor",
                phone="+44-7700-900301",
                role="rider",
                language="en",
                dir="ltr",
                wallet_balance=Decimal("192.40"),
                trust_score=Decimal("4.84"),
                is_online=True,
                lat=51.5405,
                lng=-0.1450,
            ),
            # New York (US - LTR)
            "merchant_ny": User(
                name="Carlos Rivera",
                phone="+1-212-555-0141",
                role="merchant",
                language="en",
                dir="ltr",
                wallet_balance=Decimal("915.60"),
                trust_score=Decimal("4.91"),
            ),
            "customer_ny": User(
                name="Maya Lin",
                phone="+1-212-555-0182",
                role="customer",
                language="en",
                dir="ltr",
                wallet_balance=Decimal("120.00"),
                trust_score=Decimal("4.93"),
            ),
            "rider_ny": User(
                name="Devon Brooks",
                phone="+1-212-555-0199",
                role="rider",
                language="en",
                dir="ltr",
                wallet_balance=Decimal("275.30"),
                trust_score=Decimal("4.87"),
                is_online=True,
                lat=40.7185,
                lng=-73.9560,
            ),
        }
        db.add_all(users.values())
        db.flush()

        # 2. Shops across Riyadh, Mumbai, London, New York
        shops = {
            "al_noor_mart": Shop(
                owner_id=users["merchant_riyadh_mart"].id,
                name="Al-Noor Fresh Mart",
                category="Grocery",
                region_code="SA",
                address_line="Olaya Street, Building 42",
                city="Riyadh",
                postal_or_short_code="RRRD2929",
                landmark="Near Kingdom Centre South Gate",
                lat=24.7117,
                lng=46.6744,
                max_delivery_radius=Decimal("8.00"),
                min_order_amount=Decimal("25.00"),
                per_unit_delivery_fee=Decimal("3.00"),
                opening_time="06:00",
                closing_time="23:59",
                is_open=True,
                verification_status="verified",
                license_number="CR-1010482910",
                rating=Decimal("4.90"),
            ),
            "riyadh_barber": Shop(
                owner_id=users["merchant_riyadh_barber"].id,
                name="Riyadh Barber Studio",
                category="Grooming & Services",
                region_code="SA",
                address_line="Anas Ibn Malik Road, Al Malqa",
                city="Riyadh",
                postal_or_short_code="RAMA4410",
                landmark="Opposite Riyadh Park Mall",
                lat=24.7995,
                lng=46.6122,
                max_delivery_radius=Decimal("10.00"),
                min_order_amount=Decimal("50.00"),
                per_unit_delivery_fee=Decimal("5.00"),
                opening_time="10:00",
                closing_time="23:00",
                is_open=True,
                verification_status="verified",
                license_number="CR-1010593012",
                rating=Decimal("4.85"),
            ),
            "sharma_kirana": Shop(
                owner_id=users["merchant_mumbai_kirana"].id,
                name="Sharma Kirana",
                category="Grocery",
                region_code="IN",
                address_line="14 Pali Mala Road, Bandra West",
                city="Mumbai",
                postal_or_short_code="400050",
                landmark="Beside Pali Hill Water Tank",
                lat=19.0607,
                lng=72.8275,
                max_delivery_radius=Decimal("5.00"),
                min_order_amount=Decimal("100.00"),
                per_unit_delivery_fee=Decimal("10.00"),
                opening_time="07:00",
                closing_time="22:30",
                is_open=True,
                verification_status="verified",
                license_number="FSSAI-21523041000891",
                rating=Decimal("4.92"),
            ),
            "care_clinic": Shop(
                owner_id=users["merchant_mumbai_clinic"].id,
                name="Care Clinic",
                category="Healthcare & Pharmacy",
                region_code="IN",
                address_line="Shop 3, Lokhandwala Complex, Andheri West",
                city="Mumbai",
                postal_or_short_code="400053",
                landmark="Near Lokhandwala Circle",
                lat=19.1415,
                lng=72.8266,
                max_delivery_radius=Decimal("6.00"),
                min_order_amount=Decimal("150.00"),
                per_unit_delivery_fee=Decimal("15.00"),
                opening_time="08:30",
                closing_time="21:30",
                is_open=True,
                verification_status="verified",
                license_number="MH-CLINIC-88412",
                rating=Decimal("4.96"),
            ),
            "camden_grocer": Shop(
                owner_id=users["merchant_london"].id,
                name="Camden Organic Grocer",
                category="Grocery & Bakery",
                region_code="GB",
                address_line="78 Camden High Street",
                city="London",
                postal_or_short_code="NW1 0LT",
                landmark="2 mins from Camden Town Tube",
                lat=51.5390,
                lng=-0.1426,
                max_delivery_radius=Decimal("4.00"),
                min_order_amount=Decimal("12.00"),
                per_unit_delivery_fee=Decimal("1.75"),
                opening_time="07:30",
                closing_time="21:00",
                is_open=True,
                verification_status="verified",
                license_number="UK-FSA-992104",
                rating=Decimal("4.88"),
            ),
            "brooklyn_bodega": Shop(
                owner_id=users["merchant_ny"].id,
                name="Brooklyn Corner Bodega",
                category="Convenience & Deli",
                region_code="US",
                address_line="214 Bedford Avenue, Williamsburg",
                city="New York",
                postal_or_short_code="11249",
                landmark="Corner of Bedford Ave & N 5th St",
                lat=40.7168,
                lng=-73.9577,
                max_delivery_radius=Decimal("3.50"),
                min_order_amount=Decimal("10.00"),
                per_unit_delivery_fee=Decimal("1.50"),
                opening_time="00:00",
                closing_time="23:59",
                is_open=True,
                verification_status="verified",
                license_number="NYC-DCA-552019",
                rating=Decimal("4.87"),
            ),
            "jeddah_spice_pending": Shop(
                owner_id=users["merchant_riyadh_mart"].id,
                name="Al-Balad Spice & Roastery",
                category="Spices & Coffee",
                region_code="SA",
                address_line="King Abdulaziz Road, Al Olaya",
                city="Riyadh",
                postal_or_short_code="RRRD8821",
                landmark="Beside Al Faisaliyah Tower",
                lat=24.6905,
                lng=46.6853,
                max_delivery_radius=Decimal("6.00"),
                min_order_amount=Decimal("20.00"),
                per_unit_delivery_fee=Decimal("3.00"),
                opening_time="08:00",
                closing_time="23:00",
                is_open=True,
                verification_status="pending",
                license_number="CR-1010998811",
                rating=Decimal("4.75"),
            ),
        }
        db.add_all(shops.values())
        db.flush()

        # 3. Catalog Items (Products & Services)
        catalog_items = [
            # Al-Noor Fresh Mart (Riyadh - SAR)
            CatalogItem(
                shop_id=shops["al_noor_mart"].id,
                name="Almarai Fresh Milk 2L",
                item_type="product",
                price=Decimal("12.50"),
                unit="bottle",
                stock_qty=45,
                is_available=True,
                image_url="/store/prod-grocery.jpg",
                description="100% pure fresh cow's milk, chilled daily from Almarai Riyadh farms.",
                brand_manufacturer="Almarai Dairy Co.",
                mfg_date="2026-12-12",
                expiry_date="2026-12-19",
                country_of_origin="Saudi Arabia",
                mrp=Decimal("13.50"),
            ),
            CatalogItem(
                shop_id=shops["al_noor_mart"].id,
                name="Sukkari Dates Premium Box",
                item_type="product",
                price=Decimal("38.00"),
                unit="kg",
                stock_qty=30,
                is_available=True,
                image_url="/store/prod-dates.jpg",
                description="Hand-picked golden Al-Qassim Sukkari dates, soft caramel texture, sealed box.",
                brand_manufacturer="Al-Qassim Royal Farms",
                mfg_date="2026-11-01",
                expiry_date="2027-11-01",
                country_of_origin="Saudi Arabia",
                mrp=Decimal("42.00"),
            ),
            CatalogItem(
                shop_id=shops["al_noor_mart"].id,
                name="Arabic Khubz Flatbread Pack",
                item_type="product",
                price=Decimal("4.00"),
                unit="pack",
                stock_qty=80,
                is_available=True,
                image_url="/store/prod-bakery.jpg",
                description="Warm stone-baked traditional white Arabic flatbread (6 pieces per pack).",
                brand_manufacturer="Al-Noor Bakery",
                mfg_date="2026-12-13",
                expiry_date="2026-12-16",
                country_of_origin="Saudi Arabia",
                mrp=Decimal("4.50"),
            ),
            CatalogItem(
                shop_id=shops["al_noor_mart"].id,
                name="Organic Olive Oil 500ml",
                item_type="product",
                price=Decimal("34.50"),
                unit="bottle",
                stock_qty=18,
                is_available=True,
                image_url="/store/prod-dates.jpg",
                description="First cold-pressed extra virgin olive oil from Al-Jouf organic groves.",
                brand_manufacturer="Al-Jouf Organic",
                mfg_date="2026-10-15",
                expiry_date="2028-10-15",
                country_of_origin="Saudi Arabia",
                mrp=Decimal("39.00"),
            ),
            # Riyadh Barber Studio (Riyadh - SAR)
            CatalogItem(
                shop_id=shops["riyadh_barber"].id,
                name="Executive Haircut & Beard Trim",
                item_type="service",
                price=Decimal("85.00"),
                unit="session",
                stock_qty=12,
                is_available=True,
            ),
            CatalogItem(
                shop_id=shops["riyadh_barber"].id,
                name="Home Visit Grooming Package",
                item_type="service",
                price=Decimal("160.00"),
                unit="session",
                stock_qty=5,
                is_available=True,
            ),
            # Sharma Kirana (Mumbai - INR)
            CatalogItem(
                shop_id=shops["sharma_kirana"].id,
                name="Aashirvaad Whole Wheat Atta 5kg",
                item_type="product",
                price=Decimal("265.00"),
                unit="bag",
                stock_qty=40,
                is_available=True,
            ),
            CatalogItem(
                shop_id=shops["sharma_kirana"].id,
                name="Amul Taaza Milk 1L",
                item_type="product",
                price=Decimal("74.00"),
                unit="pack",
                stock_qty=60,
                is_available=True,
            ),
            CatalogItem(
                shop_id=shops["sharma_kirana"].id,
                name="Tata Tea Gold 500g",
                item_type="product",
                price=Decimal("290.00"),
                unit="pack",
                stock_qty=25,
                is_available=True,
            ),
            # Care Clinic (Mumbai - INR)
            CatalogItem(
                shop_id=shops["care_clinic"].id,
                name="General Physician Consultation",
                item_type="service",
                price=Decimal("500.00"),
                unit="visit",
                stock_qty=20,
                is_available=True,
            ),
            CatalogItem(
                shop_id=shops["care_clinic"].id,
                name="Home Blood Pressure & Sugar Check",
                item_type="service",
                price=Decimal("350.00"),
                unit="visit",
                stock_qty=15,
                is_available=True,
            ),
            CatalogItem(
                shop_id=shops["care_clinic"].id,
                name="Vitamin D3 60K Supplement Strip",
                item_type="product",
                price=Decimal("145.00"),
                unit="strip",
                stock_qty=50,
                is_available=True,
            ),
            # Camden Organic Grocer (London - GBP)
            CatalogItem(
                shop_id=shops["camden_grocer"].id,
                name="Artisan Sourdough Loaf",
                item_type="product",
                price=Decimal("4.80"),
                unit="loaf",
                stock_qty=22,
                is_available=True,
            ),
            CatalogItem(
                shop_id=shops["camden_grocer"].id,
                name="Organic Free-Range Eggs (6 Pack)",
                item_type="product",
                price=Decimal("3.40"),
                unit="box",
                stock_qty=35,
                is_available=True,
            ),
            CatalogItem(
                shop_id=shops["camden_grocer"].id,
                name="Oatly Barista Oat Milk 1L",
                item_type="product",
                price=Decimal("2.30"),
                unit="carton",
                stock_qty=40,
                is_available=True,
            ),
            # Brooklyn Corner Bodega (New York - USD)
            CatalogItem(
                shop_id=shops["brooklyn_bodega"].id,
                name="Bacon Egg & Cheese on Roll",
                item_type="product",
                price=Decimal("6.50"),
                unit="sandwich",
                stock_qty=50,
                is_available=True,
            ),
            CatalogItem(
                shop_id=shops["brooklyn_bodega"].id,
                name="Cold Brew Coffee 16oz",
                item_type="product",
                price=Decimal("4.25"),
                unit="cup",
                stock_qty=40,
                is_available=True,
            ),
            CatalogItem(
                shop_id=shops["brooklyn_bodega"].id,
                name="Organic Honeycrisp Apples",
                item_type="product",
                price=Decimal("3.99"),
                unit="lb",
                stock_qty=30,
                is_available=True,
            ),
        ]
        db.add_all(catalog_items)
        db.flush()

        # 4. Orders across all 4 cities
        orders = [
            _build_order(
                customer_id=users["customer_riyadh"].id,
                shop=shops["al_noor_mart"],
                rider_id=users["rider_riyadh"].id,
                items=[
                    {"name": "Almarai Fresh Milk 2L", "qty": 2, "unit_price": "12.50"},
                    {"name": "Sukkari Dates Premium Box", "qty": 1, "unit_price": "38.00"},
                    {"name": "Arabic Khubz Flatbread Pack", "qty": 2, "unit_price": "4.00"},
                ],
                delivery_fee=Decimal("9.00"),
                surge_fee=Decimal("0.00"),
                platform_fee=Decimal("2.00"),
                payment_method="mada_card",
                status="delivered",
                delivery_landmark="Al-Olaya Towers Entrance B",
                substitution_note="If Almarai 2L is out, substitute Nadec 2L.",
            ),
            _build_order(
                customer_id=users["customer_riyadh"].id,
                shop=shops["riyadh_barber"],
                rider_id=None,
                items=[
                    {"name": "Home Visit Grooming Package", "qty": 1, "unit_price": "160.00"},
                ],
                delivery_fee=Decimal("10.00"),
                surge_fee=Decimal("0.00"),
                platform_fee=Decimal("5.00"),
                payment_method="wallet",
                status="ready_for_pickup",
                fulfillment_mode="platform_rider",
                pickup_pin="2048",
                delivery_otp="7731",
                delivery_landmark="Villa 18, Al Malqa District",
            ),
            _build_order(
                customer_id=users["customer_mumbai"].id,
                shop=shops["sharma_kirana"],
                rider_id=users["rider_mumbai"].id,
                items=[
                    {"name": "Aashirvaad Whole Wheat Atta 5kg", "qty": 1, "unit_price": "265.00"},
                    {"name": "Amul Taaza Milk 1L", "qty": 2, "unit_price": "74.00"},
                    {"name": "Tata Tea Gold 500g", "qty": 1, "unit_price": "290.00"},
                ],
                delivery_fee=Decimal("25.00"),
                surge_fee=Decimal("10.00"),
                platform_fee=Decimal("5.00"),
                payment_method="upi",
                status="out_for_delivery",
                delivery_landmark="Sea Breeze Apt, Flat 402, Bandra West",
                substitution_note="Call before substituting Atta brand.",
            ),
            _build_order(
                customer_id=users["customer_london"].id,
                shop=shops["camden_grocer"],
                rider_id=users["rider_london"].id,
                items=[
                    {"name": "Artisan Sourdough Loaf", "qty": 1, "unit_price": "4.80"},
                    {"name": "Organic Free-Range Eggs (6 Pack)", "qty": 2, "unit_price": "3.40"},
                    {"name": "Oatly Barista Oat Milk 1L", "qty": 2, "unit_price": "2.30"},
                ],
                delivery_fee=Decimal("3.50"),
                surge_fee=Decimal("0.00"),
                platform_fee=Decimal("0.75"),
                payment_method="card",
                status="delivered",
                delivery_landmark="Regent's Canal Towpath Gate 4",
            ),
            _build_order(
                customer_id=users["customer_ny"].id,
                shop=shops["brooklyn_bodega"],
                rider_id=users["rider_ny"].id,
                items=[
                    {"name": "Bacon Egg & Cheese on Roll", "qty": 2, "unit_price": "6.50"},
                    {"name": "Cold Brew Coffee 16oz", "qty": 2, "unit_price": "4.25"},
                ],
                delivery_fee=Decimal("3.00"),
                surge_fee=Decimal("1.00"),
                platform_fee=Decimal("0.99"),
                payment_method="cash_on_delivery",
                status="preparing",
                delivery_landmark="Lobby buzz 14B, Berry Street",
            ),
        ]
        db.add_all(orders)
        db.flush()

        # 5. Khata Ledger (Neighborhood Credit / Tab Entries)
        khata_entries = [
            KhataLedger(
                shop_id=shops["al_noor_mart"].id,
                customer_name="Noura Al-Qahtani",
                customer_phone="+966-55-333-4401",
                amount=Decimal("120.00"),
                entry_type="credit",
                note="Weekly family groceries tab (Riyadh Olaya)",
                created_at_utc=utc_now_iso(),
            ),
            KhataLedger(
                shop_id=shops["al_noor_mart"].id,
                customer_name="Noura Al-Qahtani",
                customer_phone="+966-55-333-4401",
                amount=Decimal("70.00"),
                entry_type="debit",
                note="Partial cash settlement",
                created_at_utc=utc_now_iso(),
            ),
            KhataLedger(
                shop_id=shops["sharma_kirana"].id,
                customer_name="Ananya Kulkarni",
                customer_phone="+91-98204-55601",
                amount=Decimal("850.00"),
                entry_type="credit",
                note="Monthly staples khata",
                created_at_utc=utc_now_iso(),
            ),
            KhataLedger(
                shop_id=shops["sharma_kirana"].id,
                customer_name="Ananya Kulkarni",
                customer_phone="+91-98204-55601",
                amount=Decimal("500.00"),
                entry_type="debit",
                note="UPI settlement received",
                created_at_utc=utc_now_iso(),
            ),
            KhataLedger(
                shop_id=shops["camden_grocer"].id,
                customer_name="Amelia Clarke",
                customer_phone="+44-7700-900201",
                amount=Decimal("24.50"),
                entry_type="credit",
                note="Organic produce box subscription tab",
                created_at_utc=utc_now_iso(),
            ),
            KhataLedger(
                shop_id=shops["brooklyn_bodega"].id,
                customer_name="Maya Lin",
                customer_phone="+1-212-555-0182",
                amount=Decimal("18.75"),
                entry_type="credit",
                note="Morning coffee & deli tab",
                created_at_utc=utc_now_iso(),
            ),
        ]
        db.add_all(khata_entries)

        # 6. Missed Searches (Demand-Gap Intelligence)
        missed_searches = [
            MissedSearch(
                query_text="gluten free Arabic bread",
                region_code="SA",
                count=7,
                created_at_utc=utc_now_iso(),
            ),
            MissedSearch(
                query_text="cold pressed coconut oil 1L",
                region_code="IN",
                count=11,
                created_at_utc=utc_now_iso(),
            ),
            MissedSearch(
                query_text="oat milk matcha concentrate",
                region_code="GB",
                count=4,
                created_at_utc=utc_now_iso(),
            ),
            MissedSearch(
                query_text="vegan cream cheese bagel",
                region_code="US",
                count=9,
                created_at_utc=utc_now_iso(),
            ),
        ]
        db.add_all(missed_searches)

        db.commit()

        summary = {
            "users": len(users),
            "shops": len(shops),
            "catalog_items": len(catalog_items),
            "orders": len(orders),
            "khata_ledger": len(khata_entries),
            "missed_searches": len(missed_searches),
        }
        return summary


if __name__ == "__main__":
    counts = reset_and_seed()
    print("Database initialized and seeded successfully:", counts)
