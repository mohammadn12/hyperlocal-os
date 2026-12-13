"""Global region presets for hyperlocal-os.

Provides currency, tax, unit, and text-direction (LTR/RTL) configuration
for multi-country hyperlocal commerce deployments.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal
from typing import Any


@dataclass(frozen=True)
class RegionPreset:
    region_code: str
    region_name: str
    currency_code: str
    currency_symbol: str
    tax_label: str
    tax_rate: Decimal
    distance_unit: str
    weight_unit: str
    direction: str  # "ltr" or "rtl"
    default_language: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "region_code": self.region_code,
            "region_name": self.region_name,
            "currency_code": self.currency_code,
            "currency_symbol": self.currency_symbol,
            "tax_label": self.tax_label,
            "tax_rate": float(self.tax_rate),
            "distance_unit": self.distance_unit,
            "weight_unit": self.weight_unit,
            "direction": self.direction,
            "default_language": self.default_language,
        }


REGION_PRESETS: dict[str, RegionPreset] = {
    "US": RegionPreset(
        region_code="US",
        region_name="Global USD",
        currency_code="USD",
        currency_symbol="$",
        tax_label="Sales Tax",
        tax_rate=Decimal("0.08"),
        distance_unit="miles",
        weight_unit="lb",
        direction="ltr",
        default_language="en",
    ),
    "SA": RegionPreset(
        region_code="SA",
        region_name="Saudi Arabia",
        currency_code="SAR",
        currency_symbol="SAR",
        tax_label="VAT",
        tax_rate=Decimal("0.15"),
        distance_unit="km",
        weight_unit="kg",
        direction="rtl",
        default_language="ar",
    ),
    "IN": RegionPreset(
        region_code="IN",
        region_name="India",
        currency_code="INR",
        currency_symbol="₹",
        tax_label="GST",
        tax_rate=Decimal("0.05"),
        distance_unit="km",
        weight_unit="kg",
        direction="ltr",
        default_language="en",
    ),
    "GB": RegionPreset(
        region_code="GB",
        region_name="United Kingdom",
        currency_code="GBP",
        currency_symbol="£",
        tax_label="VAT",
        tax_rate=Decimal("0.20"),
        distance_unit="miles",
        weight_unit="kg",
        direction="ltr",
        default_language="en",
    ),
    "EU": RegionPreset(
        region_code="EU",
        region_name="Europe",
        currency_code="EUR",
        currency_symbol="€",
        tax_label="VAT",
        tax_rate=Decimal("0.19"),
        distance_unit="km",
        weight_unit="kg",
        direction="ltr",
        default_language="en",
    ),
    "AE": RegionPreset(
        region_code="AE",
        region_name="United Arab Emirates",
        currency_code="AED",
        currency_symbol="AED",
        tax_label="VAT",
        tax_rate=Decimal("0.05"),
        distance_unit="km",
        weight_unit="kg",
        direction="rtl",
        default_language="ar",
    ),
}


def get_region_preset(region_code: str, fallback: str = "US") -> RegionPreset:
    """Return the RegionPreset for a 2-letter region code, falling back to US."""
    code = (region_code or fallback).strip().upper()
    return REGION_PRESETS.get(code, REGION_PRESETS[fallback])


def list_region_presets() -> dict[str, dict[str, Any]]:
    """Return all region presets as JSON-serializable dictionaries."""
    return {code: preset.to_dict() for code, preset in REGION_PRESETS.items()}
