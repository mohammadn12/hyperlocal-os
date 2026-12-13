"""Lightweight OTP + HMAC-SHA256 JWT authentication for hyperlocal-os.

Uses only Python's standard library (zero proprietary or heavy crypto deps).
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from typing import Any

JWT_SECRET = os.getenv("SECRET_KEY", "hyperlocal-os-dev-webhook-secret")
OTP_TTL_SECONDS = 300
JWT_TTL_SECONDS = 60 * 60 * 24  # 24 hours

# In-memory OTP store: phone -> (otp_code, expires_at_epoch)
_OTP_STORE: dict[str, tuple[str, float]] = {}


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    padding = "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode(segment + padding)


def generate_otp(phone: str) -> str:
    """Generate and store a 6-digit OTP for a phone number."""
    code = f"{secrets.randbelow(900000) + 100000}"
    _OTP_STORE[phone.strip()] = (code, time.time() + OTP_TTL_SECONDS)
    return code


def verify_otp_code(phone: str, code: str) -> bool:
    """Verify and consume a 6-digit OTP."""
    entry = _OTP_STORE.get(phone.strip())
    if not entry:
        return False
    stored_code, expires_at = entry
    if time.time() > expires_at:
        _OTP_STORE.pop(phone.strip(), None)
        return False
    if hmac.compare_digest(stored_code, code.strip()):
        _OTP_STORE.pop(phone.strip(), None)
        return True
    return False


def create_access_token(user_id: int, role: str, name: str, phone: str) -> str:
    """Issue a standard HS256 JWT token."""
    header = {"alg": "HS256", "typ": "JWT"}
    now = int(time.time())
    payload = {
        "sub": str(user_id),
        "role": role,
        "name": name,
        "phone": phone,
        "iat": now,
        "exp": now + JWT_TTL_SECONDS,
    }
    h_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    p_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{h_b64}.{p_b64}".encode("ascii")
    sig = hmac.new(JWT_SECRET.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{h_b64}.{p_b64}.{_b64url_encode(sig)}"


def decode_access_token(token: str) -> dict[str, Any] | None:
    """Validate HS256 JWT signature and expiry, returning payload or None."""
    try:
        parts = token.strip().split(".")
        if len(parts) != 3:
            return None
        h_b64, p_b64, s_b64 = parts
        signing_input = f"{h_b64}.{p_b64}".encode("ascii")
        expected_sig = hmac.new(
            JWT_SECRET.encode("utf-8"), signing_input, hashlib.sha256
        ).digest()
        if not hmac.compare_digest(_b64url_encode(expected_sig), s_b64):
            return None
        payload = json.loads(_b64url_decode(p_b64).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        return payload
    except Exception:
        return None
