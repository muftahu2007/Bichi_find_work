import { createFileRoute, Link } from "@tanstack/react-router";
import { MessageCircle, MessagesSquare, Phone, Trash2 } from "lucide-react";
import { ConfirmAction, EmptyState, Page } from "@/components/rf/Shell";
import { PhoneOnlyNote } from "@/components/rf/PhoneOnlyNote";
import { Tag } from "@/components/rf/PropertyCard";
import { formatListingPrice, type ContactChannel, type Listing } from "@/lib/data";
import { publicContact } from "@/lib/agentContact";
import { useAdmin } from "@/lib/admin";
import { isPublic } from "@/lib/listingRules";
import { myContactsView } from "@/lib/myContacts";
import { actions, useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/enquiries")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "My Enquiries — BichiFind" },
      {
        name: "description",
        content: "Properties you have called or messaged from this phone on BichiFind.",
      },
      { property: "og:title", content: "My Enquiries — BichiFind" },
      {
        property: "og:description",
        content: "Your contact history with Bichi agents, kept on this phone.",
      },
    ],
  }),
  component: Enquiries,
});

const CHANNEL: Record<ContactChannel, string> = {
  call: "Called",
  whatsapp: "WhatsApp message",
  association: "Contacted association",
};

function Enquiries() {
  const { listings, myContacts } = useStore();
  const t = useT();
  const rows = myContactsView(myContacts ?? []);
  return (
    <Page>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-extrabold">{t("My enquiries")}</h1>
        {rows.length > 0 && (
          <ConfirmAction
            className="btn-outline px-3! py-2! text-sm"
            trigger={
              <>
                <Trash2 className="h-4 w-4" /> {t("Clear history")}
              </>
            }
            title={t("Clear your contact history?")}
            text={t("This removes the list from this phone. Agents are not affected.")}
            confirmLabel={t("Clear history")}
            onConfirm={() => actions.clearMyContacts()}
          />
        )}
      </div>
      <PhoneOnlyNote />
      {rows.length === 0 ? (
        <EmptyState
          icon={MessagesSquare}
          title={t("No enquiries yet")}
          text={t("Properties you call or WhatsApp from this phone will appear here.")}
          action={
            <Link to="/search" className="btn-primary">
              {t("Browse listings")}
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {rows.map((c) => (
            <ContactRow
              key={c.listingId}
              l={listings.find((x) => x.id === c.listingId)}
              channel={c.channel}
              at={c.at}
            />
          ))}
        </div>
      )}
    </Page>
  );
}

function ContactRow({
  l,
  channel,
  at,
}: {
  l: Listing | undefined;
  channel: ContactChannel;
  at: string;
}) {
  const t = useT();
  const { agents } = useStore();
  const { association } = useAdmin();
  const available = !!l && isPublic(l);
  const contact = publicContact(
    l ? agents.find((a) => a.id === l.agentId) : undefined,
    association,
  );
  // Suspended agent: buttons go to the association number.
  const nums = contact.agentDigits
    ? { call: contact.agentDigits, whatsapp: contact.agentDigits }
    : contact.association;
  const ch = (c: ContactChannel): ContactChannel => (contact.managed ? "association" : c);
  return (
    <div
      className={`card-base flex flex-wrap gap-4 p-4 ${available ? "" : "opacity-60 grayscale"}`}
    >
      {l && (
        <img
          src={l.images[0]}
          alt=""
          loading="lazy"
          width={1024}
          height={768}
          className="h-20 w-24 shrink-0 rounded-lg object-cover"
        />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-bold">{l?.title ?? t("Listing")}</p>
          <Tag tone={channel === "whatsapp" ? "green" : "orange"}>{t(CHANNEL[channel])}</Tag>
        </div>
        {l && (
          <p className="text-sm text-muted-foreground">
            {formatListingPrice(l, t)} · {l.ward}
          </p>
        )}
        <p className="mt-1 text-xs text-muted-foreground">{new Date(at).toLocaleString()}</p>
        {available ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {nums && (
              <>
                <a
                  className="btn-primary px-3! py-2! text-sm"
                  href={`tel:+${nums.call}`}
                  onClick={() => actions.recordEnquiry(l.id, ch("call"))}
                >
                  <Phone className="h-4 w-4" /> {t("Call")}
                </a>
                <a
                  className="btn-outline px-3! py-2! text-sm"
                  href={`https://wa.me/${nums.whatsapp}`}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => actions.recordEnquiry(l.id, ch("whatsapp"))}
                >
                  <MessageCircle className="h-4 w-4" /> WhatsApp
                </a>
              </>
            )}
            <Link
              to="/property/$id"
              params={{ id: l.id }}
              className="text-sm font-semibold text-primary"
            >
              {t("View property")}
            </Link>
          </div>
        ) : (
          <p className="mt-2 text-sm font-semibold text-muted-foreground">
            {t("No longer available")}
          </p>
        )}
      </div>
    </div>
  );
}
