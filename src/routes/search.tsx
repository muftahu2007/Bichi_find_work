import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { SearchX, SlidersHorizontal } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { FilterPanel } from "@/components/rf/FilterPanel";
import { PropertyCard } from "@/components/rf/PropertyCard";
import { EmptyState, Page } from "@/components/rf/Shell";
import { api, transformBackendListing } from "@/lib/api";
import { CATEGORY_LABEL } from "@/lib/data";
import { compactFilters, DEFAULT_FILTERS, parseFilters, type Filters } from "@/lib/filters";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/search")({
  validateSearch: (s: Record<string, unknown>) => compactFilters(parseFilters(s)),
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Search Listings — BichiFind" },
      {
        name: "description",
        content:
          "Browse houses, shops and land in Bichi LGA with filters for ward, price and type.",
      },
      { property: "og:title", content: "Search Listings — BichiFind" },
      {
        property: "og:description",
        content: "Filter houses, shops and land in Bichi by ward, price and more.",
      },
    ],
  }),
  component: SearchPage,
});

const PAGE_SIZE = 20;

function SearchPage() {
  const search = Route.useSearch();
  const applied = useMemo(() => parseFilters(search), [search]);
  const [draft, setDraft] = useState<Filters>(applied);
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [showFilters, setShowFilters] = useState(false);
  const navigate = useNavigate({ from: "/search" });
  const t = useT();

  useEffect(() => {
    setDraft(applied);
    setPage(1);
  }, [applied]);

  const locationsQuery = useQuery({
    queryKey: ["public-locations"],
    queryFn: () => api.public.getLocations(),
    staleTime: 60 * 60 * 1000,
  });

  const matchedWard = useMemo(() => {
    if (!applied.ward || !locationsQuery.data) return undefined;
    return locationsQuery.data.find((w) => w.name.toLowerCase() === applied.ward.toLowerCase());
  }, [applied.ward, locationsQuery.data]);

  const matchedArea = useMemo(() => {
    if (!applied.area || !matchedWard) return undefined;
    return matchedWard.areas.find((a) => a.name.toLowerCase() === applied.area.toLowerCase());
  }, [applied.area, matchedWard]);

  const backendSort = sort === "low" ? "price_asc" : sort === "high" ? "price_desc" : "newest";
  const pricePeriod =
    applied.deal === "sale"
      ? "outright_sale"
      : applied.deal === "rent" && applied.period
        ? applied.period === "month"
          ? "per_month"
          : "per_annum"
        : undefined;

  const waitingForLocations = Boolean(applied.ward) && locationsQuery.isLoading;

  const listingsQuery = useQuery({
    queryKey: [
      "public-listings",
      applied.category,
      applied.deal,
      applied.q,
      applied.ward,
      applied.area,
      matchedWard?.id ?? null,
      matchedArea?.id ?? null,
      applied.min,
      applied.max,
      applied.beds,
      pricePeriod ?? null,
      backendSort,
      page,
    ],
    enabled: !waitingForLocations,
    queryFn: () =>
      api.public.getListings({
        category: applied.category,
        listing_type: applied.deal || undefined,
        ward: matchedWard?.id,
        area: matchedArea?.id,
        min_price: applied.min ? Number(applied.min) : undefined,
        max_price: applied.max ? Number(applied.max) : undefined,
        bedrooms: applied.category === "house" && applied.beds ? Number(applied.beds) : undefined,
        price_period: pricePeriod,
        keyword: applied.q.trim() || undefined,
        sort: backendSort,
        page,
        limit: PAGE_SIZE,
      }),
  });

  const results = useMemo(
    () => (listingsQuery.data?.items ?? []).map(transformBackendListing),
    [listingsQuery.data],
  );
  const totalCount = listingsQuery.data?.totalCount ?? 0;
  const totalPages = listingsQuery.data?.totalPages ?? 1;
  const isLoading = waitingForLocations || listingsQuery.isLoading;

  const go = (f: Filters) => {
    navigate({ search: compactFilters(f) });
    setPage(1);
    setShowFilters(false);
  };

  const label = CATEGORY_LABEL[applied.category].toLowerCase();

  return (
    <Page>
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <aside>
          <button
            className="btn-outline mb-3 w-full lg:hidden"
            onClick={() => setShowFilters((v) => !v)}
          >
            <SlidersHorizontal className="h-4 w-4" />{" "}
            {t(showFilters ? "Hide filters" : "Change category & filters")}
          </button>
          <div
            className={`card-base p-4 lg:sticky lg:top-24 lg:block ${showFilters ? "block" : "hidden"}`}
          >
            <FilterPanel
              value={draft}
              onChange={(f) => {
                // Switching category updates results immediately.
                if (f.category !== draft.category)
                  go({
                    ...DEFAULT_FILTERS,
                    q: f.q,
                    ward: f.ward,
                    deal: f.deal,
                    category: f.category,
                  });
                else setDraft(f);
              }}
              onSearch={() => go(draft)}
            />
          </div>
        </aside>
        <section>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h1 className="text-lg font-bold">
              {t("{n} " + label + " results found", { n: totalCount })}
            </h1>
            <select
              className="input-base w-auto! py-2! text-sm"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              aria-label={t("Sort")}
            >
              <option value="newest">{t("Newest")}</option>
              <option value="low">{t("Price: low to high")}</option>
              <option value="high">{t("Price: high to low")}</option>
            </select>
          </div>
          {isLoading ? (
            <div className="grid gap-4" aria-label={t("Loading…")}>
              {[0, 1, 2].map((i) => (
                <div key={i} className="card-base h-44 animate-pulse bg-muted" />
              ))}
            </div>
          ) : listingsQuery.isError ? (
            <EmptyState
              icon={SearchX}
              title={t("Unable to load listings right now.")}
              text=""
              action={
                <button className="btn-primary" onClick={() => listingsQuery.refetch()}>
                  {t("Try again")}
                </button>
              }
            />
          ) : results.length ? (
            <>
              <div className="grid gap-4">
                {results.map((l) => (
                  <PropertyCard key={l.id} l={l} />
                ))}
              </div>
              {totalPages > 1 && (
                <div className="mt-6 flex items-center justify-between gap-3">
                  <button
                    className="btn-outline"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    {t("Previous")}
                  </button>
                  <span className="text-sm text-muted-foreground">
                    Page {page} of {totalPages}
                  </span>
                  <button
                    className="btn-outline"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    {t("Next")}
                  </button>
                </div>
              )}
            </>
          ) : (
            <EmptyState
              icon={SearchX}
              title={t("No listings found. Try changing your filters.")}
              text=""
              action={
                <button
                  className="btn-primary"
                  onClick={() => go({ ...DEFAULT_FILTERS, category: applied.category })}
                >
                  {t("Clear filters")}
                </button>
              }
            />
          )}
        </section>
      </div>
    </Page>
  );
}
