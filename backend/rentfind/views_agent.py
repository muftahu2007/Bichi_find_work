import json
from datetime import timedelta
from django.utils import timezone
from django.db import transaction
from django.db.models import Count
from django.core.files.base import ContentFile
from django.core.cache import cache
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated

from .base_views import BaseRentFindAPIView
from .permissions import IsAgent
from .constants import UNDO_WINDOW_SECONDS
from .models import (
    Listing, HouseDetails, ShopDetails, LandDetails,
    Photo, Ward, Area, Enquiry, AuditLog, log_audit
)
from .serializers import (
    PublicListingDetailSerializer,
    AgentProfileSerializer,
    EnquirySerializer
)


class AgentProfileView(BaseRentFindAPIView):
    """View agent's own profile."""
    permission_classes = [IsAuthenticated, IsAgent]

    def get(self, request):
        if not hasattr(request.user, 'agent_profile'):
            return Response({'detail': 'Not an agent account.'}, status=status.HTTP_403_FORBIDDEN)
        serializer = AgentProfileSerializer(request.user.agent_profile)
        return Response(serializer.data, status=status.HTTP_200_OK)


class AgentListingListCreateView(BaseRentFindAPIView):
    """
    Agent lists own listings and creates new listings (FR-11 to FR-16, FR-50, FR-52).
    """
    permission_classes = [IsAuthenticated, IsAgent]

    def get(self, request):
        # Exclude listings marked as removing beyond the undo window
        cutoff = timezone.now() - timedelta(seconds=UNDO_WINDOW_SECONDS)
        Listing.objects.filter(status='removing', marked_for_deletion_at__lt=cutoff).delete()

        qs = Listing.objects.filter(agent=request.user).exclude(status='removing').order_by('-created_at')
        serializer = PublicListingDetailSerializer(qs, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def post(self, request):
        user = request.user
        data = request.data

        # 1. Category validation
        category = data.get('category')
        if category not in ['shop', 'house', 'land']:
            return Response({'detail': 'Category must be shop, house, or land.'}, status=status.HTTP_400_BAD_REQUEST)

        # 2. Listing type validation
        listing_type = data.get('listing_type')
        if listing_type not in ['rent', 'sale']:
            return Response({'detail': 'Listing type must be rent or sale.'}, status=status.HTTP_400_BAD_REQUEST)

        # 3. Price & Price period validation (FR-52)
        try:
            price = int(data.get('price'))
            if price <= 0:
                raise ValueError()
        except (TypeError, ValueError):
            return Response({'detail': 'Price must be a whole number greater than 0.'}, status=status.HTTP_400_BAD_REQUEST)

        price_period = data.get('price_period')
        if listing_type == 'rent':
            if price_period not in ['per_annum', 'per_month']:
                return Response({'detail': 'Rent listings allow only per_annum or per_month price period.'}, status=status.HTTP_400_BAD_REQUEST)
        elif listing_type == 'sale':
            if price_period != 'outright_sale':
                return Response({'detail': 'Sale listings allow only outright_sale price period.'}, status=status.HTTP_400_BAD_REQUEST)

        # 4. Ward and Area validation (FR-50)
        ward_id = data.get('ward')
        area_id = data.get('area')
        ward = Ward.objects.filter(id=ward_id, is_active=True).first()
        area = Area.objects.filter(id=area_id, is_active=True).first()

        if not ward or not area:
            return Response({'detail': 'Valid ward and area are required.'}, status=status.HTTP_400_BAD_REQUEST)

        if area.ward_id != ward.id:
            return Response({'detail': 'Selected area does not belong to the chosen ward.'}, status=status.HTTP_400_BAD_REQUEST)

        # 5. Owner authorization tick (FR-13)
        owner_auth = str(data.get('owner_authorization_confirmed', '')).lower() in ['true', '1']
        is_draft = str(data.get('status', '')).lower() == 'draft'

        if not is_draft and not owner_auth:
            return Response({'detail': 'Owner authorization confirmation is required.'}, status=status.HTTP_400_BAD_REQUEST)

        # 6. Photo count validation: 1 to 10 photos (FR-14)
        uploaded_photos = request.FILES.getlist('photos')
        photo_urls = data.get('photo_urls', [])
        if isinstance(photo_urls, str):
            photo_urls = [photo_urls] if photo_urls.strip() else []
        elif not isinstance(photo_urls, list):
            photo_urls = list(photo_urls)
        total_photos = len(uploaded_photos) + len(photo_urls)

        if not is_draft:
            if total_photos < 1:
                return Response({'detail': 'Add at least 1 photo.'}, status=status.HTTP_400_BAD_REQUEST)
            if total_photos > 10:
                return Response({'detail': 'You can add up to 10 photos.'}, status=status.HTTP_400_BAD_REQUEST)

        # Create Listing atomically
        with transaction.atomic():
            listing = Listing.objects.create(
                agent=user,
                category=category,
                listing_type=listing_type,
                title=data.get('title', f"{category.capitalize()} in {area.name}"),
                description=data.get('description', ''),
                price=price,
                price_period=price_period,
                ward=ward,
                area=area,
                status='draft' if is_draft else 'available',
                owner_authorization_confirmed=owner_auth,
                owner_authorization_agent=user
            )

            # Details per category (FR-11)
            if category == 'house':
                HouseDetails.objects.create(
                    listing=listing,
                    house_type=data.get('house_type', 'Not specified') or 'Not specified',
                    bedrooms=int(data.get('bedrooms')) if data.get('bedrooms') else None,
                    bathrooms=int(data.get('bathrooms')) if data.get('bathrooms') else None,
                    furnished=str(data.get('furnished', '')).lower() in ['true', '1']
                )
            elif category == 'shop':
                ShopDetails.objects.create(
                    listing=listing,
                    size=data.get('size', 'Not specified') or 'Not specified',
                    frontage=data.get('frontage', ''),
                    location_type=data.get('location_type', '')
                )
            elif category == 'land':
                LandDetails.objects.create(
                    listing=listing,
                    plot_description=data.get('plot_description', 'One plot'),
                    access_description=data.get('access_description', '')
                )

            # Save uploaded photos
            for idx, photo_file in enumerate(uploaded_photos):
                Photo.objects.create(listing=listing, file=photo_file, order=idx)

            # Or handle mock/stub files if provided as urls
            for idx, purl in enumerate(photo_urls):
                Photo.objects.create(listing=listing, file=ContentFile(b"stub image content", name=f"photo_{idx}.jpg"), order=len(uploaded_photos) + idx)

        serializer = PublicListingDetailSerializer(listing)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class AgentListingDetailUpdateDeleteView(BaseRentFindAPIView):
    """Agent view, edit, update status, and remove own listing."""
    permission_classes = [IsAuthenticated, IsAgent]

    def get(self, request, pk):
        listing = Listing.objects.filter(pk=pk, agent=request.user).first()
        if not listing:
            return Response({'detail': 'Listing not found.'}, status=status.HTTP_404_NOT_FOUND)
        serializer = PublicListingDetailSerializer(listing)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def patch(self, request, pk):
        listing = Listing.objects.filter(pk=pk, agent=request.user).first()
        if not listing:
            return Response({'detail': 'Listing not found.'}, status=status.HTTP_404_NOT_FOUND)

        data = request.data

        new_category = data.get('category', listing.category)
        if new_category not in ['shop', 'house', 'land']:
            return Response({'detail': 'Category must be shop, house, or land.'}, status=status.HTTP_400_BAD_REQUEST)

        new_type = data.get('listing_type', listing.listing_type)
        if new_type not in ['rent', 'sale']:
            return Response({'detail': 'Listing type must be rent or sale.'}, status=status.HTTP_400_BAD_REQUEST)

        new_period = data.get('price_period', listing.price_period)
        if new_type == 'rent' and new_period not in ['per_annum', 'per_month']:
            return Response({'detail': 'Rent listings allow only per_annum or per_month price period.'}, status=status.HTTP_400_BAD_REQUEST)
        if new_type == 'sale' and new_period != 'outright_sale':
            return Response({'detail': 'Sale listings allow only outright_sale price period.'}, status=status.HTTP_400_BAD_REQUEST)

        if 'price' in data:
            try:
                price = int(data['price'])
                if price <= 0:
                    raise ValueError()
                listing.price = price
            except (TypeError, ValueError):
                return Response({'detail': 'Price must be a whole number greater than 0.'}, status=status.HTTP_400_BAD_REQUEST)

        ward_id = data.get('ward')
        area_id = data.get('area')
        if ward_id is not None or area_id is not None:
            ward = Ward.objects.filter(id=ward_id or listing.ward_id, is_active=True).first()
            area = Area.objects.filter(id=area_id or listing.area_id, is_active=True).first()
            if not ward or not area:
                return Response({'detail': 'Valid ward and area are required.'}, status=status.HTTP_400_BAD_REQUEST)
            if area.ward_id != ward.id:
                return Response({'detail': 'Selected area does not belong to the chosen ward.'}, status=status.HTTP_400_BAD_REQUEST)
            listing.ward = ward
            listing.area = area

        was_draft = listing.status == 'draft'
        was_owner_auth = listing.owner_authorization_confirmed

        if 'owner_authorization_confirmed' in data:
            listing.owner_authorization_confirmed = str(data.get('owner_authorization_confirmed', '')).lower() in ['true', '1']

        new_status = data.get('status', listing.status)
        if new_status not in ['available', 'under_offer', 'rented_sold', 'draft']:
            return Response({'detail': 'Invalid listing status.'}, status=status.HTTP_400_BAD_REQUEST)

        if 'title' in data:
            listing.title = data['title']
        if 'description' in data:
            listing.description = data['description']

        listing.category = new_category
        listing.listing_type = new_type
        listing.price_period = new_period
        listing.status = new_status

        uploaded_photos = request.FILES.getlist('photos')
        keep_photo_urls_raw = data.get('keep_photo_urls')
        keep_urls = None
        if keep_photo_urls_raw is not None:
            if isinstance(keep_photo_urls_raw, str):
                try:
                    keep_urls = json.loads(keep_photo_urls_raw)
                except Exception:
                    keep_urls = [keep_photo_urls_raw] if keep_photo_urls_raw.strip() else []
            elif isinstance(keep_photo_urls_raw, list):
                keep_urls = list(keep_photo_urls_raw)

        existing_photos = list(listing.photos.all())
        if keep_urls is not None:
            kept_photos = [
                p for p in existing_photos
                if p.file and any(u == p.file.url or u.endswith(p.file.url) for u in keep_urls)
            ]
        else:
            kept_photos = existing_photos

        is_publishing = listing.status in ['available', 'under_offer'] and (
            was_draft or keep_urls is not None or bool(uploaded_photos) or 'owner_authorization_confirmed' in data
        )
        if is_publishing and not listing.owner_authorization_confirmed:
            return Response({'detail': 'Owner authorization confirmation is required.'}, status=status.HTTP_400_BAD_REQUEST)

        if not was_owner_auth and listing.owner_authorization_confirmed:
            listing.owner_authorization_agent = request.user
            listing.owner_authorization_recorded_at = timezone.now()

        total_photos = len(kept_photos) + len(uploaded_photos)
        if is_publishing and total_photos < 1:
            return Response({'detail': 'Add at least 1 photo.'}, status=status.HTTP_400_BAD_REQUEST)
        if total_photos > 10:
            return Response({'detail': 'You can add up to 10 photos.'}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            listing.save()

            if new_category == 'house':
                ShopDetails.objects.filter(listing=listing).delete()
                LandDetails.objects.filter(listing=listing).delete()
                hd, _ = HouseDetails.objects.get_or_create(listing=listing)
                if 'house_type' in data:
                    hd.house_type = data.get('house_type') or 'Not specified'
                if 'bedrooms' in data:
                    hd.bedrooms = int(data['bedrooms']) if data['bedrooms'] else None
                if 'bathrooms' in data:
                    hd.bathrooms = int(data['bathrooms']) if data['bathrooms'] else None
                if 'furnished' in data:
                    hd.furnished = str(data.get('furnished', '')).lower() in ['true', '1']
                hd.save()
            elif new_category == 'shop':
                HouseDetails.objects.filter(listing=listing).delete()
                LandDetails.objects.filter(listing=listing).delete()
                sd, _ = ShopDetails.objects.get_or_create(listing=listing)
                if 'size' in data:
                    sd.size = data.get('size') or 'Not specified'
                if 'frontage' in data:
                    sd.frontage = data.get('frontage', '')
                if 'location_type' in data:
                    sd.location_type = data.get('location_type', '')
                sd.save()
            elif new_category == 'land':
                HouseDetails.objects.filter(listing=listing).delete()
                ShopDetails.objects.filter(listing=listing).delete()
                ld, _ = LandDetails.objects.get_or_create(listing=listing, defaults={'plot_description': data.get('plot_description', 'One plot')})
                if 'plot_description' in data:
                    ld.plot_description = data.get('plot_description') or 'One plot'
                if 'access_description' in data:
                    ld.access_description = data.get('access_description', '')
                ld.save()

            if keep_urls is not None:
                kept_ids = {p.id for p in kept_photos}
                listing.photos.exclude(id__in=kept_ids).delete()
                for idx, p in enumerate(kept_photos):
                    if p.order != idx:
                        p.order = idx
                        p.save(update_fields=['order'])

            base_order = len(kept_photos)
            for idx, photo_file in enumerate(uploaded_photos):
                Photo.objects.create(listing=listing, file=photo_file, order=base_order + idx)

        cache.delete(f'rentfind:public_listing_detail_{pk}')
        if hasattr(cache, 'delete_pattern'):
            cache.delete_pattern('rentfind:public_listings_*')
        serializer = PublicListingDetailSerializer(listing)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def delete(self, request, pk):
        """
        Remove listing with 10-second Undo (FR-15, AT-173, AT-174).
        Sets status to 'removing', marked_for_deletion_at=now().
        Hidden immediately from search and public view.
        """
        listing = Listing.objects.filter(pk=pk, agent=request.user).first()
        if not listing:
            return Response({'detail': 'Listing not found.'}, status=status.HTTP_404_NOT_FOUND)

        listing.previous_status = listing.status
        listing.status = 'removing'
        listing.marked_for_deletion_at = timezone.now()
        listing.save()
        # M4 FIX: Invalidate public caches so removed listing disappears immediately
        cache.delete(f'rentfind:public_listing_detail_{pk}')
        if hasattr(cache, 'delete_pattern'):
            cache.delete_pattern('rentfind:public_listings_*')

        return Response({
            'detail': 'Listing removed. You can Undo this action for 10 seconds.',
            'undo_available': True,
            'listing_id': listing.id
        }, status=status.HTTP_200_OK)


class AgentListingUndoRemoveView(BaseRentFindAPIView):
    """
    Undo listing removal within 10-second window (FR-15, AT-173).
    """
    permission_classes = [IsAuthenticated, IsAgent]

    def post(self, request, pk):
        cutoff = timezone.now() - timedelta(seconds=UNDO_WINDOW_SECONDS)
        listing = Listing.objects.filter(pk=pk, agent=request.user, status='removing').first()

        if not listing:
            return Response({'detail': 'Listing cannot be restored.'}, status=status.HTTP_404_NOT_FOUND)

        if listing.marked_for_deletion_at and listing.marked_for_deletion_at < cutoff:
            # Expired: permanently delete and log final removal
            listing.delete()
            log_audit(getattr(request.user.agent_profile, 'agent_id', request.user.name), "listing removed (final)", str(pk))
            return Response({'detail': 'Undo window expired. Listing deleted.'}, status=status.HTTP_400_BAD_REQUEST)

        # Restore
        listing.status = listing.previous_status or 'available'
        listing.previous_status = None
        listing.marked_for_deletion_at = None
        listing.save()

        return Response({
            'detail': 'Listing restored successfully.',
            'status': listing.status
        }, status=status.HTTP_200_OK)


class AgentEnquiryListView(BaseRentFindAPIView):
    """
    Agent enquiries list: enquiries for agent's own listings only, newest first,
    with a count per listing; one made through the association number is labelled 'via association' (FR-22, AT-179, AT-180).
    """
    permission_classes = [IsAuthenticated, IsAgent]

    def get(self, request):
        # Total counts per listing
        listing_counts = Enquiry.objects.filter(agent=request.user).values('listing_id', 'listing__title').annotate(total=Count('id')).order_by('-total')

        # Recent enquiries list
        enquiries = Enquiry.objects.filter(agent=request.user).select_related('listing').order_by('-created_at')
        serializer = EnquirySerializer(enquiries, many=True)

        return Response({
            'counts_per_listing': list(listing_counts),
            'enquiries': serializer.data
        }, status=status.HTTP_200_OK)
