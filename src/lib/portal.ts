// DEMO ONLY: simulated server rules for the private agent portal.
// Everything lives in this browser's localStorage. A real backend must hash
// PINs/answers server-side and enforce lockouts there.
import { useSyncExternalStore } from "react";
import { demoHash, normalizePhone } from "./auth";
import { getAuthUser, getToken } from "./api";
import type { Agent } from "./data";

export interface Bi { en: string; ha: string }

export const QUESTIONS: Record<number, Bi> = {
  1: { en: "Mother's hometown", ha: "Wane gari ko ƙauye mahaifiyarka ta fito?" },
  2: { en: "Primary school name", ha: "Wace makarantar firamare ka yi?" },
  3: { en: "Childhood neighbourhood", ha: "A wane unguwa ko ƙauye ka girma?" },
  4: { en: "First teacher / mallam", ha: "Wane ne sunan malaminka na farko?" },
  5: { en: "Childhood nickname", ha: "Wane laƙabi ake kiran ka da shi a kuruciya?" },
};

export const MSG = {
  badLogin: { en: "Phone or PIN not correct", ha: "Lamba ko PIN ba daidai ba ne" },
  suspended: { en: "Account not active, contact administrator.", ha: "Asusun ba ya aiki, tuntuɓi shugaba." },
  locked: { en: "Too many wrong PINs. Try again in", ha: "PIN ba daidai ba sau da yawa. Sake gwadawa bayan" },
  resetLocked: { en: "Too many wrong answers. Try again in", ha: "Amsa ba daidai ba sau da yawa. Sake gwadawa bayan" },
  badReset: { en: "Answer or details not correct", ha: "Amsa ko bayanai ba daidai ba ne" },
  pinFormat: { en: "PIN must be exactly 6 digits", ha: "PIN dole ya zama lambobi 6 daidai" },
  pinMismatch: { en: "PINs do not match", ha: "PIN ɗin ba su yi daidai ba" },
  pinObvious: { en: "PIN is too easy to guess", ha: "PIN yana da sauƙin hasashe" },
  pinSameTemp: { en: "New PIN must be different from the temporary PIN", ha: "Sabon PIN dole ya bambanta da na wucin gadi" },
  pinSameOld: { en: "New PIN must be different from the current PIN", ha: "Sabon PIN dole ya bambanta da na yanzu" },
  noQuestion: { en: "Choose a security question", ha: "Zaɓi tambayar tsaro" },
  answerShort: { en: "Answer must be at least 2 characters", ha: "Amsa dole ta kai haruffa 2" },
  answerMismatch: { en: "Type the same answer twice", ha: "Rubuta amsa iri ɗaya sau biyu" },
  badCurrentPin: { en: "Current PIN not correct", ha: "PIN na yanzu ba daidai ba ne" },
} satisfies Record<string, Bi>;

export interface Account {
  pinHash: string;
  mustChangePin: boolean;
  /** Hash of the temporary PIN, so the new PIN can't reuse it. */
  tempHash?: string | undefined;
  question?: number;
  answerHash?: string;
  /** Bumped to end every session for this agent. */
  sessionVersion: number;
}

interface Attempts { fails: number; lockedUntil: number }
interface ResetAttempts { fails: number; lockedUntil: number; locks: number[] }

export interface PortalState {
  accounts: Record<string, Account>;
  loginAttempts: Record<string, Attempts>;
  resetAttempts: Record<string, ResetAttempts>;
  session: { agentId: string; version: number } | null;
}

export const normAnswer = (s: string) => s.trim().toLowerCase();
const ansHash = (id: string, a: string) => demoHash(id, "answer:" + normAnswer(a));

export function seedPortal(): PortalState {
  return {
    accounts: {
      a1: { pinHash: demoHash("a1", "135790"), tempHash: demoHash("a1", "135790"), mustChangePin: true, sessionVersion: 1 },
      a2: { pinHash: demoHash("a2", "482915"), mustChangePin: false, question: 3, answerHash: ansHash("a2", "Sabon Gari"), sessionVersion: 1 },
      a3: { pinHash: demoHash("a3", "482915"), mustChangePin: false, question: 1, answerHash: ansHash("a3", "Bichi"), sessionVersion: 1 },
      a4: { pinHash: demoHash("a4", "482915"), mustChangePin: false, question: 2, answerHash: ansHash("a4", "Bichi"), sessionVersion: 1 },
    },
    loginAttempts: {},
    resetAttempts: {},
    session: null,
  };
}

// ---------- pure rules (unit tested) ----------

export const LOGIN_MAX_FAILS = 5;
export const LOGIN_LOCK_MS = 15 * 60_000;
export const RESET_MAX_FAILS = 3;
export const RESET_LOCK_MS = 30 * 60_000;
export const RESET_LONG_LOCK_MS = 10 * 3600_000;
const DAY = 24 * 3600_000;

export function idKey(identifier: string) {
  const t = identifier.trim().toLowerCase();
  return t.includes("@") ? t : normalizePhone(t);
}

export function findAgent(agents: Agent[], identifier: string) {
  const k = idKey(identifier);
  if (!k) return undefined;
  return agents.find((a) => normalizePhone(a.phone) === k || (a.email && a.email.toLowerCase() === k));
}

/**
 * Key for counting failed logins and forgot-PIN attempts: the agent account
 * (whichever identifier was typed), else the normalised identifier.
 */
export function attemptKey(agents: Agent[], identifier: string) {
  const a = findAgent(agents, identifier);
  return a ? "id:" + a.id : idKey(identifier);
}

export function newPinError(pin: string, confirm: string): Bi | null {
  if (!/^\d{6}$/.test(pin)) return MSG.pinFormat;
  if (/^(\d)\1{5}$/.test(pin) || pin === "123456" || pin === "654321") return MSG.pinObvious;
  if (pin !== confirm) return MSG.pinMismatch;
  return null;
}

export function answerError(q: number | null, a1: string, a2: string): Bi | null {
  if (!q || !QUESTIONS[q]) return MSG.noQuestion;
  if (normAnswer(a1).length < 2) return MSG.answerShort;
  if (normAnswer(a1) !== normAnswer(a2)) return MSG.answerMismatch;
  return null;
}

/** Deterministic look-alike question so unknown numbers can't be detected. */
export function decoyQuestion(identifier: string) {
  return (Number.parseInt(demoHash("decoy", idKey(identifier)), 16) % 5) + 1;
}

export type LoginResult =
  | { ok: true; agentId: string; mustChangePin: boolean }
  | { ok: false; error: Bi; lockedUntil?: number };

export function login(s: PortalState, agents: Agent[], identifier: string, pin: string, now: number): { state: PortalState; result: LoginResult } {
  const key = attemptKey(agents, identifier);
  const att = s.loginAttempts[key] ?? { fails: 0, lockedUntil: 0 };
  if (att.lockedUntil > now) return { state: s, result: { ok: false, error: MSG.locked, lockedUntil: att.lockedUntil } };
  const agent = findAgent(agents, identifier);
  const acc = agent ? s.accounts[agent.id] : undefined;
  if (!agent || !acc || acc.pinHash !== demoHash(agent.id, pin)) {
    const fails = (att.lockedUntil && att.lockedUntil <= now ? 0 : att.fails) + 1;
    const lockedUntil = fails >= LOGIN_MAX_FAILS ? now + LOGIN_LOCK_MS : 0;
    const state = { ...s, loginAttempts: { ...s.loginAttempts, [key]: { fails: lockedUntil ? 0 : fails, lockedUntil } } };
    return { state, result: lockedUntil ? { ok: false, error: MSG.locked, lockedUntil } : { ok: false, error: MSG.badLogin } };
  }
  const cleared = { ...s.loginAttempts };
  delete cleared[key];
  if (agent.status === "suspended") return { state: { ...s, loginAttempts: cleared }, result: { ok: false, error: MSG.suspended } };
  return {
    state: { ...s, loginAttempts: cleared, session: { agentId: agent.id, version: acc.sessionVersion } },
    result: { ok: true, agentId: agent.id, mustChangePin: acc.mustChangePin },
  };
}

export function completeSetup(s: PortalState, agentId: string, pin: string, confirm: string, q: number | null, a1: string, a2: string): { state: PortalState; error: Bi | null } {
  const acc = s.accounts[agentId];
  if (!acc) return { state: s, error: MSG.badLogin };
  const pe = newPinError(pin, confirm);
  if (pe) return { state: s, error: pe };
  if (acc.tempHash === demoHash(agentId, pin)) return { state: s, error: MSG.pinSameTemp };
  const ae = answerError(q, a1, a2);
  if (ae) return { state: s, error: ae };
  const next: Account = { ...acc, pinHash: demoHash(agentId, pin), tempHash: undefined, mustChangePin: false, question: q!, answerHash: ansHash(agentId, a1) };
  return { state: { ...s, accounts: { ...s.accounts, [agentId]: next } }, error: null };
}

/** Question shown on the forgot-PIN screen: real one only for active, set-up accounts. */
export function resetQuestion(s: PortalState, agents: Agent[], identifier: string) {
  const agent = findAgent(agents, identifier);
  const acc = agent ? s.accounts[agent.id] : undefined;
  if (agent && agent.status === "active" && acc && !acc.mustChangePin && acc.question) return acc.question;
  return decoyQuestion(identifier);
}

export type ResetResult = { ok: true } | { ok: false; error: Bi; lockedUntil?: number };

export function resetPin(s: PortalState, agents: Agent[], identifier: string, answer: string, pin: string, confirm: string, now: number): { state: PortalState; result: ResetResult } {
  const key = attemptKey(agents, identifier);
  const att = s.resetAttempts[key] ?? { fails: 0, lockedUntil: 0, locks: [] };
  if (att.lockedUntil > now) return { state: s, result: { ok: false, error: MSG.resetLocked, lockedUntil: att.lockedUntil } };
  const pe = newPinError(pin, confirm);
  if (pe) return { state: s, result: { ok: false, error: pe } };
  const agent = findAgent(agents, identifier);
  const acc = agent ? s.accounts[agent.id] : undefined;
  const valid = agent && agent.status === "active" && acc && !acc.mustChangePin && acc.answerHash === ansHash(agent.id, answer);
  if (!valid) {
    const fails = att.fails + 1;
    let next: ResetAttempts = { ...att, fails };
    if (fails >= RESET_MAX_FAILS) {
      const locks = [...att.locks.filter((t) => now - t < DAY), now];
      next = { fails: 0, locks, lockedUntil: now + (locks.length >= 3 ? RESET_LONG_LOCK_MS : RESET_LOCK_MS) };
    }
    const state = { ...s, resetAttempts: { ...s.resetAttempts, [key]: next } };
    return { state, result: next.lockedUntil > now ? { ok: false, error: MSG.resetLocked, lockedUntil: next.lockedUntil } : { ok: false, error: MSG.badReset } };
  }
  const ra = { ...s.resetAttempts };
  delete ra[key];
  const updated: Account = { ...acc!, pinHash: demoHash(agent!.id, pin), sessionVersion: acc!.sessionVersion + 1 };
  const session = s.session?.agentId === agent!.id ? null : s.session;
  return { state: { ...s, resetAttempts: ra, session, accounts: { ...s.accounts, [agent!.id]: updated } }, result: { ok: true } };
}

export function changePin(s: PortalState, agentId: string, current: string, pin: string, confirm: string): { state: PortalState; error: Bi | null } {
  const acc = s.accounts[agentId];
  if (!acc || acc.pinHash !== demoHash(agentId, current)) return { state: s, error: MSG.badCurrentPin };
  const pe = newPinError(pin, confirm);
  if (pe) return { state: s, error: pe };
  if (pin === current) return { state: s, error: MSG.pinSameOld };
  return { state: { ...s, accounts: { ...s.accounts, [agentId]: { ...acc, pinHash: demoHash(agentId, pin) } } }, error: null };
}

export function changeQuestion(s: PortalState, agentId: string, current: string, q: number | null, a1: string, a2: string): { state: PortalState; error: Bi | null } {
  const acc = s.accounts[agentId];
  if (!acc || acc.pinHash !== demoHash(agentId, current)) return { state: s, error: MSG.badCurrentPin };
  const ae = answerError(q, a1, a2);
  if (ae) return { state: s, error: ae };
  return { state: { ...s, accounts: { ...s.accounts, [agentId]: { ...acc, question: q!, answerHash: ansHash(agentId, a1) } } }, error: null };
}

export function sessionValid(s: PortalState, agents: Agent[]) {
  if (!s.session) return null;
  const agent = agents.find((a) => a.id === s.session!.agentId);
  const acc = agent ? s.accounts[agent.id] : undefined;
  if (!agent || !acc || acc.sessionVersion !== s.session.version) return null;
  return { agent, acc };
}

/**
 * Returns the active agent session from the real Django auth token if present,
 * falling back to the local demo portal session.
 */
export function getActiveAgentSession(s: PortalState, agents: Agent[]): { agent: Agent; acc: Account } | null {
  const token = getToken();
  const user = getAuthUser();
  if (token && user && user.role === "agent") {
    const id = user.agentId || String(user.id ?? "");
    return {
      agent: {
        id,
        code: user.agentId || id,
        name: user.name,
        phone: user.phone || "",
        ...(user.email ? { email: user.email } : {}),
        ward: "",
        status: user.status === "suspended" ? "suspended" : "active",
        joined: "",
      },
      acc: {
        pinHash: "live_session",
        mustChangePin: user.mustChangePin,
        sessionVersion: 1,
      },
    };
  }
  return sessionValid(s, agents);
}

// ---------- browser store ----------

export function emptyPortal(): PortalState {
  return {
    accounts: {},
    loginAttempts: {},
    resetAttempts: {},
    session: null,
  };
}

const KEY = "rentfind-agent-portal-v2";
let state: PortalState = emptyPortal();
const server = state;
let loaded = false;
const subs = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) state = { ...emptyPortal(), ...JSON.parse(raw) };
  } catch { /* ignore */ }
}

export function getPortal() { load(); return state; }
export function setPortal(next: PortalState) {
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
export function usePortal() {
  return useSyncExternalStore(subscribe, () => state, () => server);
}
export function usePortalReady() {
  return useSyncExternalStore(subscribe, () => loaded, () => false);
}
export function portalLogout() {
  setPortal({ ...getPortal(), session: null });
}

/** Step-1 check during setup: the new PIN may not reuse the temporary PIN. */
export function demoTempCheck(s: PortalState, agentId: string, pin: string): Bi | null {
  return s.accounts[agentId]?.tempHash === demoHash(agentId, pin) ? MSG.pinSameTemp : null;
}

/**
 * Admin issues a new temporary PIN: the agent must redo first-login setup,
 * the saved security question is deleted and every session ends.
 */
export function issueTempPin(s: PortalState, agentId: string, pin: string): PortalState {
  const prev = s.accounts[agentId];
  const acc: Account = {
    pinHash: demoHash(agentId, pin),
    tempHash: demoHash(agentId, pin),
    mustChangePin: true,
    sessionVersion: (prev?.sessionVersion ?? 0) + 1,
  };
  return { ...s, accounts: { ...s.accounts, [agentId]: acc }, session: s.session?.agentId === agentId ? null : s.session };
}

export function removeAccount(s: PortalState, agentId: string): PortalState {
  const accounts = { ...s.accounts };
  delete accounts[agentId];
  return { ...s, accounts, session: s.session?.agentId === agentId ? null : s.session };
}

/** True while this agent account is in the 10-hour forgot-PIN lock. */
export function hasLongResetLock(s: PortalState, agentId: string, now: number) {
  const att = s.resetAttempts["id:" + agentId];
  return !!att && att.lockedUntil > now && att.locks.filter((t) => now - t < DAY).length >= 3;
}
