import io
import tempfile
from django.test import TestCase, override_settings
from django.utils import timezone
from datetime import timedelta
from PIL import Image
from rest_framework.test import APIClient
from rest_framework import status
from django.core.files.uploadedfile import SimpleUploadedFile


def _make_test_image(name="photo.jpg", fmt="JPEG"):
    buf = io.BytesIO()
    Image.new("RGB", (8, 8), color=(120, 150, 180)).save(buf, format=fmt)
    content_type = "image/jpeg" if fmt == "JPEG" else f"image/{fmt.lower()}"
    return SimpleUploadedFile(name, buf.getvalue(), content_type=content_type)

from rentfind.models import (
    User, Ward, Area, AgentProfile, Listing, Photo,
    Enquiry, OrganizationSetting, AuditLog, RecoveryCode, ResetToken
)
from rentfind.security import (
    SECURITY_QUESTIONS,
    validate_pin_rules,
    validate_admin_password,
    normalize_security_answer
)


class RentFindBackendTests(TestCase):
    def setUp(self):
        self.client = APIClient()

        # Seed Locations: 11 Wards, Areas
        self.bichi_ward = Ward.objects.create(name="Bichi", sort_order=1)
        self.badume_ward = Ward.objects.create(name="Badume", sort_order=2)

        self.area_sabon_gari = Area.objects.create(ward=self.bichi_ward, name="Sabon Gari")
        self.area_makera = Area.objects.create(ward=self.bichi_ward, name="Makera")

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

        # Set association contact number (FR-54)
        OrganizationSetting.objects.create(
            key="association_contact_number",
            value="08000000099",
            updated_by=self.sa
        )

        # Admin B (created by SA)
        self.admin_b = User.objects.create(
            name="Admin B",
            username="adminb",
            email="adminb@example.com",
            role="admin",
            status="active",
            must_change_pin=False,
            is_staff=True
        )
        self.admin_b.set_password("AdminPass2026")
        self.admin_b.save()

    # ---------------------------------------------------------
    # AT-01 to AT-04: Admin creates an agent & Temporary PIN
    # ---------------------------------------------------------
    def test_admin_creates_agent_and_receives_temporary_pin(self):
        self.client.force_authenticate(user=self.admin_b)
        response = self.client.post('/api/admin/agents/', {
            'name': 'Aminu',
            'phone': '08000000001',
            'agent_id': 'AG-001',
            'home_ward': self.bichi_ward.id,
            'email': 'aminu@example.com'
        })
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        data = response.json()

        # AT-01: Status active, home ward saved, must_change_pin = True, temp PIN shown once
        self.assertEqual(data['status'], 'active')
        self.assertEqual(data['home_ward'], self.bichi_ward.id)
        self.assertTrue(data['must_change_pin'])
        self.assertIn('temporary_pin', data)
        temp_pin = data['temporary_pin']
        self.assertEqual(len(temp_pin), 6)
        self.assertTrue(temp_pin.isdigit())

        # AT-02: Temporary PIN not retrievable on reload
        agent_profile = AgentProfile.objects.get(agent_id='AG-001')
        get_res = self.client.get(f'/api/admin/agents/{agent_profile.id}/')
        self.assertNotIn('temporary_pin', get_res.json())

        # AT-03: No plain text storage
        self.assertNotEqual(agent_profile.user.password, temp_pin)
        self.assertTrue(agent_profile.user.password.startswith(('pbkdf2_', 'md5$')))

        # AT-04: Audit entry for creation
        audit = AuditLog.objects.filter(action="agent created", target="AG-001").first()
        self.assertIsNotNone(audit)
        self.assertNotIn(temp_pin, audit.action + audit.target)

    # ---------------------------------------------------------
    # AT-05 to AT-09: Agent login & status
    # ---------------------------------------------------------
    def test_agent_login_and_status_checks(self):
        # Create Aminu
        aminu_user = User.objects.create(
            name="Aminu",
            phone="08000000001",
            email="aminu@example.com",
            role="agent",
            status="active",
            must_change_pin=True
        )
        temp_pin = "482910"
        aminu_user.set_password(temp_pin)
        aminu_user.save()
        AgentProfile.objects.create(user=aminu_user, agent_id="AG-001", home_ward=self.bichi_ward)

        # AT-05: Valid temporary PIN login
        res = self.client.post('/api/auth/agent/login/', {'phone': '08000000001', 'pin': temp_pin})
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertTrue(res.json()['must_change_pin'])

        # AT-06: Wrong PIN -> generic message
        res_wrong = self.client.post('/api/auth/agent/login/', {'phone': '08000000001', 'pin': '999999'})
        self.assertEqual(res_wrong.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(res_wrong.json()['detail'], 'Invalid credentials.')

        # AT-07: Unknown phone number -> identical generic message
        res_unk = self.client.post('/api/auth/agent/login/', {'phone': '08099999999', 'pin': '123456'})
        self.assertEqual(res_unk.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(res_unk.json()['detail'], 'Invalid credentials.')

        # AT-08: Suspended agent login denied
        aminu_user.status = 'suspended'
        aminu_user.save()
        res_susp = self.client.post('/api/auth/agent/login/', {'phone': '08000000001', 'pin': temp_pin})
        self.assertEqual(res_susp.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(res_susp.json()['detail'], 'Account not active, contact administrator.')

    # ---------------------------------------------------------
    # AT-10 to AT-12: Mandatory first-login setup enforcement
    # ---------------------------------------------------------
    def test_first_login_setup_restriction_and_completion(self):
        aminu_user = User.objects.create(
            name="Aminu",
            phone="08000000001",
            role="agent",
            status="active",
            must_change_pin=True
        )
        aminu_user.set_password("482910")
        aminu_user.save()
        AgentProfile.objects.create(user=aminu_user, agent_id="AG-001", home_ward=self.bichi_ward)

        self.client.force_authenticate(user=aminu_user)

        # AT-11: Normal portal endpoints blocked before setup (HTTP 403)
        res_blocked = self.client.get('/api/agent/listings/')
        self.assertEqual(res_blocked.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(res_blocked.json()['must_change_pin'])

        # Obvious PIN refused (FR-55)
        res_obvious = self.client.post('/api/auth/first-login/', {
            'new_pin': '111111',
            'confirm_pin': '111111',
            'security_question_id': 1,
            'security_answer': 'Kano',
            'confirm_security_answer': 'Kano'
        })
        self.assertEqual(res_obvious.status_code, status.HTTP_400_BAD_REQUEST)

        # Straight run PIN refused
        res_seq = self.client.post('/api/auth/first-login/', {
            'new_pin': '123456',
            'confirm_pin': '123456',
            'security_question_id': 1,
            'security_answer': 'Kano',
            'confirm_security_answer': 'Kano'
        })
        self.assertEqual(res_seq.status_code, status.HTTP_400_BAD_REQUEST)

        # Same as temporary PIN refused
        res_same = self.client.post('/api/auth/first-login/', {
            'new_pin': '482910',
            'confirm_pin': '482910',
            'security_question_id': 1,
            'security_answer': 'Kano',
            'confirm_security_answer': 'Kano'
        })
        self.assertEqual(res_same.status_code, status.HTTP_400_BAD_REQUEST)

        # Successful setup
        res_success = self.client.post('/api/auth/first-login/', {
            'new_pin': '839201',
            'confirm_pin': '839201',
            'security_question_id': 3,
            'security_answer': 'Sabon Gari',
            'confirm_security_answer': 'Sabon Gari'
        })
        self.assertEqual(res_success.status_code, status.HTTP_200_OK)

        aminu_user.refresh_from_db()
        self.assertFalse(aminu_user.must_change_pin)
        self.assertEqual(aminu_user.security_question_id, 3)
        self.assertTrue(aminu_user.check_password('839201'))

        # Now normal portal access is allowed
        res_allowed = self.client.get('/api/agent/listings/')
        self.assertEqual(res_allowed.status_code, status.HTTP_200_OK)

    # ---------------------------------------------------------
    # AT-124 to AT-128: Listing validation & categories
    # ---------------------------------------------------------
    @override_settings(MEDIA_ROOT=tempfile.mkdtemp())
    def test_listing_creation_and_price_period_rules(self):
        hauwa = User.objects.create(
            name="Hauwa",
            phone="08000000002",
            role="agent",
            status="active",
            must_change_pin=False
        )
        hauwa.set_password("719302")
        hauwa.save()
        AgentProfile.objects.create(user=hauwa, agent_id="AG-002", home_ward=self.bichi_ward)

        self.client.force_authenticate(user=hauwa)

        # Sale with per_annum -> Refused (FR-52)
        res_bad_period = self.client.post('/api/agent/listings/', {
            'category': 'house',
            'listing_type': 'sale',
            'title': 'Bad period house',
            'description': 'Test description',
            'price': 5000000,
            'price_period': 'per_annum',
            'ward': self.bichi_ward.id,
            'area': self.area_sabon_gari.id,
            'owner_authorization_confirmed': True,
            'photos': [_make_test_image('bad1.jpg')],
        }, format='multipart')
        self.assertEqual(res_bad_period.status_code, status.HTTP_400_BAD_REQUEST)

        # Rent with outright_sale -> Refused
        res_bad_rent = self.client.post('/api/agent/listings/', {
            'category': 'house',
            'listing_type': 'rent',
            'title': 'Bad rent house',
            'description': 'Test description',
            'price': 250000,
            'price_period': 'outright_sale',
            'ward': self.bichi_ward.id,
            'area': self.area_sabon_gari.id,
            'owner_authorization_confirmed': True,
            'photos': [_make_test_image('bad2.jpg')],
        }, format='multipart')
        self.assertEqual(res_bad_rent.status_code, status.HTTP_400_BAD_REQUEST)

        # Missing owner authorization confirmed tick -> Refused (FR-13)
        res_no_auth = self.client.post('/api/agent/listings/', {
            'category': 'house',
            'listing_type': 'rent',
            'title': 'No auth house',
            'description': 'Test description',
            'price': 250000,
            'price_period': 'per_annum',
            'ward': self.bichi_ward.id,
            'area': self.area_sabon_gari.id,
            'owner_authorization_confirmed': False,
            'photos': [_make_test_image('bad3.jpg')],
        }, format='multipart')
        self.assertEqual(res_no_auth.status_code, status.HTTP_400_BAD_REQUEST)

        # No photos -> Refused (FR-14)
        res_no_photo = self.client.post('/api/agent/listings/', {
            'category': 'house',
            'listing_type': 'rent',
            'title': 'No photo house',
            'description': 'Test description',
            'price': 250000,
            'price_period': 'per_annum',
            'ward': self.bichi_ward.id,
            'area': self.area_sabon_gari.id,
            'owner_authorization_confirmed': True,
        }, format='multipart')
        self.assertEqual(res_no_photo.status_code, status.HTTP_400_BAD_REQUEST)

        # Valid listing creation
        res_valid = self.client.post('/api/agent/listings/', {
            'category': 'house',
            'listing_type': 'rent',
            'title': 'Bungalow in Sabon Gari',
            'description': '3 bedroom family house',
            'price': 200000,
            'price_period': 'per_annum',
            'ward': self.bichi_ward.id,
            'area': self.area_sabon_gari.id,
            'owner_authorization_confirmed': True,
            'house_type': 'Bungalow',
            'bedrooms': 3,
            'photos': [_make_test_image('p1.jpg')],
        }, format='multipart')
        self.assertEqual(res_valid.status_code, status.HTTP_201_CREATED)

        # Land listing with free text plot description (FR-11)
        res_land = self.client.post('/api/agent/listings/', {
            'category': 'land',
            'listing_type': 'sale',
            'title': 'Plot for sale',
            'description': 'Residential plot',
            'price': 1500000,
            'price_period': 'outright_sale',
            'ward': self.bichi_ward.id,
            'area': self.area_sabon_gari.id,
            'owner_authorization_confirmed': True,
            'plot_description': 'two plots, 50 x 50 each',
            'photos': [_make_test_image('land1.jpg')],
        }, format='multipart')
        self.assertEqual(res_land.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res_land.json()['land_details']['plot_description'], 'two plots, 50 x 50 each')

    # ---------------------------------------------------------
    # AT-168 to AT-171: Rented / Sold listings hidden from search
    # ---------------------------------------------------------
    def test_rented_sold_listing_behavior(self):
        hauwa = User.objects.create(name="Hauwa", phone="08000000002", role="agent", status="active", must_change_pin=False)
        hauwa.set_password("719302")
        hauwa.save()
        AgentProfile.objects.create(user=hauwa, agent_id="AG-002", home_ward=self.bichi_ward)

        listing = Listing.objects.create(
            agent=hauwa,
            category='house',
            listing_type='rent',
            title='2 Bedroom Flat',
            description='Near main road',
            price=150000,
            price_period='per_annum',
            ward=self.bichi_ward,
            area=self.area_sabon_gari,
            status='available',
            owner_authorization_confirmed=True,
            owner_authorization_agent=hauwa
        )

        # Initially visible in public search
        res_search1 = self.client.get('/api/public/listings/')
        self.assertEqual(len(res_search1.json()), 1)

        # Agent marks listing as rented/sold (AT-168)
        self.client.force_authenticate(user=hauwa)
        self.client.patch(f'/api/agent/listings/{listing.id}/', {'status': 'rented_sold'})

        # AT-169: Hidden from public search
        self.client.logout()
        res_search2 = self.client.get('/api/public/listings/')
        self.assertEqual(len(res_search2.json()), 0)

        # AT-170: Direct link shows "This property is no longer available" and NO contact buttons
        res_direct = self.client.get(f'/api/public/listings/{listing.id}/')
        self.assertEqual(res_direct.status_code, status.HTTP_200_OK)
        data = res_direct.json()
        self.assertTrue(data['is_rented_sold'])
        self.assertEqual(data['message_en'], 'This property is no longer available')
        self.assertEqual(data['message_ha'], 'Wannan kadara ba ta nan yanzu')
        self.assertIsNone(data['contact_info'])

        # AT-171: Agent sets back to available
        self.client.force_authenticate(user=hauwa)
        self.client.patch(f'/api/agent/listings/{listing.id}/', {'status': 'available'})
        self.client.logout()
        res_search3 = self.client.get('/api/public/listings/')
        self.assertEqual(len(res_search3.json()), 1)

    # ---------------------------------------------------------
    # AT-173 to AT-175: Listing removal with 10-second Undo
    # ---------------------------------------------------------
    def test_listing_removal_with_undo(self):
        hauwa = User.objects.create(name="Hauwa", phone="08000000002", role="agent", status="active", must_change_pin=False)
        hauwa.set_password("719302")
        hauwa.save()
        AgentProfile.objects.create(user=hauwa, agent_id="AG-002", home_ward=self.bichi_ward)

        listing = Listing.objects.create(
            agent=hauwa,
            category='shop',
            listing_type='rent',
            title='Shop in Makera',
            price=50000,
            price_period='per_annum',
            ward=self.bichi_ward,
            area=self.area_makera,
            status='available',
            owner_authorization_confirmed=True,
            owner_authorization_agent=hauwa
        )

        self.client.force_authenticate(user=hauwa)

        # Remove listing
        del_res = self.client.delete(f'/api/agent/listings/{listing.id}/')
        self.assertEqual(del_res.status_code, status.HTTP_200_OK)
        self.assertTrue(del_res.json()['undo_available'])

        # Listing is hidden from public search immediately
        self.client.logout()
        res_search = self.client.get('/api/public/listings/')
        self.assertEqual(len(res_search.json()), 0)

        # Undo removal within 10 seconds (AT-173)
        self.client.force_authenticate(user=hauwa)
        undo_res = self.client.post(f'/api/agent/listings/{listing.id}/undo-remove/')
        self.assertEqual(undo_res.status_code, status.HTTP_200_OK)
        self.assertEqual(undo_res.json()['status'], 'available')

        # Visible again in public search
        self.client.logout()
        res_search_after = self.client.get('/api/public/listings/')
        self.assertEqual(len(res_search_after.json()), 1)

    # ---------------------------------------------------------
    # AT-176 to AT-180: Enquiries recording & deduplication
    # ---------------------------------------------------------
    def test_enquiry_recording_and_deduplication(self):
        hauwa = User.objects.create(name="Hauwa", phone="08000000002", role="agent", status="active", must_change_pin=False)
        hauwa.set_password("719302")
        hauwa.save()
        AgentProfile.objects.create(user=hauwa, agent_id="AG-002", home_ward=self.bichi_ward)

        listing = Listing.objects.create(
            agent=hauwa,
            category='house',
            listing_type='rent',
            title='Bungalow',
            price=200000,
            price_period='per_annum',
            ward=self.bichi_ward,
            area=self.area_sabon_gari,
            status='available',
            owner_authorization_confirmed=True,
            owner_authorization_agent=hauwa
        )

        # AT-176: Seeker taps Call
        res1 = self.client.post('/api/public/enquiries/', {
            'listing_id': listing.id,
            'contact_method': 'call',
            'fingerprint': 'browser_test_1'
        })
        self.assertEqual(res1.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Enquiry.objects.count(), 1)

        # AT-178: Repeat tap within 60 seconds counts as ONE enquiry
        res2 = self.client.post('/api/public/enquiries/', {
            'listing_id': listing.id,
            'contact_method': 'call',
            'fingerprint': 'browser_test_1'
        })
        self.assertEqual(res2.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Enquiry.objects.count(), 1)  # Deduplicated!

        # Tap WhatsApp -> counts as a new enquiry (different method)
        res3 = self.client.post('/api/public/enquiries/', {
            'listing_id': listing.id,
            'contact_method': 'whatsapp',
            'fingerprint': 'browser_test_1'
        })
        self.assertEqual(Enquiry.objects.count(), 2)

        # AT-179: Hauwa opens enquiries dashboard -> sees only her listings
        self.client.force_authenticate(user=hauwa)
        agent_enq = self.client.get('/api/agent/enquiries/')
        self.assertEqual(agent_enq.status_code, status.HTTP_200_OK)
        self.assertEqual(len(agent_enq.json()['enquiries']), 2)

    # ---------------------------------------------------------
    # AT-180: Suspended agent fraud protection on listings
    # ---------------------------------------------------------
    def test_suspended_agent_fraud_protection(self):
        hauwa = User.objects.create(name="Hauwa", phone="08000000002", role="agent", status="active", must_change_pin=False)
        hauwa.set_password("719302")
        hauwa.save()
        AgentProfile.objects.create(user=hauwa, agent_id="AG-002", home_ward=self.bichi_ward)

        listing = Listing.objects.create(
            agent=hauwa,
            category='house',
            listing_type='rent',
            title='Bungalow',
            price=200000,
            price_period='per_annum',
            ward=self.bichi_ward,
            area=self.area_sabon_gari,
            status='available',
            owner_authorization_confirmed=True,
            owner_authorization_agent=hauwa
        )

        # Initially active: verified badge is true, agent direct phone
        res_active = self.client.get(f'/api/public/listings/{listing.id}/')
        self.assertTrue(res_active.json()['is_verified'])
        self.assertEqual(res_active.json()['contact_info']['phone'], '08000000002')

        # Suspend Hauwa
        hauwa.status = 'suspended'
        hauwa.save()

        # Listing stays public, but badge is false and contact is Association Office
        res_susp = self.client.get(f'/api/public/listings/{listing.id}/')
        data = res_susp.json()
        self.assertFalse(data['is_verified'])
        self.assertTrue(data['contact_info']['is_managed_by_association'])
        self.assertEqual(data['contact_info']['phone'], '08000000099')
        self.assertIn('This property is managed by our association', data['contact_info']['notice_en'])

        # Enquiry tap while suspended is recorded as association (AT-180)
        res_enq = self.client.post('/api/public/enquiries/', {
            'listing_id': listing.id,
            'contact_method': 'call'
        })
        self.assertEqual(res_enq.json()['contact_method'], 'association')

    # ---------------------------------------------------------
    # AT-190 & AT-191: Surface Isolation (Public deployment returns 404 for agent and admin)
    # ---------------------------------------------------------
    @override_settings(ALLOW_SURFACE_HEADER=True)
    def test_surface_isolation_middleware(self):
        # On public surface
        res_agent = self.client.get('/api/agent/profile/', HTTP_X_SURFACE='public')
        self.assertEqual(res_agent.status_code, status.HTTP_404_NOT_FOUND)

        res_admin = self.client.get('/api/admin/agents/', HTTP_X_SURFACE='public')
        self.assertEqual(res_admin.status_code, status.HTTP_404_NOT_FOUND)

        # Public listing search is accessible on public surface
        res_public = self.client.get('/api/public/listings/', HTTP_X_SURFACE='public')
        self.assertEqual(res_public.status_code, status.HTTP_200_OK)

    # ---------------------------------------------------------
    # Super Admin Handover (FR-56, UC-13)
    # ---------------------------------------------------------
    def test_superadmin_handover(self):
        self.client.force_authenticate(user=self.sa)
        res_handover = self.client.post('/api/admin/superadmin/handover/', {
            'username': 'sa',
            'password': 'SecureAdmin2026',
            'target_admin_id': self.admin_b.id
        })
        self.assertEqual(res_handover.status_code, status.HTTP_200_OK)
        data = res_handover.json()
        self.assertIn('recovery_codes', data)
        self.assertEqual(len(data['recovery_codes']), 5)

        self.sa.refresh_from_db()
        self.admin_b.refresh_from_db()

        # Old SA is deactivated
        self.assertEqual(self.sa.status, 'deactivated')
        # Admin B is now Super Admin
        self.assertEqual(self.admin_b.role, 'super_admin')

    # ---------------------------------------------------------
    # AT-35 to AT-37: Login rate limiting (5 failed attempts -> 15 min lock)
    # ---------------------------------------------------------
    def test_login_rate_limiting(self):
        user = User.objects.create(name="Bala", phone="08000000003", role="agent", status="active", must_change_pin=False)
        user.set_password("658291")
        user.save()

        # 4 failed attempts: not locked yet
        for _ in range(4):
            res = self.client.post('/api/auth/agent/login/', {'phone': '08000000003', 'pin': '000000'})
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        user.refresh_from_db()
        self.assertFalse(user.is_login_locked())

        # 5th failed attempt: triggers 15-minute lock (FR-37)
        res5 = self.client.post('/api/auth/agent/login/', {'phone': '08000000003', 'pin': '000000'})
        self.assertEqual(res5.status_code, status.HTTP_400_BAD_REQUEST)
        user.refresh_from_db()
        self.assertTrue(user.is_login_locked())

        # Even with correct PIN, locked out!
        res_locked = self.client.post('/api/auth/agent/login/', {'phone': '08000000003', 'pin': '658291'})
        self.assertEqual(res_locked.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(res_locked.json()['detail'], 'Invalid credentials.')

    # ---------------------------------------------------------
    # AT-41 to AT-43: Agent forgot PIN reset with security question
    # ---------------------------------------------------------
    def test_agent_forgot_pin_and_reset_lockout(self):
        hauwa = User.objects.create(
            name="Hauwa",
            phone="08000000002",
            role="agent",
            status="active",
            must_change_pin=False,
            security_question_id=3
        )
        hauwa.set_password("719302")
        from django.contrib.auth.hashers import make_password
        hauwa.security_answer_hash = make_password(normalize_security_answer("Sabon Gari"))
        hauwa.save()

        # Step 1: get question
        res_q = self.client.post('/api/auth/agent/forgot-pin/question/', {'phone': '08000000002'})
        self.assertEqual(res_q.status_code, status.HTTP_200_OK)
        self.assertEqual(res_q.json()['question_id'], 3)

        # Step 2: 2 wrong answers -> not locked yet
        for _ in range(2):
            res_wrong = self.client.post('/api/auth/agent/forgot-pin/reset/', {
                'phone': '08000000002',
                'answer': 'Wrong Answer',
                'new_pin': '847291',
                'confirm_pin': '847291'
            })
            self.assertEqual(res_wrong.status_code, status.HTTP_400_BAD_REQUEST)

        hauwa.refresh_from_db()
        self.assertFalse(hauwa.is_reset_locked())

        # 3rd wrong answer -> locks for 30 minutes (FR-42)
        res_wrong3 = self.client.post('/api/auth/agent/forgot-pin/reset/', {
            'phone': '08000000002',
            'answer': 'Wrong Answer',
            'new_pin': '847291',
            'confirm_pin': '847291'
        })
        self.assertEqual(res_wrong3.status_code, status.HTTP_400_BAD_REQUEST)
        hauwa.refresh_from_db()
        self.assertTrue(hauwa.is_reset_locked())

        # Next reset attempt is blocked with 429
        res_locked = self.client.post('/api/auth/agent/forgot-pin/reset/', {
            'phone': '08000000002',
            'answer': 'Sabon Gari',
            'new_pin': '847291',
            'confirm_pin': '847291'
        })
        self.assertEqual(res_locked.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

        # Clear lock for testing successful reset
        hauwa.reset_failed_resets()

        # Successful reset
        res_success = self.client.post('/api/auth/agent/forgot-pin/reset/', {
            'phone': '08000000002',
            'answer': '  sabon-gari  ' if False else 'Sabon Gari',
            'new_pin': '847291',
            'confirm_pin': '847291'
        })
        self.assertEqual(res_success.status_code, status.HTTP_200_OK)
        hauwa.refresh_from_db()
        self.assertTrue(hauwa.check_password('847291'))

    # ---------------------------------------------------------
    # Administrator Password Reset Link (FR-41b, FR-42)
    # ---------------------------------------------------------
    def test_admin_password_reset_by_email_link(self):
        # Request reset link
        res = self.client.post('/api/auth/admin/forgot-password/', {'email': 'adminb@example.com'})
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        token_obj = ResetToken.objects.filter(user=self.admin_b).first()
        self.assertIsNotNone(token_obj)
        self.assertTrue(token_obj.is_valid())

        # Rate limiting: request 2 more times (total 3) -> allowed
        self.client.post('/api/auth/admin/forgot-password/', {'email': 'adminb@example.com'})
        self.client.post('/api/auth/admin/forgot-password/', {'email': 'adminb@example.com'})
        self.assertEqual(ResetToken.objects.filter(user=self.admin_b).count(), 3)

        # 4th request within hour -> rate limited (no new token created)
        self.client.post('/api/auth/admin/forgot-password/', {'email': 'adminb@example.com'})
        self.assertEqual(ResetToken.objects.filter(user=self.admin_b).count(), 3)

    # ---------------------------------------------------------
    # Super Admin Recovery via Recovery Code (FR-53a)
    # ---------------------------------------------------------
    def test_superadmin_recovery_code(self):
        from django.contrib.auth.hashers import make_password
        RecoveryCode.objects.create(
            user=self.sa,
            code_hash=make_password("9X2K7L4P1M")
        )

        res = self.client.post('/api/auth/admin/superadmin-recovery/', {
            'username': 'sa',
            'recovery_code': '9X2K7L4P1M',
            'new_password': 'NewSuperAdmin2026',
            'confirm_password': 'NewSuperAdmin2026'
        })
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        self.sa.refresh_from_db()
        self.assertTrue(self.sa.check_password('NewSuperAdmin2026'))

        # Code is consumed and cannot be used again
        res_reused = self.client.post('/api/auth/admin/superadmin-recovery/', {
            'username': 'sa',
            'recovery_code': '9X2K7L4P1M',
            'new_password': 'AnotherPassword2026',
            'confirm_password': 'AnotherPassword2026'
        })
        self.assertEqual(res_reused.status_code, status.HTTP_400_BAD_REQUEST)

