import { describe, expect, it } from "vitest";
import { LISTINGS, HOUSE_TYPES, sizeText } from "./data";
import { listingSize, migrateArea } from "./land";
import { EMPTY_DRAFT, draftToListing, validateFields } from "@/components/rf/ListingForm";
import { cleanListing } from "./store";

const house = {
  ...EMPTY_DRAFT,
  deal: "rent" as const,
  title: "Nice house",
  price: "1000",
  ward: "Bichi",
  areaName: "GRA",
  landmark: "Near mosque",
  beds: "2",
  description: "A good house in a quiet place.",
  ownerAuthorized: true,
  images: ["x"],
};
const ok = { wards: ["Bichi"], areas: ["GRA"] };

describe("house and shop sizes", () => {
  it("houses need no size and no house type", () => {
    expect(validateFields(house, "publish", ok)).toEqual({});
  });
  it("house type list ends with Other", () => {
    expect(HOUSE_TYPES[HOUSE_TYPES.length - 1]).toBe("Other");
  });
  it("shop size is stored exactly as typed, capped at 60 characters", () => {
    const l = draftToListing(
      { ...house, category: "shop", shopType: "Shop", shopSize: "10 × 12 feet" },
      "x",
      "2026-10-28",
    );
    expect(l.shopSize).toBe("10 × 12 feet");
    const long = draftToListing(
      { ...house, category: "shop", shopType: "Shop", shopSize: "a".repeat(80) },
      "x",
      "2026-10-28",
    );
    expect(long.shopSize?.length).toBe(60);
  });
  it("empty shop size shows Not specified on details, nothing on cards", () => {
    expect(listingSize({ category: "shop" })).toBe("Not specified");
    expect(sizeText({ category: "shop" })).toBeNull();
  });
  it("demo shops carry text sizes", () => {
    const s = Object.fromEntries(
      LISTINGS.filter((l) => l.category === "shop").map((l) => [l.id, l.shopSize]),
    );
    expect(s).toEqual({ l6: undefined, l7: "45 m²", l8: "150 m²", l13: undefined, l14: "30 m²" });
  });
  it("migrates old numeric area and removes it", () => {
    const m = migrateArea({ category: "shop", area: 45 }) as Record<string, unknown>;
    expect(m["shopSize"]).toBe("45 m²");
    expect("area" in m).toBe(false);
    const h = cleanListing({ ...LISTINGS[0], area: 120 } as never) as unknown as Record<
      string,
      unknown
    >;
    expect("area" in h).toBe(false);
    expect("shopSize" in h).toBe(false);
  });
});
