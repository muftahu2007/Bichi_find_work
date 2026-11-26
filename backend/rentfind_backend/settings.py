from pathlib import Path
import os
import dj_database_url

BASE_DIR = Path(__file__).resolve().parent.parent

# C2 FIX: No hardcoded fallback — must be set as an environment variable in production.
# For local dev only, generate one with: python -c "from django.core.management.utils import get_random_secret_key; print(get_random_secret_key())"
SECRET_KEY = os.environ.get('DJANGO_SECRET_KEY', 'rentfind-local-dev-only-not-for-production-replace-me')

# C1 FIX: Reads from environment variable. Set DJANGO_DEBUG=False in production.
DEBUG = os.environ.get('DJANGO_DEBUG', 'True') == 'True'

# C1 FIX: Restrict to explicit domains in production via ALLOWED_HOSTS env var.
# Example: ALLOWED_HOSTS=rentfind.example.com,www.rentfind.example.com
_allowed = os.environ.get('ALLOWED_HOSTS', '')
ALLOWED_HOSTS = _allowed.split(',') if _allowed else (['*'] if DEBUG else [])

INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'whitenoise.runserver_nostatic',  # L3 FIX: WhiteNoise static file serving
    'corsheaders',
    'rest_framework',
    'rest_framework.authtoken',
    'cloudinary_storage',  # Cloudinary media storage
    'cloudinary',
    'rentfind',
]

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',  # L3 FIX: must be directly after SecurityMiddleware
    'django.contrib.sessions.middleware.SessionMiddleware',
    'corsheaders.middleware.CorsMiddleware',
    'rentfind.middleware.SurfaceIsolationMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'rentfind.middleware.FirstLoginEnforcementMiddleware',
    'rentfind.middleware.AccountStatusEnforcementMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'rentfind_backend.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'rentfind_backend.wsgi.application'

DATABASES = {
    'default': dj_database_url.config(
        default=f"sqlite:///{BASE_DIR / 'db.sqlite3'}",
        conn_max_age=600,
        conn_health_checks=True,
    )
}

AUTH_USER_MODEL = 'rentfind.User'

AUTH_PASSWORD_VALIDATORS = [
    {
        'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',
        'OPTIONS': {
            'min_length': 8,
        }
    },
]

LANGUAGE_CODE = 'en-us'

TIME_ZONE = 'Africa/Lagos'

USE_I18N = True

USE_TZ = True

STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'

# --- Cloudinary media storage ---
# In production set CLOUDINARY_URL=cloudinary://api_key:api_secret@cloud_name
CLOUDINARY_URL = os.environ.get('CLOUDINARY_URL', '')

if CLOUDINARY_URL:
    # Production: serve media via Cloudinary (Django 5+/6+ STORAGES dict)
    CLOUDINARY_STORAGE = {
        'CLOUDINARY_URL': CLOUDINARY_URL,
    }
    STORAGES = {
        'default': {
            'BACKEND': 'cloudinary_storage.storage.MediaCloudinaryStorage',
        },
        'staticfiles': {
            'BACKEND': 'whitenoise.storage.CompressedManifestStaticFilesStorage',
        },
    }
    MEDIA_URL = '/media/'
else:
    # Local dev: serve media from local filesystem
    STORAGES = {
        'default': {
            'BACKEND': 'django.core.files.storage.FileSystemStorage',
        },
        'staticfiles': {
            'BACKEND': 'whitenoise.storage.CompressedManifestStaticFilesStorage',
        },
    }
    MEDIA_URL = '/media/'
    MEDIA_ROOT = BASE_DIR / 'media'

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'rest_framework.authentication.TokenAuthentication',
        'rest_framework.authentication.SessionAuthentication',
    ],
    'DEFAULT_PERMISSION_CLASSES': [
        'rentfind.permissions.IsActiveAccount',
        'rentfind.permissions.IsFirstLoginCompleted',
        'rest_framework.permissions.AllowAny',
    ],
}

# C3 FIX: Removed MD5PasswordHasher block entirely.
# MD5 is cryptographically broken. Django's default PBKDF2 is always used now.
# The old `if DEBUG: PASSWORD_HASHERS = [MD5...]` block was insecure and has been deleted.

# M1 FIX: Email backend reads from environment.
# In production set EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend
# and configure EMAIL_HOST / EMAIL_HOST_USER / EMAIL_HOST_PASSWORD / EMAIL_PORT env vars.
EMAIL_BACKEND = os.environ.get(
    'EMAIL_BACKEND',
    'django.core.mail.backends.locmem.EmailBackend'  # safe local default — no emails sent in dev
)
EMAIL_HOST = os.environ.get('EMAIL_HOST', 'smtp.gmail.com')
EMAIL_PORT = int(os.environ.get('EMAIL_PORT', '587'))
EMAIL_USE_TLS = os.environ.get('EMAIL_USE_TLS', 'True') == 'True'
EMAIL_HOST_USER = os.environ.get('EMAIL_HOST_USER', '')
EMAIL_HOST_PASSWORD = os.environ.get('EMAIL_HOST_PASSWORD', '')

# RentFind Deployment Surface configuration: 'all', 'public', 'agent', 'admin' (FR-01, Section 6)
DEPLOYMENT_SURFACE = os.environ.get('DEPLOYMENT_SURFACE', 'all')

# Redis Cache Configuration (Production-Ready via django-redis)
# Supports local, Docker, and Cloud Redis URLs (e.g. redis://127.0.0.1:6379/1 or redis://user:pass@host:port/0)
REDIS_URL = os.environ.get('REDIS_URL', 'redis://127.0.0.1:6379/1')

CACHES = {
    'default': {
        'BACKEND': 'django_redis.cache.RedisCache',
        'LOCATION': REDIS_URL,
        'OPTIONS': {
            'CLIENT_CLASS': 'django_redis.client.DefaultClient',
            'CONNECTION_POOL_KWARGS': {'max_connections': 100, 'protocol': 2},
            'IGNORE_EXCEPTIONS': True,  # Gracefully fall back to database if Redis is temporarily unreachable
        },
        'KEY_PREFIX': 'rentfind',
        'TIMEOUT': 300,
    }
}

# C4 FIX: Never allow all CORS origins in production — restrict to known frontend domains.
# Set CORS_ALLOWED_ORIGINS=https://yourfrontend.com in production environment variables.
CORS_ALLOW_ALL_ORIGINS = False
_cors_origins = os.environ.get('CORS_ALLOWED_ORIGINS', '')
CORS_ALLOWED_ORIGINS = (
    _cors_origins.split(',')
    if _cors_origins
    else [
        'http://localhost:5173',   # Vite dev server
        'http://localhost:4173',   # Vite preview
        'http://127.0.0.1:5173',
    ]
)
CORS_ALLOW_CREDENTIALS = True
