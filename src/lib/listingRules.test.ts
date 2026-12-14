import { describe, expect, it } from "vitest";
import { LISTINGS, type Listing } from "./data";
import {
  finalizeExpired,
  isPublic,
  listingView,
  startRemoval,
  undoRemoval,
  UNDO_WINDOW_MS,
} from "./listingRules";

const base = { ...LISTINGS[0], status: "published", availability: "available" } as Listing;
const taken = { ...base, availability: "taken" } as Listing;
const visitor = { agentId: null, isAdmin: false };

describe("taken (Rented/Sold) rule", () => {
  it("is hidden from public search and saved list", () => {
    expect(isPublic(base)).toBe(true);
    expect(isPublic(taken)).toBe(false);
  });
  it("shows the no-longer-available notice to visitors on a direct link", () => {
    expect(listingView(taken, visitor)).toBe("unavailable");
    expect(listingView(taken, { agentId: "someone-else", isAdmin: false })).toBe("unavailable");
  });
  it("stays fully visible to the owning agent and admins", () => {
    expect(listingView(taken, { agentId: taken.agentId, isAdmin: false })).toBe("full");
    expect(listingView(taken, { agentId: null, isAdmin: true })).toBe("full");
  });
  it("drafts stay hidden from the public but visible to their agent and admins", () => {
    const draft = { ...base, status: "draft" } as Listing;
    expect(isPublic(draft)).toBe(false);
    expect(listingView(draft, visitor)).toBe("notfound");
    expect(listingView(draft, { agentId: draft.agentId, isAdmin: false })).toBe("full");
    expect(listingView(draft, { agentId: null, isAdmin: true })).toBe("full");
  });
});

describe("removal undo window", () => {
  const s0 = {
    listings: [base, { ...taken, id: "x2" }, { ...base, id: "x3" }],
    pendingRemovals: [],
    saved: ["x2"],
  };
  const t0 = 1_000_000;

  it("window is 10 seconds", () => expect(UNDO_WINDOW_MS).toBe(10_000));

  it("hides the listing at once", () => {
    const s = startRemoval(s0, "x2", "admin", t0);
    expect(s.listings.map((l) => l.id)).toEqual([base.id, "x3"]);
  });

  it("undo within 10 seconds restores the listing exactly, including status and position", () => {
    const s = startRemoval(s0, "x2", "admin", t0);
    const r = undoRemoval(s, "x2", t0 + 9_999)!;
    expect(r.state.listings).toEqual(s0.listings);
    expect(r.state.listings[1]?.availability).toBe("taken");
    expect(r.state.pendingRemovals).toHaveLength(0);
  });

  it("undo after 10 seconds is refused", () => {
    const s = startRemoval(s0, "x2", "admin", t0);
    expect(undoRemoval(s, "x2", t0 + 10_000)).toBeNull();
  });

  it("is not final before 10 seconds and is final at 10 seconds (also on a later load)", () => {
    const s = startRemoval(s0, "x2", "admin", t0);
    expect(finalizeExpired(s, t0 + 9_999).finalized).toHaveLength(0);
    const r = finalizeExpired(s, t0 + 60_000);
    expect(r.finalized.map((p) => p.listing.id)).toEqual(["x2"]);
    expect(r.state.pendingRemovals).toHaveLength(0);
    expect(r.state.listings.some((l) => l.id === "x2")).toBe(false);
    expect(undoRemoval(r.state, "x2", t0 + 1)).toBeNull();
  });
});
