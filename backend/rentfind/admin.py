"""
Django Admin registrations for RentFind v1.1
All models registered for staff debugging via /admin/ (Django built-in admin).
"""
from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from django.utils.translation import gettext_lazy as _

from .models import (
    User,
    Ward,
    Area,
    AgentProfile,
    Listing,
    HouseDetails,
    ShopDetails,
    LandDetails,
    Photo,
    Enquiry,
    ResetToken,
    RecoveryCode,
    OrganizationSetting,
    AuditLog,
)


# ── User ─────────────────────────────────────────────────────────────────────

@admin.register(User)
class RentFindUserAdmin(BaseUserAdmin):
    """Custom admin for the RentFind User model (phone/email + PIN auth)."""
    ordering = ['username']
    list_display = ['username', 'name', 'role', 'phone', 'email',
                    'status', 'must_change_pin', 'created_date']
    list_filter = ['role', 'status', 'must_change_pin']
    search_fields = ['username', 'name', 'phone', 'email']
    readonly_fields = ['created_date', 'last_login', 'failed_login_count',
                       'locked_until', 'failed_reset_count', 'reset_locked_until',
                       'flagged_for_review']

    fieldsets = (
        (None, {'fields': ('username', 'password')}),
        (_('Personal Info'), {'fields': ('name', 'phone', 'email', 'role')}),
        (_('Account Status'), {'fields': ('status', 'must_change_pin',
                                          'security_question_id', 'security_answer_hash')}),
        (_('Rate Limiting'), {'fields': ('failed_login_count', 'locked_until',
                                         'failed_reset_count', 'reset_locked_until',
                                         'reset_lockouts_in_last_day', 'last_reset_lockout_at',
                                         'flagged_for_review')}),
        (_('Important dates'), {'fields': ('last_login', 'created_date')}),
        (_('Permissions'), {'fields': ('is_staff', 'is_superuser',
                                       'groups', 'user_permissions')}),
    )

    add_fieldsets = (
        (None, {
            'classes': ('wide',),
            'fields': ('username', 'name', 'phone', 'email', 'role',
                       'password1', 'password2'),
        }),
    )


# ── Location ──────────────────────────────────────────────────────────────────

@admin.register(Ward)
class WardAdmin(admin.ModelAdmin):
    list_display = ['name', 'is_active', 'sort_order']
    list_filter = ['is_active']
    search_fields = ['name']
    ordering = ['sort_order', 'name']


@admin.register(Area)
class AreaAdmin(admin.ModelAdmin):
    list_display = ['name', 'ward']
    list_filter = ['ward']
    search_fields = ['name']
    ordering = ['ward__name', 'name']


# ── Agent Profile ─────────────────────────────────────────────────────────────

@admin.register(AgentProfile)
class AgentProfileAdmin(admin.ModelAdmin):
    list_display = ['user', 'agent_id', 'home_ward', 'added_date']
    search_fields = ['agent_id', 'user__name', 'user__phone']
    readonly_fields = ['agent_id', 'added_date']
    raw_id_fields = ['user', 'home_ward', 'added_by']


# ── Listing ───────────────────────────────────────────────────────────────────

class HouseDetailsInline(admin.StackedInline):
    model = HouseDetails
    extra = 0


class ShopDetailsInline(admin.StackedInline):
    model = ShopDetails
    extra = 0


class LandDetailsInline(admin.StackedInline):
    model = LandDetails
    extra = 0


class PhotoInline(admin.TabularInline):
    model = Photo
    extra = 0
    fields = ['file', 'order']


@admin.register(Listing)
class ListingAdmin(admin.ModelAdmin):
    list_display = ['id', 'title', 'listing_type', 'category', 'status',
                    'agent', 'ward', 'area', 'price', 'price_period', 'created_at']
    list_filter = ['listing_type', 'category', 'status', 'ward', 'price_period']
    search_fields = ['title', 'description', 'agent__name',
                     'agent__agent_profile__agent_id']
    readonly_fields = ['created_at', 'updated_at', 'marked_for_deletion_at']
    raw_id_fields = ['agent', 'ward', 'area', 'owner_authorization_agent']
    inlines = [HouseDetailsInline, ShopDetailsInline, LandDetailsInline, PhotoInline]
    ordering = ['-created_at']


# ── Enquiry ───────────────────────────────────────────────────────────────────

@admin.register(Enquiry)
class EnquiryAdmin(admin.ModelAdmin):
    list_display = ['id', 'listing', 'agent', 'contact_method', 'created_at']
    list_filter = ['contact_method']
    search_fields = ['seeker_fingerprint', 'listing__title']
    readonly_fields = ['created_at', 'seeker_fingerprint']
    raw_id_fields = ['listing', 'agent']
    ordering = ['-created_at']


# ── Auth / Security ───────────────────────────────────────────────────────────

@admin.register(ResetToken)
class ResetTokenAdmin(admin.ModelAdmin):
    list_display = ['user', 'created_at', 'expires_at', 'used_at']
    readonly_fields = ['token_hash', 'created_at', 'expires_at']
    raw_id_fields = ['user']
    ordering = ['-created_at']


@admin.register(RecoveryCode)
class RecoveryCodeAdmin(admin.ModelAdmin):
    list_display = ['user', 'created_at', 'used_at']
    readonly_fields = ['code_hash', 'created_at', 'used_at']
    raw_id_fields = ['user']
    ordering = ['-created_at']


# ── Organisation ──────────────────────────────────────────────────────────────

@admin.register(OrganizationSetting)
class OrganizationSettingAdmin(admin.ModelAdmin):
    list_display = ['key', 'value', 'updated_at', 'updated_by']
    search_fields = ['key']
    readonly_fields = ['updated_at']
    raw_id_fields = ['updated_by']


# ── Audit Log ─────────────────────────────────────────────────────────────────

@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ['id', 'timestamp', 'actor', 'action', 'target']
    list_filter = ['action']
    search_fields = ['actor', 'action', 'target']
    readonly_fields = ['timestamp', 'actor', 'action', 'target']
    ordering = ['-timestamp']

    def has_add_permission(self, request):
        return False  # Audit log is append-only

    def has_change_permission(self, request, obj=None):
        return False  # Audit log is immutable

    def has_delete_permission(self, request, obj=None):
        return False  # Audit log must never be deleted via admin
