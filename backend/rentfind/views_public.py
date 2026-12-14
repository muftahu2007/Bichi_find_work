import hashlib
from datetime import timedelta
from django.utils import timezone
from django.db.models import Q
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import AllowAny

from django.core.cache import cache
from .cache_utils import listings_version
from .utils import as_int, as_str
from .models import Listing, Ward, Area, AgentProfile, Enquiry, OrganizationSetting
from .serializers import (
    PublicListingListSerializer,
    PublicListingDetailSerializer,
    WardSerializer,
    AreaSerializer,
    SecurityQuestionSerializer
)
from .security import SECURITY_QUESTIONS


class PublicListingListView(APIView):
    """
    Public search and browse listings (FR-02, FR-17, FR-18, FR-19, FR-20, FR-45).
    Excludes drafts and rented/sold listings.
    Includes listings of active and suspended agents.
    """
    permission_classes = [AllowAny]

    def get(self, request):
        # Micro-cache: Serve matching searches from RAM for 30s under peak load (NFR-01)
        ver = listings_version()
        cache_key = f"public_listings_v{ver}_{request.GET.urlencode()}"
        cached = cache.get(cache_key)
        if cached is not None:
            data, headers = cached
            resp = Response(data, status=status.HTTP_200_OK)
            for k, v in headers.items():
                resp[k] = v
            resp['X-Cache'] = 'HIT'
            return resp

        qs = Listing.objects.filter(
            status__in=['available', 'under_offer']
        ).select_related(
            'ward', 'area', 'agent', 'agent__agent_profile'
        ).prefetch_related('photos')

        category = as_str(request.query_params.get('category'))
        if category:
            qs = qs.filter(category=category)

        listing_type = as_str(request.query_params.get('listing_type'))
        if listing_type:
            qs = qs.filter(listing_type=listing_type)

        raw_ward = request.query_params.get('ward')
        if raw_ward:
            ward_id = as_int(raw_ward)
            if ward_id is None:
                return Response({'detail': 'Invalid ward parameter.'}, status=status.HTTP_400_BAD_REQUEST)
            qs = qs.filter(ward_id=ward_id)

        raw_area = request.query_params.get('area')
        if raw_area:
            area_id = as_int(raw_area)
            if area_id is None:
                return Response({'detail': 'Invalid area parameter.'}, status=status.HTTP_400_BAD_REQUEST)
            qs = qs.filter(area_id=area_id)

        price_period = as_str(request.query_params.get('price_period'))
        if price_period:
            qs = qs.filter(price_period=price_period)

        # Price range applies within the chosen price period (FR-17)
        price_min_raw = request.query_params.get('price_min') or request.query_params.get('min_price')
        if price_min_raw:
            price_min = as_int(price_min_raw)
            if price_min is not None:
                qs = qs.filter(price__gte=price_min)

        price_max_raw = request.query_params.get('price_max') or request.query_params.get('max_price')
        if price_max_raw:
            price_max = as_int(price_max_raw)
            if price_max is not None:
                qs = qs.filter(price__lte=price_max)

        # Keyword search matches title, description, and area name (FR-18)
        keyword = as_str(request.query_params.get('keyword') or request.query_params.get('search'))
        if keyword:
            qs = qs.filter(
                Q(title__icontains=keyword) |
                Q(description__icontains=keyword) |
                Q(area__name__icontains=keyword)
            )

        # Sorting: newest, price_asc, price_desc (within price period) (FR-20)
        sort_by = as_str(request.query_params.get('sort', 'newest'), 'newest')
        if sort_by == 'price_asc':
            qs = qs.order_by('price')
        elif sort_by == 'price_desc':
            qs = qs.order_by('-price')
        else:
            qs = qs.order_by('-created_at')

        # Pagination: default 20 listings per page, max 50 (ADR-04 for NFR-01)
        page = max(as_int(request.query_params.get('page'), 1), 1)
        limit = min(max(as_int(request.query_params.get('limit'), 20), 1), 50)

        # M2 FIX: Removed ?all=true bypass — it allowed any public user to dump the
        # entire listing database in one request, defeating pagination and caching.
        offset = (page - 1) * limit
        total_count = qs.count()
        paginated_qs = qs[offset:offset + limit]

        serializer = PublicListingListSerializer(paginated_qs, many=True)
        response = Response(serializer.data, status=status.HTTP_200_OK)
        # Expose pagination metadata via headers (preserves list contract for frontend)
        headers = {
            'X-Total-Count': str(total_count),
            'X-Page': str(page),
            'X-Page-Size': str(len(serializer.data)),
            'X-Total-Pages': str((total_count + limit - 1) // limit if limit else 1),
        }
        for k, v in headers.items():
            response[k] = v
        # Cache results for 30 seconds
        cache.set(cache_key, (serializer.data, headers), timeout=30)
        return response


class PublicListingDetailView(APIView):
    """
    Public direct view of a listing (FR-12, FR-21, FR-45, AT-170).
    If rented_sold: returns 200 with notice and NO contact buttons.
    If draft or removing: returns 404.
    """
    permission_classes = [AllowAny]

    def get(self, request, pk):
        ver = listings_version()
        cache_key = f"public_listing_detail_v{ver}_{pk}"
        cached = cache.get(cache_key)
        if cached is not None:
            resp = Response(cached, status=status.HTTP_200_OK)
            resp['X-Cache'] = 'HIT'
            return resp

        listing = Listing.objects.filter(pk=pk).select_related(
            'ward', 'area', 'agent', 'agent__agent_profile'
        ).prefetch_related('photos').first()
        if not listing:
            return Response({'detail': 'Listing not found.'}, status=status.HTTP_404_NOT_FOUND)

        if listing.status == 'rented_sold':
            # Rented / Sold direct link behavior (FR-12, AT-170)
            data = {
                'id': listing.id,
                'is_rented_sold': True,
                'title': listing.title,
                'message_en': "This property is no longer available",
                'message_ha': "Wannan kadara ba ta nan yanzu",
                'contact_info': None
            }
            cache.set(cache_key, data, timeout=60)
            return Response(data, status=status.HTTP_200_OK)

        if listing.status not in ['available', 'under_offer']:
            return Response({'detail': 'Listing not found.'}, status=status.HTTP_404_NOT_FOUND)

        serializer = PublicListingDetailSerializer(listing)
        cache.set(cache_key, serializer.data, timeout=60)
        return Response(serializer.data, status=status.HTTP_200_OK)


class PublicSavedListingsCheckView(APIView):
    """
    Takes a list of listing IDs stored in seeker's browser localStorage (FR-58, AT-182)
    and returns their current availability status.
    """
    permission_classes = [AllowAny]

    def post(self, request):
        ids = request.data.get('listing_ids', [])
        if not isinstance(ids, list):
            return Response({'detail': 'listing_ids must be a list.'}, status=status.HTTP_400_BAD_REQUEST)

        # Cap at 100 IDs and ignore non-integer items safely
        valid_ids = []
        for raw_id in ids[:100]:
            parsed = as_int(raw_id)
            if parsed is not None:
                valid_ids.append(parsed)

        listings = (
            Listing.objects.filter(id__in=valid_ids)
            .select_related(
                'ward', 'area', 'agent', 'agent__agent_profile',
                'house_details', 'shop_details', 'land_details',
            )
            .prefetch_related('photos')
        )
        listing_map = {l.id: l for l in listings}

        result = []
        for lid in valid_ids:
            l = listing_map.get(lid)
            if not l or l.status not in ['available', 'under_offer']:
                result.append({
                    'id': lid,
                    'is_available': False,
                    'message_en': "No longer available",
                    'message_ha': "Ba ta nan yanzu"
                })
            else:
                first_photo = next(iter(l.photos.all()), None)
                result.append({
                    'id': l.id,
                    'is_available': True,
                    'title': l.title,
                    'category': l.category,
                    'price': l.price,
                    'price_period': l.price_period,
                    'ward_name': l.ward.name,
                    'area_name': l.area.name,
                    'thumbnail': first_photo.file.url if first_photo and first_photo.file else None
                })

        return Response(result, status=status.HTTP_200_OK)


class PublicEnquiryCreateView(APIView):
    """
    Record an enquiry when seeker taps Call or WhatsApp (FR-22, AT-176 to AT-178, AT-180).
    Deduplicates within 60 seconds from same browser fingerprint.
    No message box (FR-22, AT-181).
    """
    permission_classes = [AllowAny]

    def post(self, request):
        listing_id = as_int(request.data.get('listing_id'))
        if listing_id is None:
            return Response({'detail': 'Valid listing_id is required.'}, status=status.HTTP_400_BAD_REQUEST)

        method = as_str(request.data.get('contact_method'), 'call').lower() or 'call'

        if method not in ['call', 'whatsapp', 'association']:
            return Response({'detail': 'Invalid contact method.'}, status=status.HTTP_400_BAD_REQUEST)

        listing = Listing.objects.select_related('agent').filter(
            pk=listing_id,
            status__in=['available', 'under_offer']
        ).first()
        if not listing:
            return Response({'detail': 'Listing not found.'}, status=status.HTTP_404_NOT_FOUND)

        # Always hash fingerprint server-side; never trust raw client value.
        xff = request.META.get('HTTP_X_FORWARDED_FOR', '')
        ip = xff.split(',')[0].strip() if xff else request.META.get('REMOTE_ADDR', '')
        ua = request.META.get('HTTP_USER_AGENT', '')
        raw_fp = request.data.get('fingerprint')
        fp_source = str(raw_fp if isinstance(raw_fp, str) and raw_fp.strip() else f"{ip}:{ua}")[:256]
        client_fingerprint = hashlib.sha256(fp_source.encode('utf-8', errors='ignore')).hexdigest()

        # If agent is suspended, map to association (AT-180)
        final_method = 'association' if (listing.agent.status == 'suspended' or method == 'association') else method

        # Deduplication: same listing and method within 60 seconds counts as one enquiry (FR-22, AT-178)
        sixty_seconds_ago = timezone.now() - timedelta(seconds=60)
        recent_exists = Enquiry.objects.filter(
            listing=listing,
            contact_method=final_method,
            seeker_fingerprint=client_fingerprint,
            created_at__gte=sixty_seconds_ago
        ).exists()

        if not recent_exists:
            Enquiry.objects.create(
                listing=listing,
                agent=listing.agent,
                contact_method=final_method,
                seeker_fingerprint=client_fingerprint
            )

        return Response({
            'detail': 'Enquiry recorded.',
            'contact_method': final_method
        }, status=status.HTTP_201_CREATED)


class PublicAgentLookupView(APIView):
    """
    Public agent verification lookup by agent_id (FR-24, AT-166, AT-167).
    Shows name, agent ID, home ward.
    If suspended: no badge + 'This agent is currently suspended. Contact the admin.'
    """
    permission_classes = [AllowAny]

    def get(self, request, agent_id):
        ver = listings_version()
        cache_key = f"public_agent_lookup_v{ver}_{agent_id.strip().upper()}"
        cached = cache.get(cache_key)
        if cached is not None:
            resp = Response(cached, status=status.HTTP_200_OK)
            resp['X-Cache'] = 'HIT'
            return resp

        profile = AgentProfile.objects.filter(agent_id__iexact=agent_id.strip()).select_related('user', 'home_ward').first()
        if not profile:
            return Response({'detail': 'Agent not found.'}, status=status.HTTP_404_NOT_FOUND)

        is_active = (profile.user.status == 'active')
        data = {
            'agent_id': profile.agent_id,
            'name': profile.user.name,
            'home_ward': profile.home_ward.name if profile.home_ward else "",
            'is_verified': is_active,
            'is_suspended': not is_active,
            'notice_en': "" if is_active else "This agent is currently suspended. Contact the admin.",
            'notice_ha': "" if is_active else "Wannan wakili an dakatar da shi a halin yanzu. Tuntubi mai gudanarwa."
        }
        cache.set(cache_key, data, timeout=300)
        return Response(data, status=status.HTTP_200_OK)


class PublicLocationListView(APIView):
    """List active wards and active areas for public search filters (FR-18, FR-50)."""
    permission_classes = [AllowAny]

    def get(self, request):
        cached_locs = cache.get("public_locations_cache")
        if cached_locs is not None:
            resp = Response(cached_locs, status=status.HTTP_200_OK)
            resp['X-Cache'] = 'HIT'
            return resp

        wards = Ward.objects.filter(is_active=True).prefetch_related('areas')
        data = []
        for w in wards:
            areas = w.areas.filter(is_active=True)
            data.append({
                'id': w.id,
                'name': w.name,
                'areas': [{'id': a.id, 'name': a.name} for a in areas]
            })
        # Cache locations for 1 hour (FR-50 administrative boundaries rarely change)
        cache.set("public_locations_cache", data, timeout=3600)
        return Response(data, status=status.HTTP_200_OK)


class PublicSecurityQuestionsListView(APIView):
    """List fixed security questions in English and Hausa (FR-51)."""
    permission_classes = [AllowAny]

    def get(self, request):
        serializer = SecurityQuestionSerializer(SECURITY_QUESTIONS, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)
