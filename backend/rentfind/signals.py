"""
Signal handlers that bump the public listings cache version whenever
listings, photos, or a user's status change.
"""
from django.db.models.signals import post_delete, post_save, pre_save
from django.dispatch import receiver

from .cache_utils import bump_listings_version
from .models import Listing, Photo, User


@receiver(post_save, sender=Listing)
@receiver(post_delete, sender=Listing)
def _invalidate_on_listing_change(sender, instance, **kwargs):
    bump_listings_version()


@receiver(post_save, sender=Photo)
@receiver(post_delete, sender=Photo)
def _invalidate_on_photo_change(sender, instance, **kwargs):
    bump_listings_version()


@receiver(pre_save, sender=User)
def _track_user_status(sender, instance, **kwargs):
    if instance.pk:
        instance._previous_status = (
            User.objects.filter(pk=instance.pk)
            .values_list("status", flat=True)
            .first()
        )
    else:
        instance._previous_status = None


@receiver(post_save, sender=User)
def _invalidate_on_user_status_change(sender, instance, created, **kwargs):
    if not created and getattr(instance, "_previous_status", None) != instance.status:
        bump_listings_version()
