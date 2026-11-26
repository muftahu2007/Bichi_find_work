from rest_framework.views import APIView
from rest_framework.exceptions import PermissionDenied


class BaseRentFindAPIView(APIView):
    """
    Base API view enforcing server-side role and credential restrictions (FR-31, FR-05, FR-40, NFR-07).
    """
    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        user = getattr(request, 'user', None)
        if user and user.is_authenticated:
            # 1. Check suspended agent
            if user.role == 'agent' and user.status == 'suspended':
                raise PermissionDenied("Account not active, contact administrator.")

            # 2. Check deactivated administrator
            if user.role in ['admin', 'super_admin'] and user.status == 'deactivated':
                raise PermissionDenied("Administrator account deactivated.")

            # 3. Check mandatory first-login setup
            if getattr(user, 'must_change_pin', False):
                allowed_views = ['FirstLoginSetupView', 'LogoutView']
                if self.__class__.__name__ not in allowed_views:
                    raise PermissionDenied({
                        "detail": "Mandatory first-login setup required.",
                        "must_change_pin": True
                    })
