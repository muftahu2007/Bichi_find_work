import { useEffect } from "react";
import { toast } from "sonner";
import type { Listing } from "@/lib/data";
import { UNDO_WINDOW_MS } from "@/lib/listingRules";
import { actions } from "@/lib/store";

/** Removes a listing with a 10-second Undo toast. */
export function removeWithUndo(l: Listing, actor: string) {
  actions.removeListing(l.id, actor);
  toast("Listing removed / An cire kadarar", {
    id: `rm-${l.id}`,
    duration: UNDO_WINDOW_MS,
    action: {
      label: "Undo / Mayar",
      onClick: () => {
        if (actions.undoRemoveListing(l.id))
          toast.success("Listing restored / An mayar da kadarar");
        else toast.error("Too late to undo / Lokacin mayarwa ya wuce");
      },
    },
  });
}

/** Finishes removals once their undo window ends, on every page. */
export function RemovalTicker() {
  useEffect(() => {
    actions.finalizeRemovals();
    const t = setInterval(() => actions.finalizeRemovals(), 1000);
    return () => clearInterval(t);
  }, []);
  return null;
}
