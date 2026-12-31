import { createFileRoute } from "@tanstack/react-router";
import { EyeOff, Search, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { removeWithUndo } from "@/components/rf/removal";
import { ConfirmAction } from "@/components/rf/Shell";
import { Section, useMe } from "@/components/rf/admin-ui";
import { logAudit } from "@/lib/admin";
import { api, getToken, transformBackendAgent, transformBackendListing } from "@/lib/api";
import { CATEGORY_LABEL, DEAL_LABEL, formatListingPrice, type Listing } from "@/lib/data";
import { useT } from "@/lib/i18n";
import { listingSize } from "@/lib/land";
import { actions, useStore } from "@/lib/store";

export const Route = createFileRoute("/admin/listings")({ component: ListingsPage });

function ListingsPage() {
  const me = useMe()!;
  const st = useStore();
  const t = useT();
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(() => Boolean(getToken()));

  useEffect(() => {
    if (!getToken()) {
      setLoading(false);
      return;
    }
    let active = true;
    Promise.all([api.admin.getListings(), api.admin.getAgents().catch(() => null)])
      .then(([list, agents]) => {
        if (!active) return;
        if (Array.isArray(agents)) actions.setAgents(agents.map(transformBackendAgent));
        if (Array.isArray(list)) actions.setAllListings(list.map(transformBackendListing));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const needle = q.trim().toLowerCase();
  const findAgent = (l: Listing) =>
    st.agents.find((a) => a.id === l.agentId || a.code === l.agentId);
  const rows = st.listings.filter(
    (l) =>
      !needle ||
      l.title.toLowerCase().includes(needle) ||
      l.ward.toLowerCase().includes(needle) ||
      (findAgent(l)?.name.toLowerCase().includes(needle) ?? false) ||
      (l.agentName?.toLowerCase().includes(needle) ?? false),
  );

  const unpublish = async (l: Listing) => {
    if (getToken()) {
      try {
        await api.admin.unpublishListing(l.id);
      } catch (raw_err: unknown) {
        const err = (raw_err ?? {}) as { status?: number; message?: string; detail?: string };
        toast.error(err?.message || "Could not unpublish listing");
        return;
      }
    }
    actions.setListingStatus(l.id, "unpublished");
    logAudit(me.username, "Listing unpublished", `${l.title} (${l.ward})`);
    toast.success("Listing unpublished");
  };
  const remove = (l: Listing) => {
    removeWithUndo(l, me.username);
  };

  const badge = (l: Listing) =>
    l.status === "published" ? (
      <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary">
        {t("Published")}
      </span>
    ) : l.status === "unpublished" ? (
      <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning">
        {t("Unpublished")}
      </span>
    ) : (
      <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
        {t("Draft")}
      </span>
    );

  return (
    <Section title={`${t("Listings")} (${st.listings.length})`}>
      <label className="mb-4 flex items-center gap-2 rounded-lg border bg-card px-3 py-2">
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
        <input
          className="w-full bg-transparent text-sm outline-none"
          placeholder={t("Search by title, ward or agent")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      {loading && rows.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("Loading…")}</p>
      )}
      {rows.map((l) => {
        const agent = findAgent(l);
        const agentLabel = agent
          ? `${agent.name} (${agent.code})`
          : l.agentName
            ? `${l.agentName} (${l.agentId})`
            : "agent removed";
        return (
          <div
            key={l.id}
            className="card-base mb-3 flex flex-wrap items-start justify-between gap-3 p-4"
          >
            <div>
              <p className="font-bold">
                {l.title}{" "}
                <span className="text-sm font-normal text-muted-foreground">
                  · {CATEGORY_LABEL[l.category]}
                </span>
              </p>
              <p className="text-sm text-muted-foreground">
                {DEAL_LABEL[l.deal]} · {formatListingPrice(l)} · {listingSize(l)} · {l.ward}
                {l.areaName ? ` — ${l.areaName}` : ""} · {agentLabel}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {badge(l)}
              {l.availability === "taken" && (
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                  {t("Rented/Sold")}
                </span>
              )}
              {l.status === "published" && (
                <ConfirmAction
                  className="btn-outline text-xs"
                  trigger={
                    <>
                      <EyeOff className="h-3.5 w-3.5" /> {t("Unpublish")}
                    </>
                  }
                  title={`Unpublish "${l.title}"?`}
                  text="Visitors will no longer see this listing. The agent can publish it again."
                  confirmLabel={t("Unpublish")}
                  onConfirm={() => void unpublish(l)}
                />
              )}
              <ConfirmAction
                className="btn-outline text-destructive text-xs"
                trigger={
                  <>
                    <Trash2 className="h-3.5 w-3.5" /> {t("Remove")}
                  </>
                }
                title={`Remove "${l.title}"?`}
                text="This permanently deletes the listing. You will have 10 seconds to undo."
                confirmLabel={t("Remove")}
                onConfirm={() => remove(l)}
              />
            </div>
          </div>
        );
      })}
      {rows.length === 0 && (
        <p className="text-sm text-muted-foreground">No listings match your search.</p>
      )}
    </Section>
  );
}
