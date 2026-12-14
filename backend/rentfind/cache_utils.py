"""
Versioned cache-key helpers so listing, photo, and agent-status updates
invalidate public caches without calling cache.clear() or delete_pattern().
"""
from django.core.cache import cache

LISTINGS_VERSION_KEY = "listings_cache_version"


def listings_version() -> int:
    ver = cache.get(LISTINGS_VERSION_KEY)
    if ver is None:
        ver = 1
        cache.add(LISTINGS_VERSION_KEY, ver, timeout=None)
    return int(ver)


def bump_listings_version() -> int:
    try:
        return int(cache.incr(LISTINGS_VERSION_KEY))
    except (ValueError, TypeError):
        ver = listings_version() + 1
        cache.set(LISTINGS_VERSION_KEY, ver, timeout=None)
        return ver
