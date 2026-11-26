import { describe, expect, it } from "vitest";
import {
  addWard,
  adminLogin,
  agentFormError,
  changeEmail,
  changePassword,
  createAdmin,
  handover,
  MSG_BAD_LOGIN,
  passwordError,
  placeKey,
  regenerateCodes,
  seedAdmin,
  assignArea,
  addArea,
  choosableAreas,
  setAssociation,
} from "./admin";
import { AGENTS } from "./data";
import { issueTempPin, seedPortal } from "./portal";

const now = 1_000_000_000_000;

describe("admin password rules", () => {
  it("accepts Demo@1234 for the Super Admin", () => {
    expect(passwordError("Demo@1234", "Demo@1234", "superadmin")).toBeNull();
  });
  it("refuses short, common and username-containing passwords, and mismatches", () => {
    expect(passwordError("Demo@12", "Demo@12", "superadmin")).toBe("Password must be at least 8 characters");
    expect(passwordError("password1", "password1", "superadmin")).toBe("Password is too common or obvious");
    expect(passwordError("adminb-pass", "adminb-pass", "adminb")).toBe("Password must not contain the username");
    expect(passwordError("Demo@1234", "Demo@5678", "superadmin")).toBe("Passwords do not match");
  });
});

describe("admin sign-in lockout", () => {
  it("locks for 15 minutes after 5 wrong tries and uses one message for any wrong login", () => {
    let s = seedAdmin();
    for (let i = 0; i < 5; i++) s = adminLogin(s, "superadmin", `wrong${i}`, now).state;
    const r = adminLogin(s, "superadmin", "Demo@1234", now + 60_000);
    expect(r.error).toBe("Too many wrong attempts. Try again in");
    expect(r.lockedUntil).toBe(now + 15 * 60_000);
    const ok = adminLogin(r.state, "superadmin", "Demo@1234", now + 15 * 60_000 + 1);
    expect(ok.error).toBeNull();
    expect(adminLogin(seedAdmin(), "nobody", "Whatever1", now).error).toBe(MSG_BAD_LOGIN);
  });
});

describe("wards & areas", () => {
  it("refuses Sabon-Gari when Sabon Gari exists, ignoring capitals and hyphens", () => {
    expect(placeKey("Sabon Gari")).toBe(placeKey("Sabon-Gari"));
    const sa = seedAdmin().admins[0]!;
    const added = addWard(seedAdmin(), sa, "Sabon Gari", now);
    expect(added.error).toBeNull();
    expect(addWard(added.state, sa, "SABON-GARI", now).error).toBe("A ward with this name already exists");
  });
});

describe("unassigned areas", () => {
  it("loads all 20 demo areas into Bichi ward, other wards empty", () => {
    const s = seedAdmin();
    expect(s.wards).toHaveLength(11);
    expect(s.unassigned).toEqual([]);
    expect(choosableAreas(s, "Bichi")).toHaveLength(20);
    expect(choosableAreas(s, "Bichi")).toContain("Sha’iskawa");
    expect(s.wards.filter((w) => w.name !== "Bichi").every((w) => w.areas.length === 0)).toBe(true);
  });
  it("an assigned area becomes choosable only in its ward; same name allowed in another ward", () => {
    const seed = seedAdmin();
    const s0 = { ...seed, wards: seed.wards.map((w) => ({ ...w, areas: [] })), unassigned: [{ id: "ux", name: "Zango", active: true }] };
    const sa = s0.admins[0]!;
    const bichi = s0.wards.find((w) => w.name === "Bichi")!;
    const zango = s0.unassigned.find((a) => a.name === "Zango")!;
    const r = assignArea(s0, sa, zango.id, bichi.id, now);
    expect(r.error).toBeNull();
    expect(choosableAreas(r.state, "Bichi")).toEqual(["Zango"]);
    expect(choosableAreas(r.state, "Saye")).toEqual([]);
    expect(r.state.unassigned.some((a) => a.id === zango.id)).toBe(false);
    const saye = r.state.wards.find((w) => w.name === "Saye")!;
    expect(addArea(r.state, sa, saye.id, "Zango", now).error).toBeNull();
    expect(addArea(r.state, sa, bichi.id, "ZANGO", now).error).toBe("This area already exists in the ward");
  });
});

describe("agent form rules", () => {
  const base = { name: "New Agent", phone: "08011122233", code: "RF-010", email: "", ward: "Bichi" };
  it("requires a name and a valid, unique phone and agent ID", () => {
    expect(agentFormError(AGENTS, base)).toBeNull();
    expect(agentFormError(AGENTS, { ...base, name: " " })).toBe("Enter the agent's name");
    expect(agentFormError(AGENTS, { ...base, phone: "08000000001" })).toBe("This phone number is already used");
    // Same phone written with spaces/hyphens is still a duplicate.
    expect(agentFormError(AGENTS, { ...base, phone: "080-000-00001" })).toBe("This phone number is already used");
    expect(agentFormError(AGENTS, { ...base, code: "RF-001" })).toBe("This agent ID is already used");
    expect(agentFormError(AGENTS, { ...base, email: "nope" })).toBe("Enter a valid email");
  });
});

describe("administrator management", () => {
  it("refuses admin creation by a non-super admin", () => {
    const s = seedAdmin();
    expect(
      createAdmin(s, s.admins[1]!, { name: "Admin C", username: "adminc", email: "c@example.com", phone: "" }, "Temp@9999", now)
        .error,
    ).toBe("Super Admin only");
  });
  it("creates an admin whose temporary password works at sign-in", () => {
    const s = seedAdmin();
    const r = createAdmin(s, s.admins[0]!, { name: "Admin C", username: "adminc", email: "c@example.com", phone: "" }, "Temp@9999", now);
    expect(r.error).toBeNull();
    const c = r.state.admins.find((a) => a.username === "adminc")!;
    expect(c.mustChangePw).toBe(true);
    expect(adminLogin(r.state, "adminc", "Temp@9999", now).error).toBeNull();
  });
  it("clears the must-change flag after Admin B's first password change", () => {
    const s = seedAdmin();
    const b = s.admins[1]!;
    const r = changePassword(s, b.id, "Temp@5678", "NewPass@99", "NewPass@99", now);
    expect(r.error).toBeNull();
    expect(r.state.admins.find((a) => a.id === b.id)!.mustChangePw).toBe(false);
  });
});

describe("Super Admin settings", () => {
  const s = seedAdmin();
  const sa = s.admins[0]!;
  it("changes the email only with the right password and logs old and new", () => {
    const wrong = changeEmail(s, sa, "wrong", "new@example.com", now);
    expect(wrong.error).toBe("Password not correct");
    expect(wrong.state.admins.find((a) => a.id === sa.id)!.email).toBe("sa@example.com");
    const ok = changeEmail(s, sa, "Demo@1234", "new@example.com", now);
    expect(ok.error).toBeNull();
    expect(ok.state.admins.find((a) => a.id === sa.id)!.email).toBe("new@example.com");
    expect(ok.state.audit[0]!.action).toBe("Email changed from sa@example.com to new@example.com");
  });
  it("saves call and WhatsApp numbers and refuses short ones", () => {
    expect(setAssociation(s, sa, "0803", "0803", now).error).toBe("Enter valid call and WhatsApp numbers");
    const r = setAssociation(s, sa, "08031234567", "08031234567", now);
    expect(r.error).toBeNull();
    expect(r.state.association).toEqual({ call: "08031234567", whatsapp: "08031234567" });
    expect(r.state.audit[0]!.action).toContain("Association number set");
  });
  it("regenerates 5 codes only with the correct password", () => {
    expect(regenerateCodes(s, sa, "nope", ["X1X1-X1X1"], now).error).toBe("Password not correct");
    const codes = ["X1X1-X1X1", "X2X2-X2X2", "X3X3-X3X3", "X4X4-X4X4", "X5X5-X5X5"];
    const r = regenerateCodes(s, sa, "Demo@1234", codes, now);
    expect(r.state.recovery).toHaveLength(5);
  });
  it("hands the role over: old Super Admin deactivated, new one promoted", () => {
    const b = s.admins[1]!;
    expect(handover(s, sa, "wronguser", "Demo@1234", b.id, ["A1B2-C3D4"], now).error).toBe(MSG_BAD_LOGIN);
    const r = handover(s, sa, "superadmin", "Demo@1234", b.id, ["A1B2-C3D4"], now);
    expect(r.error).toBeNull();
    expect(r.state.admins.find((a) => a.id === sa.id)).toMatchObject({ role: "admin", active: false });
    expect(r.state.admins.find((a) => a.id === b.id)!.role).toBe("super");
    expect(r.state.recovery).toHaveLength(1);
    expect(r.state.audit[0]!.action).toBe("Admin deactivated");
    expect(r.state.audit.some((e) => e.action === "Super Admin role handed over")).toBe(true);
  });
});

describe("agent temporary PIN", () => {
  it("a new temporary PIN deletes the agent's saved security question and forces setup", () => {
    const s = seedPortal();
    expect(s.accounts["a2"]!.question).toBe(3);
    const acc = issueTempPin(s, "a2", "778899").accounts["a2"]!;
    expect(acc.mustChangePin).toBe(true);
    expect(acc.question).toBeUndefined();
    expect(acc.answerHash).toBeUndefined();
  });
});
