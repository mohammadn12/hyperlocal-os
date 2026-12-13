"""Multi-language Voice AI intent parser for hyperlocal-os.

Supports English, Hindi/Hinglish, and Arabic.
Uses a configured local Ollama or OpenAI-compatible (e.g. Groq) free endpoint
when enabled via environment variables, and falls back deterministically to an
offline regex/NLP engine with zero external API keys required.
"""

from __future__ import annotations

import json
import os
import re
from typing import Any

import httpx

ARABIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")

UNIT_MAP: dict[str, str] = {
    "kg": "kg",
    "kgs": "kg",
    "kilo": "kg",
    "kilos": "kg",
    "kilogram": "kg",
    "kilograms": "kg",
    "كيلو": "kg",
    "كجم": "kg",
    "g": "g",
    "gm": "g",
    "gms": "g",
    "gram": "g",
    "grams": "g",
    "جرام": "g",
    "غرام": "g",
    "l": "L",
    "liter": "L",
    "liters": "L",
    "litre": "L",
    "litres": "L",
    "لتر": "L",
    "ml": "ml",
    "lb": "lb",
    "lbs": "lb",
    "pack": "pack",
    "packs": "pack",
    "packet": "pack",
    "packets": "pack",
    "bottle": "bottle",
    "bottles": "bottle",
    "box": "box",
    "boxes": "box",
    "dozen": "dozen",
    "piece": "unit",
    "pieces": "unit",
    "pcs": "unit",
    "حبة": "unit",
    "عبوة": "pack",
    "علبة": "box",
}

HINDI_KEYWORDS = {
    "karo",
    "kar",
    "kardo",
    "likh",
    "likho",
    "khate",
    "khata",
    "rupaye",
    "rupee",
    "rupees",
    "dukaan",
    "dukan",
    "band",
    "khol",
    "kholo",
    "jod",
    "jodo",
    "daal",
    "dalo",
    "mein",
    "ke",
    "ka",
    "ki",
    "aam",
    "chawal",
    "doodh",
    "udhaar",
    "jama",
}


def normalize_digits(text: str) -> str:
    """Convert Arabic-Indic and Persian digits to ASCII digits."""
    return text.translate(ARABIC_DIGITS)


def detect_language(text: str, preferred: str | None = None) -> str:
    """Detect whether the input command is Arabic ('ar'), Hindi/Hinglish ('hi'), or English ('en')."""
    if re.search(r"[\u0600-\u06FF]", text):
        return "ar"
    if re.search(r"[\u0900-\u097F]", text):
        return "hi"
    tokens = set(re.findall(r"[a-zA-Z]+", text.lower()))
    if tokens & HINDI_KEYWORDS:
        return "hi"
    if preferred and preferred.lower() in {"en", "hi", "ar"}:
        return preferred.lower()
    return "en"


def _parse_snooze_item(text: str, lower: str, language: str) -> dict[str, Any] | None:
    """Detect 1-sentence Voice Snooze (Out-of-Stock) commands in EN / HI / AR.

    Examples:
      - 'Mark Almarai milk out of stock'
      - 'Almarai milk khatam ho gaya'
      - 'حليب المراعي خلص'
    """
    oos_patterns = [
        r"\b(out\s+of\s+stock|sold\s+out|snooze|unavailable|finished)\b",
        r"\b(khatam|khatm|nahi\s+hai|band\s+karo\s+stock)\b",
        r"(خلص|نفذ|نفد|غير\s+متوفر|منتهي)",
    ]
    if not any(re.search(pat, lower) or re.search(pat, text) for pat in oos_patterns):
        return None

    cleaned = text
    strip_list = [
        r"\bmark\b",
        r"\bset\b",
        r"\bsnooze\b",
        r"\bout\s+of\s+stock\b",
        r"\bsold\s+out\b",
        r"\bunavailable\b",
        r"\bfinished\b",
        r"\bas\b",
        r"\bis\b",
        r"\bkhatam\s+ho\s+gaya\b",
        r"\bkhatam\b",
        r"\bkhatm\b",
        r"\bnahi\s+hai\b",
        r"خلص",
        r"نفذ",
        r"نفد",
        r"غير\s+متوفر",
        r"منتهي",
    ]
    for pat in strip_list:
        cleaned = re.sub(pat, " ", cleaned, flags=re.I)
    item_query = re.sub(r"\s+", " ", cleaned).strip(" .,?؟") or text.strip()

    return {
        "intent": "snooze_item",
        "language": language,
        "confidence": 0.94,
        "source": "deterministic_fallback",
        "payload": {
            "item_name": item_query,
            "is_available": False,
        },
    }


def _parse_toggle_shop(text: str, lower: str, language: str) -> dict[str, Any] | None:
    close_patterns = [
        r"\b(close|shut)\s+(the\s+)?(shop|store)\b",
        r"\b(dukaan|dukan|shop)\s+(band|close)\b",
        r"\bband\s+kar(o|do)?\b",
        r"(أغلق|اغلق|قفل|اقفل)\s+(المحل|المتجر|الدكان)",
    ]
    open_patterns = [
        r"\b(open|start)\s+(the\s+)?(shop|store)\b",
        r"\b(dukaan|dukan|shop)\s+(khol|kholo|open)\b",
        r"\bkhol\s*(do|o)?\b",
        r"(افتح|إفتح)\s+(المحل|المتجر|الدكان)",
    ]
    for pat in close_patterns:
        if re.search(pat, lower) or re.search(pat, text):
            return {
                "intent": "toggle_shop",
                "language": language,
                "confidence": 0.95,
                "source": "deterministic_fallback",
                "payload": {"is_open": False},
            }
    for pat in open_patterns:
        if re.search(pat, lower) or re.search(pat, text):
            return {
                "intent": "toggle_shop",
                "language": language,
                "confidence": 0.95,
                "source": "deterministic_fallback",
                "payload": {"is_open": True},
            }
    return None


def _parse_update_khata(text: str, lower: str, language: str) -> dict[str, Any] | None:
    khata_triggers = [
        "khata",
        "khate",
        "credit",
        "debit",
        "udhaar",
        "udhar",
        "tab",
        "ledger",
        "حساب",
        "دين",
        "سجل",
        "دفتر",
    ]
    if not any(tok in lower or tok in text for tok in khata_triggers):
        return None

    amount_match = re.search(r"(\d+(?:\.\d+)?)", text)
    if not amount_match:
        return None
    amount = float(amount_match.group(1))

    debit_triggers = ["debit", "paid", "payment", "received", "jama", "wapas", "دفع", "سدد"]
    entry_type = "debit" if any(tok in lower or tok in text for tok in debit_triggers) else "credit"

    customer_name = "Walk-in Customer"
    # Pattern 1: "Ramesh ke khate me 250 likh do"
    m_hi = re.search(r"^([A-Za-z\u0900-\u097F]+(?:\s+[A-Za-z\u0900-\u097F]+)?)\s+(?:ke|ka|ki)\s+(?:khate|khata)", text, re.I)
    # Pattern 2: "Add 100 credit for Ali" / "debit 50 from Sarah"
    m_en = re.search(r"\b(?:for|to|from|of)\s+([A-Za-z][A-Za-z\s]{1,40})$", text.strip(), re.I)
    # Pattern 3: Arabic "سجل 100 على حساب أحمد"
    m_ar = re.search(r"(?:حساب|لـ|ل)\s+([\u0600-\u06FF]+(?:\s+[\u0600-\u06FF]+)?)", text)

    if m_hi:
        customer_name = m_hi.group(1).strip().title()
    elif m_en:
        customer_name = m_en.group(1).strip().title()
    elif m_ar:
        customer_name = m_ar.group(1).strip()

    return {
        "intent": "update_khata",
        "language": language,
        "confidence": 0.93,
        "source": "deterministic_fallback",
        "payload": {
            "customer_name": customer_name,
            "customer_phone": "",
            "amount": amount,
            "entry_type": entry_type,
            "note": text.strip(),
        },
    }


def _parse_add_item(text: str, lower: str, language: str) -> dict[str, Any] | None:
    add_triggers = ["add", "create", "list", "stock", "jod", "daal", "أضف", "اضف", "ضيف", "أضيف"]
    has_add_trigger = any(tok in lower or tok in text for tok in add_triggers)

    # Extract quantity + unit if present (e.g. "5kg", "2 kilo", "٢ كيلو")
    unit_pattern = r"(\d+(?:\.\d+)?)\s*(kgs?|kilos?|kilograms?|gms?|grams?|g|litres?|liters?|l|ml|lbs?|packs?|packets?|bottles?|boxes?|dozen|pcs|pieces?|كيلو|كجم|جرام|غرام|لتر|حبة|عبوة|علبة)\b"
    qty_match = re.search(unit_pattern, text, re.I)

    # Extract price: "at 50", "for 50", "80 rupaye", "بـ 15 ريال", or second number
    price: float | None = None
    price_patterns = [
        r"(?:at|@|for|price|rs\.?|inr|usd|sar|gbp|eur|aed|\$|₹|£|€)\s*(\d+(?:\.\d+)?)",
        r"(\d+(?:\.\d+)?)\s*(?:rupaye|rupees?|rs\.?|dollars?|sar|riyal|riyals|pounds?|euros?|aed|ريال|ر\.س|درهم|روبية)",
        r"(?:بـ|ب|بسعر)\s*(\d+(?:\.\d+)?)",
    ]
    for pat in price_patterns:
        pm = re.search(pat, text, re.I)
        if pm:
            price = float(pm.group(1))
            break

    numbers = [float(n) for n in re.findall(r"\d+(?:\.\d+)?", text)]
    if price is None and len(numbers) >= 2:
        price = numbers[-1]
    elif price is None and len(numbers) == 1 and has_add_trigger:
        price = numbers[0]

    if not has_add_trigger and not (qty_match and price is not None):
        return None

    stock_qty = 10
    unit = "unit"
    if qty_match:
        stock_qty = max(1, int(round(float(qty_match.group(1)))))
        raw_unit = qty_match.group(2).lower()
        unit = UNIT_MAP.get(raw_unit, raw_unit)

    if price is None:
        price = 0.0

    # Clean out numbers, units, currency words, and command verbs to isolate the item name
    cleaned = text
    if qty_match:
        cleaned = cleaned.replace(qty_match.group(0), " ")
    for pat in price_patterns:
        cleaned = re.sub(pat, " ", cleaned, flags=re.I)

    stop_words = [
        r"\badd\b",
        r"\bcreate\b",
        r"\bkaro\b",
        r"\bkardo\b",
        r"\bjod\b",
        r"\bjodo\b",
        r"\bdaal\b",
        r"\bdalo\b",
        r"\bin\s+catalog\b",
        r"\bto\s+catalog\b",
        r"\bitem\b",
        r"\bat\b",
        r"\bfor\b",
        r"\bof\b",
        r"أضف",
        r"اضف",
        r"أضيف",
        r"ضيف",
        r"بـ",
        r"بسعر",
        r"ريال",
        r"درهم",
        r"ر\.س",
        r"rupaye",
        r"rupees?",
    ]
    for sw in stop_words:
        cleaned = re.sub(sw, " ", cleaned, flags=re.I)
    cleaned = re.sub(r"\d+(?:\.\d+)?", " ", cleaned)
    cleaned = re.sub(r"[^\w\s\u0600-\u06FF\u0900-\u097F-]", " ", cleaned)
    item_name = re.sub(r"\s+", " ", cleaned).strip()
    if not item_name:
        item_name = "New Item"
    elif language == "en":
        item_name = item_name.title()

    service_hints = ["haircut", "trim", "consultation", "repair", "salon", "massage", "حلاقة", "استشارة"]
    item_type = "service" if any(h in item_name.lower() for h in service_hints) else "product"

    return {
        "intent": "add_item",
        "language": language,
        "confidence": 0.92,
        "source": "deterministic_fallback",
        "payload": {
            "name": item_name,
            "item_type": item_type,
            "price": price,
            "unit": unit,
            "stock_qty": stock_qty,
            "is_available": True,
        },
    }


def _parse_search_shop(text: str, lower: str, language: str) -> dict[str, Any]:
    cleaned = text
    strip_phrases = [
        r"\bfind\b",
        r"\bsearch\b",
        r"\bshow\s+me\b",
        r"\blooking\s+for\b",
        r"\bnear\s+me\b",
        r"\bnearby\b",
        r"\bshops?\b",
        r"\bstores?\b",
        r"\bdhoondo\b",
        r"\bbatao\b",
        r"أبحث\s+عن",
        r"ابحث\s+عن",
        r"قريب(ة)?",
        r"بالقرب\s+مني",
    ]
    for pat in strip_phrases:
        cleaned = re.sub(pat, " ", cleaned, flags=re.I)
    query = re.sub(r"\s+", " ", cleaned).strip(" .,?؟") or text.strip()

    category: str | None = None
    if any(k in lower for k in ["salon", "barber", "grooming", "haircut", "حلاق"]):
        category = "Grooming"
    elif any(k in lower for k in ["clinic", "doctor", "pharmacy", "medicine", "عيادة", "صيدلية"]):
        category = "Healthcare"
    elif any(k in lower for k in ["grocery", "kirana", "mart", "mango", "milk", "rice", "بقالة", "سوبرماركت"]):
        category = "Grocery"

    return {
        "intent": "search_shop",
        "language": language,
        "confidence": 0.88,
        "source": "deterministic_fallback",
        "payload": {
            "query": query,
            "category": category,
        },
    }


def _parse_add_items_batch(text: str, lower: str, language: str) -> dict[str, Any] | None:
    """Detect multi-item voice cataloging in a single utterance.

    Example: 'Add 5kg rice at 50, 2L milk at 12, and 1kg sugar at 8'
    """
    segments = [
        seg.strip()
        for seg in re.split(r"\s*(?:,|;|\band\b|\baur\b|\bو\b)\s*", text, flags=re.I)
        if seg.strip()
    ]
    if len(segments) < 2:
        return None

    parsed_items: list[dict[str, Any]] = []
    for seg in segments:
        candidate = _parse_add_item(seg, seg.lower(), language)
        if candidate is None:
            candidate = _parse_add_item(f"add {seg}", f"add {seg.lower()}", language)
        if candidate and candidate["payload"]["price"] > 0:
            parsed_items.append(candidate["payload"])

    if len(parsed_items) >= 2:
        return {
            "intent": "add_items_batch",
            "language": language,
            "confidence": 0.93,
            "source": "deterministic_fallback",
            "payload": {"items": parsed_items},
        }
    return None


def parse_voice_deterministic(transcript: str, preferred_language: str | None = None) -> dict[str, Any]:
    """100% offline deterministic multilingual voice intent parser."""
    normalized = normalize_digits(transcript.strip())
    language = detect_language(normalized, preferred=preferred_language)
    lower = normalized.lower()

    for parser_fn in (
        _parse_snooze_item,
        _parse_toggle_shop,
        _parse_update_khata,
        _parse_add_items_batch,
        _parse_add_item,
    ):
        result = parser_fn(normalized, lower, language)
        if result is not None:
            result["raw_transcript"] = transcript
            return result

    result = _parse_search_shop(normalized, lower, language)
    result["raw_transcript"] = transcript
    return result


async def _parse_via_llm(transcript: str, language: str) -> dict[str, Any] | None:
    """Optionally call a configured local Ollama or Groq OpenAI-compatible free endpoint."""
    provider = os.getenv("LLM_PROVIDER", "").strip().lower()
    groq_api_key = os.getenv("GROQ_API_KEY", "").strip()
    ollama_url = os.getenv("OLLAMA_BASE_URL", "").strip()
    use_llm = os.getenv("VOICE_PARSER_USE_LLM", "false").strip().lower() == "true"

    if not use_llm and not groq_api_key:
        return None

    system_prompt = (
        "You are a multilingual hyperlocal commerce voice intent parser (English, Hindi/Hinglish, Arabic). "
        "Return ONLY valid JSON with keys: intent ('add_item'|'update_khata'|'search_shop'|'toggle_shop'), "
        "language ('en'|'hi'|'ar'), and payload (object). "
        "For add_item payload: {name, item_type, price, unit, stock_qty}. "
        "For update_khata payload: {customer_name, amount, entry_type ('credit'|'debit'), note}. "
        "For search_shop payload: {query, category}. "
        "For toggle_shop payload: {is_open (boolean)}."
    )

    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            if groq_api_key:
                base_url = os.getenv("GROQ_BASE_URL", "https://api.groq.com/openai/v1")
                model = os.getenv("GROQ_MODEL", "llama-3.1-8b-instant")
                resp = await client.post(
                    f"{base_url.rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {groq_api_key}"},
                    json={
                        "model": model,
                        "temperature": 0,
                        "response_format": {"type": "json_object"},
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": transcript},
                        ],
                    },
                )
                resp.raise_for_status()
                content = resp.json()["choices"][0]["message"]["content"]
                parsed = json.loads(content)
                parsed.setdefault("language", language)
                parsed["source"] = "groq_openai_compatible"
                parsed["confidence"] = 0.96
                parsed["raw_transcript"] = transcript
                return parsed

            if provider == "ollama" and ollama_url:
                model = os.getenv("OLLAMA_MODEL", "llama3.2")
                resp = await client.post(
                    f"{ollama_url.rstrip('/')}/api/chat",
                    json={
                        "model": model,
                        "stream": False,
                        "format": "json",
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": transcript},
                        ],
                    },
                )
                resp.raise_for_status()
                content = resp.json()["message"]["content"]
                parsed = json.loads(content)
                parsed.setdefault("language", language)
                parsed["source"] = "ollama_local"
                parsed["confidence"] = 0.94
                parsed["raw_transcript"] = transcript
                return parsed
    except Exception:
        return None

    return None


async def parse_voice_command(
    transcript: str,
    preferred_language: str | None = None,
) -> dict[str, Any]:
    """Parse a natural voice command into a structured commerce action.

    Attempts optional LLM parsing if configured, then seamlessly falls back
    to the 100% offline deterministic multilingual engine.
    """
    normalized = normalize_digits(transcript.strip())
    language = detect_language(normalized, preferred=preferred_language)

    llm_result = await _parse_via_llm(normalized, language)
    if llm_result and llm_result.get("intent") in {
        "add_item",
        "update_khata",
        "search_shop",
        "toggle_shop",
    }:
        return llm_result

    return parse_voice_deterministic(transcript, preferred_language=preferred_language)
