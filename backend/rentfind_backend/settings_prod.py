"""
Production settings for RentFind v1.1
Inherits from base settings.py and overrides for production deployment.

Usage:
    export DJANGO_SETTINGS_MODULE=rentfind_backend.settings_prod
    # or pass to manage.py:
    python manage.py runserver --settings=rentfind_backend.settings_prod

Required environment variables (set in your server environment or .env file):
    DJANGO_SECRET_KEY       — long random string (min 50 chars)
    DATABASE_URL            — PostgreSQL connection URL (e.g. postgres://user:pass@host:5432/db)
    ALLOWED_HOSTS           — comma-separated hostnames, e.g. rentfind.bichi.ng,www.rentfind.bichi.ng
    EMAIL_HOST              — SMTP server, e.g. smtp.gmail.com
    EMAIL_HOST_USER         — SMTP username / sender address
    EMAIL_HOST_PASSWORD     — SMTP app-password (never the account password)
    ADMIN_EMAIL_FROM        — From address for password-reset emails (FR-41b)
    DEPLOYMENT_SURFACE      — one of: all | public | agent | admin  (FR-01)
"""
import os
from pathlib import Path

# ── Base import ───────────────────────────────────────────────────────────────
from .settings import *  # noqa: F401, F403  (inherit all base settings)

# ── Security ──────────────────────────────────────────────────────────────────
SECRET_KEY = os.environ['DJANGO_SECRET_KEY']   # Must be set; crashes if missing

DEBUG = False

ALLOWED_HOSTS = [h.strip() for h in os.environ.get('ALLOWED_HOSTS', '').split(',') if h.strip()]

# ── Password hashing (NFR-06: Argon2id preferred, PBKDF2 fallback) ────────────
# Remove the fast MD5 hasher used only in DEBUG mode.
PASSWORD_HASHERS = [
    'django.contrib.auth.hashers.Argon2PasswordHasher',   # primary (pip install argon2-cffi)
    'django.contrib.auth.hashers.BCryptSHA256PasswordHasher',  # fallback
    'django.contrib.auth.hashers.PBKDF2PasswordHasher',   # legacy upgrade
]

# ── Database (PostgreSQL via DATABASE_URL) ────────────────────────────────────
import dj_database_url

DATABASES = {
    'default': dj_database_url.config(
        env='DATABASE_URL',
        conn_max_age=60,
        ssl_require=True,   # required by most cloud Postgres providers
    )
}

# ── Static / Media files ──────────────────────────────────────────────────────
STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'   # noqa: F405  (BASE_DIR from base settings)

MEDIA_URL = '/media/'
MEDIA_ROOT = BASE_DIR / 'media'

# ── Email (FR-41b: admin password-reset links via SMTP) ──────────────────────
EMAIL_BACKEND = 'django.core.mail.backends.smtp.EmailBackend'
EMAIL_HOST = os.environ.get('EMAIL_HOST', 'smtp.gmail.com')
EMAIL_PORT = int(os.environ.get('EMAIL_PORT', '587'))
EMAIL_USE_TLS = True
EMAIL_HOST_USER = os.environ['EMAIL_HOST_USER']
EMAIL_HOST_PASSWORD = os.environ['EMAIL_HOST_PASSWORD']
DEFAULT_FROM_EMAIL = os.environ.get('ADMIN_EMAIL_FROM', EMAIL_HOST_USER)

# ── HTTPS / Security headers ──────────────────────────────────────────────────
SECURE_SSL_REDIRECT = True
SECURE_HSTS_SECONDS = 31536000          # 1 year
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = 'DENY'

# ── Caching (for per-IP rate limiting — FR-37, FR-42) ────────────────────────
# Replace with Redis in production for multi-process deployments:
# CACHES = {
#     'default': {
#         'BACKEND': 'django.core.cache.backends.redis.RedisCache',
#         'LOCATION': os.environ.get('REDIS_URL', 'redis://127.0.0.1:6379/1'),
#     }
# }
CACHES = {
    'default': {
        'BACKEND': 'django.core.cache.backends.locmem.LocMemCache',
    }
}

# ── Logging ───────────────────────────────────────────────────────────────────
LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'formatters': {
        'verbose': {
            'format': '{levelname} {asctime} {module} {process:d} {thread:d} {message}',
            'style': '{',
        },
    },
    'handlers': {
        'file': {
            'level': 'WARNING',
            'class': 'logging.handlers.RotatingFileHandler',
            'filename': BASE_DIR / 'logs' / 'rentfind.log',   # noqa: F405
            'maxBytes': 10 * 1024 * 1024,  # 10 MB
            'backupCount': 5,
            'formatter': 'verbose',
        },
        'console': {
            'class': 'logging.StreamHandler',
            'formatter': 'verbose',
        },
    },
    'root': {
        'handlers': ['file', 'console'],
        'level': 'WARNING',
    },
    'loggers': {
        'django': {
            'handlers': ['file', 'console'],
            'level': 'WARNING',
            'propagate': False,
        },
        'rentfind': {
            'handlers': ['file', 'console'],
            'level': 'INFO',
            'propagate': False,
        },
    },
}

# ── Deployment surface (FR-01) ────────────────────────────────────────────────
DEPLOYMENT_SURFACE = os.environ.get('DEPLOYMENT_SURFACE', 'all')
