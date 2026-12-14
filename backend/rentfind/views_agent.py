import json
from datetime import timedelta
from django.utils import timezone
from django.db import transaction
from django.db.models import Count
from PIL import Image, UnidentifiedImageError
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAuthenticated

from .base_views import BaseRentFindAPIView
from .permissions import IsAgent
from .constants import (
    UNDO_WINDOW_SECONDS,
    MIN_PHOTOS,
    MAX_PHOTOS,
    MAX_PHOTO_SIZE_BYTES,
    ALLOWED_IMAGE_FORMATS,
    MAX_TITLE_LENGTH,
)
from .utils import as_int, as_str, as_bool
from .models import (
    Listing, HouseDetails, ShopDetails, LandDetails,
    Photo, Ward, Area, Enquiry, AuditLog, log_audit
)
from .serializers import (
    PublicListingDetailSerializer,
    AgentProfileSerializer,
    EnquirySerializer
)


def _validate_photo_upload(photo_file) -> tuple[bool, str]:
    """Validate uploaded photo size, real image content, and allowed format."""
    if getattr(photo_file, 'size', 0) > MAX_PHOTO_SIZE_BYTES:
        return False, 'Each photo must be 8 MB or smaller.'
    try:
        photo_file.seek(0)
        with Image.open(photo_file) as img:
            fmt = (img.format or '').upper()
            img.verify()
        photo_file.seek(0)
    except (UnidentifiedImageError, OSError, ValueError):
        return False, 'Uploaded file must be a valid image (JPEG, PNG, or WEBP).'
    if fmt not in ALLOWED_IMAGE_FORMATS:
        return False, 'Only JPEG, PNG, and WEBP images are allowed.'
    return True, ''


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
        qs = (
            Listing.objects.filter(agent=request.user)
            .exclude(status='removing')
            .select_related(
                'ward', 'area', 'agent', 'agent__agent_profile',
                'house_details', 'shop_details', 'land_details',
            )
            .prefetch_related('photos')
            .order_by('-created_at')
        )
        serializer = PublicListingDetailSerializer(qs, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def post(self, request):
        user = request.user
        data = request.data

        # 1. Category validation
        category = as_str(data.get('category'))
        if category not in ['shop', 'house', 'land']:
            return Response({'detail': 'Category must be shop, house, or land.'}, status=status.HTTP_400_BAD_REQUEST)

        # 2. Listing type validation
        listing_type = as_str(data.get('listing_type'))
        if listing_type not in ['rent', 'sale']:
            return Response({'detail': 'Listing type must be rent or sale.'}, status=status.HTTP_400_BAD_REQUEST)

        # 3. Price & Price period validation (FR-52)
        price = as_int(data.get('price'))
        if price is None or price <= 0:
            return Response({'detail': 'Price must be a whole number greater than 0.'}, status=status.HTTP_400_BAD_REQUEST)

        price_period = as_str(data.get('price_period'))
        if listing_type == 'rent':
            if price_period not in ['per_annum', 'per_month']:
                return Response({'detail': 'Rent listings allow only per_annum or per_month price period.'}, status=status.HTTP_400_BAD_REQUEST)
        elif listing_type == 'sale':
            if price_period != 'outright_sale':
                return Response({'detail': 'Sale listings allow only outright_sale price period.'}, status=status.HTTP_400_BAD_REQUEST)

        # 4. Ward and Area validation (FR-50)
        ward_id = as_int(data.get('ward'))
        area_id = as_int(data.get('area'))
        ward = Ward.objects.filter(id=ward_id, is_active=True).first() if ward_id is not None else None
        area = Area.objects.filter(id=area_id, is_active=True).first() if area_id is not None else None

        if not ward or not area:
            return Response({'detail': 'Valid ward and area are required.'}, status=status.HTTP_400_BAD_REQUEST)

        if area.ward_id != ward.id:
            return Response({'detail': 'Selected area does not belong to the chosen ward.'}, status=status.HTTP_400_BAD_REQUEST)

        # 5. Owner authorization tick & draft flag (FR-13)
        owner_auth = as_bool(data.get('owner_authorization_confirmed'), False)
        is_draft = as_str(data.get('status')).lower() == 'draft'

        if not is_draft and not owner_auth:
            return Response({'detail': 'Owner authorization confirmation is required.'}, status=status.HTTP_400_BAD_REQUEST)

        # 6. Title & description validation
        title = as_str(data.get('title'))
        description = as_str(data.get('description'))
        if len(title) > MAX_TITLE_LENGTH:
            return Response({'detail': f'Title must be {MAX_TITLE_LENGTH} characters or fewer.'}, status=status.HTTP_400_BAD_REQUEST)
        if not is_draft:
            if not title:
                return Response({'detail': 'Title is required to publish a listing.'}, status=status.HTTP_400_BAD_REQUEST)
            if not description:
                return Response({'detail': 'Description is required to publish a listing.'}, status=status.HTTP_400_BAD_REQUEST)
        elif not title:
            title = f"{category.capitalize()} in {area.name}"

        # 7. Photo count & file validation (FR-14)
        uploaded_photos = request.FILES.getlist('photos')
        total_photos = len(uploaded_photos)

        if total_photos > MAX_PHOTOS:
            return Response({'detail': f'You can add up to {MAX_PHOTOS} photos.'}, status=status.HTTP_400_BAD_REQUEST)
        if not is_draft and total_photos < MIN_PHOTOS:
            return Response({'detail': f'Add at least {MIN_PHOTOS} photo.'}, status=status.HTTP_400_BAD_REQUEST)

        for photo_file in uploaded_photos:
            ok, err_msg = _validate_photo_upload(photo_file)
            if not ok:
                return Response({'detail': err_msg}, status=status.HTTP_400_BAD_REQUEST)

        bedrooms = as_int(data.get('bedrooms')) if data.get('bedrooms') not in (None, '') else None
        bathrooms = as_int(data.get('bathrooms')) if data.get('bathrooms') not in (None, '') else None
        if data.get('bedrooms') not in (None, '') and bedrooms is None:
            return Response({'detail': 'Bedrooms must be a whole number.'}, status=status.HTTP_400_BAD_REQUEST)
        if data.get('bathrooms') not in (None, '') and bathrooms is None:
            return Response({'detail': 'Bathrooms must be a whole number.'}, status=status.HTTP_400_BAD_REQUEST)

        # Create Listing atomically
        with transaction.atomic():
            listing = Listing.objects.create(
                agent=user,
                category=category,
                listing_type=listing_type,
                title=title,
                description=description,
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
                    house_type=as_str(data.get('house_type'))[:100] or 'Not specified',
                    bedrooms=bedrooms,
                    bathrooms=bathrooms,
                    furnished=as_bool(data.get('furnished'), False)
                )
            elif category == 'shop':
                ShopDetails.objects.create(
                    listing=listing,
                    size=as_str(data.get('size'))[:100] or 'Not specified',
                    frontage=as_str(data.get('frontage'))[:100],
                    location_type=as_str(data.get('location_type'))[:100]
                )
            elif category == 'land':
                LandDetails.objects.create(
                    listing=listing,
                    plot_description=as_str(data.get('plot_description'))[:255] or 'One plot',
                    access_description=as_str(data.get('access_description'))[:255]
                )

            # Save uploaded photos
            for idx, photo_file in enumerate(uploaded_photos):
                Photo.objects.create(listing=listing, file=photo_file, order=idx)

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

        new_category = as_str(data.get('category', listing.category))
        if new_category not in ['shop', 'house', 'land']:
            return Response({'detail': 'Category must be shop, house, or land.'}, status=status.HTTP_400_BAD_REQUEST)

        new_type = as_str(data.get('listing_type', listing.listing_type))
        if new_type not in ['rent', 'sale']:
            return Response({'detail': 'Listing type must be rent or sale.'}, status=status.HTTP_400_BAD_REQUEST)

        new_period = as_str(data.get('price_period', listing.price_period))
        if new_type == 'rent' and new_period not in ['per_annum', 'per_month']:
            return Response({'detail': 'Rent listings allow only per_annum or per_month price period.'}, status=status.HTTP_400_BAD_REQUEST)
        if new_type == 'sale' and new_period != 'outright_sale':
            return Response({'detail': 'Sale listings allow only outright_sale price period.'}, status=status.HTTP_400_BAD_REQUEST)

        if 'price' in data:
            price = as_int(data['price'])
            if price is None or price <= 0:
                return Response({'detail': 'Price must be a whole number greater than 0.'}, status=status.HTTP_400_BAD_REQUEST)
            listing.price = price

        ward_id = data.get('ward')
        area_id = data.get('area')
        if ward_id is not None or area_id is not None:
            parsed_ward_id = as_int(ward_id) if ward_id is not None else listing.ward_id
            parsed_area_id = as_int(area_id) if area_id is not None else listing.area_id
            ward = Ward.objects.filter(id=parsed_ward_id, is_active=True).first() if parsed_ward_id is not None else None
            area = Area.objects.filter(id=parsed_area_id, is_active=True).first() if parsed_area_id is not None else None
            if not ward or not area:
                return Response({'detail': 'Valid ward and area are required.'}, status=status.HTTP_400_BAD_REQUEST)
            if area.ward_id != ward.id:
                return Response({'detail': 'Selected area does not belong to the chosen ward.'}, status=status.HTTP_400_BAD_REQUEST)
            listing.ward = ward
            listing.area = area

        was_draft = listing.status == 'draft'
        was_owner_auth = listing.owner_authorization_confirmed

        if 'owner_authorization_confirmed' in data:
            listing.owner_authorization_confirmed = as_bool(data.get('owner_authorization_confirmed'), False)

        new_status = as_str(data.get('status', listing.status))
        if new_status not in ['available', 'under_offer', 'rented_sold', 'draft']:
            return Response({'detail': 'Invalid listing status.'}, status=status.HTTP_400_BAD_REQUEST)

        if 'title' in data:
            listing.title = as_str(data['title'])
        if 'description' in data:
            listing.description = as_str(data['description'])

        if len(listing.title) > MAX_TITLE_LENGTH:
            return Response({'detail': f'Title must be {MAX_TITLE_LENGTH} characters or fewer.'}, status=status.HTTP_400_BAD_REQUEST)
        if new_status != 'draft':
            if not listing.title.strip():
                return Response({'detail': 'Title is required for non-draft listings.'}, status=status.HTTP_400_BAD_REQUEST)
            if not listing.description.strip():
                return Response({'detail': 'Description is required for non-draft listings.'}, status=status.HTTP_400_BAD_REQUEST)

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
                    parsed_keep = json.loads(keep_photo_urls_raw)
                    keep_urls = parsed_keep if isinstance(parsed_keep, list) else []
                except Exception:
                    keep_urls = [keep_photo_urls_raw] if keep_photo_urls_raw.strip() else []
            elif isinstance(keep_photo_urls_raw, list):
                keep_urls = list(keep_photo_urls_raw)

        existing_photos = list(listing.photos.all())
        if keep_urls is not None:
            kept_photos = [
                p for p in existing_photos
                if p.file and any(isinstance(u, str) and (u == p.file.url or u.endswith(p.file.url)) for u in keep_urls)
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
        if is_publishing and total_photos < MIN_PHOTOS:
            return Response({'detail': f'Add at least {MIN_PHOTOS} photo.'}, status=status.HTTP_400_BAD_REQUEST)
        if total_photos > MAX_PHOTOS:
            return Response({'detail': f'You can add up to {MAX_PHOTOS} photos.'}, status=status.HTTP_400_BAD_REQUEST)

        for photo_file in uploaded_photos:
            ok, err_msg = _validate_photo_upload(photo_file)
            if not ok:
                return Response({'detail': err_msg}, status=status.HTTP_400_BAD_REQUEST)

        if new_category == 'house':
            if 'bedrooms' in data and data['bedrooms'] not in (None, '') and as_int(data['bedrooms']) is None:
                return Response({'detail': 'Bedrooms must be a whole number.'}, status=status.HTTP_400_BAD_REQUEST)
            if 'bathrooms' in data and data['bathrooms'] not in (None, '') and as_int(data['bathrooms']) is None:
                return Response({'detail': 'Bathrooms must be a whole number.'}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            listing.save()

            if new_category == 'house':
                ShopDetails.objects.filter(listing=listing).delete()
                LandDetails.objects.filter(listing=listing).delete()
                hd, _ = HouseDetails.objects.get_or_create(listing=listing)
                if 'house_type' in data:
                    hd.house_type = as_str(data.get('house_type'))[:100] or 'Not specified'
                if 'bedrooms' in data:
                    hd.bedrooms = as_int(data['bedrooms']) if data['bedrooms'] not in (None, '') else None
                if 'bathrooms' in data:
                    hd.bathrooms = as_int(data['bathrooms']) if data['bathrooms'] not in (None, '') else None
                if 'furnished' in data:
                    hd.furnished = as_bool(data.get('furnished'), False)
                hd.save()
            elif new_category == 'shop':
                HouseDetails.objects.filter(listing=listing).delete()
                LandDetails.objects.filter(listing=listing).delete()
                sd, _ = ShopDetails.objects.get_or_create(listing=listing)
                if 'size' in data:
                    sd.size = as_str(data.get('size'))[:100] or 'Not specified'
                if 'frontage' in data:
                    sd.frontage = as_str(data.get('frontage'))[:100]
                if 'location_type' in data:
                    sd.location_type = as_str(data.get('location_type'))[:100]
                sd.save()
            elif new_category == 'land':
                HouseDetails.objects.filter(listing=listing).delete()
                ShopDetails.objects.filter(listing=listing).delete()
                ld, _ = LandDetails.objects.get_or_create(
                    listing=listing,
                    defaults={'plot_description': as_str(data.get('plot_description'))[:255] or 'One plot'}
                )
                if 'plot_description' in data:
                    ld.plot_description = as_str(data.get('plot_description'))[:255] or 'One plot'
                if 'access_description' in data:
                    ld.access_description = as_str(data.get('access_description'))[:255]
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

        if listing.status == 'removing':
            return Response({
                'detail': 'Listing removed. You can Undo this action for 10 seconds.',
                'undo_available': True,
                'listing_id': listing.id
            }, status=status.HTTP_200_OK)

        listing.previous_status = listing.status
        listing.status = 'removing'
        listing.marked_for_deletion_at = timezone.now()
        listing.save()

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
        prev = listing.previous_status
        listing.status = prev if prev and prev != 'removing' else 'draft'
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
