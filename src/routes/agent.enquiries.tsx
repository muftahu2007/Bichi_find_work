import { createFileRoute } from "@tanstack/react-router";
import { MessageSquare, Phone, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/rf/Shell";
import { B } from "@/components/rf/portal-ui";
import { api, getToken, transformBackendListing } from "@/lib/api";
import type { ContactChannel } from "@/lib/data";
import { countPerListing, enquiriesForAgent } from "@/lib/enquiries";
import { getActiveAgentSession } from "@/lib/portal";
import { actions, useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/agent/enquiries")({ component: MyEnquiries });

const CH = {
  call: { icon: Phone },
  whatsapp: { icon: MessageSquare },
  association: { icon: Users },
} as const;

function MyEnquiries() {
  const { listings, enquiries } = useStore();
  const me = getActiveAgentSession()?.agent.id;
  const t = useT();
  const [titles, setTitles] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!getToken() || !me) return;
    let active = true;
    Promise.all([api.agent.getListings(), api.agent.getEnquiries()])
      .then(([agentListings, enqRes]) => {
        if (!active) return;
        if (Array.isArray(agentListings)) {
          actions.setAgentListings(me, agentListings.map(transformBackendListing));
        }
        if (enqRes && Array.isArray(enqRes.enquiries)) {
          const titleMap: Record<string, string> = {};
          const mapped = enqRes.enquiries.map((e) => {
            titleMap[String(e.listing)] = e.listing_title;
            return {
              id: String(e.id),
              listingId: String(e.listing),
              agentId: me,
              channel: (e.contact_method as ContactChannel) || "call",
              at: e.created_at,
            };
          });
          setTitles(titleMap);
          actions.setEnquiries(mapped);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [me]);

  // SRS FR-22: only enquiries for this agent's own listings, newest first.
  const rows = me ? enquiriesForAgent(enquiries, listings, me) : [];
  const counts = countPerListing(rows);
  const summary = listings.filter((l) => l.agentId === me && counts.has(l.id));

  return (
    <div>
      <h1 className="mb-4 text-2xl font-extrabold">
        <B t={{ en: "My enquiries", ha: "Tambayoyina" }} />
      </h1>
      {rows.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="No enquiries yet / Babu tambaya tukuna"
          text="Contacts from buyers and renters appear here. / Masu tuntuɓa za su bayyana a nan."
        />
      ) : (
        <>
          <div className="card-base mb-4 p-4">
            <p className="mb-2 text-sm font-semibold text-muted-foreground">
              {t("Enquiries per listing")}
            </p>
            <ul className="space-y-1">
              {summary.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate font-medium">{l.title}</span>
                  <span className="rounded-md bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary">
                    {(counts.get(l.id) ?? 0) === 1
                      ? t("1 enquiry")
                      : t("{n} enquiries", { n: counts.get(l.id) ?? 0 })}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="card-base divide-y">
            {rows.map((e) => {
              const l = listings.find((x) => x.id === e.listingId);
              const Icon = CH[e.channel].icon;
              const label =
                e.channel === "association"
                  ? t("via association")
                  : e.channel === "call"
                    ? "Call / Kira"
                    : "WhatsApp";
              return (
                <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
                  <p className="font-semibold">{l?.title ?? titles[e.listingId] ?? t("Listing")}</p>
                  <span className="text-sm text-muted-foreground">{e.at.slice(0, 10)}</span>
                  <span className="flex items-center gap-1 text-sm font-semibold text-primary">
                    <Icon className="h-4 w-4" /> {label}
                  </span>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
