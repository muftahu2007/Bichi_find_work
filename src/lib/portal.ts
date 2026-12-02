import { getAuthUser, getToken } from "./api";
import type { Agent } from "./data";

export interface Bi {
  en: string;
  ha: string;
}

export const QUESTIONS: Record<number, Bi> = {
  1: { en: "Mother's hometown", ha: "Wane gari ko ƙauye mahaifiyarka ta fito?" },
  2: { en: "Primary school name", ha: "Wace makarantar firamare ka yi?" },
  3: { en: "Childhood neighbourhood", ha: "A wane unguwa ko ƙauye ka girma?" },
  4: { en: "First teacher / mallam", ha: "Wane ne sunan malaminka na farko?" },
  5: { en: "Childhood nickname", ha: "Wane laƙabi ake kiran ka da shi a kuruciya?" },
};

export const MSG = {
  badLogin: { en: "Phone or PIN not correct", ha: "Lamba ko PIN ba daidai ba ne" },
  suspended: {
    en: "Account not active, contact administrator.",
    ha: "Asusun ba ya aiki, tuntuɓi shugaba.",
  },
  pinFormat: { en: "PIN must be exactly 6 digits", ha: "PIN dole ya zama lambobi 6 daidai" },
  pinMismatch: { en: "PINs do not match", ha: "PIN ɗin ba su yi daidai ba" },
  pinObvious: { en: "PIN is too easy to guess", ha: "PIN yana da sauƙin hasashe" },
  pinSameOld: {
    en: "New PIN must be different from the current PIN",
    ha: "Sabon PIN dole ya bambanta da na yanzu",
  },
  noQuestion: { en: "Choose a security question", ha: "Zaɓi tambayar tsaro" },
  answerShort: { en: "Answer must be at least 2 characters", ha: "Amsa dole ta kai haruffa 2" },
  answerMismatch: { en: "Type the same answer twice", ha: "Rubuta amsa iri ɗaya sau biyu" },
  badCurrentPin: { en: "Current PIN not correct", ha: "PIN na yanzu ba daidai ba ne" },
} satisfies Record<string, Bi>;

export function newPinError(pin: string, confirm: string): Bi | null {
  if (!/^\d{6}$/.test(pin)) return MSG.pinFormat;
  if (/^(\d)\1{5}$/.test(pin) || pin === "123456" || pin === "654321") return MSG.pinObvious;
  if (pin !== confirm) return MSG.pinMismatch;
  return null;
}
const normAnswer = (answer: string) => answer.trim().toLowerCase();

export function answerError(q: number | null, a1: string, a2: string): Bi | null {
  if (!q || !QUESTIONS[q]) return MSG.noQuestion;
  if (normAnswer(a1).length < 2) return MSG.answerShort;
  if (normAnswer(a1) !== normAnswer(a2)) return MSG.answerMismatch;
  return null;
}

export function getActiveAgentSession(): { agent: Agent; acc: { mustChangePin: boolean } } | null {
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
        mustChangePin: user.mustChangePin,
      },
      acc: { mustChangePin: user.mustChangePin },
    };
  }
  return null;
}
