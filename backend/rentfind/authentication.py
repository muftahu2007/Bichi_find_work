"""
Expiring DRF token authentication (12-hour max age).
"""
from datetime import timedelta

from django.utils import timezone
from rest_framework.authentication import TokenAuthentication
from rest_framework.exceptions import AuthenticationFailed

TOKEN_MAX_AGE = timedelta(hours=12)


class ExpiringTokenAuthentication(TokenAuthentication):
    def authenticate_credentials(self, key):
        user, token = super().authenticate_credentials(key)
        if token.created < timezone.now() - TOKEN_MAX_AGE:
            token.delete()
            raise AuthenticationFailed("Token has expired. Please sign in again.")
        return user, token
