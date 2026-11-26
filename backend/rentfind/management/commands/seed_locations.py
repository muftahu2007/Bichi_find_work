from django.core.management.base import BaseCommand
from rentfind.models import Ward, Area

WARDS = [
    "Badume", "Bichi", "Danzabuwa", "Fagolo", "Kaukau",
    "Kwamarawa", "Kyalli", "Muntsira", "Saye", "Waire", "Yallami"
]

# 20 Areas given by owner (Section 4.3)
AREAS = [
    "Hagagawa", "Yarkasuwa", "Innigawa", "Makera", "Ciciya",
    "Zango", "Sha’iskawa", "Dakali", "Kofar Kudu", "Buɗen Gari",
    "Buɗen Waje", "Kanawa", "NEPA", "Kewaye", "Agalawa",
    "Santar Mato", "Santar Amarya", "Yar Sani", "Yalwa", "Sabon Gari"
]


class Command(BaseCommand):
    help = "Seed Bichi Local Government wards and areas as per SRS Section 4.3"

    def handle(self, *args, **options):
        self.stdout.write("Seeding 11 Wards...")
        ward_objs = {}
        for idx, name in enumerate(WARDS):
            ward, created = Ward.objects.get_or_create(
                name=name,
                defaults={'sort_order': idx, 'is_active': True}
            )
            ward_objs[name] = ward
            status_txt = "created" if created else "already exists"
            self.stdout.write(f"  Ward: {name} ({status_txt})")

        bichi_ward = ward_objs.get("Bichi") or Ward.objects.first()

        self.stdout.write("\nSeeding 20 Areas (assigned to Bichi ward by default)...")
        for idx, name in enumerate(AREAS):
            # Check normalized name
            norm = Area.normalize_name(name)
            existing = None
            for a in Area.objects.filter(ward=bichi_ward):
                if Area.normalize_name(a.name) == norm:
                    existing = a
                    break

            if not existing:
                area = Area.objects.create(
                    ward=bichi_ward,
                    name=name,
                    sort_order=idx,
                    is_active=True
                )
                self.stdout.write(f"  Area: {name} (created under {bichi_ward.name})")
            else:
                self.stdout.write(f"  Area: {name} (already exists)")

        self.stdout.write(self.style.SUCCESS(f"\nSuccessfully seeded {len(WARDS)} wards and {len(AREAS)} areas."))
