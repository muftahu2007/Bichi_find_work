// DEMO ONLY: browser-side agent access rules for the prototype.
// This is not production security — the real backend must hash PINs
// server-side and enforce permissions there.
import type { Agent } from "./data";

export interface Credential {
  /** Demo hash of the agent's 6-digit PIN. The PIN itself is never stored. */
  pinHash?: string;
}

export type Credentials = Record<string, Credential>;

export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("234")) return digits;
  if (digits.startsWith("0")) return "234" + digits.slice(1);
  return digits;
}

export function isValidPhone(raw: string): boolean {
  const n = normalizePhone(raw);
  return n.length >= 10 && n.length <= 15;
}

/** Demo-only hash (FNV-1a). Not cryptographically secure. */
export function demoHash(agentId: string, secret: string): string {
  let h = 0x811c9dc5;
  for (const ch of `${agentId}:${secret}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16);
}

export function pinError(pin: string): string | null {
  if (!pin) return "Enter your 6-digit PIN.";
  if (!/^\d{6}$/.test(pin)) return "PIN must be exactly 6 digits.";
  return null;
}

export function newPinError(pin: string, confirm: string): string | null {
  const e = pinError(pin);
  if (e) return e;
  if (/^(\d)\1{5}$/.test(pin) || pin === "123456" || pin === "654321") return "Choose a PIN that is harder to guess.";
  if (pin !== confirm) return "The two PINs do not match.";
  return null;
}

export function agentCodeError(code: string, agents: Agent[]): string | null {
  const c = code.trim().toUpperCase();
  if (!c) return "Enter the agent ID.";
  if (!/^[A-Z0-9-]{3,20}$/.test(c)) return "Agent ID can use letters, numbers and dashes (3–20 characters).";
  if (agents.some((a) => a.code.toUpperCase() === c)) return "This agent ID is already in use.";
  return null;
}
