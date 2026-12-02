// DEMO ONLY: simulated server rules for the association admin dashboard.
// Everything lives in this browser's localStorage. A real backend must hash
// passwords server-side, send real emails and enforce these rules there.
import { useSyncExternalStore } from "react";
import { demoHash, isValidPhone, normalizePhone } from "./auth";
import { getToken } from "./api";
import { UNASSIGNED_AREAS, WARDS, type Agent } from "./data";

export type Role = "super" | "admin";
export interface Admin {
  id: string;
  name: string;
  username: string;
  email: string;
  phone?: string;
  role: Role;
  active: boolean;
  pwHash: string;
  mustChangePw: boolean;
  sessionVersion: number;
}
export interface Area { id: string; name: string; active: boolean }
export interface Ward { id: string; name: string; active: boolean; areas: Area[] }
export interface AuditEntry { id: string; at: number; actor: string; action: string; target: string }

export interface AdminState {
  admins: Admin[];
  wards: Ward[];
  /** Areas not yet given a ward. They cannot be chosen anywhere until assigned. */
  unassigned: Area[];
  audit: AuditEntry[];
  association: { call: string; whatsapp: string } | null;
  /** Hashes of the Super Admin's unused recovery codes. */
  recovery: string[];
  loginAttempts: Record<string, { fails: number; lockedUntil: number }>;
  resetTokens: Record<string, { adminId: string; expires: number }>;
  /** Times of recent reset-link requests per lower-cased email (registered or not). */
  resetRequests: Record<string, number[]>;
  session: { adminId: string; version: number } | null;
}

export const DEMO_RECOVERY_CODES = ["K7M2-P9QD", "T4XW-8HNB", "R3VJ-6CZL", "H8QF-2MSE", "W5GY-9KTA"];
const codeHash = (c: string) => demoHash("recovery", c.trim().toUpperCase());
const pwHash = (id: string, pw: string) => demoHash(id, "pw:" + pw);

export function seedAdmin(): AdminState {
  return {
    admins: [
      { id: "ad1", name: "Super Admin", username: "superadmin", email: "sa@example.com", role: "super", active: true, pwHash: pwHash("ad1", "Demo@1234"), mustChangePw: false, sessionVersion: 1 },
      { id: "ad2", name: "Admin B", username: "adminb", email: "adminb@example.com", role: "admin", active: true, pwHash: pwHash("ad2", "Temp@5678"), mustChangePw: true, sessionVersion: 1 },
    ],
    wards: WARDS.map((w, i) => ({
      id: `w${i + 1}`, name: w, active: true,
      // Demo: every seeded area belongs to Bichi ward.
      areas: w === "Bichi" ? UNASSIGNED_AREAS.map((a, j) => ({ id: `ua${j + 1}`, name: a, active: true })) : [],
    })),
    unassigned: [],
    audit: [],
    association: null,
    recovery: DEMO_RECOVERY_CODES.map(codeHash),
    loginAttempts: {},
    resetTokens: {},
    resetRequests: {},
    session: null,
  };
}

// ---------- pure rules (unit tested) ----------

export const ADMIN_MAX_FAILS = 5;
export const ADMIN_LOCK_MS = 15 * 60_000;
export const MSG_BAD_LOGIN = "Username or password not correct";
export const MSG_INACTIVE = "Account not active, contact the Super Admin.";
export const RESET_LINK_MS = 10 * 60_000;
export const RESET_MAX_PER_HOUR = 3;
export const MSG_FORGOT = "If this email is registered, a reset link has been sent";

const COMMON = ["password", "password1", "password123", "12345678", "123456789", "1234567890", "qwerty123", "qwertyuiop", "iloveyou", "admin123", "admin1234", "administrator", "letmein1", "welcome1", "welcome123", "abc12345", "abcd1234", "passw0rd", "p@ssw0rd", "p@ssword", "football", "baseball", "sunshine", "princess", "trustno1", "monkey123", "11111111", "00000000", "87654321"];

export function passwordError(pw: string, confirm: string, username: string): string | null {
  if (pw.length < 8) return "Password must be at least 8 characters";
  const low = pw.toLowerCase();
  if (COMMON.includes(low) || /^(.)\1+$/.test(pw) || "0123456789".includes(low) || "abcdefghijklmnopqrstuvwxyz".includes(low))
    return "Password is too common or obvious";
  if (username.trim() && low.includes(username.trim().toLowerCase())) return "Password must not contain the username";
  if (pw !== confirm) return "Passwords do not match";
  return null;
}

/** Name key for duplicate checks: ignores capitals, hyphens and extra spaces. */
export const placeKey = (n: string) => n.toLowerCase().replace(/[-\s]+/g, " ").trim();

const uid = (p: string, now: number, n: number) => `${p}${now.toString(36)}${n}`;

export function audit(s: AdminState, actor: string, action: string, target: string, now: number): AdminState {
  const e: AuditEntry = { id: uid("ev", now, s.audit.length), at: now, actor, action, target };
  return { ...s, audit: [e, ...s.audit].slice(0, 1000) };
}

export function currentAdmin(s: AdminState): Admin | null {
  if (!s.session) return null;
  const a = s.admins.find((x) => x.id === s.session!.adminId);
  if (!a || !a.active || a.sessionVersion !== s.session.version) return null;
  return a;
}

type R<T = object> = { state: AdminState; error: string | null } & T;

function failAttempt(s: AdminState, key: string, actor: string, now: number): { state: AdminState; lockedUntil: number } {
  const att = s.loginAttempts[key] ?? { fails: 0, lockedUntil: 0 };
  const fails = (att.lockedUntil && att.lockedUntil <= now ? 0 : att.fails) + 1;
  const lockedUntil = fails >= ADMIN_MAX_FAILS ? now + ADMIN_LOCK_MS : 0;
  let state: AdminState = { ...s, loginAttempts: { ...s.loginAttempts, [key]: { fails: lockedUntil ? 0 : fails, lockedUntil } } };
  state = audit(state, actor, "Failed admin sign-in", key || "(blank)", now);
  if (lockedUntil) state = audit(state, actor, "Admin sign-in locked for 15 minutes", key || "(blank)", now);
  return { state, lockedUntil };
}

export function adminLogin(s: AdminState, username: string, pw: string, now: number): R<{ lockedUntil?: number }> {
  const key = username.trim().toLowerCase().slice(0, 40);
  const att = s.loginAttempts[key];
  if (att && att.lockedUntil > now) return { state: s, error: "Too many wrong attempts. Try again in", lockedUntil: att.lockedUntil };
  const a = s.admins.find((x) => x.username === key);
  if (!a || a.pwHash !== pwHash(a.id, pw)) {
    const { state, lockedUntil } = failAttempt(s, key, key || "(blank)", now);
    return lockedUntil ? { state, error: "Too many wrong attempts. Try again in", lockedUntil } : { state, error: MSG_BAD_LOGIN };
  }
  const la = { ...s.loginAttempts };
  delete la[key];
  if (!a.active) return { state: { ...s, loginAttempts: la }, error: MSG_INACTIVE };
  return { state: { ...s, loginAttempts: la, session: { adminId: a.id, version: a.sessionVersion } }, error: null };
}

function patchAdmin(s: AdminState, id: string, p: Partial<Admin>): AdminState {
  return { ...s, admins: s.admins.map((a) => (a.id === id ? { ...a, ...p } : a)) };
}

export function changePassword(s: AdminState, id: string, current: string, pw: string, confirm: string, now: number): R {
  const a = s.admins.find((x) => x.id === id);
  if (!a) return { state: s, error: MSG_BAD_LOGIN };
  if (a.pwHash !== pwHash(id, current)) return { state: failAttempt(s, a.username, a.username, now).state, error: "Current password not correct" };
  const e = passwordError(pw, confirm, a.username);
  if (e) return { state: s, error: e };
  if (pw === current) return { state: s, error: "New password must be different" };
  let state = patchAdmin(s, id, { pwHash: pwHash(id, pw), mustChangePw: false });
  state = audit(state, a.username, a.mustChangePw ? "Changed temporary password (first sign-in)" : "Changed own password", a.username, now);
  return { state, error: null };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ----- agent management (admin pages) -----

export interface AgentInput { name: string; phone: string; code: string; email: string; ward: string }

/** Validation for the add/edit agent form: name and phone required, phone and agent ID unique. */
export function agentFormError(agents: Agent[], d: AgentInput, editingId?: string, admins: Pick<Admin, "email">[] = []): string | null {
  if (d.name.trim().length < 2) return "Enter the agent's name";
  if (!isValidPhone(d.phone)) return "Enter a valid phone number, e.g. 0800 000 0001";
  const p = normalizePhone(d.phone);
  if (agents.some((a) => a.id !== editingId && normalizePhone(a.phone) === p)) return "This phone number is already used";
  const c = d.code.trim().toUpperCase();
  if (!/^[A-Z]{2}-\d{2,4}$/.test(c)) return "Agent ID must look like RF-001";
  if (agents.some((a) => a.id !== editingId && a.code.toUpperCase() === c)) return "This agent ID is already used";
  const em = d.email.trim().toLowerCase();
  if (em && !EMAIL_RE.test(em)) return "Enter a valid email";
  if (em && (agents.some((a) => a.id !== editingId && a.email?.trim().toLowerCase() === em) || admins.some((a) => a.email.trim().toLowerCase() === em)))
    return "This email is already used";
  return null;
}

export interface NewAdmin { name: string; username: string; email: string; phone: string }
export function createAdmin(s: AdminState, actor: Admin, d: NewAdmin, tempPw: string, now: number): R<{ id?: string }> {
  if (actor.role !== "super") return { state: s, error: "Super Admin only" };
  const username = d.username.trim().toLowerCase();
  if (d.name.trim().length < 2) return { state: s, error: "Enter the admin's name" };
  if (!/^[a-z0-9._]{3,30}$/.test(username)) return { state: s, error: "Username: 3–30 letters, numbers, dots or underscores" };
  if (s.admins.some((a) => a.username === username)) return { state: s, error: "This username is already used" };
  if (!EMAIL_RE.test(d.email.trim())) return { state: s, error: "Enter a valid email" };
  if (s.admins.some((a) => a.email.toLowerCase() === d.email.trim().toLowerCase())) return { state: s, error: "This email is already used" };
  const id = uid("ad", now, s.admins.length);
  const a: Admin = { id, name: d.name.trim(), username, email: d.email.trim(), role: "admin", active: true, pwHash: pwHash(id, tempPw), mustChangePw: true, sessionVersion: 1, ...(d.phone.trim() ? { phone: d.phone.trim() } : {}) };
  return { state: audit({ ...s, admins: [...s.admins, a] }, actor.username, "Admin created", username, now), error: null, id };
}

export function setAdminActive(s: AdminState, actor: Admin, id: string, active: boolean, now: number): R {
  if (actor.role !== "super") return { state: s, error: "Super Admin only" };
  const a = s.admins.find((x) => x.id === id);
  if (!a || a.role === "super") return { state: s, error: "The Super Admin cannot be deactivated here" };
  const state = patchAdmin(s, id, { active, sessionVersion: a.sessionVersion + (active ? 0 : 1) });
  return { state: audit(state, actor.username, active ? "Admin reactivated" : "Admin deactivated", a.username, now), error: null };
}

export function changeEmail(s: AdminState, actor: Admin, currentPw: string, email: string, now: number): R {
  if (actor.role !== "super") return { state: s, error: "Super Admin only" };
  if (actor.pwHash !== pwHash(actor.id, currentPw)) return { state: failAttempt(s, actor.username, actor.username, now).state, error: "Password not correct" };
  const e = email.trim();
  if (!EMAIL_RE.test(e)) return { state: s, error: "Enter a valid email" };
  if (s.admins.some((a) => a.id !== actor.id && a.email.toLowerCase() === e.toLowerCase())) return { state: s, error: "This email is already used" };
  const state = patchAdmin(s, actor.id, { email: e });
  return { state: audit(state, actor.username, `Email changed from ${actor.email} to ${e}`, actor.username, now), error: null };
}

export function setAssociation(s: AdminState, actor: Admin, call: string, whatsapp: string, now: number): R {
  if (actor.role !== "super") return { state: s, error: "Super Admin only" };
  const ok = (p: string) => p.replace(/\D/g, "").length >= 10;
  if (!ok(call) || !ok(whatsapp)) return { state: s, error: "Enter valid call and WhatsApp numbers" };
  const old = s.association;
  const state = { ...s, association: { call: call.trim(), whatsapp: whatsapp.trim() } };
  const what = old ? `Association number changed (call ${old.call} → ${call.trim()}, WhatsApp ${old.whatsapp} → ${whatsapp.trim()})` : `Association number set (call ${call.trim()}, WhatsApp ${whatsapp.trim()})`;
  return { state: audit(state, actor.username, what, "Association", now), error: null };
}

export function regenerateCodes(s: AdminState, actor: Admin, pw: string, codes: string[], now: number): R {
  if (actor.role !== "super") return { state: s, error: "Super Admin only" };
  if (actor.pwHash !== pwHash(actor.id, pw)) return { state: failAttempt(s, actor.username, actor.username, now).state, error: "Password not correct" };
  return { state: audit({ ...s, recovery: codes.map(codeHash) }, actor.username, "Recovery codes regenerated", actor.username, now), error: null };
}

export function handover(s: AdminState, actor: Admin, username: string, pw: string, targetId: string, codes: string[], now: number): R {
  if (actor.role !== "super") return { state: s, error: "Super Admin only" };
  if (username.trim().toLowerCase() !== actor.username || actor.pwHash !== pwHash(actor.id, pw))
    return { state: failAttempt(s, actor.username, actor.username, now).state, error: MSG_BAD_LOGIN };
  const t = s.admins.find((a) => a.id === targetId);
  if (!t || !t.active || t.id === actor.id) return { state: s, error: "Choose an active admin" };
  let state: AdminState = { ...s, recovery: codes.map(codeHash), session: null };
  state = patchAdmin(state, actor.id, { role: "admin", active: false, sessionVersion: actor.sessionVersion + 1 });
  state = patchAdmin(state, t.id, { role: "super" });
  state = audit(state, actor.username, "Super Admin role handed over", t.username, now);
  state = audit(state, actor.username, "Admin deactivated", actor.username, now);
  return { state, error: null };
}

export function useRecoveryCode(s: AdminState, code: string, pw: string, confirm: string, now: number): R {
  const sa = s.admins.find((a) => a.role === "super");
  const h = codeHash(code);
  if (!sa || !s.recovery.includes(h)) {
    return { state: failAttempt(s, "recovery-code", "(unknown)", now).state, error: "Recovery code not correct" };
  }
  const e = passwordError(pw, confirm, sa.username);
  if (e) return { state: s, error: e };
  let state = patchAdmin({ ...s, recovery: s.recovery.filter((x) => x !== h) }, sa.id, { pwHash: pwHash(sa.id, pw), mustChangePw: false, active: true, sessionVersion: sa.sessionVersion + 1 });
  state = audit(state, sa.username, "Super Admin recovered with a recovery code", sa.username, now);
  state = audit(state, sa.username, "Password changed (recovery)", sa.username, now);
  return { state, error: null };
}

/** Always returns the same public message. A token is created only for an active admin's email. */
export function requestReset(s: AdminState, email: string, token: string, now: number): { state: AdminState; token: string | null } {
  const key = email.trim().toLowerCase();
  const recent = (s.resetRequests?.[key] ?? []).filter((t) => now - t < 3600_000);
  if (recent.length >= RESET_MAX_PER_HOUR) return { state: audit(s, "(public)", "Reset link limit reached", key || "(blank)", now), token: null };
  s = { ...s, resetRequests: { ...s.resetRequests, [key]: [...recent, now] } };
  const a = s.admins.find((x) => x.active && x.email.toLowerCase() === key);
  if (!a) return { state: s, token: null };
  const state = { ...s, resetTokens: { ...s.resetTokens, [demoHash("token", token)]: { adminId: a.id, expires: now + RESET_LINK_MS } } };
  return { state: audit(state, a.username, "Password reset link requested", a.username, now), token };
}

export function completeReset(s: AdminState, token: string, pw: string, confirm: string, now: number): R {
  const k = demoHash("token", token);
  const t = s.resetTokens[k];
  const a = t && t.expires > now ? s.admins.find((x) => x.id === t.adminId && x.active) : undefined;
  if (!a) return { state: s, error: "This reset link is not valid or has expired" };
  const e = passwordError(pw, confirm, a.username);
  if (e) return { state: s, error: e };
  const rt = { ...s.resetTokens };
  delete rt[k];
  let state = patchAdmin({ ...s, resetTokens: rt }, a.id, { pwHash: pwHash(a.id, pw), mustChangePw: false, sessionVersion: a.sessionVersion + 1 });
  state = audit(state, a.username, "Password changed (email reset link)", a.username, now);
  return { state, error: null };
}

// ----- wards & areas -----

export function addWard(s: AdminState, actor: Admin, name: string, now: number): R {
  const n = name.trim();
  if (n.length < 2) return { state: s, error: "Enter a name" };
  if (s.wards.some((w) => placeKey(w.name) === placeKey(n))) return { state: s, error: "A ward with this name already exists" };
  const w: Ward = { id: uid("w", now, s.wards.length), name: n, active: true, areas: [] };
  return { state: audit({ ...s, wards: [...s.wards, w] }, actor.username, "Ward added", n, now), error: null };
}

export function renameWard(s: AdminState, actor: Admin, id: string, name: string, now: number): R<{ oldName?: string }> {
  const n = name.trim();
  const w = s.wards.find((x) => x.id === id);
  if (!w) return { state: s, error: "Ward not found" };
  if (n.length < 2) return { state: s, error: "Enter a name" };
  if (s.wards.some((x) => x.id !== id && placeKey(x.name) === placeKey(n))) return { state: s, error: "A ward with this name already exists" };
  const state = { ...s, wards: s.wards.map((x) => (x.id === id ? { ...x, name: n } : x)) };
  return { state: audit(state, actor.username, `Ward renamed from ${w.name}`, n, now), error: null, oldName: w.name };
}

export function setWardActive(s: AdminState, actor: Admin, id: string, active: boolean, now: number): R {
  const w = s.wards.find((x) => x.id === id);
  if (!w) return { state: s, error: "Ward not found" };
  const state = { ...s, wards: s.wards.map((x) => (x.id === id ? { ...x, active } : x)) };
  return { state: audit(state, actor.username, active ? "Ward reactivated" : "Ward deactivated", w.name, now), error: null };
}

export function addArea(s: AdminState, actor: Admin, wardId: string, name: string, now: number): R {
  const n = name.trim();
  const w = s.wards.find((x) => x.id === wardId);
  if (!w) return { state: s, error: "Ward not found" };
  if (n.length < 2) return { state: s, error: "Enter a name" };
  if (w.areas.some((a) => placeKey(a.name) === placeKey(n))) return { state: s, error: "This area already exists in the ward" };
  const area: Area = { id: uid("a", now, w.areas.length), name: n, active: true };
  const state = { ...s, wards: s.wards.map((x) => (x.id === wardId ? { ...x, areas: [...x.areas, area] } : x)) };
  return { state: audit(state, actor.username, `Area added in ${w.name}`, n, now), error: null };
}

export function renameArea(s: AdminState, actor: Admin, wardId: string, areaId: string, name: string, now: number): R<{ oldName?: string; ward?: string }> {
  const n = name.trim();
  const w = s.wards.find((x) => x.id === wardId);
  const a = w?.areas.find((x) => x.id === areaId);
  if (!w || !a) return { state: s, error: "Area not found" };
  if (n.length < 2) return { state: s, error: "Enter a name" };
  if (w.areas.some((x) => x.id !== areaId && placeKey(x.name) === placeKey(n))) return { state: s, error: "This area already exists in the ward" };
  const state = { ...s, wards: s.wards.map((x) => (x.id === wardId ? { ...x, areas: x.areas.map((y) => (y.id === areaId ? { ...y, name: n } : y)) } : x)) };
  return { state: audit(state, actor.username, `Area renamed from ${a.name} (${w.name})`, n, now), error: null, oldName: a.name, ward: w.name };
}

export function setAreaActive(s: AdminState, actor: Admin, wardId: string, areaId: string, active: boolean, now: number): R {
  const w = s.wards.find((x) => x.id === wardId);
  const a = w?.areas.find((x) => x.id === areaId);
  if (!w || !a) return { state: s, error: "Area not found" };
  const state = { ...s, wards: s.wards.map((x) => (x.id === wardId ? { ...x, areas: x.areas.map((y) => (y.id === areaId ? { ...y, active } : y)) } : x)) };
  return { state: audit(state, actor.username, active ? `Area reactivated (${w.name})` : `Area deactivated (${w.name})`, a.name, now), error: null };
}

/** Gives an unassigned area its ward. Refused if the ward already has an area with that name. */
export function assignArea(s: AdminState, actor: Admin, areaId: string, wardId: string, now: number): R {
  const a = (s.unassigned ?? []).find((x) => x.id === areaId);
  const w = s.wards.find((x) => x.id === wardId);
  if (!a) return { state: s, error: "Area not found" };
  if (!w) return { state: s, error: "Choose a ward" };
  if (w.areas.some((x) => placeKey(x.name) === placeKey(a.name))) return { state: s, error: "This area already exists in the ward" };
  const state = {
    ...s,
    unassigned: s.unassigned.filter((x) => x.id !== areaId),
    wards: s.wards.map((x) => (x.id === wardId ? { ...x, areas: [...x.areas, a] } : x)),
  };
  return { state: audit(state, actor.username, `Area assigned to ${w.name}`, a.name, now), error: null };
}

/** Wards an agent may pick: active ones, plus the listing's current one when editing. */
export function choosableWards(s: AdminState, keep?: string) {
  return s.wards.filter((w) => w.active || w.name === keep).map((w) => w.name);
}
export function choosableAreas(s: AdminState, ward: string, keep?: string) {
  const w = s.wards.find((x) => x.name === ward);
  return (w?.areas ?? []).filter((a) => (a.active && w!.active) || a.name === keep).map((a) => a.name);
}

// ---------- random secrets (call from event handlers only) ----------

export function randomPin() {
  const b = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(b);
    const p = String(b[0]! % 1_000_000).padStart(6, "0");
    if (!/^(\d)\1{5}$/.test(p) && p !== "123456" && p !== "654321") return p;
  }
}
const ALPH = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const rand = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => ALPH[x % ALPH.length]).join("");
export const randomPassword = () => `${rand(4)}-${rand(4)}@${Math.floor(Math.random() * 90 + 10)}`;
export const randomCodes = () => Array.from({ length: 5 }, () => `${rand(4)}-${rand(4)}`);
export const randomToken = () => rand(24);

// ---------- browser store ----------

export function emptyAdmin(): AdminState {
  return {
    admins: [],
    wards: [],
    unassigned: [],
    audit: [],
    association: null,
    recovery: [],
    loginAttempts: {},
    resetTokens: {},
    resetRequests: {},
    session: null,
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
  if (!getToken()) {
    state = emptyAdmin();
    return;
  }
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) state = { ...emptyAdmin(), ...JSON.parse(raw) };
  } catch { /* ignore */ }
}
export function getAdmin() { load(); return state; }
export function setAdmin(next: AdminState) {
  load();
  state = next;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ }
  subs.forEach((f) => f());
}
const subscribe = (cb: () => void) => {
  subs.add(cb);
  if (!loaded) { load(); cb(); }
  return () => subs.delete(cb);
};
export function useAdmin() { return useSyncExternalStore(subscribe, () => state, () => server); }
export function useAdminReady() { return useSyncExternalStore(subscribe, () => loaded, () => false); }
/** Adds an audit entry from anywhere in the app (agent portal included). */
export function logAudit(actor: string, action: string, target: string) {
  setAdmin(audit(getAdmin(), actor, action, target, Date.now()));
}
export const DEMO_KEYS = ["rentfind-admin-v3", "rentfind-demo-v7", "rentfind-demo-v6", "rentfind-demo-v5", "rentfind-demo-v4", "rentfind-admin-v2", "rentfind-demo-v3", "rentfind-demo-v2", "rentfind-agent-portal-v1", "rentfind-admin-v1", KEY];
