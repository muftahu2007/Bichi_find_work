"""
Centralised constants for the RentFind backend.
Single source of truth for magic numbers referenced across views, models,
management commands, and tests.
"""

# Listing removal undo window in seconds (FR-15, FR-23).
UNDO_WINDOW_SECONDS = 10

# Login rate limiting (FR-37).
MAX_LOGIN_ATTEMPTS = 5
LOGIN_LOCKOUT_MINUTES = 15

# Agent PIN reset rate limiting (FR-42).
MAX_RESET_ATTEMPTS = 3
RESET_LOCKOUT_MINUTES = 30
ESCALATED_RESET_LOCKOUT_HOURS = 10
RESET_LOCKOUTS_BEFORE_ESCALATION = 3
RESET_LOCKOUT_WINDOW_HOURS = 24

# Administrator password-reset link (FR-41b, FR-42).
RESET_LINK_EXPIRY_MINUTES = 10
MAX_RESET_LINKS_PER_HOUR = 3

# Photo limits per listing (FR-14).
MIN_PHOTOS = 1
MAX_PHOTOS = 10
MAX_PHOTO_SIZE_BYTES = 8 * 1024 * 1024  # 8 MB
ALLOWED_IMAGE_FORMATS = ('JPEG', 'PNG', 'WEBP')

# Listing field length limits (matching model fields).
MAX_TITLE_LENGTH = 255
