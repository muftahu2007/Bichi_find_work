import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import {
  ArrowLeft,
  BadgeCheck,
  MapPin,
  MessageCircle,
  Phone,
  SearchX,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useState } from "react";
import { ListingMeta, SaveButton, Tag } from "@/components/rf/PropertyCard";
import { EmptyState, Page } from "@/components/rf/Shell";
import {
  CATEGORY_LABEL,
  DEAL_LABEL,
  formatListingPrice,
  shortNaira,
  type Agent,
  type Listing,
} from "@/lib/data";
import { actions, useStore, useStoreReady } from "@/lib/store";
import { landSize } from "@/lib/land";
import { currentAdmin, useAdmin } from "@/lib/admin";
import { useAuthUser } from "@/lib/api";
import { listingView } from "@/lib/listingRules";
import { publicContact } from "@/lib/agentContact";
import { AssociationContact } from "@/components/rf/AssociationContact";
import { useT } from "@/lib/i18n";
import { api, getToken, transformBackendListing } from "@/lib/api";
import { bichiGoogleMapsUrl, formatLocationLabel } from "@/lib/maps";
import { getActiveAgentSession } from "@/lib/portal";

export const Route = createFileRoute("/property/$id")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Property Details — BichiFind" },
      {
        name: "description",
        content: "Photos, price, location and verified agent contact for this Bichi property.",
      },
      { property: "og:title", content: "Property Details — BichiFind" },
      {
        property: "og:description",
        content: "View photos and contact the agent for this property in Bichi.",
      },
    ],
  }),
  component: PropertyPage,
});

function PropertyPage() {
  const { id } = Route.useParams();
  const { listings, agents } = useStore();
  useAuthUser();
  const agentSessionId = getActiveAgentSession()?.agent.id ?? null;
  const ready = useStoreReady();
  const router = useRouter();
  const t = useT();
  const local = listings.find((x) => x.id === id);
  const [remote, setRemote] = useState<Listing | null>(null);
  const [remoteAgent, setRemoteAgent] = useState<Agent | null>(null);
  const [remoteAssoc, setRemoteAssoc] = useState<{ call: string; whatsapp: string } | null>(null);
  const [loadingRemote, setLoadingRemote] = useState(false);

  useEffect(() => {
    const isNumericId = /^\d+$/.test(id);
    if (local && (!isNumericId || local.description)) return;
    let active = true;
    setLoadingRemote(true);
    api.public
      .getListing(id)
      .catch(async (err) => {
        if (getToken() && agentSessionId) {
          return api.agent.getListing(id);
        }
        throw err;
      })
      .then((detail) => {
        if (!active) return;
        const transformed = transformBackendListing(detail);
        setRemote(transformed);
        if (detail.contact_info?.is_managed_by_association && detail.contact_info.phone) {
          setRemoteAssoc({
            call: detail.contact_info.phone,
            whatsapp: detail.contact_info.whatsapp || detail.contact_info.phone,
          });
        } else {
          setRemoteAssoc(null);
        }
        if (detail.agent_id) {
          setRemoteAgent({
            id: detail.agent_id,
            code: detail.agent_id,
            name: detail.agent_name,
            phone: detail.contact_info?.phone || "",
            ward: detail.ward_name,
            status: detail.is_verified ? "active" : "suspended",
            joined: "",
          });
        }
      })
      .catch(() => {
        if (active && !local) setRemote(null);
      })
      .finally(() => {
        if (active) setLoadingRemote(false);
      });
    return () => {
      active = false;
    };
  }, [id, local?.id, local?.description, agentSessionId]);

  const l = remote || local;
  const [img, setImg] = useState(0);
  const adminState = useAdmin();
  const { association } = adminState;

  if (!l && (!ready || loadingRemote))
    return (
      <Page>
        <div className="card-base h-96 animate-pulse bg-muted" aria-label={t("Loading…")} />
      </Page>
    );
  const agent = (l ? agents.find((a) => a.id === l.agentId) : undefined) ?? remoteAgent ?? undefined;
  const hidden = l && (l.status !== "published" || l.availability === "taken");
  const contact = publicContact(agent, remoteAssoc || association);
  const view = listingView(l, { agentId: agentSessionId, isAdmin: !!currentAdmin() });
  if (view === "unavailable")
    return (
      <Page>
        <EmptyState
          icon={SearchX}
          title="This property is no longer available / Wannan kadara ba ta nan yanzu"
          text=""
          action={
            <Link to="/search" className="btn-primary">
              {t("Browse listings")}
            </Link>
          }
        />
      </Page>
    );
  // Drafts and unpublished listings are only viewable by their agent and admins.
  if (!l || view === "notfound")
    return (
      <Page>
        <EmptyState
          icon={SearchX}
          title={t("Listing not found")}
          text={t("This property may have been removed or is no longer available.")}
          action={
            <Link to="/search" className="btn-primary">
              {t("Browse listings")}
            </Link>
          }
        />
      </Page>
    );

  const rows: [string, string][] = [
    [t("Category"), t(CATEGORY_LABEL[l.category])],
    [t("Transaction"), t(DEAL_LABEL[l.deal])],
    [t("Ward"), l.ward],
    [t("Landmark"), l.landmark],
    ...(l.category === "shop"
      ? ([[t("Size"), l.shopSize?.trim() || t("Not specified")]] as [string, string][])
      : []),
    ...(l.category === "house"
      ? ([
          [t("Type"), l.houseType ? t(l.houseType) : t("Not specified")],
          [t("Bedrooms"), l.beds != null ? String(l.beds) : t("Not specified")],
          [t("Bathrooms"), l.baths != null ? String(l.baths) : t("Not specified")],
        ] as [string, string][])
      : []),
    ...(l.category === "shop"
      ? ([[t("Commercial type"), l.shopType ? t(l.shopType) : "-"]] as [string, string][])
      : []),
    ...(l.category === "land" ? ([[t("Size"), landSize(l) || "-"]] as [string, string][]) : []),
  ];
  const waText = encodeURIComponent(
    `${t("Hello, I saw this property on BichiFind:")} ${l.title} (${l.ward})`,
  );
  const locationLabel = formatLocationLabel(l);
  const mapUrl = bichiGoogleMapsUrl(l);

  return (
    <Page>
      <button
        onClick={() => router.history.back()}
        className="mb-4 flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> {t("Back")}
      </button>
      {hidden && (
        <p className="mb-4 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
          {l.availability === "taken"
            ? "Rented/Sold: hidden from public search. Switch it back to Available to show it again. / An bayar: an ɓoye daga jama'a."
            : t("Only you can see this listing. It is hidden from public search.")}
        </p>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div>
          <div className="overflow-hidden rounded-2xl">
            <img
              src={l.images[img] ?? l.images[0]}
              alt={l.title}
              width={1024}
              height={768}
              className="aspect-[4/3] w-full object-cover md:aspect-[16/9]"
            />
          </div>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {l.images.map((src, i) => (
              <button
                key={i}
                onClick={() => setImg(i)}
                aria-label={`${t("Photo")} ${i + 1}`}
                className={`overflow-hidden rounded-lg border-2 ${i === img ? "border-primary" : "border-transparent"}`}
              >
                <img
                  src={src}
                  alt=""
                  loading="lazy"
                  width={1024}
                  height={768}
                  className="aspect-[4/3] w-full object-cover"
                />
              </button>
            ))}
          </div>

          <div className="mt-5 flex items-start justify-between gap-3">
            <div>
              <div className="flex gap-1.5">
                <Tag tone="orange">{t(CATEGORY_LABEL[l.category])}</Tag>
                <Tag tone={l.deal === "sale" ? "blue" : "green"}>{t(DEAL_LABEL[l.deal])}</Tag>
              </div>
              <h1 className="mt-2 text-2xl font-extrabold md:text-3xl">{l.title}</h1>
              <p className="mt-1 flex items-center gap-1 text-muted-foreground">
                <MapPin className="h-4 w-4" />
                {locationLabel}, Bichi LGA
              </p>
            </div>
            <SaveButton id={l.id} className="h-11 w-11" />
          </div>
          <p className="mt-3 text-2xl font-extrabold text-primary md:text-3xl">
            {formatListingPrice(l, t)}
            {shortNaira(l.price, t) && (
              <span className="ml-2 text-base font-semibold text-muted-foreground">
                ({shortNaira(l.price, t)})
              </span>
            )}
          </p>
          <div className="mt-3">
            <ListingMeta l={l} />
          </div>

          <h2 className="mt-6 text-lg font-bold">{t("Description")}</h2>
          <p className="mt-1 leading-relaxed text-foreground/80">{l.description}</p>

          <h2 className="mt-6 text-lg font-bold">{t("Details")}</h2>
          <dl className="card-base mt-2 divide-y">
            {rows.map(([k, v]) => (
              <div key={k} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="min-w-0 break-words font-semibold">{v}</dd>
              </div>
            ))}
          </dl>

          <h2 className="mt-6 text-lg font-bold">{t("Location")}</h2>
          <a
            href={mapUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="card-base mt-2 grid h-40 place-items-center bg-primary-soft text-center text-sm text-accent-foreground transition-colors hover:bg-primary-soft/80"
          >
            <div>
              <MapPin className="mx-auto h-8 w-8" />
              <p className="mt-1 font-semibold">{locationLabel}</p>
              <p className="mt-1 text-xs font-medium underline">Open in Google Maps</p>
            </div>
          </a>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          {agent && (
            <div className="card-base p-4">
              <p className="text-sm text-muted-foreground">{t("Listed by")}</p>
              <div className="mt-2 flex items-center gap-3">
                <span className="grid h-12 w-12 place-items-center rounded-full bg-primary-soft text-lg font-bold text-primary">
                  {agent.name[0]}
                </span>
                <div>
                  <p className="font-bold">{agent.name}</p>
                  {contact.verified && (
                    <p className="flex items-center gap-1 text-sm font-semibold text-primary">
                      <BadgeCheck className="h-4 w-4" /> {t("Verified Agent")}
                    </p>
                  )}
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between rounded-lg bg-muted px-3 py-2 text-sm">
                <span>
                  {t("Agent ID")}: <strong>{agent.code}</strong>
                </span>
                <Link
                  to="/verify"
                  search={{ code: agent.code }}
                  className="flex items-center gap-1 text-xs font-semibold text-primary"
                >
                  <ShieldCheck className="h-4 w-4" /> {t("Check")}
                </Link>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {contact.agentDigits ? (
                  <>
                    {/* SRS FR-22: each tap records an enquiry; the tel:/wa.me link is never blocked. */}
                    <a
                      className="btn-primary"
                      href={`tel:+${contact.agentDigits}`}
                      onClick={() => actions.recordEnquiry(l.id, "call")}
                    >
                      <Phone className="h-4 w-4" /> {t("Call")}
                    </a>
                    <a
                      className="btn-outline"
                      href={`https://wa.me/${contact.agentDigits}?text=${waText}`}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => actions.recordEnquiry(l.id, "whatsapp")}
                    >
                      <MessageCircle className="h-4 w-4" /> WhatsApp
                    </a>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn-primary opacity-50"
                      disabled
                      aria-disabled="true"
                    >
                      <Phone className="h-4 w-4" /> {t("Call")}
                    </button>
                    <button
                      type="button"
                      className="btn-outline opacity-50"
                      disabled
                      aria-disabled="true"
                    >
                      <MessageCircle className="h-4 w-4" /> WhatsApp
                    </button>
                  </>
                )}
              </div>
              {contact.managed && (
                <div className="mt-3">
                  <AssociationContact c={contact} listingId={l.id} />
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </Page>
  );
}
