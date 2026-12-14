import hashlib
import io
import tempfile
from datetime import timedelta

from django.contrib.auth.hashers import make_password
from django.core import mail
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from PIL import Image
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from rentfind.cache_utils import listings_version
from rentfind.constants import MAX_PHOTOS
from rentfind.models import (
    AgentProfile,
    Area,
    Enquiry,
    Listing,
    Photo,
    RecoveryCode,
    User,
    Ward,
)


def _make_image(name="img.jpg", fmt="JPEG"):
    buf = io.BytesIO()
    Image.new("RGB", (8, 8), color=(30, 120, 200)).save(buf, format=fmt)
    content_type = "image/jpeg" if fmt == "JPEG" else f"image/{fmt.lower()}"
    return SimpleUploadedFile(name, buf.getvalue(), content_type=content_type)


@override_settings(
    MEDIA_ROOT=tempfile.mkdtemp(),
    PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"],
    REST_FRAMEWORK={
        "DEFAULT_AUTHENTICATION_CLASSES": [
            "rentfind.authentication.ExpiringTokenAuthentication",
            "rest_framework.authentication.SessionAuthentication",
        ],
        "DEFAULT_PERMISSION_CLASSES": [
            "rentfind.permissions.IsActiveAccount",
            "rentfind.permissions.IsFirstLoginCompleted",
            "rest_framework.permissions.AllowAny",
        ],
        "DEFAULT_THROTTLE_CLASSES": [],
        "DEFAULT_THROTTLE_RATES": {"anon": "1000/min", "auth": "1000/min"},
    },
)
class RegressionTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.ward = Ward.objects.create(name="Bichi", sort_order=1, is_active=True)
        self.ward2 = Ward.objects.create(name="Badume", sort_order=2, is_active=True)
        self.area = Area.objects.create(ward=self.ward, name="Sabon Gari", is_active=True)
        self.area2 = Area.objects.create(ward=self.ward, name="Makera", is_active=True)

        self.admin = User.objects.create(
            name="Admin",
            username="adminreg",
            email="adminreg@example.com",
            role="admin",
            status="active",
            must_change_pin=False,
            is_staff=True,
        )
        self.admin.set_password("StrongAdminPass2026!")
        self.admin.save()

        self.sa = User.objects.create(
            name="Super Admin",
            username="sareg",
            email="sareg@example.com",
            role="super_admin",
            status="active",
            must_change_pin=False,
            is_staff=True,
            is_superuser=True,
        )
        self.sa.set_password("StrongSuperPass2026!")
        self.sa.save()

        self.agent = User.objects.create(
            name="Agent One",
            phone="2348011112222",
            role="agent",
            status="active",
            must_change_pin=False,
            security_question_id=1,
            security_answer_hash=make_password("kano"),
        )
        self.agent.set_password("482913")
        self.agent.save()
        self.agent_profile = AgentProfile.objects.create(
            user=self.agent, agent_id="AG-REG-1", home_ward=self.ward, added_by=self.admin
        )

        self.listing = Listing.objects.create(
            agent=self.agent,
            category="house",
            listing_type="rent",
            title="Test House",
            description="Nice house in Bichi",
            price=200000,
            price_period="per_annum",
            ward=self.ward,
            area=self.area,
            status="available",
            owner_authorization_confirmed=True,
            owner_authorization_agent=self.agent,
        )

    # Task 2: X-Surface header ignored in prod when ALLOW_SURFACE_HEADER=False
    @override_settings(DEBUG=False, ALLOW_SURFACE_HEADER=False, DEPLOYMENT_SURFACE="all")
    def test_surface_header_ignored_when_disabled(self):
        self.client.force_authenticate(user=self.admin)
        res = self.client.get(
            "/api/admin/agents/",
            HTTP_X_SURFACE="public",
            secure=True,
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)

    # Task 3: Removing an agent with listings succeeds and deletes their listings
    def test_remove_agent_with_listings_returns_200(self):
        self.client.force_authenticate(user=self.admin)
        res = self.client.delete(f"/api/admin/agents/{self.agent_profile.id}/remove/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertFalse(Listing.objects.filter(id=self.listing.id).exists())
        self.assertFalse(User.objects.filter(id=self.agent.id).exists())

    # Task 4: Double-delete does not overwrite previous_status; undo restores safely
    def test_double_delete_and_undo_restores_previous_status(self):
        self.client.force_authenticate(user=self.agent)
        r1 = self.client.delete(f"/api/agent/listings/{self.listing.id}/")
        self.assertEqual(r1.status_code, status.HTTP_200_OK)
        self.listing.refresh_from_db()
        first_ts = self.listing.marked_for_deletion_at
        self.assertEqual(self.listing.previous_status, "available")

        r2 = self.client.delete(f"/api/agent/listings/{self.listing.id}/")
        self.assertEqual(r2.status_code, status.HTTP_200_OK)
        self.assertTrue(r2.json()["undo_available"])
        self.listing.refresh_from_db()
        self.assertEqual(self.listing.previous_status, "available")
        self.assertEqual(self.listing.marked_for_deletion_at, first_ts)

        # Force corrupted previous_status='removing' -> undo restores to 'draft'
        Listing.objects.filter(pk=self.listing.id).update(previous_status="removing")
        ru = self.client.post(f"/api/agent/listings/{self.listing.id}/undo-remove/")
        self.assertEqual(ru.status_code, status.HTTP_200_OK)
        self.assertEqual(ru.json()["status"], "draft")

    def test_admin_double_delete_and_undo_guard(self):
        self.client.force_authenticate(user=self.admin)
        r1 = self.client.delete(f"/api/admin/listings/{self.listing.id}/remove/")
        self.assertEqual(r1.status_code, status.HTTP_200_OK)
        r2 = self.client.delete(f"/api/admin/listings/{self.listing.id}/remove/")
        self.assertEqual(r2.status_code, status.HTTP_200_OK)
        self.listing.refresh_from_db()
        self.assertEqual(self.listing.previous_status, "available")

        Listing.objects.filter(pk=self.listing.id).update(previous_status=None)
        ru = self.client.post(f"/api/admin/listings/{self.listing.id}/undo-remove/")
        self.assertEqual(ru.status_code, status.HTTP_200_OK)
        self.assertEqual(ru.json()["status"], "draft")

    # Task 5: Photo validation & no stub photo_urls path
    def test_photo_validation_rejects_bad_file_and_enforces_max_on_draft(self):
        self.client.force_authenticate(user=self.agent)
        fake_file = SimpleUploadedFile("fake.jpg", b"not an image", content_type="image/jpeg")
        res_fake = self.client.post(
            "/api/agent/listings/",
            {
                "category": "house",
                "listing_type": "rent",
                "title": "Fake Photo House",
                "description": "Desc",
                "price": 100000,
                "price_period": "per_annum",
                "ward": self.ward.id,
                "area": self.area.id,
                "owner_authorization_confirmed": "true",
                "photos": [fake_file],
            },
            format="multipart",
        )
        self.assertEqual(res_fake.status_code, status.HTTP_400_BAD_REQUEST)

        # Draft with > MAX_PHOTOS rejected
        too_many = [_make_image(f"p{i}.jpg") for i in range(MAX_PHOTOS + 1)]
        res_many = self.client.post(
            "/api/agent/listings/",
            {
                "category": "house",
                "listing_type": "rent",
                "title": "Draft",
                "description": "Desc",
                "status": "draft",
                "price": 100000,
                "price_period": "per_annum",
                "ward": self.ward.id,
                "area": self.area.id,
                "photos": too_many,
            },
            format="multipart",
        )
        self.assertEqual(res_many.status_code, status.HTTP_400_BAD_REQUEST)

        # photo_urls alone no longer satisfies publishing requirement
        res_stub = self.client.post(
            "/api/agent/listings/",
            {
                "category": "house",
                "listing_type": "rent",
                "title": "Stub House",
                "description": "Desc",
                "price": 100000,
                "price_period": "per_annum",
                "ward": self.ward.id,
                "area": self.area.id,
                "owner_authorization_confirmed": True,
                "photo_urls": ["https://example.com/p.jpg"],
            },
        )
        self.assertEqual(res_stub.status_code, status.HTTP_400_BAD_REQUEST)

    # Task 6: Malformed input never causes 500; as_bool("false") -> False
    def test_malformed_inputs_never_500(self):
        self.assertEqual(self.client.get("/api/public/listings/?ward=abc").status_code, 400)
        self.assertEqual(self.client.get("/api/public/listings/?area=abc").status_code, 400)
        self.assertEqual(self.client.get("/api/public/listings/?price_min=abc").status_code, 200)
        self.assertEqual(
            self.client.post("/api/public/enquiries/", {"listing_id": "abc"}).status_code, 400
        )
        self.assertEqual(
            self.client.post(
                "/api/public/listings/saved/",
                {"listing_ids": ["abc", self.listing.id]},
                format="json",
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(
                "/api/auth/agent/login/",
                {"phone": 12345, "pin": ["bad"]},
                format="json",
            ).status_code,
            400,
        )

        self.client.force_authenticate(user=self.admin)
        r_ward = self.client.patch(
            f"/api/admin/locations/wards/{self.ward.id}/",
            {"is_active": "false"},
            format="json",
        )
        self.assertEqual(r_ward.status_code, 200)
        self.assertFalse(r_ward.json()["is_active"])

        # Empty and duplicate ward rename -> 400
        self.assertEqual(
            self.client.patch(f"/api/admin/locations/wards/{self.ward.id}/", {"name": "   "}).status_code,
            400,
        )
        self.assertEqual(
            self.client.patch(f"/api/admin/locations/wards/{self.ward.id}/", {"name": "Badume"}).status_code,
            400,
        )
        # Invalid home_ward on agent patch -> 400
        self.assertEqual(
            self.client.patch(f"/api/admin/agents/{self.agent_profile.id}/", {"home_ward": 99999}).status_code,
            400,
        )

    # Task 7: Enquiries only for available/under_offer and fingerprint hashed server-side
    def test_enquiry_validation_and_hashed_fingerprint(self):
        draft_listing = Listing.objects.create(
            agent=self.agent,
            category="house",
            listing_type="rent",
            title="Draft",
            description="Draft",
            price=100000,
            price_period="per_annum",
            ward=self.ward,
            area=self.area,
            status="draft",
            owner_authorization_confirmed=False,
            owner_authorization_agent=self.agent,
        )
        r_draft = self.client.post(
            "/api/public/enquiries/", {"listing_id": draft_listing.id, "contact_method": "call"}
        )
        self.assertEqual(r_draft.status_code, status.HTTP_404_NOT_FOUND)

        raw_fp = "client-uuid-12345"
        r_ok = self.client.post(
            "/api/public/enquiries/",
            {"listing_id": self.listing.id, "contact_method": "call", "fingerprint": raw_fp},
        )
        self.assertEqual(r_ok.status_code, status.HTTP_201_CREATED)
        enq = Enquiry.objects.get(listing=self.listing)
        self.assertEqual(enq.seeker_fingerprint, hashlib.sha256(raw_fp.encode()).hexdigest())

    # Task 8: Cache version bumps on listing, photo, and user status change
    def test_cache_version_bumps_on_changes(self):
        v0 = listings_version()
        self.listing.title = "Updated House"
        self.listing.save()
        v1 = listings_version()
        self.assertGreater(v1, v0)

        p = Photo.objects.create(listing=self.listing, file=_make_image("cv.jpg"), order=0)
        v2 = listings_version()
        self.assertGreater(v2, v1)
        p.delete()

        self.agent.status = "suspended"
        self.agent.save(update_fields=["status"])
        v3 = listings_version()
        self.assertGreater(v3, v2)

    # Task 9: Auth hardening (suspended oracle, expiring token, recovery code order, forgot-pin no 429)
    def test_agent_login_does_not_leak_suspended_on_wrong_pin(self):
        self.agent.status = "suspended"
        self.agent.save(update_fields=["status"])
        res_wrong = self.client.post(
            "/api/auth/agent/login/", {"phone": "08011112222", "pin": "000000"}
        )
        self.assertEqual(res_wrong.status_code, status.HTTP_400_BAD_REQUEST)
        res_right = self.client.post(
            "/api/auth/agent/login/", {"phone": "08011112222", "pin": "482913"}
        )
        self.assertEqual(res_right.status_code, status.HTTP_403_FORBIDDEN)

    def test_expiring_token_rejected_and_deleted(self):
        token = Token.objects.create(user=self.agent)
        Token.objects.filter(pk=token.pk).update(created=timezone.now() - timedelta(hours=13))
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
        res = self.client.get("/api/agent/profile/")
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertFalse(Token.objects.filter(pk=token.pk).exists())

    def test_superadmin_recovery_checks_code_before_password_validation(self):
        RecoveryCode.objects.create(user=self.sa, code_hash=make_password("VALIDCODE1"))
        res = self.client.post(
            "/api/auth/admin/superadmin-recovery/",
            {
                "username": "sareg",
                "recovery_code": "WRONGCODE1",
                "new_password": "short",
                "confirm_password": "short",
            },
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(res.json()["detail"], "Invalid recovery credentials.")

    def test_forgot_pin_question_no_429_for_locked_account(self):
        self.agent.reset_locked_until = timezone.now() + timedelta(minutes=30)
        self.agent.save(update_fields=["reset_locked_until"])
        res = self.client.post(
            "/api/auth/agent/forgot-pin/question/", {"phone": self.agent.phone}
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn("question_id", res.json())

    # Task 10: Admin reset email link uses ADMIN_PORTAL_URL/admin?reset=...&email=...
    @override_settings(ADMIN_PORTAL_URL="https://portal.example.com")
    def test_admin_reset_email_link_format(self):
        mail.outbox.clear()
        res = self.client.post(
            "/api/auth/admin/forgot-password/", {"email": self.admin.email}
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 1)
        body = mail.outbox[0].body
        self.assertIn("https://portal.example.com/admin?reset=", body)
        self.assertIn("email=adminreg%40example.com", body)
