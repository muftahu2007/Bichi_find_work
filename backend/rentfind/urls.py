from django.http import JsonResponse
from django.urls import path
from .views_public import (
    PublicListingListView,
    PublicListingDetailView,
    PublicSavedListingsCheckView,
    PublicEnquiryCreateView,
    PublicAgentLookupView,
    PublicLocationListView,
    PublicSecurityQuestionsListView
)
from .views_auth import (
    AgentLoginView,
    AgentForgotPinQuestionView,
    AgentForgotPinResetView,
    FirstLoginSetupView,
    AgentChangePinView,
    AgentChangeSecurityQuestionView,
    AdminLoginView,
    AdminForgotPasswordRequestView,
    AdminResetPasswordSubmitView,
    AdminChangeOwnPasswordView,
    SuperAdminRecoveryView,
    LogoutView
)
from .views_agent import (
    AgentProfileView,
    AgentListingListCreateView,
    AgentListingDetailUpdateDeleteView,
    AgentListingUndoRemoveView,
    AgentEnquiryListView
)
from .views_admin import (
    AdminAgentListCreateView,
    AdminAgentDetailUpdateView,
    AdminAgentSuspendView,
    AdminAgentReinstateView,
    AdminAgentRemoveView,
    AdminAgentReissueCredentialView,
    AdminListingListView,
    AdminListingUnpublishView,
    AdminListingRemoveView,
    AdminListingUndoRemoveView,
    AdminWardListCreateView,
    AdminWardDetailUpdateView,
    AdminAreaListCreateView,
    AdminAreaDetailUpdateView,
    AdminAuditLogListView,
    AdminSettingsView,
    SuperAdminSetAssociationNumberView,
    SuperAdminAdminListCreateView,
    SuperAdminAdminDeactivateView,
    SuperAdminAdminReactivateView,
    SuperAdminAdminReissueCredentialView,
    SuperAdminChangeOwnEmailView,
    SuperAdminHandoverView,
    SuperAdminRegenerateRecoveryCodesView,
    SuperAdminRecoveryCodesStatusView
)

def health_check(_request):
    return JsonResponse({'status': 'ok'})


urlpatterns = [
    path('health/', health_check, name='health-check'),
    # ----------------- PUBLIC -----------------
    path('public/listings/', PublicListingListView.as_view(), name='public-listings'),
    path('public/listings/<int:pk>/', PublicListingDetailView.as_view(), name='public-listing-detail'),
    path('public/listings/saved/', PublicSavedListingsCheckView.as_view(), name='public-saved-listings'),
    path('public/enquiries/', PublicEnquiryCreateView.as_view(), name='public-enquiries'),
    path('public/agents/<str:agent_id>/', PublicAgentLookupView.as_view(), name='public-agent-lookup'),
    path('public/locations/', PublicLocationListView.as_view(), name='public-locations'),
    path('public/security-questions/', PublicSecurityQuestionsListView.as_view(), name='public-security-questions'),

    # ----------------- AUTH -----------------
    path('auth/agent/login/', AgentLoginView.as_view(), name='agent-login'),
    path('auth/agent/forgot-pin/question/', AgentForgotPinQuestionView.as_view(), name='agent-forgot-pin-question'),
    path('auth/agent/forgot-pin/reset/', AgentForgotPinResetView.as_view(), name='agent-forgot-pin-reset'),
    path('auth/admin/login/', AdminLoginView.as_view(), name='admin-login'),
    path('auth/admin/forgot-password/', AdminForgotPasswordRequestView.as_view(), name='admin-forgot-password'),
    path('auth/admin/reset-password/', AdminResetPasswordSubmitView.as_view(), name='admin-reset-password'),
    path('auth/admin/superadmin-recovery/', SuperAdminRecoveryView.as_view(), name='superadmin-recovery'),
    path('auth/first-login/', FirstLoginSetupView.as_view(), name='first-login-setup'),
    path('auth/logout/', LogoutView.as_view(), name='logout'),

    # ----------------- AGENT PORTAL -----------------
    path('agent/profile/', AgentProfileView.as_view(), name='agent-profile'),
    path('agent/change-pin/', AgentChangePinView.as_view(), name='agent-change-pin'),
    path('agent/change-security-question/', AgentChangeSecurityQuestionView.as_view(), name='agent-change-security-question'),
    path('agent/listings/', AgentListingListCreateView.as_view(), name='agent-listings'),
    path('agent/listings/<int:pk>/', AgentListingDetailUpdateDeleteView.as_view(), name='agent-listing-detail'),
    path('agent/listings/<int:pk>/undo-remove/', AgentListingUndoRemoveView.as_view(), name='agent-listing-undo-remove'),
    path('agent/enquiries/', AgentEnquiryListView.as_view(), name='agent-enquiries'),

    # ----------------- ADMIN DASHBOARD -----------------
    path('admin/agents/', AdminAgentListCreateView.as_view(), name='admin-agents'),
    path('admin/agents/<int:pk>/', AdminAgentDetailUpdateView.as_view(), name='admin-agent-detail'),
    path('admin/agents/<int:pk>/suspend/', AdminAgentSuspendView.as_view(), name='admin-agent-suspend'),
    path('admin/agents/<int:pk>/reinstate/', AdminAgentReinstateView.as_view(), name='admin-agent-reinstate'),
    path('admin/agents/<int:pk>/reissue-credential/', AdminAgentReissueCredentialView.as_view(), name='admin-agent-reissue-credential'),
    path('admin/agents/<int:pk>/remove/', AdminAgentRemoveView.as_view(), name='admin-agent-remove'),
    
    path('admin/listings/', AdminListingListView.as_view(), name='admin-listings'),
    path('admin/listings/<int:pk>/unpublish/', AdminListingUnpublishView.as_view(), name='admin-listing-unpublish'),
    path('admin/listings/<int:pk>/remove/', AdminListingRemoveView.as_view(), name='admin-listing-remove'),
    path('admin/listings/<int:pk>/undo-remove/', AdminListingUndoRemoveView.as_view(), name='admin-listing-undo-remove'),

    path('admin/locations/wards/', AdminWardListCreateView.as_view(), name='admin-wards'),
    path('admin/locations/wards/<int:pk>/', AdminWardDetailUpdateView.as_view(), name='admin-ward-detail'),
    path('admin/locations/areas/', AdminAreaListCreateView.as_view(), name='admin-areas'),
    path('admin/locations/areas/<int:pk>/', AdminAreaDetailUpdateView.as_view(), name='admin-area-detail'),

    path('admin/audit-logs/', AdminAuditLogListView.as_view(), name='admin-audit-logs'),
    path('admin/change-password/', AdminChangeOwnPasswordView.as_view(), name='admin-change-password'),
    path('admin/settings/', AdminSettingsView.as_view(), name='admin-settings'),
    path('admin/settings/association-number/', SuperAdminSetAssociationNumberView.as_view(), name='superadmin-set-association-number'),

    # ----------------- SUPER ADMIN ONLY -----------------
    path('admin/administrators/', SuperAdminAdminListCreateView.as_view(), name='superadmin-administrators'),
    path('admin/administrators/<int:pk>/deactivate/', SuperAdminAdminDeactivateView.as_view(), name='superadmin-admin-deactivate'),
    path('admin/administrators/<int:pk>/reactivate/', SuperAdminAdminReactivateView.as_view(), name='superadmin-admin-reactivate'),
    path('admin/administrators/<int:pk>/reissue-credential/', SuperAdminAdminReissueCredentialView.as_view(), name='superadmin-admin-reissue-credential'),
    path('admin/superadmin/change-email/', SuperAdminChangeOwnEmailView.as_view(), name='superadmin-change-email'),
    path('admin/superadmin/handover/', SuperAdminHandoverView.as_view(), name='superadmin-handover'),
    path('admin/superadmin/regenerate-recovery-codes/', SuperAdminRegenerateRecoveryCodesView.as_view(), name='superadmin-regenerate-recovery-codes'),
    path('admin/superadmin/recovery-codes-status/', SuperAdminRecoveryCodesStatusView.as_view(), name='superadmin-recovery-codes-status'),
]
