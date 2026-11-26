import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { SearchX, SlidersHorizontal } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { FilterPanel } from "@/components/rf/FilterPanel";
import { PropertyCard } from "@/components/rf/PropertyCard";
import { EmptyState, Page } from "@/components/rf/Shell";
import { CATEGORY_LABEL } from "@/lib/data";
import { applyFilters, compactFilters, DEFAULT_FILTERS, parseFilters, type Filters } from "@/lib/filters";
import { publicListings, useStore, useStoreReady } from "@/lib/store";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/search")({
  validateSearch: (s: Record<string, unknown>) => compactFilters(parseFilters(s)),
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Search Listings — BichiFind" },
      { name: "description", content: "Browse houses, shops and land in Bichi LGA with filters for ward, price and type." },
      { property: "og:title", content: "Search Listings — BichiFind" },
      { property: "og:description", content: "Filter houses, shops and land in Bichi by ward, price and more." },
    ],
  }),
  component: SearchPage,
});

function SearchPage() {
  const search = Route.useSearch();
  const applied = useMemo(() => parseFilters(search), [search]);
  const [draft, setDraft] = useState<Filters>(applied);
  const [sort, setSort] = useState("newest");
  const [showFilters, setShowFilters] = useState(false);
  const navigate = useNavigate({ from: "/search" });
  const store = useStore();
  const ready = useStoreReady();
  const t = useT();
  useEffect(() => setDraft(applied), [applied]);

  const results = useMemo(() => {
    const r = applyFilters(publicListings(store), applied);
    return [...r].sort((a, b) =>
      sort === "low" ? a.price - b.price : sort === "high" ? b.price - a.price : b.createdAt.localeCompare(a.createdAt),
    );
  }, [store, applied, sort]);

  const go = (f: Filters) => {
    navigate({ search: compactFilters(f) });
    setShowFilters(false);
  };

  const label = CATEGORY_LABEL[applied.category].toLowerCase();

  return (
    <Page>
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <aside>
          <button className="btn-outline mb-3 w-full lg:hidden" onClick={() => setShowFilters((v) => !v)}>
            <SlidersHorizontal className="h-4 w-4" /> {t(showFilters ? "Hide filters" : "Change category & filters")}
          </button>
          <div className={`card-base p-4 lg:sticky lg:top-24 lg:block ${showFilters ? "block" : "hidden"}`}>
            <FilterPanel
              value={draft}
              onChange={(f) => {
                // Switching category updates results immediately.
                if (f.category !== draft.category) go({ ...DEFAULT_FILTERS, q: f.q, ward: f.ward, deal: f.deal, category: f.category });
                else setDraft(f);
              }}
              onSearch={() => go(draft)}
            />
          </div>
        </aside>
        <section>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h1 className="text-lg font-bold">
              {t("{n} " + label + " results found", { n: results.length })}
            </h1>
            <select className="input-base w-auto! py-2! text-sm" value={sort} onChange={(e) => setSort(e.target.value)} aria-label={t("Sort")}>
              <option value="newest">{t("Newest")}</option>
              <option value="low">{t("Price: low to high")}</option>
              <option value="high">{t("Price: high to low")}</option>
            </select>
          </div>
          {!ready ? (
            <div className="grid gap-4" aria-label={t("Loading…")}>{[0, 1, 2].map((i) => <div key={i} className="card-base h-44 animate-pulse bg-muted" />)}</div>
          ) : results.length ? (
            <div className="grid gap-4">{results.map((l) => <PropertyCard key={l.id} l={l} />)}</div>
          ) : (
            <EmptyState
              icon={SearchX}
              title={t("No listings found. Try changing your filters.")}
              text=""
              action={<button className="btn-primary" onClick={() => go({ ...DEFAULT_FILTERS, category: applied.category })}>{t("Clear filters")}</button>}
            />
          )}
        </section>
      </div>
    </Page>
  );
}
