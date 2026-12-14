import type { AgentEnquiry, ContactChannel, Listing } from "./data";

/** Same listing + same channel from this browser is counted once per 60 seconds (SRS FR-22). */
export const DEDUPE_MS = 60_000;

/**
 * The recording rule: one enquiry per listing + channel, at most once per 60 seconds.
 * Returns the new enquiry, or null when this tap is a double count.
 */
export function newEnquiry(
  existing: AgentEnquiry[],
  listingId: string,
  agentId: string,
  channel: ContactChannel,
  at: string,
  id: string,
): AgentEnquiry | null {
  const now = Date.parse(at);
  const duplicate = existing.some(
    (e) =>
      e.listingId === listingId &&
      e.channel === channel &&
      Number.isFinite(Date.parse(e.at)) &&
      now - Date.parse(e.at) < DEDUPE_MS,
  );
  if (duplicate) return null;
  return { id, listingId, agentId, channel, at };
}

/** Enquiries for one agent's own listings (association enquiries included), newest first. */
export function enquiriesForAgent(
  enquiries: AgentEnquiry[],
  listings: Pick<Listing, "id" | "agentId">[],
  agentId: string,
): AgentEnquiry[] {
  const own = new Set(listings.filter((l) => l.agentId === agentId).map((l) => l.id));
  return enquiries.filter((e) => own.has(e.listingId)).sort((a, b) => b.at.localeCompare(a.at));
}

/** Enquiry count per listing id, for the per-listing summary. */
export function countPerListing(enquiries: AgentEnquiry[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const e of enquiries) counts.set(e.listingId, (counts.get(e.listingId) ?? 0) + 1);
  return counts;
}
