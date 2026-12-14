import logging
import secrets
from datetime import timedelta
from urllib.parse import urlencode
from django.utils import timezone
from django.db import transaction
from django.db.models import Q
from django.contrib.auth.hashers import make_password, check_password
from django.core.mail import send_mail
from django.conf import settings
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.authtoken.models import Token

from .base_views import BaseRentFindAPIView
from .permissions import IsAdmin
from .models import User, ResetToken, RecoveryCode, AuditLog, log_audit
from .constants import RESET_LINK_EXPIRY_MINUTES, MAX_RESET_LINKS_PER_HOUR
from .utils import as_str, as_int, normalize_phone
from .security import (
    SECURITY_QUESTIONS,
    validate_pin_rules,
    validate_admin_password,
    normalize_security_answer,
    get_deterministic_fake_question_id
)

logger = logging.getLogger(__name__)


class AgentLoginView(APIView):
    """
    Agent login using phone number (or email) and 6-digit numeric PIN (FR-07, FR-29).
    Rate-limited: 5 failed attempts locks for 15 minutes (FR-37).
    """
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'

    def post(self, request):
        identifier = (
            as_str(request.data.get('phone'))
            or as_str(request.data.get('email'))
            or as_str(request.data.get('identifier'))
        )
        pin = as_str(request.data.get('pin'))

        if not identifier or not pin:
            return Response({'detail': 'Phone number (or email) and PIN are required.'}, status=status.HTTP_400_BAD_REQUEST)

        norm_phone = normalize_phone(identifier)
        # Lookup user by normalized or raw phone, or email
        phone_q = Q(phone=identifier)
        if norm_phone:
            phone_q |= Q(phone=norm_phone)
        user = User.objects.filter(role='agent').filter(
            phone_q | Q(email__iexact=identifier)
        ).first()

        if user:
            # Check login lockout (FR-37)
            if user.is_login_locked():
                logger.warning("Failed agent login (locked out) for identifier=%s", identifier)
                return Response({'detail': 'Invalid credentials.'}, status=status.HTTP_400_BAD_REQUEST)

            # Check PIN BEFORE revealing suspended status (prevents account status oracle)
            if user.check_password(pin):
                if user.status == 'suspended':
                    return Response({'detail': 'Account not active, contact administrator.'}, status=status.HTTP_403_FORBIDDEN)

                user.reset_failed_logins()
                Token.objects.filter(user=user).delete()
                token = Token.objects.create(user=user)
                return Response({
                    'token': token.key,
                    'user_id': user.id,
                    'name': user.name,
                    'agent_id': user.identifier_label,
                    'role': user.role,
                    'status': user.status,
                    'must_change_pin': user.must_change_pin
                }, status=status.HTTP_200_OK)
            else:
                user.record_failed_login()
                logger.warning("Failed agent login (bad PIN) for identifier=%s", identifier)
                return Response({'detail': 'Invalid credentials.'}, status=status.HTTP_400_BAD_REQUEST)
        else:
            logger.warning("Failed agent login (unknown account) for identifier=%s", identifier)
            return Response({'detail': 'Invalid credentials.'}, status=status.HTTP_400_BAD_REQUEST)


class AgentForgotPinQuestionView(APIView):
    """
    Step 1 of Agent PIN reset: seeker enters phone number, system returns security question (FR-41a).
    If phone is unknown, suspended, reset-locked, or first login not complete, returns
    deterministic HMAC-derived fake question so no account existence or lockout leak.
    """
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'

    def post(self, request):
        phone = as_str(request.data.get('phone'))
        if not phone:
            return Response({'detail': 'Phone number is required.'}, status=status.HTTP_400_BAD_REQUEST)

        norm_phone = normalize_phone(phone)
        phone_q = Q(phone=phone)
        if norm_phone:
            phone_q |= Q(phone=norm_phone)
        user = User.objects.filter(role='agent').filter(phone_q).first()

        # Always return the same response shape (no 429 oracle for real locked accounts)
        if (
            user
            and user.status == 'active'
            and not user.must_change_pin
            and not user.is_reset_locked()
            and user.security_question_id
        ):
            q_id = user.security_question_id
        else:
            q_id = get_deterministic_fake_question_id(norm_phone or phone)

        q_obj = next((q for q in SECURITY_QUESTIONS if q['id'] == q_id), SECURITY_QUESTIONS[0])
        return Response({
            'phone': phone,
            'question_id': q_obj['id'],
            'question_en': q_obj['en'],
            'question_ha': q_obj['ha'],
        }, status=status.HTTP_200_OK)


class AgentForgotPinResetView(APIView):
    """
    Step 2 of Agent PIN reset: enters answer and new PIN twice (FR-41a, FR-42).
    """
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'

    def post(self, request):
        phone = as_str(request.data.get('phone'))
        answer = as_str(request.data.get('answer'))
        new_pin = as_str(request.data.get('new_pin'))
        confirm_pin = as_str(request.data.get('confirm_pin'))

        if not phone or not answer or not new_pin or not confirm_pin:
            return Response({'detail': 'All fields are required.'}, status=status.HTTP_400_BAD_REQUEST)

        # Validate PIN confirmation
        if new_pin != confirm_pin:
            return Response({'detail': 'PINs do not match.'}, status=status.HTTP_400_BAD_REQUEST)

        # Validate PIN rules (FR-32, FR-55)
        valid_pin, pin_err = validate_pin_rules(new_pin)
        if not valid_pin:
            return Response({'detail': pin_err}, status=status.HTTP_400_BAD_REQUEST)

        norm_phone = normalize_phone(phone)
        phone_q = Q(phone=phone)
        if norm_phone:
            phone_q |= Q(phone=norm_phone)
        user = User.objects.filter(role='agent').filter(phone_q).first()

        if not user or user.status != 'active' or user.must_change_pin or not user.security_answer_hash:
            # Unknown or not eligible account
            return Response({'detail': 'Unable to reset PIN with the provided information.'}, status=status.HTTP_400_BAD_REQUEST)

        if user.is_reset_locked():
            return Response({'detail': 'Reset function is temporarily locked. Try again later.'}, status=status.HTTP_429_TOO_MANY_REQUESTS)

        # Compare normalized answer
        norm_answer = normalize_security_answer(answer)
        if check_password(norm_answer, user.security_answer_hash):
            # Success! Atomic update
            with transaction.atomic():
                user.set_password(new_pin)
                user.pin_changed_at = timezone.now()
                user.reset_failed_resets()
                user.reset_failed_logins()
                user.save()

                # Terminate all existing sessions / tokens (FR-41a)
                Token.objects.filter(user=user).delete()
                token = Token.objects.create(user=user)

                log_audit(f"agent:{user.identifier_label}",
                          "PIN reset by security answer",
                          user.identifier_label)

            return Response({
                'detail': 'PIN reset successfully. You may now log in.',
                'token': token.key
            }, status=status.HTTP_200_OK)
        else:
            # Wrong answer -> increment failed reset count
            lockout_type = user.record_failed_reset()
            if lockout_type:
                target = user.phone or user.username or str(user.id)
                log_audit("system", f"reset lockout {lockout_type}" + (" (flagged)" if lockout_type == '10h' else ""), target)
            log_audit("anonymous", "failed PIN reset answer", phone)
            return Response({'detail': 'Unable to reset PIN with the provided information.'}, status=status.HTTP_400_BAD_REQUEST)


class FirstLoginSetupView(BaseRentFindAPIView):
    """
    Mandatory first-login setup (FR-30 to FR-34, FR-51, FR-55).
    Agent sets new PIN and chooses security question + answer.
    Administrator sets new password.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user
        if not user.must_change_pin:
            return Response({'detail': 'First-login setup is already complete.'}, status=status.HTTP_400_BAD_REQUEST)

        if user.role == 'agent':
            new_pin = as_str(request.data.get('new_pin'))
            confirm_pin = as_str(request.data.get('confirm_pin'))
            question_id = as_int(request.data.get('security_question_id'))
            answer = as_str(request.data.get('security_answer'))
            confirm_answer = as_str(request.data.get('confirm_security_answer'))

            if new_pin != confirm_pin:
                return Response({'detail': 'PINs do not match.'}, status=status.HTTP_400_BAD_REQUEST)

            # Validate PIN rules against obvious pins and against current temporary PIN
            valid_pin, pin_err = validate_pin_rules(new_pin, current_pin_or_hash=user.password)
            if not valid_pin:
                return Response({'detail': pin_err}, status=status.HTTP_400_BAD_REQUEST)

            # Validate security question
            if question_id is None or not any(q['id'] == question_id for q in SECURITY_QUESTIONS):
                return Response({'detail': 'Choose a valid security question.'}, status=status.HTTP_400_BAD_REQUEST)

            # Validate answer
            if not answer or not confirm_answer or answer != confirm_answer:
                return Response({'detail': 'Type the same answer twice.'}, status=status.HTTP_400_BAD_REQUEST)

            norm_answer = normalize_security_answer(answer)
            if len(norm_answer) < 2:
                return Response({'detail': 'Answer must be at least 2 characters.'}, status=status.HTTP_400_BAD_REQUEST)

            # Atomic save (FR-33)
            with transaction.atomic():
                user.set_password(new_pin)
                user.security_question_id = question_id
                user.security_answer_hash = make_password(norm_answer)
                user.security_answer_set_at = timezone.now()
                user.must_change_pin = False
                user.pin_changed_at = timezone.now()
                user.save()

                log_audit(
                    user.identifier_label,
                    "PIN changed (first login)",
                    user.identifier_label
                )

            return Response({'detail': 'First-login setup completed successfully.'}, status=status.HTTP_200_OK)

        else:
            # Administrator first-login setup (FR-40)
            new_password = as_str(request.data.get('new_password'))
            confirm_password = as_str(request.data.get('confirm_password'))

            if new_password != confirm_password:
                return Response({'detail': 'Passwords do not match.'}, status=status.HTTP_400_BAD_REQUEST)

            valid_pwd, pwd_err = validate_admin_password(new_password, username=user.username, current_password_hash=user.password)
            if not valid_pwd:
                return Response({'detail': pwd_err}, status=status.HTTP_400_BAD_REQUEST)

            with transaction.atomic():
                user.set_password(new_password)
                user.must_change_pin = False
                user.pin_changed_at = timezone.now()
                user.save()

                log_audit(
                    user.username,
                    "password changed (first login)",
                    user.username
                )

            return Response({'detail': 'First-login password setup completed successfully.'}, status=status.HTTP_200_OK)


class AgentChangePinView(BaseRentFindAPIView):
    """
    Agent changes PIN later (FR-35). Requires current PIN.
    Wrong current PIN counts as failed login attempt (FR-37).
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user
        if user.role != 'agent':
            return Response({'detail': 'Only agents can change PIN.'}, status=status.HTTP_403_FORBIDDEN)

        current_pin = as_str(request.data.get('current_pin'))
        new_pin = as_str(request.data.get('new_pin'))
        confirm_pin = as_str(request.data.get('confirm_pin'))

        if not current_pin or not new_pin or not confirm_pin:
            return Response({'detail': 'All PIN fields are required.'}, status=status.HTTP_400_BAD_REQUEST)

        if not user.check_password(current_pin):
            user.record_failed_login()
            log_audit(user.identifier_label, "failed PIN change (wrong current PIN)", "")
            return Response({'detail': 'Current PIN is incorrect.'}, status=status.HTTP_400_BAD_REQUEST)

        if new_pin != confirm_pin:
            return Response({'detail': 'New PIN and confirmation do not match.'}, status=status.HTTP_400_BAD_REQUEST)

        valid_pin, pin_err = validate_pin_rules(new_pin, current_pin_or_hash=current_pin)
        if not valid_pin:
            return Response({'detail': pin_err}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            user.set_password(new_pin)
            user.pin_changed_at = timezone.now()
            user.save()
            Token.objects.filter(user=user).delete()
            token = Token.objects.create(user=user)
            log_audit(user.identifier_label, "PIN changed (later)", user.identifier_label)

        return Response({'detail': 'PIN changed successfully.', 'token': token.key}, status=status.HTTP_200_OK)


class AgentChangeSecurityQuestionView(BaseRentFindAPIView):
    """
    Agent changes security question later (FR-57, UC-14). Requires current PIN.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user
        if user.role != 'agent':
            return Response({'detail': 'Only agents can change security question.'}, status=status.HTTP_403_FORBIDDEN)

        current_pin = as_str(request.data.get('current_pin'))
        question_id = as_int(request.data.get('security_question_id'))
        answer = as_str(request.data.get('security_answer'))
        confirm_answer = as_str(request.data.get('confirm_security_answer'))

        if not user.check_password(current_pin):
            user.record_failed_login()
            log_audit(user.identifier_label, "failed security question change (wrong PIN)", "")
            return Response({'detail': 'Current PIN is incorrect.'}, status=status.HTTP_400_BAD_REQUEST)

        if question_id is None or not any(q['id'] == question_id for q in SECURITY_QUESTIONS):
            return Response({'detail': 'Choose a valid security question.'}, status=status.HTTP_400_BAD_REQUEST)

        if not answer or not confirm_answer or answer != confirm_answer:
            return Response({'detail': 'Type the same answer twice.'}, status=status.HTTP_400_BAD_REQUEST)

        norm_answer = normalize_security_answer(answer)
        if len(norm_answer) < 2:
            return Response({'detail': 'Answer must be at least 2 characters.'}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            user.security_question_id = question_id
            user.security_answer_hash = make_password(norm_answer)
            user.security_answer_set_at = timezone.now()
            user.save()
            log_audit(user.identifier_label, "security question changed", user.identifier_label)

        return Response({'detail': 'Security question updated successfully.'}, status=status.HTTP_200_OK)


class AdminLoginView(APIView):
    """
    Administrator / Super Admin login using username and password (FR-40).
    Rate-limited: 5 failed attempts locks for 15 minutes.
    """
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'

    def post(self, request):
        username = as_str(request.data.get('username'))
        password = as_str(request.data.get('password'))

        if not username or not password:
            return Response({'detail': 'Username and password are required.'}, status=status.HTTP_400_BAD_REQUEST)

        user = User.objects.filter(username=username, role__in=['admin', 'super_admin']).first()

        if user:
            if user.is_login_locked():
                logger.warning("Failed admin login (locked out) for username=%s", username)
                return Response({'detail': 'Invalid credentials.'}, status=status.HTTP_400_BAD_REQUEST)

            if user.status == 'deactivated':
                return Response({'detail': 'Invalid credentials.'}, status=status.HTTP_400_BAD_REQUEST)

            if user.check_password(password):
                user.reset_failed_logins()
                Token.objects.filter(user=user).delete()
                token = Token.objects.create(user=user)
                return Response({
                    'token': token.key,
                    'user_id': user.id,
                    'username': user.username,
                    'name': user.name,
                    'email': user.email,
                    'role': user.role,
                    'status': user.status,
                    'must_change_pin': user.must_change_pin
                }, status=status.HTTP_200_OK)
            else:
                user.record_failed_login()
                logger.warning("Failed admin login (bad password) for username=%s", username)
                return Response({'detail': 'Invalid credentials.'}, status=status.HTTP_400_BAD_REQUEST)
        else:
            logger.warning("Failed admin login (unknown user) for username=%s", username)
            return Response({'detail': 'Invalid credentials.'}, status=status.HTTP_400_BAD_REQUEST)


class AdminForgotPasswordRequestView(APIView):
    """
    Administrator password reset request by email (FR-41b).
    Rate-limited: max 3 requests per hour per email (FR-42).
    Generates single-use 10-minute reset link.
    """
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'

    def post(self, request):
        email = as_str(request.data.get('email')).lower()
        if not email:
            return Response({'detail': 'Email is required.'}, status=status.HTTP_400_BAD_REQUEST)

        # Rate limit: max 3 requests per hour per email (FR-42)
        # Count by email string (not user FK) so unregistered addresses are rate-limited too.
        one_hour_ago = timezone.now() - timedelta(hours=1)
        recent_tokens_count = ResetToken.objects.filter(
            user__email__iexact=email, created_at__gte=one_hour_ago
        ).count()

        # Also count requests for this email even if no user exists
        # (tracked via the generic response — attacker cannot distinguish)
        from django.core.cache import cache
        cache_key = f"reset_email_{email}"
        email_request_count = cache.get(cache_key, 0)

        if recent_tokens_count >= MAX_RESET_LINKS_PER_HOUR or email_request_count >= MAX_RESET_LINKS_PER_HOUR:
            log_audit("anonymous", "reset link rate limit exceeded", email)
            # Generic message always (FR-41b)
            return Response({'detail': 'If the email matches an active account, a reset link has been sent.'}, status=status.HTTP_200_OK)

        # Increment the per-email counter (covers unregistered addresses)
        cache.set(cache_key, email_request_count + 1, timeout=3600)

        user = User.objects.filter(email__iexact=email, role__in=['admin', 'super_admin'], status='active').first()
        if user:
            raw_token = secrets.token_urlsafe(32)
            token_hash = make_password(raw_token)
            expires_at = timezone.now() + timedelta(minutes=10)

            ResetToken.objects.create(
                user=user,
                token_hash=token_hash,
                expires_at=expires_at
            )

            portal_url = getattr(settings, 'ADMIN_PORTAL_URL', 'http://localhost:5173').rstrip('/')
            reset_url = f"{portal_url}/admin?{urlencode({'reset': raw_token, 'email': email})}"
            try:
                send_mail(
                    subject="RentFind Administrator Password Reset",
                    message=f"Click the link to reset your administrator password (valid for 10 minutes):\n{reset_url}",
                    from_email=getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@rentfind.ng'),
                    recipient_list=[email],
                    fail_silently=False
                )
            except Exception:
                logger.exception("Failed to send admin password reset email to %s", email)

        # Return identical generic message whether account exists or not
        return Response({'detail': 'If the email matches an active account, a reset link has been sent.'}, status=status.HTTP_200_OK)


class AdminResetPasswordSubmitView(APIView):
    """
    Administrator submits new password using emailed reset token (FR-41b).
    """
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'

    def post(self, request):
        email = as_str(request.data.get('email')).lower()
        token = as_str(request.data.get('token'))
        new_password = as_str(request.data.get('new_password'))
        confirm_password = as_str(request.data.get('confirm_password'))

        if not email or not token or not new_password or not confirm_password:
            return Response({'detail': 'All fields are required.'}, status=status.HTTP_400_BAD_REQUEST)

        if new_password != confirm_password:
            return Response({'detail': 'Passwords do not match.'}, status=status.HTTP_400_BAD_REQUEST)

        user = User.objects.filter(email__iexact=email, role__in=['admin', 'super_admin'], status='active').first()
        if not user:
            return Response({'detail': 'Invalid or expired reset link.'}, status=status.HTTP_400_BAD_REQUEST)

        valid_pwd, pwd_err = validate_admin_password(new_password, username=user.username)
        if not valid_pwd:
            return Response({'detail': pwd_err}, status=status.HTTP_400_BAD_REQUEST)

        # Check active tokens
        active_tokens = ResetToken.objects.filter(user=user, used_at__isnull=True, expires_at__gt=timezone.now())
        matched_token = None
        for t in active_tokens:
            if check_password(token, t.token_hash):
                matched_token = t
                break

        if not matched_token:
            return Response({'detail': 'Invalid or expired reset link.'}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            matched_token.used_at = timezone.now()
            matched_token.save()

            user.set_password(new_password)
            user.must_change_pin = False
            user.pin_changed_at = timezone.now()
            user.save()

            # End all existing sessions
            Token.objects.filter(user=user).delete()
            log_audit(user.username, "password reset by email", user.username)

        return Response({'detail': 'Password reset successfully. You may now log in.'}, status=status.HTTP_200_OK)


class SuperAdminRecoveryView(APIView):
    """
    Super Admin recovery using one 10-character recovery code (FR-53a, UC-11 Route A).
    """
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'

    def post(self, request):
        username = as_str(request.data.get('username'))
        recovery_code = as_str(request.data.get('recovery_code'))
        new_password = as_str(request.data.get('new_password'))
        confirm_password = as_str(request.data.get('confirm_password'))

        if not username or not recovery_code or not new_password or not confirm_password:
            return Response({'detail': 'All fields are required.'}, status=status.HTTP_400_BAD_REQUEST)

        if new_password != confirm_password:
            return Response({'detail': 'Passwords do not match.'}, status=status.HTTP_400_BAD_REQUEST)

        user = User.objects.filter(username=username, role='super_admin', status='active').first()
        if not user or user.is_login_locked():
            logger.warning("Recovery-code failure (unknown or locked) for username=%s", username)
            return Response({'detail': 'Invalid recovery credentials.'}, status=status.HTTP_400_BAD_REQUEST)

        # Verify the recovery code BEFORE validating the new password (no account oracle)
        unused_codes = RecoveryCode.objects.filter(user=user, used_at__isnull=True)
        matched_code = None
        for code_obj in unused_codes:
            if check_password(recovery_code, code_obj.code_hash):
                matched_code = code_obj
                break

        if not matched_code:
            user.record_failed_login()
            logger.warning("Recovery-code failure (bad code) for username=%s", username)
            return Response({'detail': 'Invalid recovery credentials.'}, status=status.HTTP_400_BAD_REQUEST)

        valid_pwd, pwd_err = validate_admin_password(new_password, username=user.username)
        if not valid_pwd:
            return Response({'detail': pwd_err}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            matched_code.used_at = timezone.now()
            matched_code.save()

            user.set_password(new_password)
            user.must_change_pin = False
            user.pin_changed_at = timezone.now()
            user.reset_failed_logins()
            user.save()

            Token.objects.filter(user=user).delete()
            log_audit(user.username, "Super Admin recovered by recovery code", user.username)

        return Response({'detail': 'Access restored. You may now log in with your new password.'}, status=status.HTTP_200_OK)


class AdminChangeOwnPasswordView(BaseRentFindAPIView):
    """
    Administrator or Super Admin changes their own password.
    Requires current password confirmation.
    """
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request):
        user = request.user
        current_password = as_str(request.data.get('current_password'))
        new_password = as_str(request.data.get('new_password'))
        confirm_password = as_str(request.data.get('confirm_password'))

        if not current_password or not new_password or not confirm_password:
            return Response({'detail': 'All password fields are required.'}, status=status.HTTP_400_BAD_REQUEST)

        if not user.check_password(current_password):
            user.record_failed_login()
            log_audit(user.username, "failed password change (wrong current password)", user.username)
            return Response({'detail': 'Current password is incorrect.'}, status=status.HTTP_400_BAD_REQUEST)

        if new_password != confirm_password:
            return Response({'detail': 'Passwords do not match.'}, status=status.HTTP_400_BAD_REQUEST)

        valid_pwd, pwd_err = validate_admin_password(
            new_password,
            username=user.username,
            current_password_hash=user.password,
        )
        if not valid_pwd:
            return Response({'detail': pwd_err}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            user.set_password(new_password)
            user.pin_changed_at = timezone.now()
            user.save()
            Token.objects.filter(user=user).delete()
            token = Token.objects.create(user=user)
            log_audit(user.username, "password changed", user.username)

        return Response({'detail': 'Password changed successfully.', 'token': token.key}, status=status.HTTP_200_OK)


class LogoutView(APIView):
    """Logout authenticated session / delete auth token."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        Token.objects.filter(user=request.user).delete()
        return Response({'detail': 'Logged out successfully.'}, status=status.HTTP_200_OK)
