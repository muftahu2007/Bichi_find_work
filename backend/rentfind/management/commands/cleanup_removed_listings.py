from datetime import timedelta
from django.core.management.base import BaseCommand
from django.utils import timezone
from rentfind.models import Listing, AuditLog
from rentfind.constants import UNDO_WINDOW_SECONDS


class Command(BaseCommand):
    help = "Permanently cleans up listings past the 10-second undo window and records final audit log (FR-15, FR-23)"

    def handle(self, *args, **options):
        cutoff = timezone.now() - timedelta(seconds=UNDO_WINDOW_SECONDS)
        expired = Listing.objects.filter(status='removing', marked_for_deletion_at__lt=cutoff)
        count = expired.count()

        for l in expired:
            AuditLog.objects.create(
                actor="system cleanup",
                action="listing removed (final)",
                target=f"Listing {l.id} ({l.title})"
            )
            l.delete()

        if count > 0:
            self.stdout.write(self.style.SUCCESS(f"Cleaned up {count} removed listings."))
        else:
            self.stdout.write("No expired removed listings to clean up.")
