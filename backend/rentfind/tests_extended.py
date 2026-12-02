from django.test import TestCase
from rest_framework.test import APIClient
from rest_framework import status
from django.utils import timezone
from datetime import timedelta
from django.contrib.auth.hashers import make_password
from rest_framework.authtoken.models import Token

from rentfind.models import (
    User, Ward, Area, AgentProfile, Listing, HouseDetails,
    Enquiry, OrganizationSetting, AuditLog, RecoveryCode, ResetToken
)


class ExtendedCoverageTests(TestCase):
    def setUp(self):
        self.client = APIClient()

        # Location Setup
        self.ward = Ward.objects.create(name="Bichi Central", sort_order=1, is_active=True)
        self.area = Area.objects.create(ward=self.ward, name="Market Road")

        # Super Admin
        self.sa = User.objects.create(
            name="Super Admin",
            username="sa",
            email="sa@example.com",
            role="super_admin",
            status="active",
            must_change_pin=False,
            is_staff=True,
            is_superuser=True
        )
        self.sa.set_password("SecureAdmin2026")
        self.sa.save()
        self.sa_token = Token.objects.create(user=self.sa).key

        # Standard Admin
        self.admin = User.objects.create(
            name="Admin User",
            username="adminuser",
            email="adminuser@example.com",
            role="admin",
            status="active",
            must_change_pin=False,
            is_staff=True
        )
        self.admin.set_password("AdminPass2026")
        self.admin.save()
        self.admin_token = Token.objects.create(user=self.admin).key

        # Agent
        self.agent_user = User.objects.create(
            name="Garba Agent",
            phone="08022223333",
            email="garba@example.com",
            role="agent",
            status="active",
            must_change_pin=False,
            security_question_id=1,
            security_answer_hash="somehash"
        )
        self.agent_user.set_password("135792")
        self.agent_user.save()
        self.agent_profile = AgentProfile.objects.create(
            user=self.agent_user,
            agent_id="BCH-099",
            home_ward=self.ward,
            added_by=self.admin
        )
        self.agent_token = Token.objects.create(user=self.agent_user).key

        # Listing (status must be 'available' to appear in public searches)
        self.listing = Listing.objects.create(
            agent=self.agent_user,
            category="house",
            listing_type="rent",
            title="2 Bedroom Flat",
            description="Nice flat near market",
            price=150000,
            price_period="per_annum",
            ward=self.ward,
            area=self.area,
            status="available",
            owner_authorization_confirmed=True,
            owner_authorization_agent=self.agent_user
        )
        HouseDetails.objects.create(
            listing=self.listing,
            house_type="Flat",
            bedrooms=2,
            bathrooms=1,
            furnished=False
        )

    # ── PUBLIC VIEWS ──────────────────────────────────────────────────────────

    def test_public_locations_and_security_questions(self):
        res = self.client.get('/api/public/locations/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        res_q = self.client.get('/api/public/security-questions/')
        self.assertEqual(res_q.status_code, status.HTTP_200_OK)
        self.assertTrue(len(res_q.data) > 0)

    def test_public_agent_lookup(self):
        res = self.client.get('/api/public/agents/BCH-099/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['agent_id'], 'BCH-099')

        res_nf = self.client.get('/api/public/agents/NON-EXISTENT/')
        self.assertEqual(res_nf.status_code, status.HTTP_404_NOT_FOUND)

    def test_public_saved_listings_check(self):
        res = self.client.post('/api/public/listings/saved/', {
            'listing_ids': [self.listing.id, 99999]
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertTrue(any(item['id'] == self.listing.id and item['is_available'] for item in res.data))

    def test_public_listing_search_filters(self):
        # Search with various query filters
        res = self.client.get('/api/public/listings/', {
            'category': 'house',
            'ward': self.ward.id,
            'area': self.area.id,
            'min_price': 100000,
            'max_price': 200000,
            'bedrooms': 2,
            'search': 'Flat'
        })
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res.data), 1)

    # ── AUTH VIEWS ────────────────────────────────────────────────────────────

    def test_admin_login_and_logout(self):
        res = self.client.post('/api/auth/admin/login/', {
            'username': 'adminuser',
            'password': 'AdminPass2026'
        })
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn('token', res.data)

        # Invalid login
        res_bad = self.client.post('/api/auth/admin/login/', {
            'username': 'adminuser',
            'password': 'WrongPassword'
        })
        self.assertEqual(res_bad.status_code, status.HTTP_400_BAD_REQUEST)

        # Logout
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.admin_token}')
        res_logout = self.client.post('/api/auth/logout/')
        self.assertEqual(res_logout.status_code, status.HTTP_200_OK)

    def test_agent_change_pin_and_security_question(self):
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.agent_token}')

        # Change PIN
        res_pin = self.client.post('/api/agent/change-pin/', {
            'current_pin': '135792',
            'new_pin': '948271',
            'confirm_pin': '948271'
        })
        self.assertEqual(res_pin.status_code, status.HTTP_200_OK)

        # Change Security Question
        res_q = self.client.post('/api/agent/change-security-question/', {
            'current_pin': '948271',
            'security_question_id': 2,
            'security_answer': 'Musa Aminu',
            'confirm_security_answer': 'Musa Aminu'
        })
        self.assertEqual(res_q.status_code, status.HTTP_200_OK)

    def test_admin_reset_password_submit(self):
        raw_token = "valid-reset-token-12345"
        ResetToken.objects.create(
            user=self.admin,
            token_hash=make_password(raw_token),
            expires_at=timezone.now() + timedelta(hours=2)
        )

        res = self.client.post('/api/auth/admin/reset-password/', {
            'email': 'adminuser@example.com',
            'token': raw_token,
            'new_password': 'BrandNewAdminPass2026!',
            'confirm_password': 'BrandNewAdminPass2026!'
        })
        self.assertEqual(res.status_code, status.HTTP_200_OK)

    # ── AGENT PORTAL VIEWS ────────────────────────────────────────────────────

    def test_agent_profile_view(self):
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.agent_token}')
        res = self.client.get('/api/agent/profile/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['agent_id'], 'BCH-099')

    def test_agent_listing_update_and_enquiry_list(self):
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.agent_token}')

        # Listing detail & patch update
        res = self.client.get(f'/api/agent/listings/{self.listing.id}/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        res_up = self.client.patch(f'/api/agent/listings/{self.listing.id}/', {
            'title': '2 Bedroom Flat Updated',
            'price': 160000,
            'price_period': 'per_annum',
            'status': 'available'
        })
        self.assertEqual(res_up.status_code, status.HTTP_200_OK)

        # Create enquiry & view list
        Enquiry.objects.create(
            listing=self.listing,
            agent=self.agent_user,
            contact_method='phone',
            seeker_fingerprint='fingerprint123'
        )
        res_enq = self.client.get('/api/agent/enquiries/')
        self.assertEqual(res_enq.status_code, status.HTTP_200_OK)

    # ── ADMIN & SUPER ADMIN VIEWS ─────────────────────────────────────────────

    def test_admin_ward_and_area_management(self):
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.admin_token}')

        # Ward List & Create
        res_w = self.client.get('/api/admin/locations/wards/')
        self.assertEqual(res_w.status_code, status.HTTP_200_OK)

        res_w_create = self.client.post('/api/admin/locations/wards/', {
            'name': 'Danbatta Border',
            'sort_order': 5
        })
        self.assertEqual(res_w_create.status_code, status.HTTP_201_CREATED)
        new_ward_id = res_w_create.data['id']

        # Ward Update (patch)
        res_w_up = self.client.patch(f'/api/admin/locations/wards/{new_ward_id}/', {
            'name': 'Danbatta Border West'
        })
        self.assertEqual(res_w_up.status_code, status.HTTP_200_OK)

        # Area List & Create
        res_a = self.client.get('/api/admin/locations/areas/')
        self.assertEqual(res_a.status_code, status.HTTP_200_OK)

        res_a_create = self.client.post('/api/admin/locations/areas/', {
            'ward': self.ward.id,
            'name': 'New Settlement'
        })
        self.assertEqual(res_a_create.status_code, status.HTTP_201_CREATED)

    def test_admin_listing_moderation(self):
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.admin_token}')

        # List all listings
        res = self.client.get('/api/admin/listings/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        # Unpublish
        res_unpub = self.client.post(f'/api/admin/listings/{self.listing.id}/unpublish/')
        self.assertEqual(res_unpub.status_code, status.HTTP_200_OK)

        # Remove (DELETE) & Undo Remove (POST)
        res_rem = self.client.delete(f'/api/admin/listings/{self.listing.id}/remove/')
        self.assertEqual(res_rem.status_code, status.HTTP_200_OK)

        res_undo = self.client.post(f'/api/admin/listings/{self.listing.id}/undo-remove/')
        self.assertEqual(res_undo.status_code, status.HTTP_200_OK)

    def test_admin_agent_reissue_and_reinstate(self):
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.admin_token}')

        # Detail via AgentProfile pk
        res = self.client.get(f'/api/admin/agents/{self.agent_profile.id}/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        # Update via patch
        res_up = self.client.patch(f'/api/admin/agents/{self.agent_profile.id}/', {
            'name': 'Garba Modified',
            'email': 'garba_mod@example.com'
        })
        self.assertEqual(res_up.status_code, status.HTTP_200_OK)

        # Suspend & Reinstate
        self.client.post(f'/api/admin/agents/{self.agent_profile.id}/suspend/')
        self.agent_user.refresh_from_db()
        self.assertEqual(self.agent_user.status, 'suspended')

        res_re = self.client.post(f'/api/admin/agents/{self.agent_profile.id}/reinstate/')
        self.assertEqual(res_re.status_code, status.HTTP_200_OK)

        # Reissue PIN
        res_pin = self.client.post(f'/api/admin/agents/{self.agent_profile.id}/reissue-credential/')
        self.assertEqual(res_pin.status_code, status.HTTP_200_OK)
        self.assertIn('temporary_pin', res_pin.data)

    def test_admin_audit_logs_and_settings(self):
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.admin_token}')

        res_logs = self.client.get('/api/admin/audit-logs/')
        self.assertEqual(res_logs.status_code, status.HTTP_200_OK)

        res_set = self.client.get('/api/admin/settings/')
        self.assertEqual(res_set.status_code, status.HTTP_200_OK)

    def test_superadmin_admin_management_and_recovery(self):
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.sa_token}')

        # List admins
        res_admins = self.client.get('/api/admin/administrators/')
        self.assertEqual(res_admins.status_code, status.HTTP_200_OK)

        # Create new admin
        res_new_admin = self.client.post('/api/admin/administrators/', {
            'username': 'adminc',
            'name': 'Admin C',
            'email': 'adminc@example.com'
        })
        self.assertEqual(res_new_admin.status_code, status.HTTP_201_CREATED)
        new_admin_id = res_new_admin.data['id']

        # Deactivate & Reactivate
        res_deact = self.client.post(f'/api/admin/administrators/{new_admin_id}/deactivate/')
        self.assertEqual(res_deact.status_code, status.HTTP_200_OK)

        res_react = self.client.post(f'/api/admin/administrators/{new_admin_id}/reactivate/')
        self.assertEqual(res_react.status_code, status.HTTP_200_OK)

        # Reissue credential
        res_reissue = self.client.post(f'/api/admin/administrators/{new_admin_id}/reissue-credential/')
        self.assertEqual(res_reissue.status_code, status.HTTP_200_OK)

        # SuperAdmin set association number (POST)
        res_num = self.client.post('/api/admin/settings/association-number/', {
            'association_contact_number': '08099998888'
        })
        self.assertEqual(res_num.status_code, status.HTTP_200_OK)

        # SuperAdmin recovery codes status & regeneration (FR-53a)
        res_status = self.client.get('/api/admin/superadmin/recovery-codes-status/')
        self.assertEqual(res_status.status_code, status.HTTP_200_OK)

        res_regen = self.client.post('/api/admin/superadmin/regenerate-recovery-codes/', {
            'password': 'SecureAdmin2026'
        })
        self.assertEqual(res_regen.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_regen.data['recovery_codes']), 5)

        # SuperAdmin change own email
        res_email = self.client.post('/api/admin/superadmin/change-email/', {
            'current_password': 'SecureAdmin2026',
            'new_email': 'superadmin_new@example.com'
        })
        self.assertEqual(res_email.status_code, status.HTTP_200_OK)

    def test_admin_remove_agent(self):
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.admin_token}')
        # Create temp agent to remove
        temp_user = User.objects.create(
            name="Temporary Agent",
            phone="08033334444",
            email="temp_agent@example.com",
            role="agent",
            status="active",
            must_change_pin=False
        )
        temp_profile = AgentProfile.objects.create(
            user=temp_user,
            agent_id="BCH-999",
            home_ward=self.ward,
            added_by=self.admin
        )
        res_del = self.client.delete(f'/api/admin/agents/{temp_profile.id}/remove/')
        self.assertEqual(res_del.status_code, status.HTTP_200_OK)
        self.assertFalse(AgentProfile.objects.filter(id=temp_profile.id).exists())

    def test_agent_draft_save_and_publish_patch_with_photos(self):
        from django.core.files.uploadedfile import SimpleUploadedFile

        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.agent_token}')
        # 1. Save as draft without photos and without owner authorization
        res_draft = self.client.post('/api/agent/listings/', {
            'category': 'house',
            'listing_type': 'rent',
            'title': 'Draft 3 Bedroom Bungalow',
            'description': 'A spacious bungalow in a quiet area.',
            'price': 300000,
            'price_period': 'per_annum',
            'ward': self.ward.id,
            'area': self.area.id,
            'status': 'draft',
            'owner_authorization_confirmed': False,
            'bedrooms': 3,
            'house_type': 'Bungalow',
        })
        self.assertEqual(res_draft.status_code, status.HTTP_201_CREATED)
        draft_id = res_draft.data['id']
        self.assertEqual(res_draft.data['status'], 'draft')
        self.assertFalse(Listing.objects.get(pk=draft_id).owner_authorization_confirmed)

        # 2. Publishing without photo or owner auth via PATCH is refused
        res_fail = self.client.patch(f'/api/agent/listings/{draft_id}/', {
            'status': 'available',
            'owner_authorization_confirmed': 'true',
            'keep_photo_urls': '[]',
        })
        self.assertEqual(res_fail.status_code, status.HTTP_400_BAD_REQUEST)

        # 3. Publish draft with uploaded photo & owner authorization
        img = SimpleUploadedFile('house.jpg', b'\xff\xd8\xff\xe0test', content_type='image/jpeg')
        res_pub = self.client.patch(f'/api/agent/listings/{draft_id}/', {
            'status': 'available',
            'owner_authorization_confirmed': 'true',
            'title': 'Published 3 Bedroom Bungalow',
            'bedrooms': '4',
            'keep_photo_urls': '[]',
            'photos': img,
        }, format='multipart')
        self.assertEqual(res_pub.status_code, status.HTTP_200_OK)
        self.assertEqual(res_pub.data['status'], 'available')
        self.assertEqual(res_pub.data['title'], 'Published 3 Bedroom Bungalow')
        self.assertEqual(res_pub.data['house_details']['bedrooms'], 4)
        self.assertEqual(len(res_pub.data['photos']), 1)

    def test_admin_location_update_invalidates_public_cache(self):
        res1 = self.client.get('/api/public/locations/')
        self.assertEqual(res1.status_code, status.HTTP_200_OK)
        initial_areas = len(res1.data[0]['areas'])

        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.admin_token}')
        res_create = self.client.post('/api/admin/locations/areas/', {
            'ward': self.ward.id,
            'name': 'New Estate Area',
        })
        self.assertEqual(res_create.status_code, status.HTTP_201_CREATED)

        self.client.credentials()
        res2 = self.client.get('/api/public/locations/')
        self.assertEqual(res2.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res2.data[0]['areas']), initial_areas + 1)


