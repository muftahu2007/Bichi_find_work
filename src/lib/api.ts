/**
 * RentFind API Client
 * Connects the React/TanStack frontend to the Django REST Framework backend.
 * Provides type-safe requests, token authentication, and data transformers.
 */

import type { Agent, Category, Deal, Listing, ListingStatus } from "./data";
import { useSyncExternalStore } from "react";

const _envApiUrl =
  typeof import.meta !== "undefined" ? import.meta.env?.["VITE_API_URL"] : undefined;
const _isProd = typeof import.meta !== "undefined" ? Boolean(import.meta.env?.PROD) : false;

if (_isProd && !_envApiUrl) {
  throw new Error("VITE_API_URL must be set in production builds.");
}

function normalizeApiBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  return /\/api$/i.test(trimmed) ? trimmed : `${trimmed}/api`;
}

export const API_BASE_URL = normalizeApiBaseUrl(_envApiUrl || "http://localhost:8000/api");

export function resolveMediaUrl(url: string | null | undefined): string {
  if (!url) return "";
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  const origin = API_BASE_URL.replace(/\/api\/?$/, "").replace(/\/$/, "");
  return url.startsWith("/") ? `${origin}${url}` : `${origin}/${url}`;
}

const TOKEN_KEY = "rentfind_auth_token";
const USER_KEY = "rentfind_auth_user";
let authUserSnapshot: AuthUser | null | undefined;
const authSubscribers = new Set<() => void>();

function notifyAuthChange() {
  authSubscribers.forEach((subscriber) => subscriber());
}

export function subscribeAuth(callback: () => void) {
  authSubscribers.add(callback);
  return () => authSubscribers.delete(callback);
}

export function useAuthUser() {
  return useSyncExternalStore(subscribeAuth, getAuthUser, () => null);
}

// ── Auth Token Helpers ────────────────────────────────────────────────────────

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    authUserSnapshot = null;
    notifyAuthChange();
  }
}

export interface AuthUser {
  id?: number;
  name: string;
  role: "agent" | "admin" | "super_admin";
  status: "active" | "suspended" | "deactivated";
  mustChangePin: boolean;
  agentId?: string;
  username?: string;
  phone?: string;
  email?: string;
}

export function getAuthUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  if (authUserSnapshot !== undefined) return authUserSnapshot;
  try {
    const raw = localStorage.getItem(USER_KEY);
    authUserSnapshot = raw ? JSON.parse(raw) : null;
  } catch {
    authUserSnapshot = null;
  }
  return authUserSnapshot ?? null;
}

export function setAuthUser(user: AuthUser | null) {
  if (typeof window === "undefined") return;
  if (user) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } else {
    localStorage.removeItem(USER_KEY);
  }
  authUserSnapshot = user;
  notifyAuthChange();
}

// ── Request Runner ───────────────────────────────────────────────────────────

export interface ApiError {
  status: number;
  message: string;
  detail?: string;
  fieldErrors?: Record<string, string[]>;
}

function friendlyHttpError(status: number): string {
  if (status === 400)
    return "Request could not be processed. Please check your details and try again.";
  if (status === 401) return "Invalid credentials. Please check and try again.";
  if (status === 403) return "You do not have permission to perform this action.";
  if (status === 404) return "The requested item could not be found.";
  if (status === 429) return "Too many attempts. Please wait a few minutes and try again.";
  if (status >= 500) return "Something went wrong on the server. Please try again shortly.";
  return "Request failed. Please try again.";
}

function extractErrorMessage(status: number, data: unknown, isJson: boolean): string {
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    if (typeof obj["detail"] === "string" && obj["detail"].trim()) {
      return obj["detail"];
    }
    for (const val of Object.values(obj)) {
      if (typeof val === "string" && val.trim()) return val;
      if (Array.isArray(val) && typeof val[0] === "string" && val[0].trim()) return val[0];
    }
  }
  if (
    isJson &&
    typeof data === "string" &&
    data.trim() &&
    data.length < 200 &&
    !/<[a-z][\s\S]*>/i.test(data)
  ) {
    return data.trim();
  }
  return friendlyHttpError(status);
}

const REQUEST_TIMEOUT_MS = 20_000;

async function requestWithMeta<T>(
  endpoint: string,
  options: RequestInit = {},
  isMultipart = false,
): Promise<{ data: T; headers: Headers }> {
  const url = `${API_BASE_URL.replace(/\/$/, "")}/${endpoint.replace(/^\//, "")}`;
  const headers: Record<string, string> = {
    ...((options.headers as Record<string, string>) || {}),
  };

  if (!isMultipart && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const token = getToken();
  if (token && !headers["Authorization"]) {
    headers["Authorization"] = `Token ${token}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      headers,
      signal: options.signal ?? controller.signal,
    });
  } catch (error) {
    const isAbort = error instanceof Error && error.name === "AbortError";
    const err: ApiError = {
      status: 0,
      message: isAbort
        ? "The request timed out. Please check your connection and try again."
        : "Unable to reach the server. Please check your connection and try again.",
    };
    throw err;
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 204) {
    return { data: {} as T, headers: res.headers };
  }

  let data: unknown;
  const contentType = res.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  if (isJson) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  } else {
    data = await res.text();
  }

  if (res.status === 401) {
    setToken(null);
  }

  if (!res.ok) {
    const message = extractErrorMessage(res.status, data, isJson);
    const obj =
      typeof data === "object" && data !== null ? (data as Record<string, unknown>) : undefined;
    const err: ApiError = {
      status: res.status,
      message,
      ...(typeof obj?.["detail"] === "string" ? { detail: obj["detail"] as string } : {}),
      ...(obj ? { fieldErrors: obj as Record<string, string[]> } : {}),
    };
    throw err;
  }

  return { data: data as T, headers: res.headers };
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {},
  isMultipart = false,
): Promise<T> {
  const { data } = await requestWithMeta<T>(endpoint, options, isMultipart);
  return data;
}

// ── Backend DTO Interfaces ───────────────────────────────────────────────────

export interface BackendListingList {
  id: number;
  title: string;
  category: Category;
  listing_type: Deal;
  price: number;
  price_period: "per_annum" | "per_month" | "outright_sale";
  price_formatted: string;
  ward: number;
  ward_name: string;
  area: number;
  area_name: string;
  status: "available" | "under_offer" | "rented_sold" | "draft" | "removing";
  agent_id: string;
  agent_name: string;
  is_verified: boolean;
  thumbnail: string | null;
  created_at: string;
}

export interface BackendListingDetail extends BackendListingList {
  description: string;
  owner_authorization_confirmed?: boolean;
  is_rented_sold?: boolean;
  message_en?: string;
  message_ha?: string;
  photos: Array<{ id: number; file: string; order: number; url: string }>;
  house_details?: {
    house_type: string;
    bedrooms: number | null;
    bathrooms: number | null;
    furnished: boolean;
  } | null;
  shop_details?: {
    size: string;
    frontage: string;
    location_type: string;
  } | null;
  land_details?: {
    plot_description: string;
    access_description: string;
  } | null;
  contact_info: {
    is_managed_by_association: boolean;
    phone: string;
    whatsapp: string;
    notice_en: string;
    notice_ha: string;
  };
}

export interface BackendWard {
  id: number;
  name: string;
  is_active: boolean;
  sort_order: number;
  areas?: BackendArea[];
}

export interface BackendArea {
  id: number;
  ward: number;
  ward_name?: string;
  name: string;
  is_active: boolean;
  sort_order: number;
}

export interface BackendAgentProfile {
  id: number;
  user_id: number;
  agent_id: string;
  name: string;
  phone: string;
  email?: string | null;
  home_ward: number;
  home_ward_name: string;
  status: "active" | "suspended";
  must_change_pin: boolean;
  flagged_for_review: boolean;
  added_date: string;
  temporary_pin?: string;
}

export interface BackendAdminUser {
  id: number;
  username: string;
  name: string;
  email: string;
  phone?: string | null;
  role: "admin" | "super_admin";
  status: "active" | "deactivated";
  must_change_pin: boolean;
  created_date: string;
  temporary_password?: string;
}

export interface BackendAuditLog {
  id: number;
  actor: string;
  action: string;
  target: string;
  timestamp: string;
}

export interface BackendSettings {
  association_contact_number: string;
  is_configured: boolean;
  warning: string | null;
}

// ── Model Transformers ───────────────────────────────────────────────────────

export function transformBackendListing(b: BackendListingDetail | BackendListingList): Listing {
  const isDetail = "photos" in b;
  const detail = isDetail ? (b as BackendListingDetail) : null;

  const images =
    detail?.photos?.map((p) => resolveMediaUrl(p.url || p.file)).filter(Boolean) ||
    (b.thumbnail ? [resolveMediaUrl(b.thumbnail)] : []);

  let availability: Listing["availability"] = "available";
  if (detail?.is_rented_sold || b.status === "rented_sold") availability = "taken";
  else if (b.status === "under_offer") availability = "under_offer";

  let rentPeriod: "year" | "month" | undefined;
  if (b.listing_type === "rent") {
    rentPeriod = b.price_period === "per_month" ? "month" : "year";
  }

  return {
    id: String(b.id),
    category: b.category,
    title: b.title,
    deal: b.listing_type || "rent",
    price: b.price ?? 0,
    ward: b.ward_name || "",
    areaName: b.area_name || "",
    landmark: b.area_name || "",
    images,
    description: detail?.description || "",
    agentId: b.agent_id || "",
    ...(b.agent_name ? { agentName: b.agent_name } : {}),
    ...(typeof b.is_verified === "boolean" ? { isVerified: b.is_verified } : {}),
    status: b.status === "draft" ? "draft" : "published",
    availability,
    ...(rentPeriod ? { rentPeriod } : {}),
    ...(detail?.house_details?.bedrooms != null ? { beds: detail.house_details.bedrooms } : {}),
    ...(detail?.house_details?.bathrooms != null ? { baths: detail.house_details.bathrooms } : {}),
    ...(detail?.house_details?.house_type != null
      ? { houseType: detail.house_details.house_type }
      : {}),
    ...(detail?.shop_details?.size != null ? { shopSize: detail.shop_details.size } : {}),
    ...(detail?.shop_details?.location_type != null
      ? { shopType: detail.shop_details.location_type }
      : {}),
    ...(detail?.land_details?.plot_description != null
      ? { plotText: detail.land_details.plot_description }
      : {}),
    ownerAuthorized: detail?.owner_authorization_confirmed ?? b.status !== "draft",
    createdAt: b.created_at?.slice(0, 10) || new Date().toISOString().slice(0, 10),
  };
}

export function transformBackendAgent(b: BackendAgentProfile): Agent {
  return {
    id: String(b.id),
    code: b.agent_id,
    name: b.name,
    phone: b.phone,
    ...(b.email ? { email: b.email } : {}),
    ward: b.home_ward_name,
    status: b.status,
    joined: b.added_date?.slice(0, 10) || new Date().toISOString().slice(0, 10),
    mustChangePin: b.must_change_pin,
  };
}

// ── API Modules ──────────────────────────────────────────────────────────────

export const api = {
  // ── Public Surface ──────────────────────────────────────────────────────────
  public: {
    async getListings(params?: {
      category?: string | undefined;
      listing_type?: string | undefined;
      ward?: string | number | undefined;
      area?: string | number | undefined;
      min_price?: number | undefined;
      max_price?: number | undefined;
      bedrooms?: number | undefined;
      price_period?: string | undefined;
      keyword?: string | undefined;
      sort?: string | undefined;
      page?: number | undefined;
      limit?: number | undefined;
    }): Promise<{
      items: BackendListingList[];
      totalCount: number;
      totalPages: number;
      page: number;
    }> {
      const q = new URLSearchParams();
      if (params) {
        Object.entries(params).forEach(([k, v]) => {
          if (v !== undefined && v !== null && v !== "") {
            q.append(k, String(v));
          }
        });
      }
      const qs = q.toString();
      const { data, headers } = await requestWithMeta<BackendListingList[]>(
        `public/listings/${qs ? `?${qs}` : ""}`,
      );
      const totalCount = parseInt(headers.get("X-Total-Count") || "", 10);
      const totalPages = parseInt(headers.get("X-Total-Pages") || "", 10);
      const page = parseInt(headers.get("X-Page") || "", 10);
      const items = Array.isArray(data) ? data : [];
      return {
        items,
        totalCount: Number.isFinite(totalCount) ? totalCount : items.length,
        totalPages: Number.isFinite(totalPages) && totalPages > 0 ? totalPages : 1,
        page: Number.isFinite(page) && page > 0 ? page : (params?.page ?? 1),
      };
    },

    async getListing(id: string | number): Promise<BackendListingDetail> {
      return request<BackendListingDetail>(`public/listings/${id}/`);
    },

    async verifySaved(ids: number[]): Promise<
      Array<{
        id: number;
        is_available: boolean;
        message_en?: string;
        message_ha?: string;
        title?: string;
        category?: Category;
        price?: number;
        price_period?: string;
        ward_name?: string;
        area_name?: string;
        thumbnail?: string | null;
      }>
    > {
      return request("public/listings/saved/", {
        method: "POST",
        body: JSON.stringify({ listing_ids: ids }),
      });
    },

    async recordEnquiry(payload: {
      listing: number;
      contact_method: "call" | "whatsapp" | "association";
      seeker_fingerprint?: string;
    }): Promise<{ detail: string; contact_method: string }> {
      return request<{ detail: string; contact_method: string }>("public/enquiries/", {
        method: "POST",
        body: JSON.stringify({
          listing_id: payload.listing,
          contact_method: payload.contact_method,
          ...(payload.seeker_fingerprint ? { fingerprint: payload.seeker_fingerprint } : {}),
        }),
      });
    },

    async lookupAgent(agentId: string): Promise<{
      agent_id: string;
      name: string;
      home_ward: string;
      is_verified: boolean;
      is_suspended: boolean;
      notice_en: string;
      notice_ha: string;
    }> {
      return request(`public/agents/${encodeURIComponent(agentId)}/`);
    },

    async getLocations(): Promise<
      Array<{
        id: number;
        name: string;
        areas: Array<{ id: number; name: string }>;
      }>
    > {
      return request("public/locations/");
    },

    async getSecurityQuestions(): Promise<Array<{ id: number; en: string; ha: string }>> {
      return request("public/security-questions/");
    },
  },

  // ── Auth ────────────────────────────────────────────────────────────────────
  auth: {
    async agentLogin(phone: string, pin: string) {
      const res = await request<{
        token: string;
        role: "agent";
        status: "active" | "suspended";
        must_change_pin: boolean;
        agent_id: string;
        name: string;
      }>("auth/agent/login/", {
        method: "POST",
        body: JSON.stringify({ identifier: phone, pin }),
      });
      setToken(res.token);
      setAuthUser({
        name: res.name,
        role: res.role,
        status: res.status,
        mustChangePin: res.must_change_pin,
        agentId: res.agent_id,
        phone,
      });
      return res;
    },

    async agentForgotPinQuestion(phone: string) {
      return request<{
        question_id: number;
        question_en: string;
        question_ha: string;
      }>("auth/agent/forgot-pin/question/", {
        method: "POST",
        body: JSON.stringify({ phone }),
      });
    },

    async agentForgotPinReset(payload: {
      phone: string;
      answer: string;
      new_pin: string;
      confirm_pin: string;
    }) {
      return request<{ detail: string }>("auth/agent/forgot-pin/reset/", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },

    async adminLogin(username: string, password: string) {
      const res = await request<{
        token: string;
        user_id: number;
        role: "admin" | "super_admin";
        status: "active" | "deactivated";
        must_change_pin: boolean;
        username: string;
        name: string;
        email?: string;
      }>("auth/admin/login/", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      setToken(res.token);
      setAuthUser({
        id: res.user_id,
        name: res.name,
        role: res.role,
        status: res.status,
        mustChangePin: res.must_change_pin,
        username: res.username,
        ...(res.email ? { email: res.email } : {}),
      });
      return res;
    },

    async adminForgotPassword(email: string) {
      return request<{ detail: string }>("auth/admin/forgot-password/", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
    },

    async adminResetPassword(payload: {
      email: string;
      token: string;
      new_password: string;
      confirm_password: string;
    }) {
      return request<{ detail: string }>("auth/admin/reset-password/", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },

    async superAdminRecovery(payload: {
      recovery_code: string;
      username: string;
      new_password: string;
      confirm_password: string;
    }) {
      return request<{ detail: string }>("auth/admin/superadmin-recovery/", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },

    async firstLoginSetup(payload: {
      new_pin?: string;
      confirm_pin?: string;
      security_question_id?: number;
      security_answer?: string;
      confirm_security_answer?: string;
      new_password?: string;
      confirm_password?: string;
    }) {
      const res = await request<{ detail: string }>("auth/first-login/", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const current = getAuthUser();
      if (current) {
        setAuthUser({ ...current, mustChangePin: false });
      }
      return res;
    },

    async logout() {
      try {
        await request<{ detail: string }>("auth/logout/", { method: "POST" });
      } catch {
        /* ignore */
      } finally {
        setToken(null);
      }
    },
  },

  // ── Agent Portal ────────────────────────────────────────────────────────────
  agent: {
    async getProfile(): Promise<BackendAgentProfile> {
      return request<BackendAgentProfile>("agent/profile/");
    },

    async changePin(payload: { current_pin: string; new_pin: string; confirm_pin: string }) {
      return request<{ detail: string }>("agent/change-pin/", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },

    async changeSecurityQuestion(payload: {
      current_pin: string;
      security_question_id: number;
      security_answer: string;
      confirm_security_answer: string;
    }) {
      return request<{ detail: string }>("agent/change-security-question/", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },

    async getListings(): Promise<BackendListingList[]> {
      return request<BackendListingList[]>("agent/listings/");
    },

    async getListing(id: number | string): Promise<BackendListingDetail> {
      return request<BackendListingDetail>(`agent/listings/${id}/`);
    },

    async createListing(data: FormData | Record<string, unknown>): Promise<BackendListingDetail> {
      const isFormData = typeof FormData !== "undefined" && data instanceof FormData;
      return request<BackendListingDetail>(
        "agent/listings/",
        {
          method: "POST",
          body: isFormData ? data : JSON.stringify(data),
        },
        isFormData,
      );
    },

    async updateListing(
      id: number | string,
      data: FormData | Partial<BackendListingDetail> | Record<string, unknown>,
    ): Promise<BackendListingDetail> {
      const isFormData = typeof FormData !== "undefined" && data instanceof FormData;
      return request<BackendListingDetail>(
        `agent/listings/${id}/`,
        {
          method: "PATCH",
          body: isFormData ? data : JSON.stringify(data),
        },
        isFormData,
      );
    },

    async deleteListing(id: number | string): Promise<{
      detail: string;
      undo_available: boolean;
      listing_id: number;
    }> {
      return request(`agent/listings/${id}/`, { method: "DELETE" });
    },

    async undoRemoveListing(id: number | string): Promise<{
      detail: string;
      status: string;
    }> {
      return request(`agent/listings/${id}/undo-remove/`, { method: "POST" });
    },

    async getEnquiries(): Promise<{
      counts_per_listing: Array<{ listing_id: number; listing__title: string; total: number }>;
      enquiries: Array<{
        id: number;
        listing: number;
        listing_title: string;
        agent: number;
        contact_method: string;
        is_via_association: boolean;
        created_at: string;
      }>;
    }> {
      return request("agent/enquiries/");
    },
  },

  // ── Admin Dashboard ─────────────────────────────────────────────────────────
  admin: {
    async getAgents(): Promise<BackendAgentProfile[]> {
      return request<BackendAgentProfile[]>("admin/agents/");
    },

    async createAgent(payload: {
      name: string;
      phone: string;
      agent_id: string;
      home_ward: number;
      email?: string | null;
    }): Promise<BackendAgentProfile> {
      return request<BackendAgentProfile>("admin/agents/", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },

    async updateAgent(
      id: number | string,
      payload: { name?: string; home_ward?: number; email?: string | null },
    ): Promise<BackendAgentProfile> {
      return request<BackendAgentProfile>(`admin/agents/${id}/`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
    },

    async suspendAgent(id: number | string): Promise<{ detail: string }> {
      return request(`admin/agents/${id}/suspend/`, { method: "POST" });
    },

    async reinstateAgent(id: number | string): Promise<{ detail: string }> {
      return request(`admin/agents/${id}/reinstate/`, { method: "POST" });
    },

    async reissueCredential(id: number | string): Promise<{
      detail: string;
      temporary_pin: string;
    }> {
      return request(`admin/agents/${id}/reissue-credential/`, { method: "POST" });
    },

    async removeAgent(id: number | string): Promise<{ detail: string }> {
      return request(`admin/agents/${id}/remove/`, { method: "DELETE" });
    },

    async getListings(): Promise<BackendListingList[]> {
      return request<BackendListingList[]>("admin/listings/");
    },

    async unpublishListing(id: number | string): Promise<{ detail: string }> {
      return request(`admin/listings/${id}/unpublish/`, { method: "POST" });
    },

    async removeListing(id: number | string): Promise<{
      detail: string;
      undo_available: boolean;
      listing_id: number;
    }> {
      return request(`admin/listings/${id}/remove/`, { method: "DELETE" });
    },

    async undoRemoveListing(id: number | string): Promise<{ detail: string; status: string }> {
      return request(`admin/listings/${id}/undo-remove/`, { method: "POST" });
    },

    async getWards(): Promise<BackendWard[]> {
      return request<BackendWard[]>("admin/locations/wards/");
    },

    async createWard(name: string): Promise<BackendWard> {
      return request<BackendWard>("admin/locations/wards/", {
        method: "POST",
        body: JSON.stringify({ name }),
      });
    },

    async updateWard(
      id: number,
      payload: { name?: string; is_active?: boolean },
    ): Promise<BackendWard> {
      return request<BackendWard>(`admin/locations/wards/${id}/`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
    },

    async getAreas(): Promise<BackendArea[]> {
      return request<BackendArea[]>("admin/locations/areas/");
    },

    async createArea(payload: { ward: number; name: string }): Promise<BackendArea> {
      return request<BackendArea>("admin/locations/areas/", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },

    async updateArea(
      id: number,
      payload: { name?: string; is_active?: boolean },
    ): Promise<BackendArea> {
      return request<BackendArea>(`admin/locations/areas/${id}/`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
    },

    async getAuditLogs(): Promise<BackendAuditLog[]> {
      return request<BackendAuditLog[]>("admin/audit-logs/");
    },

    async getSettings(): Promise<BackendSettings> {
      return request<BackendSettings>("admin/settings/");
    },

    async setAssociationNumber(number: string): Promise<{ detail: string; number: string }> {
      return request("admin/settings/association-number/", {
        method: "POST",
        body: JSON.stringify({ association_contact_number: number }),
      });
    },

    async getAdministrators(): Promise<BackendAdminUser[]> {
      return request<BackendAdminUser[]>("admin/administrators/");
    },

    async createAdministrator(payload: {
      name: string;
      username: string;
      email: string;
      phone?: string | null;
    }): Promise<BackendAdminUser> {
      return request<BackendAdminUser>("admin/administrators/", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },

    async deactivateAdministrator(id: number | string): Promise<{ detail: string }> {
      return request(`admin/administrators/${id}/deactivate/`, { method: "POST" });
    },

    async reactivateAdministrator(id: number | string): Promise<{ detail: string }> {
      return request(`admin/administrators/${id}/reactivate/`, { method: "POST" });
    },

    async reissueAdminCredential(id: number | string): Promise<{
      detail: string;
      temporary_password: string;
    }> {
      return request(`admin/administrators/${id}/reissue-credential/`, { method: "POST" });
    },

    async changePassword(payload: {
      current_password: string;
      new_password: string;
      confirm_password: string;
    }) {
      return request<{ detail: string }>("admin/change-password/", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },

    async changeOwnEmail(payload: { current_password: string; new_email: string }) {
      return request<{ detail: string; email: string }>("admin/superadmin/change-email/", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },

    async handover(payload: { username: string; password: string; target_admin_id: number }) {
      return request<{
        detail: string;
        new_superadmin_username: string;
        recovery_codes: string[];
      }>("admin/superadmin/handover/", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },

    async regenerateRecoveryCodes(password: string) {
      return request<{
        detail: string;
        recovery_codes: string[];
      }>("admin/superadmin/regenerate-recovery-codes/", {
        method: "POST",
        body: JSON.stringify({ password }),
      });
    },

    async getRecoveryCodesStatus() {
      return request<{ unused_recovery_codes_count: number }>(
        "admin/superadmin/recovery-codes-status/",
      );
    },
  },

  // ── Health / Connection Check ───────────────────────────────────────────────
  async isBackendLive(): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE_URL.replace(/\/$/, "")}/public/locations/`, {
        method: "GET",
        headers: { Accept: "application/json" },
      });
      return res.ok;
    } catch {
      return false;
    }
  },
};
