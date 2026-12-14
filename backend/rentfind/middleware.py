from django.conf import settings
from django.http import JsonResponse, Http404


class SurfaceIsolationMiddleware:
    """
    Enforces surface isolation (FR-01, Section 6, AT-190, AT-191).
    A public deployment must answer 'not found' (HTTP 404) for agent and admin endpoints.
    Surface can be configured via settings.DEPLOYMENT_SURFACE ('all', 'public', 'agent', 'admin')
    or overridden via header 'X-Surface' (useful for tests and multi-domain routing).
    """
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        default_surface = getattr(settings, 'DEPLOYMENT_SURFACE', 'all')
        allow_header = getattr(settings, 'DEBUG', False) or getattr(settings, 'ALLOW_SURFACE_HEADER', False)
        if allow_header:
            surface = request.headers.get('X-Surface', default_surface).lower()
        else:
            surface = default_surface.lower()
        path = request.path

        if surface == 'public':
            # Block agent and admin endpoints with 404
            if path.startswith('/api/agent/') or path.startswith('/api/admin/') or \
               path.startswith('/agent/') or path.startswith('/admin/'):
                raise Http404("Not found on public surface.")

        elif surface == 'agent':
            if path.startswith('/api/admin/') or path.startswith('/admin/'):
                raise Http404("Not found on agent surface.")

        elif surface == 'admin':
            if path.startswith('/api/agent/') or path.startswith('/agent/'):
                raise Http404("Not found on admin surface.")

        return self.get_response(request)


class FirstLoginEnforcementMiddleware:
    """
    Enforces mandatory first-login setup before any normal actions can be performed (FR-31, FR-40, NFR-07).
    If must_change_pin is True, deny every request except the first-login setup screen and logout.
    """
    ALLOWED_PATHS = {
        '/api/auth/first-login/',
        '/api/auth/logout/',
    }

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        user = getattr(request, 'user', None)
        if user and user.is_authenticated:
            if getattr(user, 'must_change_pin', False):
                if request.path not in self.ALLOWED_PATHS:
                    return JsonResponse({
                        'detail': 'Mandatory first-login setup required.',
                        'must_change_pin': True
                    }, status=403)

        return self.get_response(request)


class AccountStatusEnforcementMiddleware:
    """
    Enforces account status restrictions (FR-05, FR-29b, FR-36, FR-40):
    - Suspended agents are denied immediately with 'Account not active, contact administrator'.
    - Deactivated administrators are denied immediately.
    """
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        user = getattr(request, 'user', None)
        if user and user.is_authenticated:
            if user.role == 'agent' and user.status == 'suspended':
                return JsonResponse({
                    'detail': 'Account not active, contact administrator.'
                }, status=403)
            
            if user.role in ['admin', 'super_admin'] and user.status == 'deactivated':
                return JsonResponse({
                    'detail': 'Administrator account deactivated.'
                }, status=403)

        return self.get_response(request)
