import type { Agent } from "./data";
import { normalizePhone } from "./auth";

/** Finds an agent by public ID (e.g. RF-001) or by phone number. One value is enough. */
export function findAgentForCheck(agents: Agent[], input: string): Agent | undefined {
  const v = input.trim();
  if (!v) return undefined;
  const byCode = agents.find((a) => a.code.toUpperCase() === v.toUpperCase());
  if (byCode) return byCode;
  const digits = v.replace(/\D/g, "");
  if (digits.length < 7) return undefined;
  const n = normalizePhone(v);
  return agents.find((a) => normalizePhone(a.phone) === n);
}
