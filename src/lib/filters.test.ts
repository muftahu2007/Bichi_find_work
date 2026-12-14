import { describe, expect, it } from "vitest";
import { LISTINGS } from "./data";
import { applyFilters, DEFAULT_FILTERS } from "./filters";

describe("applyFilters", () => {
  it("shows only the selected category", () => {
    const r = applyFilters(LISTINGS, { ...DEFAULT_FILTERS, category: "land" });
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((l) => l.category === "land")).toBe(true);
  });
  it("filters by rent vs sale", () => {
    const r = applyFilters(LISTINGS, { ...DEFAULT_FILTERS, category: "house", deal: "rent" });
    expect(r.every((l) => l.deal === "rent")).toBe(true);
  });
  it("respects max price", () => {
    const r = applyFilters(LISTINGS, { ...DEFAULT_FILTERS, category: "house", max: "400000" });
    expect(r.every((l) => l.price <= 400000)).toBe(true);
  });
  it("keeps rent and sale apart with no combined listings", () => {
    const sale = applyFilters(LISTINGS, { ...DEFAULT_FILTERS, category: "house", deal: "sale" });
    expect(sale.length).toBeGreaterThan(0);
    expect(sale.every((l) => l.deal === "sale")).toBe(true);
  });
});

import { applyFilters as af2, parseFilters as pf2 } from "./filters";
import { LISTINGS as L2 } from "./data";
describe("area and price period filters", () => {
  it("drops area when no ward is chosen", () => {
    expect(pf2({ area: "Tudun Wada" }).area).toBe("");
  });
  it("keeps period only for rent", () => {
    expect(pf2({ deal: "sale", period: "month" }).period).toBe("");
    expect(pf2({ deal: "rent", period: "month" }).period).toBe("month");
  });
  it("per month returns only monthly rent listings", () => {
    const f = { ...pf2({ category: "shop", deal: "rent", period: "month" }) };
    const r = af2(L2, f);
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((l) => l.deal === "rent" && l.rentPeriod === "month")).toBe(true);
  });
  it("area filter matches listing areaName", () => {
    const l = { ...L2[0]!, ward: "W", areaName: "A1" };
    const other = { ...L2[0]!, id: "x", ward: "W", areaName: "A2" };
    expect(
      af2([l, other], pf2({ category: l.category, ward: "W", area: "A1" })).map((x) => x.id),
    ).toEqual([l.id]);
  });
});
