import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { ListingForm, EMPTY_DRAFT } from "@/components/rf/ListingForm";
import { useGuardedAction } from "@/components/rf/portal-ui";
import { actions } from "@/lib/store";
import { api, transformBackendListing } from "@/lib/api";
import { refreshPublicLocations } from "@/lib/locations";
import { buildListingFormData } from "@/lib/listingFormData";

export const Route = createFileRoute("/agent/listings/new")({ component: NewListing });

function NewListing() {
  const navigate = useNavigate();
  const guard = useGuardedAction();
  return (
    <ListingForm
      initial={EMPTY_DRAFT}
      submitLabel="Publish listing / Wallafa"
      onSave={async (l) => {
        const me = guard();
        if (!me) return;
        if (l.status !== "draft" && !l.ownerAuthorized) {
          toast.error("Tick: The owner has authorized this listing");
          return;
        }

        try {
          const locations = await refreshPublicLocations();
          const matchedWard = locations.find((w) => w.name.toLowerCase() === l.ward.toLowerCase());
          const matchedArea = matchedWard?.areas.find(
            (a) => a.name.toLowerCase() === (l.areaName || "").toLowerCase(),
          );

          if (!matchedWard || !matchedArea) {
            toast.error(
              "Selected ward or area was not found on the server. Ask an admin to check Wards & areas.",
            );
            return;
          }

          const formData = buildListingFormData(l, matchedWard.id, matchedArea.id);
          const created = await api.agent.createListing(formData);
          actions.upsertListing(transformBackendListing(created), me);
          toast.success(
            l.status === "draft"
              ? "Draft saved / An ajiye daftari"
              : "Listing published / An wallafa kadara",
          );
          navigate({ to: "/agent/listings" });
        } catch (raw_err: unknown) {
          const err = (raw_err ?? {}) as { status?: number; message?: string; detail?: string };
          toast.error(err?.message || "Could not save listing. Please try again.");
        }
      }}
      onCancel={() => navigate({ to: "/agent/listings" })}
    />
  );
}
