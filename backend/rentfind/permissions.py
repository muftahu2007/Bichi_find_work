from rest_framework import permissions


class IsActiveAccount(permissions.BasePermission):
    """
    Enforces that suspended agents or deactivated administrators
    cannot access endpoints (FR-05, FR-29b, FR-36, FR-40).
    """
    message = "Account not active, contact administrator."

    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        if user and user.is_authenticated:
            if user.role == 'agent' and user.status == 'suspended':
                self.message = "Account not active, contact administrator."
                return False
            if user.role in ('admin', 'super_admin') and user.status == 'deactivated':
                self.message = "Administrator account deactivated."
                return False
        return True


class IsFirstLoginCompleted(permissions.BasePermission):
    """
    Enforces that an authenticated user who must change PIN/password
    cannot access normal endpoints before completing first-login setup (FR-31, FR-40, NFR-07).
    """
    message = "Mandatory first-login setup required."

    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        if user and user.is_authenticated:
            if getattr(user, 'must_change_pin', False):
                allowed_views = ('FirstLoginSetupView', 'LogoutView')
                if view.__class__.__name__ not in allowed_views:
                    return False
        return True


class IsAdmin(permissions.BasePermission):
    """
    Reusable permission: request.user must be an active admin or super_admin.
    Replaces all inline ``if request.user.role not in ['admin', 'super_admin']`` checks.
    """
    message = "Forbidden."

    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        return bool(user and user.is_authenticated and user.role in ('admin', 'super_admin'))


class IsSuperAdmin(permissions.BasePermission):
    """
    Reusable permission: request.user must be the active Super Admin.
    Replaces all inline ``if request.user.role != 'super_admin'`` checks.
    """
    message = "Only the Super Admin can perform this action."

    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        return bool(user and user.is_authenticated and user.role == 'super_admin')


class IsAgent(permissions.BasePermission):
    """
    Reusable permission: request.user must be an active agent.
    Replaces all inline ``if request.user.role != 'agent'`` checks.
    """
    message = "Only agents can access this resource."

    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        return bool(user and user.is_authenticated and user.role == 'agent')
