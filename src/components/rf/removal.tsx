import { useEffect } from "react";
import { toast } from "sonner";
import type { Listing } from "@/lib/data";
import { translate } from "@/lib/i18n";
import { UNDO_WINDOW_MS } from "@/lib/listingRules";
import { actions, getState } from "@/lib/store";

/** Removes a listing with a 10-second Undo toast. */
export function removeWithUndo(l: Listing, actor: string) {
  const t = (s: string) => translate(getState().lang, s);
  actions.removeListing(l.id, actor);
  toast(t("Listing removed"), {
    id: `rm-${l.id}`,
    duration: UNDO_WINDOW_MS,
    action: {
      label: t("Undo"),
      onClick: () => {
        if (actions.undoRemoveListing(l.id)) toast.success(t("Listing restored"));
        else toast.error(t("Too late to undo"));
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
