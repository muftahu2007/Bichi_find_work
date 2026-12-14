"""
Defensive input parsing helpers to prevent 500 errors from malformed query
parameters or JSON payloads (non-strings, invalid ints, string booleans, etc.).
"""
import re


def as_str(value, default: str = "") -> str:
    """Return a stripped string when value is a str, else default."""
    if isinstance(value, str):
        return value.strip()
    return default


def as_int(value, default=None):
    """Parse an integer safely (rejecting booleans). Returns default on failure."""
    if isinstance(value, bool) or value is None:
        return default
    if isinstance(value, int):
        return value
    if isinstance(value, str):
        s = value.strip()
        if not s:
            return default
        try:
            return int(s)
        except ValueError:
            return default
    return default


def as_bool(value, default: bool = False) -> bool:
    """Parse common boolean representations safely ('false', '0', 'no' -> False)."""
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    if isinstance(value, str):
        s = value.strip().lower()
        if s in ("true", "1", "yes", "on"):
            return True
        if s in ("false", "0", "no", "off", ""):
            return False
    return default


def normalize_phone(raw: str) -> str:
    """Normalize phone numbers using the same rules as src/lib/auth.ts."""
    digits = re.sub(r"\D", "", raw or "")
    if digits.startswith("234"):
        return digits
    if digits.startswith("0"):
        return "234" + digits[1:]
    return digits
