import { Link } from "@tanstack/react-router";
import { Bath, BadgeCheck, BedDouble, Heart, Home, MapPin, Ruler } from "lucide-react";
import {
  CATEGORY_LABEL,
  DEAL_LABEL,
  formatListingPrice,
  plural,
  shortNaira,
  sizeText,
  type Listing,
} from "@/lib/data";
import { useAdmin } from "@/lib/admin";
import { publicContact } from "@/lib/agentContact";
import { AssociationContact } from "./AssociationContact";
import { useT } from "@/lib/i18n";
import { actions, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { landSize } from "@/lib/land";

export function Tag({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "green" | "blue" | "orange";
}) {
  const cls = {
    neutral: "bg-muted text-muted-foreground",
    green: "bg-primary-soft text-primary",
    blue: "bg-info-soft text-info",
    orange: "bg-warning-soft text-warning",
  }[tone];
  return (
    <span className={cn("rounded-md px-2 py-0.5 text-xs font-semibold", cls)}>{children}</span>
  );
}

export function ListingMeta({ l }: { l: Listing }) {
  const t = useT();
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
      {l.category === "house" && (
        <>
          {l.beds != null && (
            <span className="flex items-center gap-1">
              <BedDouble className="h-4 w-4" />
              {l.beds} {t(plural(l.beds, "Bed", "Beds"))}
            </span>
          )}
          {l.baths != null && (
            <span className="flex items-center gap-1">
              <Bath className="h-4 w-4" />
              {l.baths} {t(plural(l.baths, "Bath", "Baths"))}
            </span>
          )}
        </>
      )}
      {l.category === "shop" && l.shopType && <span>{t(l.shopType)}</span>}
      {(l.category === "land" || sizeText(l)) && (
        <span className="flex items-start gap-1">
          <Ruler className="h-4 w-4 shrink-0" />
          {l.category === "land" ? landSize(l) : sizeText(l)}
        </span>
      )}
    </div>
  );
}

/** Full naira price, plus a short "(₦25 million)" helper for large amounts. */
export function PriceLine({ l, className = "text-xl" }: { l: Listing; className?: string }) {
  const t = useT();
  const short = shortNaira(l.price, t);
  return (
    <p className={cn("font-extrabold text-primary", className)}>
      {formatListingPrice(l, t)}
      {short && (
        <span className="ml-1.5 text-sm font-semibold text-muted-foreground">({short})</span>
      )}
    </p>
  );
}

export function SaveButton({ id, className }: { id: string; className?: string }) {
  const { saved } = useStore();
  const t = useT();
  const on = saved.includes(id);
  return (
    <button
      type="button"
      aria-label={t(on ? "Remove from saved" : "Save property")}
      aria-pressed={on}
      onClick={(e) => {
        e.preventDefault();
        actions.toggleSaved(id);
      }}
      className={cn(
        "grid h-9 w-9 place-items-center rounded-full border bg-card",
        on ? "text-destructive" : "text-muted-foreground",
        className,
      )}
    >
      <Heart className={cn("h-5 w-5", on && "fill-current")} />
    </button>
  );
}

export function PropertyCard({ l, stacked = false }: { l: Listing; stacked?: boolean }) {
  const { agents } = useStore();
  const t = useT();
  const agent =
    agents.find((a) => a.id === l.agentId) ||
    (l.agentName
      ? {
          id: l.agentId,
          code: l.agentId,
          name: l.agentName,
          phone: "",
          ward: l.ward,
          status: (l.isVerified === false ? "suspended" : "active") as "active" | "suspended",
          joined: "",
        }
      : undefined);
  const contact = publicContact(agent, useAdmin().association);
  return (
    <article className={cn("card-base flex flex-col overflow-hidden", !stacked && "sm:flex-row")}>
      <div className={cn("relative aspect-[4/3]", !stacked && "sm:w-56 sm:shrink-0")}>
        {l.images[0] ? (
          <img
            src={l.images[0]}
            alt={l.title}
            loading="lazy"
            width={1024}
            height={768}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="grid h-full w-full place-items-center bg-muted text-muted-foreground">
            <Home className="h-8 w-8" />
          </div>
        )}
        {contact.verified && (
          <span className="absolute left-2 top-2 flex items-center gap-1 rounded-md bg-primary px-2 py-1 text-xs font-semibold text-primary-foreground">
            <BadgeCheck className="h-3.5 w-3.5" /> {t("Verified Agent")}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex gap-1.5">
            <Tag tone="orange">{t(CATEGORY_LABEL[l.category])}</Tag>
            <Tag tone={l.deal === "sale" ? "blue" : "green"}>{t(DEAL_LABEL[l.deal])}</Tag>
          </div>
          <SaveButton id={l.id} />
        </div>
        <h3 className="text-lg font-bold leading-snug">{l.title}</h3>
        <p className="flex items-center gap-1 text-sm text-muted-foreground">
          <MapPin className="h-4 w-4" />
          {l.ward}
          {l.areaName ? `, ${l.areaName}` : ""}
          {l.landmark && l.landmark.trim().toLowerCase() !== l.areaName?.trim().toLowerCase()
            ? ` · ${l.landmark}`
            : ""}
        </p>
        <PriceLine l={l} />
        <ListingMeta l={l} />
        {agent && (
          <p className="text-xs text-muted-foreground">
            {agent.name} · {t("Agent ID")}:{" "}
            <span className="font-semibold text-foreground">{agent.code}</span>
          </p>
        )}
        <AssociationContact c={contact} compact listingId={l.id} />
        <div className="mt-auto pt-2">
          <Link
            to="/property/$id"
            params={{ id: l.id }}
            className={cn("btn-outline w-full py-2! text-sm", !stacked && "sm:w-auto")}
          >
            {t("View Details")}
          </Link>
        </div>
      </div>
    </article>
  );
}
