import hashlib
import hmac
import re
import secrets
import unicodedata
from django.conf import settings
from django.contrib.auth.hashers import make_password, check_password
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError

# Fixed bilingual security questions from FR-51
SECURITY_QUESTIONS = [
    {
        'id': 1,
        'en': "Mother's hometown",
        'ha': "Wane gari ko ƙauye mahaifiyarka ta fito?",
    },
    {
        'id': 2,
        'en': "Primary school name",
        'ha': "Wace makarantar firamare ka yi?",
    },
    {
        'id': 3,
        'en': "Childhood neighbourhood",
        'ha': "A wane unguwa ko ƙauye ka girma?",
    },
    {
        'id': 4,
        'en': "First teacher / mallam",
        'ha': "Wane ne sunan malaminka na farko?",
    },
    {
        'id': 5,
        'en': "Childhood nickname",
        'ha': "Wane laƙabi ake kiran ka da shi a kuruciya?",
    },
]

OBVIOUS_PINS = {
    '000000', '111111', '222222', '333333', '444444',
    '555555', '666666', '777777', '888888', '999999',
    '123456', '654321', '012345', '543210', '234567',
    '765432', '112233', '121212', '123123', '000111',
    '102030', '987654', '456789', '345678', '876543'
}

COMMON_PASSWORDS = {
    'password', 'password123', 'admin123', '12345678',
    'qwertyuiop', 'welcome123', 'administrator', 'superadmin'
}


def generate_temporary_pin() -> str:
    """Generate a cryptographically secure 6-digit numeric PIN (FR-27)."""
    val = secrets.randbelow(1_000_000)
    return f"{val:06d}"


def generate_temporary_password(length: int = 12) -> str:
    """Generate a secure temporary password for administrators (FR-39)."""
    alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%^&*"
    return ''.join(secrets.choice(alphabet) for _ in range(length))


def generate_recovery_codes(count: int = 5) -> list[str]:
    """Generate 5 single-use 10-character recovery codes for Super Admin (FR-43b, FR-53)."""
    chars = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
    codes = []
    for _ in range(count):
        code = ''.join(secrets.choice(chars) for _ in range(10))
        codes.append(code)
    return codes


def validate_pin_rules(pin: str, current_pin_or_hash: str = None) -> tuple[bool, str]:
    """Validate 6-digit PIN rules according to FR-32 and FR-55."""
    if not pin or not isinstance(pin, str):
        return False, "PIN is required."
    
    clean_pin = pin.strip()
    if not (len(clean_pin) == 6 and clean_pin.isdigit()):
        return False, "PIN must be exactly 6 digits (0 to 9)."
    
    if clean_pin in OBVIOUS_PINS:
        return False, "PIN is too obvious. Choose a more secure PIN."
    
    # Check for straight sequences
    digits = [int(c) for c in clean_pin]
    diffs = [digits[i+1] - digits[i] for i in range(len(digits)-1)]
    if all(d == 1 for d in diffs) or all(d == -1 for d in diffs):
        return False, "PIN cannot be a straight sequence."
    
    if current_pin_or_hash:
        if current_pin_or_hash == clean_pin:
            return False, "New PIN cannot be the same as the previous or temporary PIN."
        try:
            if check_password(clean_pin, current_pin_or_hash):
                return False, "New PIN cannot be the same as the previous or temporary PIN."
        except Exception:
            pass
    
    return True, ""


def validate_admin_password(password: str, username: str = "", current_password_hash: str = None) -> tuple[bool, str]:
    """Validate administrator password according to FR-40, FR-55, and Django validators."""
    if not password or not isinstance(password, str) or len(password) < 10:
        return False, "Password must be at least 10 characters long."
    
    lower_pwd = password.lower()
    if username and username.lower() in lower_pwd:
        return False, "Password cannot contain the username."
    
    if lower_pwd in COMMON_PASSWORDS:
        return False, "Password is too common. Choose a stronger password."

    try:
        validate_password(password)
    except ValidationError as exc:
        return False, " ".join(exc.messages)
    
    if current_password_hash:
        try:
            if check_password(password, current_password_hash):
                return False, "New password cannot be the same as the temporary password."
        except Exception:
            pass
            
    return True, ""


def normalize_security_answer(answer: str) -> str:
    """
    Normalise the security answer (FR-51b):
    Trim leading and trailing whitespace, convert to lowercase,
    collapse repeated inner whitespace, and normalise Unicode (NFC).
    """
    if not answer:
        return ""
    text = unicodedata.normalize('NFC', answer.strip().lower())
    text = re.sub(r'\s+', ' ', text)
    return text


def get_deterministic_fake_question_id(phone: str) -> int:
    """
    For non-existent, uninitialized or suspended numbers on Forgot PIN screen,
    return a deterministic question (1 to 5) derived via HMAC-SHA256 using
    SECRET_KEY so the screen does not leak account status or existence.
    """
    key = (settings.SECRET_KEY or "fallback-key").encode("utf-8")
    msg = (phone or "08000000000").encode("utf-8")
    digest = hmac.new(key, msg, hashlib.sha256).digest()
    return (digest[0] % 5) + 1
