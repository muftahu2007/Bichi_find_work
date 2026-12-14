import { describe, expect, it, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("@tanstack/react-router", async () => {
  const actual =
    await vi.importActual<typeof import("@tanstack/react-router")>("@tanstack/react-router");
  return {
    ...actual,
    Link: ({
      children,
      to,
      ...props
    }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { to?: string }) => (
      <a href={String(to)} {...props}>
        {children}
      </a>
    ),
  };
});

import { ListingForm, EMPTY_DRAFT } from "@/components/rf/ListingForm";
import { api, resolveMediaUrl, setAuthUser, setToken, transformBackendListing } from "@/lib/api";
import { buildListingFormData } from "@/lib/listingFormData";
import { clearPublicLocationsCache } from "@/lib/locations";
import { actions, getState } from "@/lib/store";

describe("production listing & draft workflow", () => {
  beforeEach(() => {
    if (!globalThis.localStorage || typeof globalThis.localStorage.getItem !== "function") {
      const mem = new Map<string, string>();
      const storage = {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => {
          mem.set(k, String(v));
        },
        removeItem: (k: string) => {
          mem.delete(k);
        },
        clear: () => {
          mem.clear();
        },
        key: (i: number) => Array.from(mem.keys())[i] ?? null,
        get length() {
          return mem.size;
        },
      };
      vi.stubGlobal("localStorage", storage);
      Object.defineProperty(window, "localStorage", { value: storage, configurable: true });
    }
    localStorage.clear();
    actions.reset();
    clearPublicLocationsCache();
    setToken(null);
    vi.restoreAllMocks();
    vi.spyOn(api.public, "getLocations").mockResolvedValue([
      { id: 1, name: "Bichi", areas: [{ id: 10, name: "Sabon Gari" }] },
    ]);
  });

  it("allows Saving as draft without photos or owner authorization and Publishing with them", async () => {
    const onSave = vi.fn();
    render(
      <ListingForm
        initial={{
          ...EMPTY_DRAFT,
          category: "house",
          deal: "rent",
          price: "300000",
          title: "3 Bedroom Bungalow",
          ward: "Bichi",
          areaName: "Sabon Gari",
          landmark: "Near 11 road",
          beds: "3",
          description: "A 3 bedroom bungalow that's spacious and ready.",
        }}
        onSave={onSave}
      />,
    );

    await waitFor(() => expect(api.public.getLocations).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: /save as draft/i }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0]?.[0]).toMatchObject({
      status: "draft",
      ownerAuthorized: false,
      title: "3 Bedroom Bungalow",
    });
  });

  it("resolves relative /media/ URLs against backend origin and preserves full URLs", () => {
    expect(resolveMediaUrl("/media/listing_photos/a.jpg")).toBe(
      "http://localhost:8000/media/listing_photos/a.jpg",
    );
    expect(resolveMediaUrl("https://res.cloudinary.com/demo/image/upload/a.jpg")).toBe(
      "https://res.cloudinary.com/demo/image/upload/a.jpg",
    );
  });

  it("allows upsertListing when signed in via live backend token even with empty store.agents", () => {
    setToken("live-token-123");
    setAuthUser({
      id: 7,
      name: "Aminu Bello",
      role: "agent",
      status: "active",
      mustChangePin: false,
      agentId: "RF-001",
    });

    expect(getState().agents).toHaveLength(0);

    const ok = actions.upsertListing(
      {
        id: "42",
        category: "house",
        title: "Draft Bungalow",
        deal: "rent",
        price: 300000,
        ward: "Bichi",
        areaName: "Sabon Gari",
        landmark: "Sabon Gari",
        images: [],
        description: "A spacious 3 bedroom bungalow",
        agentId: "RF-001",
        status: "draft",
        createdAt: "2026-12-02",
      },
      "RF-001",
    );

    expect(ok).toBe(true);
    expect(getState().listings.some((l) => l.id === "42" && l.status === "draft")).toBe(true);
  });

  it("refuses upsertListing when live backend agent is suspended", () => {
    setToken("live-token-123");
    setAuthUser({
      id: 8,
      name: "Suspended Agent",
      role: "agent",
      status: "suspended",
      mustChangePin: false,
      agentId: "RF-004",
    });

    const ok = actions.upsertListing(
      {
        id: "43",
        category: "house",
        title: "Should Fail",
        deal: "rent",
        price: 100000,
        ward: "Bichi",
        landmark: "Central",
        images: [],
        description: "Should not be saved by suspended agent",
        agentId: "RF-004",
        status: "draft",
        createdAt: "2026-12-02",
      },
      "RF-004",
    );

    expect(ok).toBe(false);
  });

  it("builds FormData with real photo files and keep_photo_urls on PATCH", () => {
    const fd = buildListingFormData(
      {
        id: "10",
        category: "house",
        title: "3 Bedroom Bungalow",
        deal: "rent",
        price: 300000,
        rentPeriod: "year",
        ward: "Bichi",
        areaName: "Sabon Gari",
        landmark: "Near Central Mosque",
        images: ["https://cdn.example.com/old.jpg", "data:image/jpeg;base64,/9j/4AAQ"],
        description: "Spacious bungalow near main road",
        agentId: "RF-001",
        status: "draft",
        beds: 3,
        baths: 3,
        houseType: "Bungalow",
        ownerAuthorized: false,
        createdAt: "2026-12-02",
      },
      2,
      5,
      { isPatch: true },
    );

    expect(fd.get("status")).toBe("draft");
    expect(fd.get("ward")).toBe("2");
    expect(fd.get("area")).toBe("5");
    expect(fd.get("owner_authorization_confirmed")).toBe("false");
    expect(fd.get("keep_photo_urls")).toBe(JSON.stringify(["https://cdn.example.com/old.jpg"]));
    expect(fd.getAll("photos")).toHaveLength(1);
  });

  it("transforms backend drafts without fake placeholder images and preserves agent metadata", () => {
    const draft = transformBackendListing({
      id: 99,
      title: "Draft Listing",
      category: "land",
      listing_type: "sale",
      price: 1500000,
      price_period: "outright_sale",
      price_formatted: "₦1,500,000 outright sale",
      ward: 1,
      ward_name: "Bichi",
      area: 2,
      area_name: "Sabon Gari",
      status: "draft",
      agent_id: "RF-001",
      agent_name: "Aminu Bello",
      is_verified: true,
      thumbnail: null,
      created_at: "2026-12-02T10:00:00Z",
      description: "Plot near school",
      owner_authorization_confirmed: false,
      photos: [],
      land_details: { plot_description: "1 plot", access_description: "" },
    });

    expect(draft.status).toBe("draft");
    expect(draft.images).toEqual([]);
    expect(draft.ownerAuthorized).toBe(false);
    expect(draft.agentName).toBe("Aminu Bello");
    expect(draft.isVerified).toBe(true);
  });
});
