import type { Listing } from "./data";

export const PLOT_SIZE_MAX = 100;

/** Land size is free text: required, max 100 characters, any wording or unit. */
export function validatePlotSize(text: string): string | null {
  const v = text.trim();
  if (!v) return "Enter the plot size.";
  if (v.length > PLOT_SIZE_MAX) return "Plot size can be at most 100 characters.";
  return null;
}

/** Land size exactly as the agent typed it. */
export function landSize(l: Pick<Listing, "plotText">): string {
  return l.plotText?.trim() ?? "";
}

type Legacy = Partial<{
  plotSize: string;
  plotCount: number;
  plotDimensions: string[];
  dimensionUnit: string;
}>;

/** Converts stored listings from the old plot fields to the single text field, dropping the old fields. */
export function migrateLand<T extends object>(l: T): T {
  const { plotSize, plotCount, plotDimensions, dimensionUnit, ...rest } = l as T & Legacy;
  const r = rest as T & { plotText?: string; category?: string };
  if (r.category === "land" && !r.plotText) {
    const base =
      plotCount && plotCount > 0
        ? `${plotCount} ${plotCount === 1 ? "plot" : "plots"}`
        : (plotSize ?? "");
    const dims = (plotDimensions ?? []).filter(Boolean).join("; ");
    const text = [base, dims && `${dims}${dimensionUnit ? ` ${dimensionUnit}` : ""}`]
      .filter(Boolean)
      .join(", ");
    if (text) r.plotText = text.slice(0, PLOT_SIZE_MAX);
  }
  return r;
}

export const SHOP_SIZE_MAX = 60;

/** Size line for any listing: agent text for land and shops; houses have no size. */
export function listingSize(
  l: Pick<Listing, "category" | "shopSize" | "plotText">,
  t: (s: string) => string = (s) => s,
): string {
  if (l.category === "land") return landSize(l) || t("No size given");
  if (l.category === "shop") return l.shopSize?.trim() || t("Not specified");
  return "";
}

/** Drops the old numeric m² field; a shop's number becomes text like "45 m²". */
export function migrateArea<T extends object>(l: T): T {
  const { area, ...rest } = l as T & { area?: number };
  const r = rest as T & { shopSize?: string; category?: string };
  if (r.category === "shop" && !r.shopSize && typeof area === "number" && area > 0)
    r.shopSize = `${area} m²`;
  return r;
}
