import { describe, expect, it } from "vitest";
import { LISTINGS, type Listing } from "./data";
import { addMyContact, myContactsView, MY_CONTACTS_MAX, splitSaved } from "./myContacts";

describe("myContacts rule", () => {
  it("writes every tap, including repeats", () => {
    let l = addMyContact([], { listingId: "p1", channel: "call", at: "2026-10-30T10:00:00Z" });
    l = addMyContact(l, { listingId: "p1", channel: "call", at: "2026-10-30T10:00:05Z" });
    expect(l).toHaveLength(2);
  });
  it("lists each contacted listing once with its latest tap, newest first", () => {
    const v = myContactsView([
      { listingId: "p1", channel: "call", at: "2026-10-30T10:00:00Z" },
      { listingId: "p2", channel: "association", at: "2026-10-30T11:00:00Z" },
      { listingId: "p1", channel: "whatsapp", at: "2026-10-30T12:00:00Z" },
    ]);
    expect(v).toEqual([
      { listingId: "p1", channel: "whatsapp", at: "2026-10-30T12:00:00Z" },
      { listingId: "p2", channel: "association", at: "2026-10-30T11:00:00Z" },
    ]);
  });
  it("keeps at most the newest entries", () => {
    let l: ReturnType<typeof addMyContact> = [];
    for (let i = 0; i < MY_CONTACTS_MAX + 5; i++)
      l = addMyContact(l, { listingId: "p" + i, channel: "call", at: new Date(i).toISOString() });
    expect(l).toHaveLength(MY_CONTACTS_MAX);
    expect(l[l.length - 1]?.listingId).toBe("p" + (MY_CONTACTS_MAX + 4));
  });
});

describe("saved list", () => {
  const pub = {
    ...LISTINGS[0],
    id: "a",
    status: "published",
    availability: "available",
  } as Listing;
  it("keeps hidden or removed saved listings as 'no longer available' instead of dropping them", () => {
    const r = splitSaved(
      ["a", "b", "c", "gone"],
      [pub, { ...pub, id: "b", availability: "taken" }, { ...pub, id: "c", status: "unpublished" }],
    );
    expect(r.visible.map((l) => l.id)).toEqual(["a"]);
    expect(r.gone.map((g) => g.id)).toEqual(["b", "c", "gone"]);
  });
});
