# RentFind (Bichi LGA)

Property listings platform for Bichi LGA.

- **Backend**: Django 6 + Django REST Framework (`backend/`)
- **Frontend**: TanStack Start + React 19 (`src/`)

## Deploying without Docker

Production runs the Django backend directly with **gunicorn** and is configured solely through environment variables (no Docker required).

### 1. Install dependencies

```bash
pip install -r requirements.txt
```

For development and testing:

```bash
pip install -r requirements-dev.txt
```

### 2. Pre-deploy / release commands

Run migrations and collect static files before starting or restarting gunicorn:

```bash
python backend/manage.py migrate --noinput
python backend/manage.py collectstatic --noinput
```

### 3. Start command

```bash
gunicorn rentfind_backend.wsgi:application --chdir backend
```

### 4. Scheduled cleanup of removed listings

Listings marked for deletion are soft-deleted for the 10-second undo window. Expired removals are purged **only** by the `cleanup_removed_listings` management command. Add a cron job on your host to run it every minute:

```cron
* * * * * cd /path/to/bichi_find && /path/to/venv/bin/python backend/manage.py cleanup_removed_listings
```

### 5. Environment variables

See `.env.example` for placeholders.

#### Required in production
- `DJANGO_SECRET_KEY` — long random string (startup fails loudly if missing when `DJANGO_DEBUG=False`)
- `ALLOWED_HOSTS` — comma-separated backend hostnames (e.g. `api.example.com`)
- `CORS_ALLOWED_ORIGINS` — comma-separated frontend origins (e.g. `https://app.example.com`)
- `DATABASE_URL` — PostgreSQL connection URL (falls back to SQLite if unset)
- `REDIS_URL` — Redis URL (**required in production** for shared rate limiting / throttling and cache invalidation)
- `CLOUDINARY_URL` — Cloudinary URL for persistent uploaded listing photos
- `ADMIN_PORTAL_URL` — frontend base URL used in password-reset email links (defaults to `http://localhost:5173`)
- `VITE_API_URL` — frontend build-time API base URL (e.g. `https://api.example.com/api`; production build throws if missing)

#### Optional / defaults
- `DJANGO_DEBUG` — defaults to `False` (set `True` only for local dev)
- `DEPLOYMENT_SURFACE` — `all` (default), `public`, `agent`, or `admin`
- `ALLOW_SURFACE_HEADER` — defaults to `False` (only honour `X-Surface` when `True` or `DEBUG=True`)
- `EMAIL_BACKEND`, `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USE_TLS`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `ADMIN_EMAIL_FROM` — SMTP settings for admin password-reset emails
- `VITE_SURFACE` — frontend surface filter (`all`, `public`, `agent`, `admin`)
