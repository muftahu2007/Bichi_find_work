import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { ListingForm, EMPTY_DRAFT, draftFromListing } from "@/components/rf/ListingForm";
import { useGuardedAction } from "@/components/rf/portal-ui";
import { actions, useStore } from "@/lib/store";

export const Route = createFileRoute("/agent/listings/$id")({ component: Edit });

function Edit() {
  const navigate = useNavigate();
  const guard = useGuardedAction();
  const { listings } = useStore();
  const { id } = Route.useParams();
  const editing = listings.find((l) => l.id === id);
  return (
    <ListingForm
      initial={editing ? draftFromListing(editing) : EMPTY_DRAFT}
      editingId={editing?.id}
      editingCreatedAt={editing?.createdAt}
      submitLabel={editing ? "Save changes / Ajiye" : "Publish listing / Wallafa"}
      onSave={(l) => {
        const me = guard();
        if (!me) return;
        if (!l.ownerAuthorized) return void toast.error("Tick: The owner has authorized this listing");
        const ok = actions.upsertListing({ ...l, ownerAuthorizedBy: me, ownerAuthorizedAt: new Date().toISOString() }, me);
        if (ok) { toast.success("Saved / An ajiye"); navigate({ to: "/agent/listings" }); }
      }}
      onCancel={() => navigate({ to: "/agent/listings" })}
    />
  );
}
