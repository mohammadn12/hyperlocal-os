"""Regional tax compliance helpers for hyperlocal-os.

Implements:
  - Saudi Arabia ZATCA Phase-1 TLV Base64 QR encoding (Tags 1..5)
  - India GST invoice breakdown (CGST + SGST split)
  - Multi-country structured tax invoice payload builder
"""

from __future__ import annotations

import base64
from decimal import Decimal, ROUND_HALF_UP
from typing import Any

from region_presets import get_region_preset


def _q(val: Decimal) -> Decimal:
    return val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _tlv_bytes(tag: int, value: str) -> bytes:
    encoded = value.encode("utf-8")
    if len(encoded) > 255:
        encoded = encoded[:255]
    return bytes([tag, len(encoded)]) + encoded


def encode_zatca_phase1_tlv_base64(
    *,
    seller_name: str,
    vat_number: str,
    timestamp_utc: str,
    invoice_total: Decimal | str,
    vat_total: Decimal | str,
) -> str:
    """Encode a ZATCA Phase-1 compliant TLV QR payload into Base64.

    Tags:
      1: Seller's Name
      2: VAT Registration Number
      3: Invoice Timestamp (ISO-8601 UTC)
      4: Invoice Total (with VAT)
      5: VAT Total
    """
    payload = b"".join(
        [
            _tlv_bytes(1, seller_name),
            _tlv_bytes(2, vat_number),
            _tlv_bytes(3, timestamp_utc),
            _tlv_bytes(4, str(_q(Decimal(str(invoice_total))))),
            _tlv_bytes(5, str(_q(Decimal(str(vat_total))))),
        ]
    )
    return base64.b64encode(payload).decode("ascii")


def build_regional_invoice(
    *,
    order_id: int,
    shop_name: str,
    region_code: str,
    license_number: str | None,
    subtotal: Decimal,
    delivery_fee: Decimal,
    surge_fee: Decimal,
    tax_amount: Decimal,
    platform_fee: Decimal,
    total_amount: Decimal,
    created_at_utc: str,
    items: list[dict[str, Any]],
) -> dict[str, Any]:
    """Build a multi-country tax-compliant invoice summary."""
    preset = get_region_preset(region_code)
    tax_id = license_number or f"{preset.region_code}-TAX-000000"

    invoice: dict[str, Any] = {
        "invoice_number": f"INV-{preset.region_code}-{order_id:06d}",
        "order_id": order_id,
        "seller_name": shop_name,
        "region_code": preset.region_code,
        "currency_code": preset.currency_code,
        "currency_symbol": preset.currency_symbol,
        "tax_label": preset.tax_label,
        "tax_rate": float(preset.tax_rate),
        "tax_registration": tax_id,
        "issued_at_utc": created_at_utc,
        "items": items,
        "subtotal": float(_q(subtotal)),
        "delivery_fee": float(_q(delivery_fee)),
        "surge_fee": float(_q(surge_fee)),
        "tax_amount": float(_q(tax_amount)),
        "platform_fee": float(_q(platform_fee)),
        "total_amount": float(_q(total_amount)),
    }

    if preset.region_code in {"SA", "AE"}:
        invoice["zatca_phase1_tlv_base64"] = encode_zatca_phase1_tlv_base64(
            seller_name=shop_name,
            vat_number=tax_id,
            timestamp_utc=created_at_utc,
            invoice_total=total_amount,
            vat_total=tax_amount,
        )
        invoice["compliance_standard"] = "ZATCA Phase-1 Simplified Tax Invoice (TLV QR)"
    elif preset.region_code == "IN":
        half_tax = _q(tax_amount / Decimal("2"))
        invoice["gst_breakdown"] = {
            "cgst_rate": float(preset.tax_rate / Decimal("2")),
            "sgst_rate": float(preset.tax_rate / Decimal("2")),
            "cgst_amount": float(half_tax),
            "sgst_amount": float(_q(tax_amount - half_tax)),
        }
        invoice["compliance_standard"] = "India GST Tax Invoice (CGST + SGST)"
    else:
        invoice["compliance_standard"] = f"{preset.region_name} {preset.tax_label} Receipt"

    return invoice
