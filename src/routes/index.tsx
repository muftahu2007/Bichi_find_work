import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { ArrowRight, BadgeCheck } from "lucide-react";
import { useState } from "react";
import hero from "@/assets/hero.jpg";
import { FilterPanel } from "@/components/rf/FilterPanel";
import { PropertyCard } from "@/components/rf/PropertyCard";
import { Page } from "@/components/rf/Shell";
import { compactFilters, DEFAULT_FILTERS, type Filters } from "@/lib/filters";
import { publicListings, useStore } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { getDeploymentSurface } from "@/lib/surface";

export const Route = createFileRoute("/")({
  beforeLoad: () => {
    const surface = getDeploymentSurface();
    if (surface === "agent") throw redirect({ to: "/agent" });
    if (surface === "admin") throw redirect({ to: "/admin" });
  },
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "BichiFind - Houses, Shops & Land in Bichi, Kano" },
      {
        name: "description",
        content:
          "Find houses, shops and land for rent or sale in Bichi LGA, Kano State, from agents verified by the association.",
      },
      { property: "og:title", content: "BichiFind - Houses, Shops & Land in Bichi, Kano" },
      {
        property: "og:description",
        content:
          "Find houses, shops and land for rent or sale in Bichi LGA, Kano State, from agents verified by the association.",
      },
    ],
  }),
  component: Index,
});

function Index() {
  const [f, setF] = useState<Filters>(DEFAULT_FILTERS);
  const navigate = useNavigate();
  const store = useStore();
  const t = useT();
  const all = publicListings(store);
  const sections = [
    { category: "house", title: "Featured Houses" },
    { category: "shop", title: "Featured Shops" },
    { category: "land", title: "Featured Land" },
  ] as const;

  return (
    <>
      <section className="relative">
        <img
          src={hero}
          alt="Bichi town at sunset"
          width={1600}
          height={800}
          className="h-64 w-full object-cover md:h-80"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-overlay to-transparent" />
        <div className="absolute inset-0 mx-auto flex max-w-6xl flex-col justify-center px-4 text-on-overlay">
          <h1 className="max-w-md text-3xl font-extrabold leading-tight md:text-5xl">
            {t("Find your next Home, Shop or Land in Bichi")}
          </h1>
          <p className="mt-2 flex items-center gap-1.5 text-sm md:text-base">
            <BadgeCheck className="h-4 w-4" /> {t("Agents verified by the association.")}
          </p>
        </div>
      </section>
      <Page>
        <div className="card-base -mt-16 relative z-10 p-4 shadow-lg md:p-6">
          <FilterPanel
            value={f}
            onChange={setF}
            onSearch={() => navigate({ to: "/search", search: compactFilters(f) })}
          />
        </div>

        {sections.map((sec) => {
          const items = all.filter((l) => l.category === sec.category).slice(0, 4);
          return (
            <section key={sec.category}>
              <div className="mt-10 flex items-center justify-between">
                <h2 className="text-xl font-bold">{t(sec.title)}</h2>
                <Link
                  to="/search"
                  search={{ category: sec.category }}
                  className="flex items-center gap-1 text-sm font-semibold text-primary"
                >
                  {t("View all")} <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
              {items.length ? (
                <div className="mt-4 grid gap-4 lg:grid-cols-2">
                  {items.map((l) => (
                    <PropertyCard key={l.id} l={l} />
                  ))}
                </div>
              ) : (
                <p className="mt-4 text-sm text-muted-foreground">
                  {t("No listings found. Try changing your filters.")}
                </p>
              )}
            </section>
          );
        })}
      </Page>
    </>
  );
}
