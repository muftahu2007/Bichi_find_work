from rest_framework import serializers
from .models import (
    User, Ward, Area, AgentProfile, Listing,
    HouseDetails, ShopDetails, LandDetails, Photo,
    Enquiry, OrganizationSetting, AuditLog
)
from .security import SECURITY_QUESTIONS


class SecurityQuestionSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    en = serializers.CharField()
    ha = serializers.CharField()


class WardSerializer(serializers.ModelSerializer):
    class Meta:
        model = Ward
        fields = ['id', 'name', 'is_active', 'sort_order']


class AreaSerializer(serializers.ModelSerializer):
    ward_name = serializers.CharField(source='ward.name', read_only=True)

    class Meta:
        model = Area
        fields = ['id', 'ward', 'ward_name', 'name', 'is_active', 'sort_order']


class PhotoSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = Photo
        fields = ['id', 'file', 'order', 'url']

    def get_url(self, obj):
        if obj.file:
            return obj.file.url
        return None


class HouseDetailsSerializer(serializers.ModelSerializer):
    class Meta:
        model = HouseDetails
        fields = ['house_type', 'bedrooms', 'bathrooms', 'furnished']


class ShopDetailsSerializer(serializers.ModelSerializer):
    class Meta:
        model = ShopDetails
        fields = ['size', 'frontage', 'location_type']


class LandDetailsSerializer(serializers.ModelSerializer):
    class Meta:
        model = LandDetails
        fields = ['plot_description', 'access_description']


class PublicListingListSerializer(serializers.ModelSerializer):
    ward_name = serializers.CharField(source='ward.name', read_only=True)
    area_name = serializers.CharField(source='area.name', read_only=True)
    thumbnail = serializers.SerializerMethodField()
    agent_id = serializers.CharField(source='agent.agent_profile.agent_id', read_only=True)
    agent_name = serializers.CharField(source='agent.name', read_only=True)
    is_verified = serializers.SerializerMethodField()
    price_formatted = serializers.SerializerMethodField()

    class Meta:
        model = Listing
        fields = [
            'id', 'title', 'category', 'listing_type', 'price', 'price_period',
            'price_formatted', 'ward', 'ward_name', 'area', 'area_name',
            'status', 'agent_id', 'agent_name', 'is_verified', 'thumbnail',
            'created_at'
        ]

    def get_thumbnail(self, obj):
        first_photo = obj.photos.first()
        if first_photo and first_photo.file:
            return first_photo.file.url
        return None

    def get_is_verified(self, obj):
        # Badge is shown only while the agent is active (FR-10, FR-45)
        return obj.agent.status == 'active'

    def get_price_formatted(self, obj):
        period_map = {
            'per_annum': 'per annum',
            'per_month': 'per month',
            'outright_sale': 'outright sale',
        }
        return f"₦{obj.price:,} {period_map.get(obj.price_period, obj.price_period)}"


class PublicListingDetailSerializer(serializers.ModelSerializer):
    ward_name = serializers.CharField(source='ward.name', read_only=True)
    area_name = serializers.CharField(source='area.name', read_only=True)
    photos = PhotoSerializer(many=True, read_only=True)
    house_details = HouseDetailsSerializer(read_only=True)
    shop_details = ShopDetailsSerializer(read_only=True)
    land_details = LandDetailsSerializer(read_only=True)
    agent_id = serializers.CharField(source='agent.agent_profile.agent_id', read_only=True)
    agent_name = serializers.CharField(source='agent.name', read_only=True)
    is_verified = serializers.SerializerMethodField()
    contact_info = serializers.SerializerMethodField()
    price_formatted = serializers.SerializerMethodField()

    class Meta:
        model = Listing
        fields = [
            'id', 'title', 'description', 'category', 'listing_type',
            'price', 'price_period', 'price_formatted',
            'ward', 'ward_name', 'area', 'area_name', 'status',
            'agent_id', 'agent_name', 'is_verified', 'contact_info',
            'photos', 'house_details', 'shop_details', 'land_details',
            'created_at', 'updated_at'
        ]

    def get_is_verified(self, obj):
        return obj.agent.status == 'active'

    def get_price_formatted(self, obj):
        period_map = {
            'per_annum': 'per annum',
            'per_month': 'per month',
            'outright_sale': 'outright sale',
        }
        return f"₦{obj.price:,} {period_map.get(obj.price_period, obj.price_period)}"

    def _get_association_number(self):
        """Cache the association contact number to avoid N+1 queries when serializing many listings."""
        if not hasattr(self, '_cached_assoc_number'):
            self._cached_assoc_number = (
                OrganizationSetting.objects
                .filter(key='association_contact_number')
                .values_list('value', flat=True)
                .first() or ""
            )
        return self._cached_assoc_number

    def get_contact_info(self, obj):
        # Suspended agent protection (FR-21, FR-45)
        if obj.agent.status == 'suspended':
            assoc_num = self._get_association_number()
            return {
                'is_managed_by_association': True,
                'phone': assoc_num,
                'whatsapp': assoc_num,
                'notice_en': "This property is managed by our association. For more information, contact us.",
                'notice_ha': "Wannan dukiya tana ƙarƙashin ƙungiyarmu. Domin samun ƙarin bayani, a tuntue mu.",
            }
        
        # Active agent
        return {
            'is_managed_by_association': False,
            'phone': obj.agent.phone,
            'whatsapp': obj.agent.phone,
            'notice_en': "",
            'notice_ha': ""
        }


class AgentProfileSerializer(serializers.ModelSerializer):
    user_id = serializers.IntegerField(source='user.id', read_only=True)
    name = serializers.CharField(source='user.name')
    phone = serializers.CharField(source='user.phone')
    email = serializers.EmailField(source='user.email', allow_null=True, required=False)
    status = serializers.CharField(source='user.status', read_only=True)
    must_change_pin = serializers.BooleanField(source='user.must_change_pin', read_only=True)
    flagged_for_review = serializers.BooleanField(source='user.flagged_for_review', read_only=True)
    home_ward_name = serializers.CharField(source='home_ward.name', read_only=True)

    class Meta:
        model = AgentProfile
        fields = [
            'id', 'user_id', 'agent_id', 'name', 'phone', 'email',
            'home_ward', 'home_ward_name', 'status', 'must_change_pin',
            'flagged_for_review', 'added_date'
        ]


class AdministratorSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = [
            'id', 'username', 'name', 'email', 'phone',
            'role', 'status', 'must_change_pin', 'created_date'
        ]


class AuditLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = AuditLog
        fields = ['id', 'actor', 'action', 'target', 'timestamp']


class EnquirySerializer(serializers.ModelSerializer):
    listing_title = serializers.CharField(source='listing.title', read_only=True)
    is_via_association = serializers.SerializerMethodField()

    class Meta:
        model = Enquiry
        fields = ['id', 'listing', 'listing_title', 'agent', 'contact_method', 'is_via_association', 'created_at']

    def get_is_via_association(self, obj):
        return obj.contact_method == 'association'
