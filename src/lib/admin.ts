// Admin-facing directory and settings state; authentication is Django-backed.
import { useSyncExternalStore } from "react";
import { isValidPhone, normalizePhone } from "./auth";
import { getAuthUser, getToken } from "./api";
import type { Agent } from "./data";

export type Role = "super" | "admin";
export interface Admin {
  id: string;
  name: string;
  username: string;
  email: string;
  phone?: string;
  role: Role;
  active: boolean;
  mustChangePw: boolean;
}
export interface Area {
  id: string;
  name: string;
  active: boolean;
}
export interface Ward {
  id: string;
  name: string;
  active: boolean;
  areas: Area[];
}
export interface AuditEntry {
  id: string;
  at: number;
  actor: string;
  action: string;
  target: string;
}

export interface AdminState {
  admins: Admin[];
  wards: Ward[];
  /** Areas not yet given a ward. They cannot be chosen anywhere until assigned. */
  unassigned: Area[];
  audit: AuditEntry[];
  association: { call: string; whatsapp: string } | null;
}

// ---------- pure rules (unit tested) ----------

export const MSG_FORGOT = "If this email is registered, a reset link has been sent";

const COMMON = [
  "password",
  "password1",
  "password123",
  "12345678",
  "123456789",
  "1234567890",
  "qwerty123",
  "qwertyuiop",
  "iloveyou",
  "admin123",
  "admin1234",
  "administrator",
  "letmein1",
  "welcome1",
  "welcome123",
  "abc12345",
  "abcd1234",
  "passw0rd",
  "p@ssw0rd",
  "p@ssword",
  "football",
  "baseball",
  "sunshine",
  "princess",
  "trustno1",
  "monkey123",
  "11111111",
  "00000000",
  "87654321",
];

export function passwordError(pw: string, confirm: string, username: string): string | null {
  if (pw.length < 8) return "Password must be at least 8 characters";
  const low = pw.toLowerCase();
  if (
    COMMON.includes(low) ||
    /^(.)\1+$/.test(pw) ||
    "0123456789".includes(low) ||
    "abcdefghijklmnopqrstuvwxyz".includes(low)
  )
    return "Password is too common or obvious";
  if (username.trim() && low.includes(username.trim().toLowerCase()))
    return "Password must not contain the username";
  if (pw !== confirm) return "Passwords do not match";
  return null;
}

/** Name key for duplicate checks: ignores capitals, hyphens and extra spaces. */
export const placeKey = (n: string) =>
  n
    .toLowerCase()
    .replace(/[-\s]+/g, " ")
    .trim();

const uid = (p: string, now: number, n: number) => `${p}${now.toString(36)}${n}`;

export function audit(
  s: AdminState,
  actor: string,
  action: string,
  target: string,
  now: number,
): AdminState {
  const e: AuditEntry = { id: uid("ev", now, s.audit.length), at: now, actor, action, target };
  return { ...s, audit: [e, ...s.audit].slice(0, 1000) };
}

export function currentAdmin(): Admin | null {
  const user = getToken() ? getAuthUser() : null;
  if (!user || (user.role !== "admin" && user.role !== "super_admin") || user.status !== "active")
    return null;
  return {
    id: String(user.id ?? user.username ?? ""),
    name: user.name,
    username: user.username || "",
    email: user.email || "",
    role: user.role === "super_admin" ? "super" : "admin",
    active: true,
    mustChangePw: user.mustChangePin,
  };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ----- agent management (admin pages) -----

export interface AgentInput {
  name: string;
  phone: string;
  code: string;
  email: string;
  ward: string;
}

/** Validation for the add/edit agent form: name and phone required, phone and agent ID unique. */
export function agentFormError(
  agents: Agent[],
  d: AgentInput,
  editingId?: string,
  admins: Pick<Admin, "email">[] = [],
): string | null {
  if (d.name.trim().length < 2) return "Enter the agent's name";
  if (!isValidPhone(d.phone)) return "Enter a valid phone number, e.g. 0800 000 0001";
  const p = normalizePhone(d.phone);
  if (agents.some((a) => a.id !== editingId && normalizePhone(a.phone) === p))
    return "This phone number is already used";
  const c = d.code.trim().toUpperCase();
  if (!/^[A-Z]{2}-\d{2,4}$/.test(c)) return "Agent ID must look like RF-001";
  if (agents.some((a) => a.id !== editingId && a.code.toUpperCase() === c))
    return "This agent ID is already used";
  const em = d.email.trim().toLowerCase();
  if (em && !EMAIL_RE.test(em)) return "Enter a valid email";
  if (
    em &&
    (agents.some((a) => a.id !== editingId && a.email?.trim().toLowerCase() === em) ||
      admins.some((a) => a.email.trim().toLowerCase() === em))
  )
    return "This email is already used";
  return null;
}

type R<T = object> = { state: AdminState; error: string | null } & T;

// ----- wards & areas -----

export function addWard(s: AdminState, actor: Admin, name: string, now: number): R {
  const n = name.trim();
  if (n.length < 2) return { state: s, error: "Enter a name" };
  if (s.wards.some((w) => placeKey(w.name) === placeKey(n)))
    return { state: s, error: "A ward with this name already exists" };
  const w: Ward = { id: uid("w", now, s.wards.length), name: n, active: true, areas: [] };
  return {
    state: audit({ ...s, wards: [...s.wards, w] }, actor.username, "Ward added", n, now),
    error: null,
  };
}

export function renameWard(
  s: AdminState,
  actor: Admin,
  id: string,
  name: string,
  now: number,
): R<{ oldName?: string }> {
  const n = name.trim();
  const w = s.wards.find((x) => x.id === id);
  if (!w) return { state: s, error: "Ward not found" };
  if (n.length < 2) return { state: s, error: "Enter a name" };
  if (s.wards.some((x) => x.id !== id && placeKey(x.name) === placeKey(n)))
    return { state: s, error: "A ward with this name already exists" };
  const state = { ...s, wards: s.wards.map((x) => (x.id === id ? { ...x, name: n } : x)) };
  return {
    state: audit(state, actor.username, `Ward renamed from ${w.name}`, n, now),
    error: null,
    oldName: w.name,
  };
}

export function setWardActive(
  s: AdminState,
  actor: Admin,
  id: string,
  active: boolean,
  now: number,
): R {
  const w = s.wards.find((x) => x.id === id);
  if (!w) return { state: s, error: "Ward not found" };
  const state = { ...s, wards: s.wards.map((x) => (x.id === id ? { ...x, active } : x)) };
  return {
    state: audit(
      state,
      actor.username,
      active ? "Ward reactivated" : "Ward deactivated",
      w.name,
      now,
    ),
    error: null,
  };
}

export function addArea(s: AdminState, actor: Admin, wardId: string, name: string, now: number): R {
  const n = name.trim();
  const w = s.wards.find((x) => x.id === wardId);
  if (!w) return { state: s, error: "Ward not found" };
  if (n.length < 2) return { state: s, error: "Enter a name" };
  if (w.areas.some((a) => placeKey(a.name) === placeKey(n)))
    return { state: s, error: "This area already exists in the ward" };
  const area: Area = { id: uid("a", now, w.areas.length), name: n, active: true };
  const state = {
    ...s,
    wards: s.wards.map((x) => (x.id === wardId ? { ...x, areas: [...x.areas, area] } : x)),
  };
  return { state: audit(state, actor.username, `Area added in ${w.name}`, n, now), error: null };
}

export function renameArea(
  s: AdminState,
  actor: Admin,
  wardId: string,
  areaId: string,
  name: string,
  now: number,
): R<{ oldName?: string; ward?: string }> {
  const n = name.trim();
  const w = s.wards.find((x) => x.id === wardId);
  const a = w?.areas.find((x) => x.id === areaId);
  if (!w || !a) return { state: s, error: "Area not found" };
  if (n.length < 2) return { state: s, error: "Enter a name" };
  if (w.areas.some((x) => x.id !== areaId && placeKey(x.name) === placeKey(n)))
    return { state: s, error: "This area already exists in the ward" };
  const state = {
    ...s,
    wards: s.wards.map((x) =>
      x.id === wardId
        ? { ...x, areas: x.areas.map((y) => (y.id === areaId ? { ...y, name: n } : y)) }
        : x,
    ),
  };
  return {
    state: audit(state, actor.username, `Area renamed from ${a.name} (${w.name})`, n, now),
    error: null,
    oldName: a.name,
    ward: w.name,
  };
}

export function setAreaActive(
  s: AdminState,
  actor: Admin,
  wardId: string,
  areaId: string,
  active: boolean,
  now: number,
): R {
  const w = s.wards.find((x) => x.id === wardId);
  const a = w?.areas.find((x) => x.id === areaId);
  if (!w || !a) return { state: s, error: "Area not found" };
  const state = {
    ...s,
    wards: s.wards.map((x) =>
      x.id === wardId
        ? { ...x, areas: x.areas.map((y) => (y.id === areaId ? { ...y, active } : y)) }
        : x,
    ),
  };
  return {
    state: audit(
      state,
      actor.username,
      active ? `Area reactivated (${w.name})` : `Area deactivated (${w.name})`,
      a.name,
      now,
    ),
    error: null,
  };
}

/** Gives an unassigned area its ward. Refused if the ward already has an area with that name. */
export function assignArea(
  s: AdminState,
  actor: Admin,
  areaId: string,
  wardId: string,
  now: number,
): R {
  const a = (s.unassigned ?? []).find((x) => x.id === areaId);
  const w = s.wards.find((x) => x.id === wardId);
  if (!a) return { state: s, error: "Area not found" };
  if (!w) return { state: s, error: "Choose a ward" };
  if (w.areas.some((x) => placeKey(x.name) === placeKey(a.name)))
    return { state: s, error: "This area already exists in the ward" };
  const state = {
    ...s,
    unassigned: s.unassigned.filter((x) => x.id !== areaId),
    wards: s.wards.map((x) => (x.id === wardId ? { ...x, areas: [...x.areas, a] } : x)),
  };
  return {
    state: audit(state, actor.username, `Area assigned to ${w.name}`, a.name, now),
    error: null,
  };
}

/** Wards an agent may pick: active ones, plus the listing's current one when editing. */
export function choosableWards(s: AdminState, keep?: string) {
  return s.wards.filter((w) => w.active || w.name === keep).map((w) => w.name);
}
export function choosableAreas(s: AdminState, ward: string, keep?: string) {
  const w = s.wards.find((x) => x.name === ward);
  return (w?.areas ?? [])
    .filter((a) => (a.active && w!.active) || a.name === keep)
    .map((a) => a.name);
}

// ---------- browser store ----------

export function emptyAdmin(): AdminState {
  return {
    admins: [],
    wards: [],
    unassigned: [],
    audit: [],
    association: null,
  };
}

const KEY = "rentfind-admin-v4";
let state: AdminState = emptyAdmin();
const server = state;
let loaded = false;
const subs = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Omit<Partial<AdminState>, "admins"> & {
        admins?: Array<Admin & { pwHash?: unknown; sessionVersion?: unknown }>;
        recovery?: unknown;
        loginAttempts?: unknown;
        resetTokens?: unknown;
        resetRequests?: unknown;
        session?: unknown;
      };
      const {
        recovery: _recovery,
        loginAttempts: _loginAttempts,
        resetTokens: _resetTokens,
        resetRequests: _resetRequests,
        session: _session,
        ...persisted
      } = parsed;
      const admins = (persisted.admins ?? []).map(
        ({ pwHash: _pwHash, sessionVersion: _sessionVersion, ...admin }) => admin,
      );
      const migrated = { ...emptyAdmin(), ...persisted, admins };
      if (
        "recovery" in parsed ||
        "loginAttempts" in parsed ||
        "resetTokens" in parsed ||
        "resetRequests" in parsed ||
        "session" in parsed ||
        parsed.admins?.some((admin) => "pwHash" in admin || "sessionVersion" in admin)
      ) {
        localStorage.setItem(KEY, JSON.stringify(migrated));
      }
      state = getToken() ? migrated : emptyAdmin();
    }
  } catch {
    /* ignore */
  }
  try {
    localStorage.removeItem("rentfind-agent-portal-v2");
  } catch {
    /* ignore */
  }
}
export function getAdmin() {
  load();
  return state;
}
export function setAdmin(next: AdminState) {
  load();
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignore */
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
export function useAdmin() {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => server,
  );
}
export function useAdminReady() {
  return useSyncExternalStore(
    subscribe,
    () => loaded,
    () => false,
  );
}
/** Adds an audit entry from anywhere in the app (agent portal included). */
export function logAudit(actor: string, action: string, target: string) {
  setAdmin(audit(getAdmin(), actor, action, target, Date.now()));
}
