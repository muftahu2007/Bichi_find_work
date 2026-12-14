import { describe, expect, it } from "vitest";
import {
  addWard,
  agentFormError,
  assignArea,
  addArea,
  choosableAreas,
  type Admin,
  type AdminState,
  passwordError,
  placeKey,
} from "./admin";
import { AGENTS, WARDS } from "./data";

const now = 1_000_000_000_000;
const superAdmin: Admin = {
  id: "server-admin-1",
  name: "Association Admin",
  username: "associationadmin",
  email: "admin@example.test",
  role: "super",
  active: true,
  mustChangePw: false,
};
const emptyState = (): AdminState => ({
  admins: [superAdmin],
  wards: WARDS.map((name, i) => ({ id: `w${i + 1}`, name, active: true, areas: [] })),
  unassigned: [],
  audit: [],
  association: null,
});

describe("admin password rules", () => {
  it("accepts a strong password without treating it as a browser credential", () => {
    expect(passwordError("Strong#Pass9", "Strong#Pass9", "associationadmin")).toBeNull();
  });
  it("refuses short, common and username-containing passwords, and mismatches", () => {
    expect(passwordError("Short1!", "Short1!", "associationadmin")).toBe(
      "Password must be at least 8 characters",
    );
    expect(passwordError("password1", "password1", "superadmin")).toBe(
      "Password is too common or obvious",
    );
    expect(passwordError("adminb-pass", "adminb-pass", "adminb")).toBe(
      "Password must not contain the username",
    );
    expect(passwordError("Strong#Pass9", "Strong#Pass8", "associationadmin")).toBe(
      "Passwords do not match",
    );
  });
});

describe("wards & areas", () => {
  it("refuses Sabon-Gari when Sabon Gari exists, ignoring capitals and hyphens", () => {
    expect(placeKey("Sabon Gari")).toBe(placeKey("Sabon-Gari"));
    const added = addWard(emptyState(), superAdmin, "Sabon Gari", now);
    expect(added.error).toBeNull();
    expect(addWard(added.state, superAdmin, "SABON-GARI", now).error).toBe(
      "A ward with this name already exists",
    );
  });
});

describe("unassigned areas", () => {
  it("an assigned area becomes choosable only in its ward; same name allowed in another ward", () => {
    const seed = emptyState();
    const s0 = {
      ...seed,
      wards: seed.wards.map((w) => ({ ...w, areas: [] })),
      unassigned: [{ id: "ux", name: "Zango", active: true }],
    };
    const bichi = s0.wards.find((w) => w.name === "Bichi")!;
    const zango = s0.unassigned.find((a) => a.name === "Zango")!;
    const r = assignArea(s0, superAdmin, zango.id, bichi.id, now);
    expect(r.error).toBeNull();
    expect(choosableAreas(r.state, "Bichi")).toEqual(["Zango"]);
    expect(choosableAreas(r.state, "Saye")).toEqual([]);
    expect(r.state.unassigned.some((a) => a.id === zango.id)).toBe(false);
    const saye = r.state.wards.find((w) => w.name === "Saye")!;
    expect(addArea(r.state, superAdmin, saye.id, "Zango", now).error).toBeNull();
    expect(addArea(r.state, superAdmin, bichi.id, "ZANGO", now).error).toBe(
      "This area already exists in the ward",
    );
  });
});

describe("agent form rules", () => {
  const base = {
    name: "New Agent",
    phone: "08011122233",
    code: "RF-010",
    email: "",
    ward: "Bichi",
  };
  it("requires a name and a valid, unique phone and agent ID", () => {
    expect(agentFormError(AGENTS, base, undefined, [superAdmin])).toBeNull();
    expect(agentFormError(AGENTS, { ...base, name: " " })).toBe("Enter the agent's name");
    expect(agentFormError(AGENTS, { ...base, phone: "08000000001" }, undefined, [superAdmin])).toBe(
      "This phone number is already used",
    );
    // Same phone written with spaces/hyphens is still a duplicate.
    expect(
      agentFormError(AGENTS, { ...base, phone: "080-000-00001" }, undefined, [superAdmin]),
    ).toBe("This phone number is already used");
    expect(agentFormError(AGENTS, { ...base, code: "RF-001" }, undefined, [superAdmin])).toBe(
      "This agent ID is already used",
    );
    expect(agentFormError(AGENTS, { ...base, email: "nope" }, undefined, [superAdmin])).toBe(
      "Enter a valid email",
    );
  });
});
