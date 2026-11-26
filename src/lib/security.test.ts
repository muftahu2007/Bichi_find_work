import { describe, expect, it } from "vitest";
import { AGENTS } from "./data";
import { agentFormError, completeReset, MSG_FORGOT, requestReset, seedAdmin } from "./admin";
import { hasLongResetLock, login, MSG, QUESTIONS, resetPin, seedPortal } from "./portal";

const now = 1_000_000_000_000;
const MIN = 60_000;

describe("FR-46 email uniqueness", () => {
  const base = { name: "New Agent", phone: "08011122233", code: "RF-010", email: "", ward: "Bichi" };
  const admins = seedAdmin().admins;
  it("refuses another agent's email, any case", () => {
    expect(agentFormError(AGENTS, { ...base, email: "BALA@Example.com" }, undefined, admins)).toBe("This email is already used");
  });
  it("refuses an administrator's email", () => {
    expect(agentFormError(AGENTS, { ...base, email: "SA@example.com" }, undefined, admins)).toBe("This email is already used");
  });
  it("ignores the agent being edited", () => {
    const bala = AGENTS.find((a) => a.id === "a3")!;
    const d = { name: bala.name, phone: bala.phone, code: bala.code, email: "bala@example.com", ward: bala.ward };
    expect(agentFormError(AGENTS, d, "a3", admins)).toBeNull();
  });
});

describe("FR-41/42 admin reset links", () => {
  it("a reset link is valid for 10 minutes", () => {
    const r = requestReset(seedAdmin(), "sa@example.com", "tok", now);
    expect(r.token).toBe("tok");
    expect(completeReset(r.state, "tok", "Strong#Pass9", "Strong#Pass9", now + 10 * MIN).error).toBe("This reset link is not valid or has expired");
    expect(completeReset(r.state, "tok", "Strong#Pass9", "Strong#Pass9", now + 10 * MIN - 1).error).toBeNull();
  });
  it("allows 3 requests per hour per email, then logs the limit without a link", () => {
    let s = seedAdmin();
    for (let i = 0; i < 3; i++) {
      const r = requestReset(s, "SA@example.com", "t" + i, now + i);
      expect(r.token).toBe("t" + i);
      s = r.state;
    }
    const over = requestReset(s, "sa@example.com", "t4", now + 10);
    expect(over.token).toBeNull();
    expect(over.state.audit[0]?.action).toBe("Reset link limit reached");
    expect(requestReset(over.state, "sa@example.com", "t5", now + 3600_000).token).toBe("t5");
  });
  it("counts unregistered emails too, the same way", () => {
    let s = seedAdmin();
    for (let i = 0; i < 3; i++) s = requestReset(s, "nobody@example.com", "x", now).state;
    expect(s.audit.some((e) => e.action === "Reset link limit reached")).toBe(false);
    const over = requestReset(s, "nobody@example.com", "x", now);
    expect(over.state.audit[0]?.action).toBe("Reset link limit reached");
    // The page shows one generic message whatever happens.
    expect(MSG_FORGOT).toBe("If this email is registered, a reset link has been sent");
  });
});

describe("FR-37/42 lockouts per account", () => {
  it("4 wrong PINs with the phone plus 1 with the email locks the account for 15 minutes", () => {
    let s = seedPortal();
    for (let i = 0; i < 4; i++) s = login(s, AGENTS, "08000000003", "999991", now).state;
    const r = login(s, AGENTS, "bala@example.com", "999991", now);
    expect(r.result).toMatchObject({ ok: false, error: MSG.locked, lockedUntil: now + 15 * MIN });
    expect(login(r.state, AGENTS, "08000000003", "482915", now + MIN).result.ok).toBe(false);
    expect(login(r.state, AGENTS, "08000000003", "482915", now + 15 * MIN + 1).result.ok).toBe(true);
  });
  it("unknown identifiers lock the same way with the same messages", () => {
    let s = seedPortal();
    let r;
    for (let i = 0; i < 5; i++) ({ state: s, result: r } = login(s, AGENTS, "08099999999", "999991", now));
    expect(r).toMatchObject({ ok: false, error: MSG.locked, lockedUntil: now + 15 * MIN });
  });
  it("forgot-PIN failures count against the account across phone and email", () => {
    let s = seedPortal();
    s = resetPin(s, AGENTS, "08000000003", "wrong", "482916", "482916", now).state;
    s = resetPin(s, AGENTS, "08000000003", "wrong", "482916", "482916", now).state;
    const r = resetPin(s, AGENTS, "bala@example.com", "wrong", "482916", "482916", now);
    expect(r.result).toMatchObject({ ok: false, error: MSG.resetLocked });
    expect(hasLongResetLock(r.state, "a3", now)).toBe(false);
  });
});

describe("security questions", () => {
  it("match the SRS wording, numbered 1 to 5", () => {
    expect(QUESTIONS).toEqual({
      1: { en: "Mother's hometown", ha: "Wane gari ko ƙauye mahaifiyarka ta fito?" },
      2: { en: "Primary school name", ha: "Wace makarantar firamare ka yi?" },
      3: { en: "Childhood neighbourhood", ha: "A wane unguwa ko ƙauye ka girma?" },
      4: { en: "First teacher / mallam", ha: "Wane ne sunan malaminka na farko?" },
      5: { en: "Childhood nickname", ha: "Wane laƙabi ake kiran ka da shi a kuruciya?" },
    });
  });
  it("saved question numbers keep working", () => {
    const s = seedPortal();
    expect(s.accounts["a2"]?.question).toBe(3);
    expect(resetPin(s, AGENTS, "08000000002", "sabon gari", "482916", "482916", now).result.ok).toBe(true);
  });
});
