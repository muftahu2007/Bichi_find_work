import { normalizePhone } from "./auth";
import type { Agent } from "./data";

export const MANAGED_NOTICE = {
  en: "This property is managed by our association. For more information, contact us.",
  ha: "Wannan dukiya tana ƙarƙashin ƙungiyarmu. Domin samun ƙarin bayani, a tuntuɓe mu.",
};

export interface PublicContact {
  /** Show the "Verified Agent" badge. */
  verified: boolean;
  /** Agent's phone digits for Call/WhatsApp, or null when hidden. */
  agentDigits: string | null;
  /** True when the association manages the listing (agent suspended). */
  managed: boolean;
  /** Association call/WhatsApp digits; null when not managed or no number set. */
  association: { call: string; whatsapp: string } | null;
}

/** Calculated from the agent's current status every time it is shown. */
export function publicContact(
  agent: Agent | undefined,
  association: { call: string; whatsapp: string } | null | undefined,
): PublicContact {
  if (!agent) return { verified: false, agentDigits: null, managed: false, association: null };
  if (agent.status === "suspended") {
    return {
      verified: false,
      agentDigits: null,
      managed: true,
      association: association
        ? { call: normalizePhone(association.call), whatsapp: normalizePhone(association.whatsapp) }
        : null,
    };
  }
  // SRS FR-10 / FR-45: the badge follows the agent's current status, never a stored flag.
  return {
    verified: agent.status === "active",
    agentDigits: normalizePhone(agent.phone),
    managed: false,
    association: null,
  };
}
