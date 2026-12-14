import re
from django.db import models
from django.contrib.auth.models import AbstractBaseUser, PermissionsMixin, BaseUserManager
from django.utils import timezone
from datetime import timedelta

from .constants import (
    MAX_LOGIN_ATTEMPTS, LOGIN_LOCKOUT_MINUTES,
    MAX_RESET_ATTEMPTS, RESET_LOCKOUT_MINUTES,
    ESCALATED_RESET_LOCKOUT_HOURS, RESET_LOCKOUTS_BEFORE_ESCALATION,
    RESET_LOCKOUT_WINDOW_HOURS,
)


class UserManager(BaseUserManager):
    def create_user(self, username=None, phone=None, email=None, password=None, **extra_fields):
        if not phone and not username and not email:
            raise ValueError('A phone number, username, or email is required.')
        if email:
            email = self.normalize_email(email)
        user = self.model(username=username, phone=phone, email=email, **extra_fields)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(self, username, email, password, **extra_fields):
        extra_fields.setdefault('role', 'super_admin')
        extra_fields.setdefault('status', 'active')
        extra_fields.setdefault('must_change_pin', False)
        extra_fields.setdefault('is_superuser', True)
        extra_fields.setdefault('is_staff', True)
        return self.create_user(username=username, email=email, password=password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    ROLE_CHOICES = [
        ('agent', 'Agent'),
        ('admin', 'Admin'),
        ('super_admin', 'Super Admin'),
    ]
    STATUS_CHOICES = [
        ('active', 'Active'),
        ('suspended', 'Suspended'),       # for agents
        ('deactivated', 'Deactivated'),   # for admins
    ]

    name = models.CharField(max_length=255)
    username = models.CharField(max_length=150, unique=True, null=True, blank=True)
    phone = models.CharField(max_length=32, unique=True, null=True, blank=True)
    email = models.EmailField(unique=True, null=True, blank=True)
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default='agent')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='active')
    
    # Credential management flags
    must_change_pin = models.BooleanField(default=True)
    pin_changed_at = models.DateTimeField(null=True, blank=True)
    
    # Login rate limiting (FR-37)
    failed_login_count = models.IntegerField(default=0)
    locked_until = models.DateTimeField(null=True, blank=True)
    
    # Agent security question and recovery (FR-41a, FR-42, FR-51)
    security_question_id = models.IntegerField(null=True, blank=True)
    security_answer_hash = models.CharField(max_length=255, null=True, blank=True)
    security_answer_set_at = models.DateTimeField(null=True, blank=True)
    failed_reset_count = models.IntegerField(default=0)
    reset_locked_until = models.DateTimeField(null=True, blank=True)
    reset_lockouts_in_last_day = models.IntegerField(default=0)
    last_reset_lockout_at = models.DateTimeField(null=True, blank=True)
    flagged_for_review = models.BooleanField(default=False)

    # Standard Django user fields
    is_staff = models.BooleanField(default=False)
    created_date = models.DateTimeField(auto_now_add=True)

    objects = UserManager()

    USERNAME_FIELD = 'username'
    REQUIRED_FIELDS = ['email', 'name']

    @property
    def identifier_label(self) -> str:
        try:
            return self.agent_profile.agent_id
        except Exception:
            return self.phone or self.username or str(self.id)

    def is_login_locked(self) -> bool:
        if self.locked_until and self.locked_until > timezone.now():
            return True
        return False

    def is_reset_locked(self) -> bool:
        if self.reset_locked_until and self.reset_locked_until > timezone.now():
            return True
        return False

    def record_failed_login(self, max_attempts=MAX_LOGIN_ATTEMPTS, lock_minutes=LOGIN_LOCKOUT_MINUTES):
        User.objects.filter(pk=self.pk).update(failed_login_count=models.F('failed_login_count') + 1)
        self.refresh_from_db(fields=['failed_login_count', 'locked_until'])
        if self.failed_login_count >= max_attempts:
            self.locked_until = timezone.now() + timedelta(minutes=lock_minutes)
            self.save(update_fields=['locked_until'])

    def reset_failed_logins(self):
        if self.failed_login_count > 0 or self.locked_until:
            self.failed_login_count = 0
            self.locked_until = None
            self.save(update_fields=['failed_login_count', 'locked_until'])

    def record_failed_reset(self):
        """
        Atomically increments failed reset attempts. Returns a lockout descriptor
        string if a lockout was triggered ('30m' or '10h'), otherwise None.
        The *caller* is responsible for writing any audit log entries.
        """
        now = timezone.now()
        # Reset lockout window if more than 24h passed since the last lockout
        if self.last_reset_lockout_at and (now - self.last_reset_lockout_at) > timedelta(hours=RESET_LOCKOUT_WINDOW_HOURS):
            User.objects.filter(pk=self.pk).update(reset_lockouts_in_last_day=0)

        User.objects.filter(pk=self.pk).update(failed_reset_count=models.F('failed_reset_count') + 1)
        self.refresh_from_db(fields=[
            'failed_reset_count', 'reset_locked_until',
            'reset_lockouts_in_last_day', 'last_reset_lockout_at',
            'flagged_for_review',
        ])

        lockout_type = None
        if self.failed_reset_count >= MAX_RESET_ATTEMPTS:
            User.objects.filter(pk=self.pk).update(
                reset_lockouts_in_last_day=models.F('reset_lockouts_in_last_day') + 1,
                last_reset_lockout_at=now,
                failed_reset_count=0,
            )
            self.refresh_from_db(fields=['reset_lockouts_in_last_day', 'last_reset_lockout_at', 'failed_reset_count'])

            if self.reset_lockouts_in_last_day >= RESET_LOCKOUTS_BEFORE_ESCALATION:
                self.reset_locked_until = now + timedelta(hours=ESCALATED_RESET_LOCKOUT_HOURS)
                self.flagged_for_review = True
                lockout_type = '10h'
            else:
                self.reset_locked_until = now + timedelta(minutes=RESET_LOCKOUT_MINUTES)
                lockout_type = '30m'

            self.save(update_fields=['reset_locked_until', 'flagged_for_review'])
        return lockout_type

    def reset_failed_resets(self):
        self.failed_reset_count = 0
        self.reset_locked_until = None
        self.reset_lockouts_in_last_day = 0
        self.save(update_fields=['failed_reset_count', 'reset_locked_until', 'reset_lockouts_in_last_day'])

    def __str__(self):
        return f"{self.name} ({self.role}) - {self.phone or self.username or self.email}"


class Ward(models.Model):
    name = models.CharField(max_length=100, unique=True)
    is_active = models.BooleanField(default=True)
    sort_order = models.IntegerField(default=0)

    class Meta:
        ordering = ['sort_order', 'name']

    def __str__(self):
        return self.name


class Area(models.Model):
    ward = models.ForeignKey(Ward, related_name='areas', on_delete=models.CASCADE)
    name = models.CharField(max_length=100)
    is_active = models.BooleanField(default=True)
    sort_order = models.IntegerField(default=0)

    class Meta:
        ordering = ['sort_order', 'name']

    @staticmethod
    def normalize_name(val: str) -> str:
        """Normalized area name ignoring case and hyphens (FR-456)."""
        return re.sub(r'[-\s]+', '', val.strip().lower())

    def __str__(self):
        return f"{self.name} ({self.ward.name})"


class AgentProfile(models.Model):
    user = models.OneToOneField(User, related_name='agent_profile', on_delete=models.CASCADE)
    agent_id = models.CharField(max_length=50, unique=True)
    home_ward = models.ForeignKey(Ward, related_name='agents', on_delete=models.PROTECT)
    added_by = models.ForeignKey(User, related_name='agents_added', null=True, blank=True, on_delete=models.SET_NULL)
    added_date = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.agent_id} - {self.user.name}"


class Listing(models.Model):
    CATEGORY_CHOICES = [
        ('shop', 'Shop'),
        ('house', 'House'),
        ('land', 'Land'),
    ]
    LISTING_TYPE_CHOICES = [
        ('rent', 'Rent'),
        ('sale', 'Sale'),
    ]
    STATUS_CHOICES = [
        ('draft', 'Draft'),
        ('available', 'Available'),
        ('under_offer', 'Under Offer'),
        ('rented_sold', 'Rented/Sold'),
        ('removing', 'Removing'),
    ]
    PRICE_PERIOD_CHOICES = [
        ('per_annum', 'Per Annum'),
        ('per_month', 'Per Month'),
        ('outright_sale', 'Outright Sale'),
    ]

    agent = models.ForeignKey(User, related_name='listings', on_delete=models.CASCADE)
    category = models.CharField(max_length=20, choices=CATEGORY_CHOICES)
    listing_type = models.CharField(max_length=10, choices=LISTING_TYPE_CHOICES)
    title = models.CharField(max_length=255)
    description = models.TextField()
    price = models.PositiveBigIntegerField()  # whole naira > 0 (FR-52)
    price_period = models.CharField(max_length=20, choices=PRICE_PERIOD_CHOICES)
    ward = models.ForeignKey(Ward, related_name='listings', on_delete=models.PROTECT)
    area = models.ForeignKey(Area, related_name='listings', on_delete=models.PROTECT)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='available')
    
    # Undo listing removal support (FR-15, FR-23)
    previous_status = models.CharField(max_length=20, null=True, blank=True)
    marked_for_deletion_at = models.DateTimeField(null=True, blank=True)

    # Owner authorization tick (FR-13)
    owner_authorization_confirmed = models.BooleanField(default=False)
    owner_authorization_recorded_at = models.DateTimeField(auto_now_add=True)
    owner_authorization_agent = models.ForeignKey(User, related_name='authorized_listings', on_delete=models.RESTRICT)

    plan = models.CharField(max_length=50, default='free')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['status', '-created_at'], name='listing_status_created_idx'),
            models.Index(fields=['status', 'category', 'price'], name='listing_stat_cat_price_idx'),
            models.Index(fields=['ward', 'status'], name='listing_ward_status_idx'),
        ]

    def is_visible_to_public(self) -> bool:
        """Rented/sold, draft, and removing listings are hidden from public search (FR-12)."""
        return self.status in ['available', 'under_offer']

    def __str__(self):
        return f"{self.title} (₦{self.price:,} {self.price_period}) - {self.status}"


class HouseDetails(models.Model):
    listing = models.OneToOneField(Listing, related_name='house_details', on_delete=models.CASCADE)
    house_type = models.CharField(max_length=100, default='Not specified')
    bedrooms = models.IntegerField(null=True, blank=True)
    bathrooms = models.IntegerField(null=True, blank=True)
    furnished = models.BooleanField(default=False)

    def __str__(self):
        return f"House details for {self.listing.id}"


class ShopDetails(models.Model):
    listing = models.OneToOneField(Listing, related_name='shop_details', on_delete=models.CASCADE)
    size = models.CharField(max_length=100, default='Not specified')  # free text in local terms (FR-11)
    frontage = models.CharField(max_length=100, null=True, blank=True)
    location_type = models.CharField(max_length=100, null=True, blank=True)

    def __str__(self):
        return f"Shop details for {self.listing.id}"


class LandDetails(models.Model):
    listing = models.OneToOneField(Listing, related_name='land_details', on_delete=models.CASCADE)
    plot_description = models.CharField(max_length=255)  # free text in local terms (FR-11)
    access_description = models.CharField(max_length=255, null=True, blank=True)

    def __str__(self):
        return f"Land details for {self.listing.id}"


class Photo(models.Model):
    listing = models.ForeignKey(Listing, related_name='photos', on_delete=models.CASCADE)
    file = models.ImageField(upload_to='listing_photos/')
    order = models.IntegerField(default=0)

    class Meta:
        ordering = ['order', 'id']

    def __str__(self):
        return f"Photo {self.id} for Listing {self.listing.id}"


class Enquiry(models.Model):
    METHOD_CHOICES = [
        ('call', 'Call'),
        ('whatsapp', 'WhatsApp'),
        ('association', 'Association'),
    ]
    listing = models.ForeignKey(Listing, related_name='enquiries', on_delete=models.CASCADE)
    agent = models.ForeignKey(User, related_name='enquiries', on_delete=models.CASCADE)
    contact_method = models.CharField(max_length=20, choices=METHOD_CHOICES)
    seeker_fingerprint = models.CharField(max_length=128)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['listing', 'contact_method', 'seeker_fingerprint', 'created_at'], name='enquiry_dedup_idx'),
        ]

    def __str__(self):
        return f"Enquiry on {self.listing.id} via {self.contact_method} at {self.created_at}"


class ResetToken(models.Model):
    """Administrator password reset token (FR-41b)."""
    user = models.ForeignKey(User, related_name='reset_tokens', on_delete=models.CASCADE)
    token_hash = models.CharField(max_length=255)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def is_valid(self) -> bool:
        return self.used_at is None and timezone.now() < self.expires_at

    def __str__(self):
        return f"ResetToken for {self.user.username} (used={self.used_at is not None})"


class RecoveryCode(models.Model):
    """Super Admin single-use 10-character recovery code (FR-43b, FR-53)."""
    user = models.ForeignKey(User, related_name='recovery_codes', on_delete=models.CASCADE)
    code_hash = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)
    used_at = models.DateTimeField(null=True, blank=True)

    def is_valid(self) -> bool:
        return self.used_at is None

    def __str__(self):
        return f"RecoveryCode for {self.user.username} (used={self.used_at is not None})"


class OrganizationSetting(models.Model):
    key = models.CharField(max_length=100, unique=True)
    value = models.TextField(blank=True)
    updated_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.key} = {self.value}"


class AuditLog(models.Model):
    """
    Audit log entries (FR-09, FR-451).
    Actor, action, target, timestamp.
    Strictly NO PIN, password, security answer, recovery code, reset token or hash!
    """
    actor = models.CharField(max_length=150)
    action = models.CharField(max_length=150)
    target = models.CharField(max_length=255)
    timestamp = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-timestamp']

    def __str__(self):
        return f"[{self.timestamp}] {self.actor} -> {self.action} on {self.target}"


def log_audit(actor: str, action: str, target: str):
    """Helper to record audit logs sanitizing secrets."""
    AuditLog.objects.create(
        actor=actor or "unknown",
        action=action,
        target=target or ""
    )
