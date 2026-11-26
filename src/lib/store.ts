import { useSyncExternalStore } from "react";
import { AGENTS, LISTINGS, ENQUIRY_SEED, type Agent, type AgentEnquiry, type ContactChannel, type Listing } from "./data";
import { demoHash, type Credentials } from "./auth";
import type { Lang } from "./i18n";
import { migrateArea, migrateLand } from "./land";
import { newEnquiry } from "./enquiries";
import { addMyContact, type MyContact } from "./myContacts";
import { logAudit } from "./admin";
import { auditTarget, finalizeExpired, isPublic, startRemoval, undoRemoval, type PendingRemoval } from "./listingRules";
import { api, transformBackendListing, getToken } from "./api";

export interface State {
  listings: Listing[];
  agents: Agent[];
  /** Recorded enquiries (SRS FR-22). Association taps are recorded against the listing too. */
  enquiries: AgentEnquiry[];
  saved: string[];
  /** Demo credentials: hashes only, never the PIN itself. */
  creds: Credentials;
  /** Logged-in agent id (demo session in this browser). */
  session: string | null;
  lang: Lang;
  /** Removed listings still inside their 10-second undo window. */
  pendingRemovals: PendingRemoval[];
  /** This browser's own contact history for My Enquiries. Seekers have no accounts. */
  myContacts: MyContact[];
}

const KEY = "rentfind-demo-v7";
// Seeded agents a1 and a2 already chose a PIN (unknown to everyone);
// the rest are waiting for the admin to send a setup code.
const SEED_CREDS: Credentials = {
  a1: { pinHash: demoHash("a1", "908172") },
  a2: { pinHash: demoHash("a2", "561029") },
};
const initial: State = {
  listings: LISTINGS.map((l) => cleanListing({ ...l, ownerAuthorized: true })),
  agents: AGENTS,
  enquiries: ENQUIRY_SEED,
  saved: [],
  creds: SEED_CREDS,
  session: null,
  lang: "en",
  pendingRemovals: [],
  myContacts: [],
};
let state: State = initial;
let loaded = false;
const subs = new Set<() => void>();

/** Rent/Sale only, no document flag. Any old "both" listing becomes a rent listing. */
export function cleanListing(l: Listing): Listing {
  const { salePrice: _sp, hasDocument: _hd, ...rest } = l as Listing & { salePrice?: number; hasDocument?: boolean };
  const out = migrateArea(migrateLand(rest));
  return (out.deal as string) === "both" ? { ...out, deal: "rent" } : out;
}

function migrate(raw: Partial<State>): State {
  const agents = (raw.agents ?? initial.agents).map((a, i) => ({
    ...a,
    code: a.code ?? AGENTS.find((s) => s.id === a.id)?.code ?? `RF-${String(100 + i)}`,
  }));
  // Refresh demo photos on seeded listings and add any new demo listings.
  const seed = new Map(LISTINGS.map((l) => [l.id, l]));
  const saved = (raw.listings ?? initial.listings).map((l) => {
    const s = seed.get(l.id);
    return s && l.images.some((src) => typeof src === "string" && src.startsWith("/")) ? { ...l, images: s.images } : l;
  });
  const have = new Set(saved.map((l) => l.id));
  const listings = [...saved, ...initial.listings.filter((l) => !have.has(l.id))].map(cleanListing);
  return { ...initial, ...raw, agents, listings, creds: { ...SEED_CREDS, ...(raw.creds ?? {}) } };
}

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) state = migrate(JSON.parse(raw));
  } catch {
    /* ignore */
  }
  // Page closed or reloaded during an undo window: finish any removal whose window has expired.
  queueMicrotask(() => {
    actions.finalizeRemovals();
    actions.syncWithBackend().catch(() => {});
  });
}

function set(fn: (s: State) => State) {
  load();
  state = fn(state);
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // L1 FIX: Surface the storage-full error to the user instead of silently failing.
    // This prevents invisible data loss when localStorage is full.
    console.error('[RentFind] localStorage is full — state could not be saved. Clear browser storage and reload.');
    // Dispatch a custom event so the UI layer can show a toast/banner
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('rentfind:storage-full'));
    }
  }
  subs.forEach((f) => f());
}

const subscribe = (cb: () => void) => {
  subs.add(cb);
  if (!loaded) {
    load();
    cb();
  }
  return () => subs.delete(cb);
};

export function useStore() {
  return useSyncExternalStore(subscribe, () => state, () => initial);
}

/** False during the first server/hydration render, true once browser data is loaded. */
export function useStoreReady() {
  return useSyncExternalStore(subscribe, () => loaded, () => false);
}

export function getState() {
  load();
  return state;
}

export const actions = {
  setLang: (lang: Lang) => set((s) => ({ ...s, lang })),
  toggleSaved: (id: string) =>
    set((s) => ({ ...s, saved: s.saved.includes(id) ? s.saved.filter((x) => x !== id) : [...s.saved, id] })),
  /** Saves a listing for the given agent. Refuses to overwrite another agent's listing. */
  upsertListing: (l: Listing, agentId: string): boolean => {
    const existing = getState().listings.find((x) => x.id === l.id);
    if (existing && existing.agentId !== agentId) return false;
    const agent = getState().agents.find((a) => a.id === agentId);
    if (!agent || agent.status === "suspended") return false;
    const own = { ...l, agentId };
    set((s) => ({
      ...s,
      listings: existing ? s.listings.map((x) => (x.id === l.id ? own : x)) : [own, ...s.listings],
    }));
    return true;
  },
  setListingStatus: (id: string, status: Listing["status"]) =>
    set((s) => ({ ...s, listings: s.listings.map((x) => (x.id === id ? { ...x, status } : x)) })),
  setAvailability: (id: string, availability: Listing["availability"]) =>
    set((s) => ({ ...s, listings: s.listings.map((x) => (x.id === id ? { ...x, availability } : x)) })),
  /** Hides the listing at once; it is deleted for good when the undo window ends. */
  removeListing: (id: string, actor: string) => {
    set((s) => startRemoval(s, id, actor, Date.now()));
    const numId = parseInt(id, 10);
    if (!isNaN(numId) && getToken()) {
      api.agent.deleteListing(numId).catch(() => {});
    }
  },
  /** Restores a removed listing exactly as it was. False if the window has passed. */
  undoRemoveListing: (id: string): boolean => {
    const r = undoRemoval(getState(), id, Date.now());
    if (!r) return false;
    set(() => r.state);
    logAudit(r.restored.actor, "Listing removal undone", auditTarget(r.restored.listing));
    const numId = parseInt(id, 10);
    if (!isNaN(numId) && getToken()) {
      api.agent.undoRemoveListing(numId).catch(() => {});
    }
    return true;
  },
  /** Makes expired removals final and records them in the audit log. */
  finalizeRemovals: () => {
    const r = finalizeExpired(getState(), Date.now());
    if (!r.finalized.length) return;
    set(() => r.state);
    r.finalized.forEach((p) => logAudit(p.actor, "Listing removed", auditTarget(p.listing)));
  },
  addAgent: (a: Agent) => set((s) => ({ ...s, agents: [a, ...s.agents], creds: { ...s.creds, [a.id]: {} } })),
  updateAgent: (id: string, p: Partial<Agent>) =>
    set((s) => ({ ...s, agents: s.agents.map((a) => (a.id === id ? { ...a, ...p } : a)) })),
  /** Removes the agent and all their listings. */
  removeAgent: (id: string) =>
    set((s) => {
      const gone = new Set(s.listings.filter((l) => l.agentId === id).map((l) => l.id));
      return { ...s, agents: s.agents.filter((a) => a.id !== id), listings: s.listings.filter((l) => !gone.has(l.id)), saved: s.saved.filter((x) => !gone.has(x)) };
    }),
  /** Keeps existing listings in step when an admin renames a ward or area. */
  renamePlace: (kind: "ward" | "area", oldName: string, name: string, ward?: string) =>
    set((s) => ({
      ...s,
      agents: kind === "ward" ? s.agents.map((a) => (a.ward === oldName ? { ...a, ward: name } : a)) : s.agents,
      listings: s.listings.map((l) =>
        kind === "ward" ? (l.ward === oldName ? { ...l, ward: name } : l) : l.ward === ward && l.areaName === oldName ? { ...l, areaName: name } : l,
      ),
    })),
  setAgentStatus: (id: string, status: Agent["status"]) =>
    set((s) => ({ ...s, agents: s.agents.map((a) => (a.id === id ? { ...a, status } : a)) })),
  setPin: (agentId: string, pin: string) =>
    set((s) => ({ ...s, creds: { ...s.creds, [agentId]: { pinHash: demoHash(agentId, pin) } } })),
  login: (agentId: string) => set((s) => ({ ...s, session: agentId })),
  logout: () => set((s) => ({ ...s, session: null })),
  /** Records an enquiry on a listing tap (SRS FR-22). Deduped to once per listing + channel per 60 seconds. Never blocks the link. */
  recordEnquiry: (listingId: string, channel: ContactChannel) => {
    const listing = getState().listings.find((l) => l.id === listingId);
    if (!listing) return;
    const at = new Date().toISOString();
    set((s) => {
      const e = newEnquiry(s.enquiries, listingId, listing.agentId, channel, at, "q" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
      const myContacts = addMyContact(s.myContacts ?? [], { listingId, channel, at });
      return e ? { ...s, myContacts, enquiries: [...s.enquiries, e] } : { ...s, myContacts };
    });

    // Also persist enquiry to Django backend if listing has a numeric ID
    const numId = parseInt(listingId, 10);
    if (!isNaN(numId)) {
      api.public.recordEnquiry({
        listing: numId,
        contact_method: channel,
        seeker_fingerprint: typeof window !== "undefined" ? window.navigator.userAgent : undefined,
      }).catch(() => {
        /* silent fallback in demo mode or offline */
      });
    }
  },
  /** Pulls live listings from Django backend if running */
  syncWithBackend: async () => {
    try {
      const backendListings = await api.public.getListings();
      if (backendListings && Array.isArray(backendListings) && backendListings.length > 0) {
        const transformed = backendListings.map(transformBackendListing);
        // M5 FIX: Merge backend listings with local ones instead of a full replace.
        // This prevents local agent edits or unsaved listings from being wiped when the
        // backend returns a different set (e.g., after a migration or partial sync).
        set((s) => {
          const backendIds = new Set(transformed.map((t) => t.id));
          const localOnly = s.listings.filter((l) => !backendIds.has(l.id));
          return { ...s, listings: [...transformed, ...localOnly] };
        });
      }
    } catch {
      /* offline fallback: keep existing listings */
    }
  },
  clearMyContacts: () => set((s) => ({ ...s, myContacts: [] })),
  removeSaved: (id: string) => set((s) => ({ ...s, saved: s.saved.filter((x) => x !== id) })),
  reset: () => set(() => initial),
};

/** Listings visible to the public: published and not taken. A suspended agent's listings stay visible (managed by the association). */
export function publicListings(s: Pick<State, "listings" | "agents">) {
  return s.listings.filter(isPublic);
}
