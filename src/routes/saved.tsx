import { createFileRoute, Link } from "@tanstack/react-router";
import { Heart, Trash2 } from "lucide-react";
import { PhoneOnlyNote } from "@/components/rf/PhoneOnlyNote";
import { PropertyCard } from "@/components/rf/PropertyCard";
import { EmptyState, Page } from "@/components/rf/Shell";
import { splitSaved } from "@/lib/myContacts";
import { actions, useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/saved")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Saved Properties — BichiFind" },
      { name: "description", content: "Properties you saved on BichiFind." },
      { property: "og:title", content: "Saved Properties — BichiFind" },
      { property: "og:description", content: "Your shortlist of houses, shops and land in Bichi." },
    ],
  }),
  component: Saved,
});

function Saved() {
  const store = useStore();
  const t = useT();
  const { visible, gone } = splitSaved(store.saved, store.listings);
  return (
    <Page>
      <h1 className="mb-2 text-2xl font-extrabold">{t("Saved properties")}</h1>
      <PhoneOnlyNote />
      {visible.length || gone.length ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {visible.map((l) => (
            <PropertyCard key={l.id} l={l} />
          ))}
          {gone.map(({ id, listing }) => (
            <article
              key={id}
              className="card-base flex items-center gap-4 p-4 opacity-60 grayscale"
            >
              {listing && (
                <img
                  src={listing.images[0]}
                  alt=""
                  loading="lazy"
                  className="h-20 w-24 shrink-0 rounded-lg object-cover"
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="font-bold">{listing?.title ?? t("Listing")}</p>
                <p className="text-sm text-muted-foreground">{t("No longer available")}</p>
              </div>
              <button
                type="button"
                className="btn-outline px-3! py-2! text-sm"
                onClick={() => actions.removeSaved(id)}
              >
                <Trash2 className="h-4 w-4" /> {t("Remove")}
              </button>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Heart}
          title={t("Nothing saved yet")}
          text={t("Tap the heart on any listing to keep it here.")}
          action={
            <Link to="/search" className="btn-primary">
              {t("Browse listings")}
            </Link>
          }
        />
      )}
    </Page>
  );
}
