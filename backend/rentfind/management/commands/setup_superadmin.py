from django.core.management.base import BaseCommand
from django.db import transaction
from django.contrib.auth.hashers import make_password
from rentfind.models import User, RecoveryCode, AuditLog
from rentfind.security import generate_recovery_codes, validate_admin_password


class Command(BaseCommand):
    help = "Initial setup process to create the Super Admin outside web interfaces (FR-43)"

    def add_arguments(self, parser):
        parser.add_argument('--username', type=str, default='superadmin', help='Super Admin username')
        parser.add_argument('--name', type=str, default='Super Admin', help='Super Admin name')
        parser.add_argument('--email', type=str, default='sa@example.com', help='Super Admin email')

    def handle(self, *args, **options):
        import getpass

        username = options['username'].strip()
        name = options['name'].strip()
        email = options['email'].strip().lower()

        # BUG-16 fix: always prompt interactively — never accept password via CLI arg
        password = getpass.getpass("Enter Super Admin password (min 8 chars): ")

        valid_pwd, err = validate_admin_password(password, username=username)
        if not valid_pwd:
            self.stdout.write(self.style.ERROR(f"Password error: {err}"))
            return

        # Check existing super admin
        existing_sa = User.objects.filter(role='super_admin', status='active').first()
        if existing_sa:
            self.stdout.write(self.style.WARNING(f"Super Admin already exists: {existing_sa.username}"))
            return

        with transaction.atomic():
            user, created = User.objects.get_or_create(
                username=username,
                defaults={
                    'name': name,
                    'email': email,
                    'role': 'super_admin',
                    'status': 'active',
                    'must_change_pin': False,
                    'is_staff': True,
                    'is_superuser': True
                }
            )
            user.name = name
            user.email = email
            user.role = 'super_admin'
            user.status = 'active'
            user.must_change_pin = False
            user.set_password(password)
            user.save()

            # Generate 5 recovery codes (FR-43b)
            codes = generate_recovery_codes(5)
            # Invalidate any prior codes
            RecoveryCode.objects.filter(user=user).delete()
            for code in codes:
                RecoveryCode.objects.create(
                    user=user,
                    code_hash=make_password(code)
                )

            AuditLog.objects.create(
                actor="server console",
                action="Super Admin set up",
                target=username
            )

        self.stdout.write(self.style.SUCCESS(f"\nSuper Admin '{username}' successfully created!"))
        self.stdout.write(self.style.WARNING("=" * 60))
        self.stdout.write(self.style.WARNING("IMPORTANT: Save these 5 single-use backup recovery codes."))
        self.stdout.write(self.style.WARNING("They are displayed ONCE and cannot be viewed again:"))
        for idx, c in enumerate(codes, 1):
            self.stdout.write(f"  Code {idx}: {c}")
        self.stdout.write(self.style.WARNING("=" * 60 + "\n"))
