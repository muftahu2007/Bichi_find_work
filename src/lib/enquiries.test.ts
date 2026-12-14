import { describe, expect, it } from "vitest";
import { ENQUIRY_SEED, LISTINGS, type AgentEnquiry } from "./data";
import { DEDUPE_MS, countPerListing, enquiriesForAgent, newEnquiry } from "./enquiries";

describe("enquiry recording rule (FR-22)", () => {
  it("records a tap as an enquiry against the listing and its agent", () => {
    const e = newEnquiry([], "l1", "a1", "call", "2026-10-30T10:00:00.000Z", "q1");
    expect(e).toEqual({
      id: "q1",
      listingId: "l1",
      agentId: "a1",
      channel: "call",
      at: "2026-10-30T10:00:00.000Z",
    });
  });
  it("counts the same listing + channel once per 60 seconds", () => {
    const base = newEnquiry([], "l1", "a1", "call", "2026-10-30T10:00:00.000Z", "q1")!;
    expect(DEDUPE_MS).toBe(60_000);
    expect(newEnquiry([base], "l1", "a1", "call", "2026-10-30T10:00:59.000Z", "q2")).toBeNull();
    expect(newEnquiry([base], "l1", "a1", "call", "2026-10-30T10:01:00.000Z", "q3")).not.toBeNull();
  });
  it("does not dedupe across channels or listings", () => {
    const base = newEnquiry([], "l1", "a1", "call", "2026-10-30T10:00:00.000Z", "q1")!;
    expect(
      newEnquiry([base], "l1", "a1", "whatsapp", "2026-10-30T10:00:10.000Z", "q2"),
    ).not.toBeNull();
    expect(newEnquiry([base], "l2", "a1", "call", "2026-10-30T10:00:10.000Z", "q3")).not.toBeNull();
  });
  it("shows association enquiries for the listing's agent, own listings only, newest first", () => {
    const list: AgentEnquiry[] = [
      ...ENQUIRY_SEED,
      {
        id: "qx",
        listingId: "l1",
        agentId: "a1",
        channel: "association",
        at: "2026-10-29T09:00:00.000Z",
      },
    ];
    const rows = enquiriesForAgent(list, LISTINGS, "a1");
    expect(rows[0]!.id).toBe("qx");
    expect(rows.every((e) => LISTINGS.find((l) => l.id === e.listingId)?.agentId === "a1")).toBe(
      true,
    );
    expect(rows.some((e) => e.channel === "association")).toBe(true);
    const counts = countPerListing(rows);
    expect(counts.get("l1")).toBe(2);
  });
  it("seeds 6 to 8 recorded enquiries so the page is not empty", () => {
    expect(ENQUIRY_SEED.length).toBeGreaterThanOrEqual(6);
    expect(ENQUIRY_SEED.length).toBeLessThanOrEqual(8);
    expect(ENQUIRY_SEED.every((e) => LISTINGS.some((l) => l.id === e.listingId))).toBe(true);
  });
});
