import type { ContactChannel, Listing } from "./data";
import { isPublic } from "./listingRules";

/** A tap on Call, WhatsApp or the association buttons, kept only in this browser. */
export interface MyContact {
  listingId: string;
  channel: ContactChannel;
  /** ISO time of the tap. */
  at: string;
}

/** Keep the list from growing without limit in browser storage. */
export const MY_CONTACTS_MAX = 200;

/** Every tap is written (no dedupe): this is the visitor's own history, not the agent's count. */
export function addMyContact(list: MyContact[], c: MyContact): MyContact[] {
  return [...list, c].slice(-MY_CONTACTS_MAX);
}

/** One row per contacted listing, showing the latest tap, newest first. */
export function myContactsView(list: MyContact[]): MyContact[] {
  const latest = new Map<string, MyContact>();
  for (const c of list) {
    const prev = latest.get(c.listingId);
    if (!prev || c.at >= prev.at) latest.set(c.listingId, c);
  }
  return [...latest.values()].sort((a, b) => b.at.localeCompare(a.at));
}

/** Saved ids split into listings still public and ones that are now hidden or gone. */
export function splitSaved(saved: string[], listings: Listing[]) {
  const byId = new Map(listings.map((l) => [l.id, l]));
  const visible: Listing[] = [];
  const gone: { id: string; listing?: Listing }[] = [];
  for (const id of saved) {
    const l = byId.get(id);
    if (l && isPublic(l)) visible.push(l);
    else gone.push(l ? { id, listing: l } : { id });
  }
  return { visible, gone };
}
