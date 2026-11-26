import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { ListingForm, EMPTY_DRAFT, draftFromListing } from "@/components/rf/ListingForm";
import { useGuardedAction } from "@/components/rf/portal-ui";
import { actions, useStore } from "@/lib/store";
import { api, getToken } from "@/lib/api";

export const Route = createFileRoute("/agent/listings/new")({ component: Edit });

function Edit() {
  const navigate = useNavigate();
  const guard = useGuardedAction();
  const { listings } = useStore();
  const id = "new" === "new" ? undefined : (Route.useParams() as Record<string, string>)["id"];
  const editing = listings.find((l) => l.id === id);
  return (
    <ListingForm
      initial={editing ? draftFromListing(editing) : EMPTY_DRAFT}
      editingId={editing?.id}
      editingCreatedAt={editing?.createdAt}
      submitLabel={editing ? "Save changes / Ajiye" : "Publish listing / Wallafa"}
      onSave={async (l) => {
        const me = guard();
        if (!me) return;
        if (!l.ownerAuthorized) return void toast.error("Tick: The owner has authorized this listing");

        if (getToken()) {
          try {
            const locations = await api.public.getLocations().catch(() => []);
            const matchedWard = locations.find((w) => w.name.toLowerCase() === l.ward.toLowerCase());
            const matchedArea =
              matchedWard?.areas.find(
                (a) => a.name.toLowerCase() === (l.areaName || "").toLowerCase()
              ) || matchedWard?.areas[0];

            if (matchedWard && matchedArea) {
              await api.agent.createListing({
                category: l.category,
                listing_type: l.deal,
                price: l.price,
                price_period:
                  l.deal === "rent"
                    ? l.rentPeriod === "month"
                      ? "per_month"
                      : "per_annum"
                    : "outright_sale",
                ward: matchedWard.id,
                area: matchedArea.id,
                title: l.title,
                description: l.description,
                status: l.status === "draft" ? "draft" : "available",
                owner_authorization_confirmed: true,
                bedrooms: l.beds,
                bathrooms: l.baths,
                house_type: l.houseType,
                size: l.shopSize,
                plot_description: l.plotText,
                photo_urls: l.images.filter((img) => !img.startsWith("blob:")),
              });
              actions.syncWithBackend().catch(() => {});
            }
          } catch (err: any) {
            console.warn("Backend create listing notice:", err);
          }
        }

        const ok = actions.upsertListing(
          { ...l, ownerAuthorizedBy: me, ownerAuthorizedAt: new Date().toISOString() },
          me
        );
        if (ok) {
          toast.success("Saved / An ajiye");
          navigate({ to: "/agent/listings" });
        }
      }}
      onCancel={() => navigate({ to: "/agent/listings" })}
    />
  );
}
