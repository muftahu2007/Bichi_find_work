import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { currentAdmin } from "./admin";
import { getActiveAgentSession } from "./portal";
import { getAuthUser, setAuthUser, setToken } from "./api";

beforeEach(() => {
  if (!globalThis.localStorage || typeof globalThis.localStorage.getItem !== "function") {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, String(value));
      },
      removeItem: (key: string) => {
        values.delete(key);
      },
      clear: () => {
        values.clear();
      },
      key: (index: number) => Array.from(values.keys())[index] ?? null,
      get length() {
        return values.size;
      },
    };
    vi.stubGlobal("localStorage", storage);
    Object.defineProperty(window, "localStorage", { value: storage, configurable: true });
  }
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
  vi.resetModules();
});

describe("Django-backed sessions", () => {
  it("derives admin identity from the backend auth user and token", () => {
    setToken("backend-token");
    setAuthUser({
      id: 8,
      name: "Server Admin",
      username: "serveradmin",
      email: "admin@example.test",
      role: "super_admin",
      status: "active",
      mustChangePin: false,
    });
    expect(currentAdmin()).toMatchObject({ id: "8", username: "serveradmin", role: "super" });
    setToken(null);
    expect(currentAdmin()).toBeNull();
  });

  it("derives agent identity and setup state from backend auth data", () => {
    setToken("backend-token");
    setAuthUser({
      id: 21,
      name: "Server Agent",
      agentId: "RF-021",
      phone: "08000000021",
      role: "agent",
      status: "active",
      mustChangePin: true,
    });
    expect(getActiveAgentSession()).toMatchObject({
      agent: { id: "RF-021", name: "Server Agent" },
      acc: { mustChangePin: true },
    });
    setAuthUser({ ...getAuthUser()!, role: "admin" });
    expect(getActiveAgentSession()).toBeNull();
  });
});

describe("legacy auth storage migration", () => {
  it("keeps listings and admin data while dropping browser credentials and sessions", async () => {
    const listing = { id: "demo-listing-1", title: "Retained listing", status: "published" };
    localStorage.setItem("rentfind_auth_token", "backend-token");
    localStorage.setItem(
      "rentfind-store-v1",
      JSON.stringify({ listings: [listing], creds: { a1: { pinHash: "old" } }, session: "a1" }),
    );
    localStorage.setItem(
      "rentfind-agent-portal-v2",
      JSON.stringify({ accounts: { a1: { pinHash: "old" } }, session: { agentId: "a1" } }),
    );
    localStorage.setItem(
      "rentfind-admin-v4",
      JSON.stringify({
        admins: [
          {
            id: "8",
            name: "Server Admin",
            username: "serveradmin",
            email: "admin@example.test",
            role: "super",
            active: true,
            pwHash: "old",
            sessionVersion: 1,
          },
        ],
        wards: [],
        unassigned: [],
        audit: [],
        association: null,
        session: { adminId: "8", version: 1 },
        loginAttempts: { serveradmin: { fails: 1, lockedUntil: 9 } },
      }),
    );

    const { getState } = await import("./store");
    const migratedStore = getState();
    expect(migratedStore.listings).toHaveLength(1);
    expect(migratedStore).not.toHaveProperty("creds");
    expect(migratedStore).not.toHaveProperty("session");
    expect(localStorage.getItem("rentfind-agent-portal-v2")).toBeNull();

    const { getAdmin } = await import("./admin");
    const migratedAdmin = getAdmin();
    expect(migratedAdmin.admins[0]).not.toHaveProperty("pwHash");
    expect(migratedAdmin).not.toHaveProperty("session");
    expect(migratedAdmin).not.toHaveProperty("loginAttempts");
    expect(JSON.parse(localStorage.getItem("rentfind-admin-v4")!).admins[0]).not.toHaveProperty(
      "pwHash",
    );
  });
});
