import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ListingForm, EMPTY_DRAFT, draftFromListing } from "@/components/rf/ListingForm";
import { useGuardedAction } from "@/components/rf/portal-ui";
import { api, getToken, transformBackendListing } from "@/lib/api";
import type { Listing } from "@/lib/data";
import { buildListingFormData } from "@/lib/listingFormData";
import { refreshPublicLocations } from "@/lib/locations";
import { actions, useStore } from "@/lib/store";

export const Route = createFileRoute("/agent/listings/$id")({ component: Edit });

function Edit() {
  const navigate = useNavigate();
  const guard = useGuardedAction();
  const { listings } = useStore();
  const { id } = Route.useParams();
  const local = listings.find((l) => l.id === id);
  const [remote, setRemote] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(() => Boolean(getToken()));

  useEffect(() => {
    if (!getToken()) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    api.agent
      .getListing(id)
      .then((detail) => {
        if (active) setRemote(transformBackendListing(detail));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  const editing = remote || local;

  if (loading && !editing) {
    return <p className="text-muted-foreground">Loading… / Ana lodawa…</p>;
  }

  return (
    <ListingForm
      key={editing ? `${editing.id}-${remote ? "remote" : "local"}` : `new-${id}`}
      initial={editing ? draftFromListing(editing) : EMPTY_DRAFT}
      editingId={editing?.id}
      editingCreatedAt={editing?.createdAt}
      submitLabel={
        editing?.status === "draft"
          ? "Publish listing / Wallafa"
          : editing
            ? "Save changes / Ajiye"
            : "Publish listing / Wallafa"
      }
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

          const formData = buildListingFormData(l, matchedWard.id, matchedArea.id, {
            isPatch: true,
          });
          const updated = await api.agent.updateListing(id, formData);
          actions.upsertListing(transformBackendListing(updated), me);
          toast.success(
            l.status === "draft" ? "Draft saved / An ajiye daftari" : "Saved / An ajiye",
          );
          navigate({ to: "/agent/listings" });
        } catch (raw_err: unknown) {
          const err = (raw_err ?? {}) as { status?: number; message?: string; detail?: string };
          toast.error(err?.message || "Could not update listing. Please try again.");
        }
      }}
      onCancel={() => navigate({ to: "/agent/listings" })}
    />
  );
}
