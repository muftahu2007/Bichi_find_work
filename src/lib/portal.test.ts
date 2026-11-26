import { describe, expect, it } from "vitest";
import { AGENTS } from "./data";
import { completeSetup, login, newPinError, resetPin, resetQuestion, seedPortal, MSG } from "./portal";
import { EMPTY_DRAFT, validateFields } from "@/components/rf/ListingForm";

const now = 1_000_000_000_000;

describe("agent login", () => {
  it("uses the same message for wrong PIN and unknown phone", () => {
    const s = seedPortal();
    expect(login(s, AGENTS, "08000000002", "000001", now).result).toEqual({ ok: false, error: MSG.badLogin });
    expect(login(s, AGENTS, "08099999999", "482915", now).result).toEqual({ ok: false, error: MSG.badLogin });
  });
  it("tells a suspended agent the account is not active", () => {
    const r = login(seedPortal(), AGENTS, "08000000004", "482915", now).result;
    expect(r).toEqual({ ok: false, error: MSG.suspended });
  });
  it("accepts Bala's email and requires setup for Aminu", () => {
    expect(login(seedPortal(), AGENTS, "bala@example.com", "482915", now).result.ok).toBe(true);
    const a = login(seedPortal(), AGENTS, "08000000001", "135790", now).result;
    expect(a).toMatchObject({ ok: true, mustChangePin: true });
  });
  it("locks for 15 minutes after 5 wrong PINs", () => {
    let s = seedPortal();
    let r;
    for (let i = 0; i < 5; i++) ({ state: s, result: r } = login(s, AGENTS, "08000000002", "999991", now));
    expect(r).toMatchObject({ ok: false, lockedUntil: now + 15 * 60_000 });
    expect(login(s, AGENTS, "08000000002", "482915", now + 60_000).result.ok).toBe(false);
    expect(login(s, AGENTS, "08000000002", "482915", now + 15 * 60_000 + 1).result.ok).toBe(true);
  });
});

describe("new PIN rules", () => {
  it("rejects obvious PINs and mismatches", () => {
    for (const p of ["000000", "111111", "123456", "654321"]) expect(newPinError(p, p)).toBe(MSG.pinObvious);
    expect(newPinError("482916", "482917")).toBe(MSG.pinMismatch);
  });
  it("refuses the temporary PIN during setup", () => {
    expect(completeSetup(seedPortal(), "a1", "135790", "135790", 1, "Kano", "Kano").error).toBe(MSG.pinSameTemp);
  });
});

describe("forgot PIN", () => {
  it("shows Hauwa's real question (3)", () => {
    expect(resetQuestion(seedPortal(), AGENTS, "08000000002")).toBe(3);
  });
  it("locks 30 minutes after 3 wrong answers, and 10 hours on the third lock in a day", () => {
    let s = seedPortal();
    let r;
    const fail3 = (t: number) => { for (let i = 0; i < 3; i++) ({ state: s, result: r } = resetPin(s, AGENTS, "08000000002", "wrong", "482916", "482916", t)); };
    fail3(now);
    expect(r).toMatchObject({ lockedUntil: now + 30 * 60_000 });
    fail3(now + 31 * 60_000);
    fail3(now + 62 * 60_000);
    expect(r).toMatchObject({ lockedUntil: now + 62 * 60_000 + 10 * 3600_000 });
  });
  it("ends sessions on success", () => {
    const s0 = seedPortal();
    const { state } = resetPin(s0, AGENTS, "08000000002", " sabon gari ", "482916", "482916", now);
    expect(state.accounts["a2"]!.sessionVersion).toBe(s0.accounts["a2"]!.sessionVersion + 1);
  });
});

describe("listing form rules", () => {
  const base = { ...EMPTY_DRAFT, deal: "rent" as const, title: "Nice house", price: "1000", ward: "Bichi", areaName: "GRA", landmark: "Near mosque", beds: "2", houseType: "Flat", description: "A good house in a quiet place.", ownerAuthorized: true };
  const ok = { wards: ["Bichi"], areas: ["GRA"] };
  it("needs 1 to 10 photos", () => {
    expect(validateFields({ ...base, images: [] }).images).toMatch(/^Add at least 1 photo/);
    expect(validateFields({ ...base, images: Array(11).fill("x") }).images).toMatch(/^You can add up to 10 photos/);
    expect(validateFields({ ...base, images: Array(10).fill("x") }, "publish", ok).images).toBeUndefined();
  });
  it("only accepts an area from the chosen ward", () => {
    expect(validateFields({ ...base, images: ["x"], areaName: "Saye Town" }, "publish", ok).areaName).toBeDefined();
    expect(validateFields({ ...base, images: ["x"] }, "publish", ok).areaName).toBeUndefined();
  });
  it("refuses publishing without a ward or an area", () => {
    expect(validateFields({ ...base, images: ["x"], ward: "" }, "publish", ok).ward).toBeDefined();
    expect(validateFields({ ...base, images: ["x"], areaName: "" }, "publish", ok).areaName).toBeDefined();
  });
  it("refuses any area when none has been assigned to the ward", () => {
    expect(validateFields({ ...base, images: ["x"] }, "publish", { wards: ["Bichi"], areas: [] }).areaName).toBeDefined();
  });
  it("never accepts Rent and Sale together", () => {
    expect(validateFields({ ...base, images: ["x"], deal: "both" as never }).deal).toBeDefined();
  });
  it("requires the owner authorization tick", () => {
    expect(validateFields({ ...base, images: ["x"], ownerAuthorized: false }).ownerAuthorized).toBeDefined();
  });
});
