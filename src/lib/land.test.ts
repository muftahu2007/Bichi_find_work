import { describe, expect, it } from "vitest";
import { landSize, migrateLand, validatePlotSize } from "./land";
import { LISTINGS } from "./data";
import { draftToListing, EMPTY_DRAFT, validate } from "@/components/rf/ListingForm";

const base = {
  ...EMPTY_DRAFT,
  category: "land" as const,
  deal: "sale" as const,
  title: "Two plots",
  price: "100",
  ward: "Bichi",
  areaName: "Zango",
  landmark: "Market",
  description: "Land near the central market.",
  images: ["x"],
  ownerAuthorized: true,
};
const ok = { wards: ["Bichi"], areas: ["Zango"] };

describe("land plot size (free text)", () => {
  it("is required for land", () => {
    expect(validatePlotSize("  ")).toBe("Enter the plot size.");
    expect(validate({ ...base, plotSize: "" }, ok)).toContain("Enter the plot size.");
  });
  it("accepts any wording, no number or unit forced", () => {
    expect(validatePlotSize("Half plot")).toBeNull();
    expect(validatePlotSize("50 × 50 each")).toBeNull();
    expect(validate({ ...base, plotSize: "1 acre" }, ok)).toEqual([]);
  });
  it("allows 100 characters, refuses 101", () => {
    expect(validatePlotSize("a".repeat(100))).toBeNull();
    expect(validatePlotSize("a".repeat(101))).not.toBeNull();
  });
  it("stores and shows the text exactly as typed, without m²", () => {
    const l = draftToListing({ ...base, plotSize: "2 plots, 50 x 100" }, "a1", "2026-10-28");
    expect(landSize(l)).toBe("2 plots, 50 x 100");
    expect("area" in l).toBe(false);
  });
  it("demo land listings use the new sizes", () => {
    const sizes = Object.fromEntries(
      LISTINGS.filter((l) => l.category === "land").map((l) => [l.id, l.plotText]),
    );
    expect(sizes).toEqual({
      l9: "1 plot",
      l10: "2 plots",
      l11: "1 acre",
      l12: "Half plot",
      l15: "1 plot, 50 × 100 feet",
    });
  });
  it("migrates old stored plot fields and removes them", () => {
    const m = migrateLand({
      category: "land",
      plotSize: "1 plot",
      plotCount: 2,
      plotDimensions: ["50 x 50"],
      dimensionUnit: "feet",
    }) as Record<string, unknown>;
    expect(m["plotText"]).toBe("2 plots, 50 x 50 feet");
    expect(["plotSize", "plotCount", "plotDimensions", "dimensionUnit"].some((k) => k in m)).toBe(
      false,
    );
  });
});
