import { describe, expect, it } from "vitest";
import { AGENTS, LISTINGS, WARDS, formatListingPrice, plural, shortNaira } from "./data";
import { publicListings, cleanListing } from "./store";
import { publicContact, MANAGED_NOTICE } from "./agentContact";
import { findAgentForCheck } from "./verify";
import { listingSize } from "./land";
import { withCommas } from "@/components/rf/FilterPanel";

describe("RentFind fixes", () => {
  it("adds a short label for large prices", () => {
    expect(shortNaira(25_000_000)).toBe("₦25 million");
    expect(shortNaira(500_000)).toBeNull();
  });
  it("shows a period only on rent listings", () => {
    expect(formatListingPrice({ price: 25_000_000, deal: "sale" })).toBe("₦25,000,000");
    expect(formatListingPrice({ price: 8000, deal: "rent", rentPeriod: "month" } as never)).toBe(
      "₦8,000 / month",
    );
  });
  it("formats filter inputs with thousands separators", () => {
    expect(withCommas("2500000")).toBe("2,500,000");
  });
  it("has at least 4 public shops and land, with unique photos", () => {
    const active = LISTINGS.filter(
      (l) => AGENTS.find((a) => a.id === l.agentId)?.status === "active",
    );
    expect(active.filter((l) => l.category === "shop").length).toBeGreaterThanOrEqual(4);
    expect(active.filter((l) => l.category === "land").length).toBeGreaterThanOrEqual(4);
    const firsts = LISTINGS.map((l) => l.images[0]);
    expect(new Set(firsts).size).toBe(LISTINGS.length);
    expect(LISTINGS.every((l) => (l.deal as string) !== "both")).toBe(true);
  });
  it("lets shops have no size", () => {
    expect(listingSize({ category: "shop" })).toBe("Not specified");
  });
  it("checks agents by ID or phone", () => {
    expect(findAgentForCheck(AGENTS, "rf-001")?.code).toBe("RF-001");
    expect(findAgentForCheck(AGENTS, "0800 000 0002")?.code).toBe("RF-002");
    expect(findAgentForCheck(AGENTS, "RF-999")).toBeUndefined();
    expect(findAgentForCheck(AGENTS, "RF-004")?.status).toBe("suspended");
  });
  it("loads the 11 SRS wards in order", () => {
    expect(WARDS).toEqual([
      "Badume",
      "Bichi",
      "Danzabuwa",
      "Fagolo",
      "Kaukau",
      "Kwamarawa",
      "Kyalli",
      "Muntsira",
      "Saye",
      "Waire",
      "Yallami",
    ]);
  });
  it("has no invented areas on demo listings and no document flags", () => {
    expect(LISTINGS.every((l) => !l.areaName)).toBe(true);
    expect(LISTINGS.every((l) => !("hasDocument" in l))).toBe(true);
  });
  it("converts an old 'both' listing to rent and drops salePrice", () => {
    const old = { ...LISTINGS[0]!, deal: "both", salePrice: 9 } as never;
    const c = cleanListing(old);
    expect(c.deal).toBe("rent");
    expect("salePrice" in c).toBe(false);
  });
  it("keeps a suspended agent's listing public", () => {
    const pub = publicListings({ listings: LISTINGS, agents: AGENTS });
    expect(pub.some((l) => l.title === "Half Plot of Land" && l.agentId === "a4")).toBe(true);
  });
  it("suspended agent: no badge, no phone, association buttons only when a number is set", () => {
    const a4 = AGENTS.find((a) => a.id === "a4")!;
    expect(publicContact(a4, null)).toEqual({
      verified: false,
      agentDigits: null,
      managed: true,
      association: null,
    });
    const c = publicContact(a4, { call: "08031234567", whatsapp: "08031234567" });
    expect(c.association).toEqual({ call: "2348031234567", whatsapp: "2348031234567" });
    const back = publicContact(
      { ...a4, status: "active" },
      { call: "08031234567", whatsapp: "08031234567" },
    );
    expect(back).toMatchObject({ verified: true, managed: false, association: null });
    expect(back.agentDigits).not.toBeNull();
    expect(MANAGED_NOTICE.en).toBe(
      "This property is managed by our association. For more information, contact us.",
    );
  });
  it("shows the Verified Agent badge from status alone (FR-10, FR-45)", () => {
    const a1 = AGENTS.find((a) => a.id === "a1")!;
    expect(publicContact({ ...a1, status: "active" }, null).verified).toBe(true);
    expect(publicContact({ ...a1, status: "suspended" }, null).verified).toBe(false);
    // The stored flag is gone: the badge must follow status, never a `verified` field.
    expect(AGENTS.every((a) => !("verified" in a))).toBe(true);
  });
  it("uses singular for one bed or bath", () => {
    expect(plural(1, "Bed", "Beds")).toBe("Bed");
    expect(plural(2, "Bath", "Baths")).toBe("Baths");
  });
});
