import { MessageCircle, Phone } from "lucide-react";
import { MANAGED_NOTICE, type PublicContact } from "@/lib/agentContact";
import { actions, useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

/** Notice and association Call/WhatsApp buttons for listings of a suspended agent. The number is never printed. */
export function AssociationContact({
  c,
  compact = false,
  listingId,
}: {
  c: PublicContact;
  compact?: boolean;
  listingId?: string;
}) {
  const { lang } = useStore();
  const t = useT();
  if (!c.managed) return null;
  // SRS FR-22: association taps count as enquiries for the listing. The link itself is never blocked.
  const record = () => listingId && actions.recordEnquiry(listingId, "association");
  return (
    <div className="rounded-lg bg-warning-soft p-3 text-sm">
      <p className="font-semibold text-warning">{MANAGED_NOTICE[lang] ?? MANAGED_NOTICE.en}</p>
      {c.association && (
        <div className={`mt-2 grid grid-cols-2 gap-2 ${compact ? "text-xs" : ""}`}>
          <a
            className={compact ? "btn-primary py-2! text-sm" : "btn-primary"}
            href={`tel:+${c.association.call}`}
            onClick={record}
          >
            <Phone className="h-4 w-4" /> {t("Call")}
          </a>
          <a
            className={compact ? "btn-outline py-2! text-sm" : "btn-outline"}
            href={`https://wa.me/${c.association.whatsapp}`}
            target="_blank"
            rel="noreferrer"
            onClick={record}
          >
            <MessageCircle className="h-4 w-4" /> WhatsApp
          </a>
        </div>
      )}
    </div>
  );
}
