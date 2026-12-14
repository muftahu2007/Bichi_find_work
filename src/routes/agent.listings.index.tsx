import { createFileRoute, Link } from "@tanstack/react-router";
import { Home, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { removeWithUndo } from "@/components/rf/removal";
import { ConfirmAction, EmptyState } from "@/components/rf/Shell";
import { B, useGuardedAction } from "@/components/rf/portal-ui";
import { api, getToken, transformBackendListing } from "@/lib/api";
import { formatListingPrice, type Listing } from "@/lib/data";
import { listingSize } from "@/lib/land";
import { getActiveAgentSession } from "@/lib/portal";
import { actions, useStore } from "@/lib/store";

export const Route = createFileRoute("/agent/listings/")({ component: MyListings });

const AVAIL: Record<NonNullable<Listing["availability"]>, string> = {
  available: "Available / Akwai",
  under_offer: "Under offer / Ana ciniki",
  taken: "Rented/Sold / An bayar",
};

function MyListings() {
  const { listings, agents } = useStore();
  const guard = useGuardedAction();
  const me = getActiveAgentSession()?.agent.id;
  const [loading, setLoading] = useState(() => Boolean(getToken()));

  useEffect(() => {
    if (!getToken() || !me) {
      setLoading(false);
      return;
    }
    let active = true;
    api.agent
      .getListings()
      .then((list) => {
        if (active && Array.isArray(list)) {
          actions.setAgentListings(me, list.map(transformBackendListing));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [me]);

  const mine = listings.filter((l) => l.agentId === me);

  const setAvail = async (l: Listing, availability: Listing["availability"]) => {
    const id = guard();
    if (!id) return;
    try {
      const backendStatus =
        availability === "taken"
          ? "rented_sold"
          : availability === "under_offer"
            ? "under_offer"
            : "available";
      const updated = await api.agent.updateListing(l.id, { status: backendStatus });
      actions.upsertListing(transformBackendListing(updated), id);
      toast.success("Updated / An sabunta");
    } catch (raw_err: unknown) {
      const err = (raw_err ?? {}) as { status?: number; message?: string; detail?: string };
      toast.error(err?.message || "Could not update status");
    }
  };
  const remove = (l: Listing) => {
    const id = guard();
    if (!id || l.agentId !== id) return;
    const agent = agents.find((a) => a.id === id) ?? getActiveAgentSession()?.agent;
    removeWithUndo(l, agent ? `${agent.name} (${agent.code})` : id);
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-extrabold">
          <B t={{ en: "My listings", ha: "Kadarorina" }} />
        </h1>
        <Link to="/agent/listings/new" className="btn-primary">
          <Plus className="h-4 w-4" /> New listing / Sabo
        </Link>
      </div>
      {loading && mine.length === 0 ? (
        <p className="text-muted-foreground">Loading… / Ana lodawa…</p>
      ) : mine.length === 0 ? (
        <EmptyState
          icon={Plus}
          title="No listings yet / Babu kadara tukuna"
          text="Create your first listing. / Ƙirƙiri kadararka ta farko."
        />
      ) : (
        <div className="space-y-3">
          {mine.map((l) => (
            <div key={l.id} className="card-base flex flex-wrap items-center gap-4 p-4">
              {l.images[0] ? (
                <img
                  src={l.images[0]}
                  alt=""
                  loading="lazy"
                  className="h-20 w-28 shrink-0 rounded-lg object-cover"
                />
              ) : (
                <div className="grid h-20 w-28 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                  <Home className="h-6 w-6" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-bold">{l.title}</p>
                  {l.status === "draft" && (
                    <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning">
                      Draft / Daftari
                    </span>
                  )}
                </div>
                <p className="text-sm text-muted-foreground">
                  {formatListingPrice(l)} · {listingSize(l)} · {l.ward}
                  {l.areaName ? `, ${l.areaName}` : ""}
                </p>
              </div>
              {l.status !== "draft" && (
                <select
                  aria-label="Availability / Samuwa"
                  className="input-base w-auto! py-2!"
                  value={l.availability ?? "available"}
                  onChange={(e) => void setAvail(l, e.target.value as Listing["availability"])}
                >
                  {Object.entries(AVAIL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              )}
              <Link
                to="/agent/listings/$id"
                params={{ id: l.id }}
                className="btn-outline px-3! py-2! text-sm"
              >
                <Pencil className="h-4 w-4" /> Edit / Gyara
              </Link>
              <ConfirmAction
                className="btn-outline px-3! py-2! text-sm"
                trigger={
                  <>
                    <Trash2 className="h-4 w-4" /> Remove / Cire
                  </>
                }
                title="Remove this listing? / A cire wannan?"
                text={l.title}
                confirmLabel="Remove / Cire"
                onConfirm={() => remove(l)}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
