from django.core.management.base import BaseCommand
from django.db import transaction
from rest_framework.authtoken.models import Token
from rentfind.models import User, AuditLog
from rentfind.security import generate_temporary_password


class Command(BaseCommand):
    help = "Server command to reset existing Super Admin with a new temporary password (FR-53b)"

    def handle(self, *args, **options):
        sa = User.objects.filter(role='super_admin').first()
        if not sa:
            self.stdout.write(self.style.ERROR("No Super Admin account found to reset."))
            return

        temp_pwd = generate_temporary_password(14)

        with transaction.atomic():
            sa.set_password(temp_pwd)
            sa.must_change_pin = True
            sa.status = 'active'
            sa.reset_failed_logins()
            sa.save()

            # End all existing sessions
            Token.objects.filter(user=sa).delete()

            AuditLog.objects.create(
                actor="server console",
                action="Super Admin reset by server command",
                target=sa.username
            )

        self.stdout.write(self.style.SUCCESS(f"\nSuper Admin '{sa.username}' reset successfully."))
        self.stdout.write(self.style.WARNING("=" * 60))
        self.stdout.write(self.style.WARNING("New temporary password (shown ONCE):"))
        self.stdout.write(f"  {temp_pwd}")
        self.stdout.write(self.style.WARNING("Super Admin must change this password on next login."))
        self.stdout.write(self.style.WARNING("=" * 60 + "\n"))
