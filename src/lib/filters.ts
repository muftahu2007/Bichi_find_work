import type { Category, Listing } from "./data";

export interface Filters {
  category: Category;
  q: string;
  ward: string;
  area: string;
  period: "" | "year" | "month";
  deal: "" | "rent" | "sale";
  min: string;
  max: string;
  beds: string;
  baths: string;
  houseType: string;
  shopType: string;
}

export const DEFAULT_FILTERS: Filters = {
  category: "house",
  q: "",
  ward: "",
  area: "",
  period: "",
  deal: "",
  min: "",
  max: "",
  beds: "",
  baths: "",
  houseType: "",
  shopType: "",
};

export function parseFilters(raw: Record<string, unknown>): Filters {
  const str = (k: keyof Filters) => (raw[k] == null ? "" : String(raw[k]));
  const cat = str("category");
  const deal = str("deal");
  const period = str("period");
  return {
    ...DEFAULT_FILTERS,
    q: str("q"),
    ward: str("ward"),
    area: str("ward") ? str("area") : "",
    min: str("min"),
    max: str("max"),
    beds: str("beds"),
    baths: str("baths"),
    houseType: str("houseType"),
    shopType: str("shopType"),
    category: cat === "shop" || cat === "land" ? cat : "house",
    deal: deal === "rent" || deal === "sale" ? deal : "",
    period: deal === "rent" && (period === "year" || period === "month") ? period : "",
  };
}

/** Drop empty values so the URL stays clean. */
export function compactFilters(f: Filters) {
  return Object.fromEntries(Object.entries(f).filter(([, v]) => v !== "")) as Partial<Filters>;
}

export function applyFilters(list: Listing[], f: Filters) {
  const q = f.q.trim().toLowerCase();
  return list.filter((l) => {
    if (l.category !== f.category) return false;
    if (q && !`${l.title} ${l.ward} ${l.landmark} ${l.description}`.toLowerCase().includes(q))
      return false;
    if (f.ward && l.ward !== f.ward) return false;
    if (f.area && l.areaName !== f.area) return false;
    if (f.deal && l.deal !== f.deal) return false;
    if (f.deal === "rent" && f.period && (l.rentPeriod ?? "year") !== f.period) return false;
    if (f.min && l.price < Number(f.min)) return false;
    if (f.max && l.price > Number(f.max)) return false;
    if (f.category === "house") {
      if (f.beds && (l.beds ?? 0) < Number(f.beds)) return false;
      if (f.baths && (l.baths ?? 0) < Number(f.baths)) return false;
      if (f.houseType && l.houseType !== f.houseType) return false;
    }
    if (f.category === "shop") {
      if (f.shopType && l.shopType !== f.shopType) return false;
    }
    return true;
  });
}
