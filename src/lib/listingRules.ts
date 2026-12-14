import type { Listing } from "./data";

/** How long a removed listing can be restored before it is deleted for good. */
export const UNDO_WINDOW_MS = 10_000;

/** Public search and saved list show only published listings that are not Rented/Sold. Drafts and unpublished stay hidden. */
export function isPublic(l: Listing): boolean {
  return l.status === "published" && l.availability !== "taken";
}

export interface Viewer {
  /** Logged-in agent id, if any. */
  agentId: string | null;
  isAdmin: boolean;
}

/**
 * What a visitor sees when opening a listing's direct link.
 * - "full": the page with contact buttons (public listing, or the owner/an admin managing it)
 * - "unavailable": Rented/Sold notice with no contact buttons
 * - "notfound": missing, or a draft/unpublished listing viewed by someone else
 */
export function listingView(
  l: Listing | undefined,
  v: Viewer,
): "full" | "unavailable" | "notfound" {
  if (!l) return "notfound";
  const manager = v.isAdmin || (!!v.agentId && v.agentId === l.agentId);
  if (manager) return "full";
  if (l.status !== "published") return "notfound";
  if (l.availability === "taken") return "unavailable";
  return "full";
}

export interface PendingRemoval {
  listing: Listing;
  /** Position in the list so Undo puts it back exactly where it was. */
  index: number;
  /** Who removed it, for the audit log. */
  actor: string;
  expiresAt: number;
}

interface WithListings {
  listings: Listing[];
  pendingRemovals: PendingRemoval[];
}

/** Hides the listing at once and keeps an exact copy for the undo window. */
export function startRemoval<S extends WithListings>(
  s: S,
  id: string,
  actor: string,
  now: number,
): S {
  const index = s.listings.findIndex((l) => l.id === id);
  const listing = s.listings[index];
  if (index < 0 || !listing) return s;
  const p: PendingRemoval = { listing, index, actor, expiresAt: now + UNDO_WINDOW_MS };
  return {
    ...s,
    listings: s.listings.filter((l) => l.id !== id),
    pendingRemovals: [...s.pendingRemovals.filter((x) => x.listing.id !== id), p],
  };
}

/** Restores the listing exactly as it was, if the window has not expired. Returns null when it is too late. */
export function undoRemoval<S extends WithListings>(
  s: S,
  id: string,
  now: number,
): { state: S; restored: PendingRemoval } | null {
  const p = s.pendingRemovals.find((x) => x.listing.id === id);
  if (!p || now >= p.expiresAt) return null;
  const listings = [...s.listings];
  listings.splice(Math.min(p.index, listings.length), 0, p.listing);
  return {
    state: { ...s, listings, pendingRemovals: s.pendingRemovals.filter((x) => x !== p) },
    restored: p,
  };
}

/** Makes every expired removal final. The caller logs "Listing removed" for each finalized entry. */
export function finalizeExpired<S extends WithListings & { saved: string[] }>(
  s: S,
  now: number,
): { state: S; finalized: PendingRemoval[] } {
  const finalized = s.pendingRemovals.filter((p) => now >= p.expiresAt);
  if (!finalized.length) return { state: s, finalized };
  const gone = new Set(finalized.map((p) => p.listing.id));
  return {
    // Saved ids are kept so the Saved page can show "No longer available".
    state: { ...s, pendingRemovals: s.pendingRemovals.filter((p) => !gone.has(p.listing.id)) },
    finalized,
  };
}

export const auditTarget = (l: Listing) => `${l.title} (${l.ward})`;
