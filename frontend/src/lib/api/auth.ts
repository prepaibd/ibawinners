/**
 * Real authentication against the FastAPI backend (cookie sessions).
 * Built on the unified HTTP client (`lib/api/http.ts`).
 */
import type { MockUser } from "@/lib/store/app-store";
import { API_PUBLIC_URL, ApiError, apiDelete, apiGet, apiPatch, apiPost } from "./http";

export const AUTH_API_URL = API_PUBLIC_URL;
export const USE_REAL_AUTH = true;

export function googleLoginUrl(next: string) {
  return `${AUTH_API_URL}/auth/google/login?next=${encodeURIComponent(next)}`;
}

/** Current user, transparently refreshing an expired access token once. null = signed out. */
export async function fetchSession(): Promise<MockUser | null> {
  try {
    return await apiGet<MockUser>("/me");
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
}

export const serverLogout = () => apiPost<void>("/auth/logout").catch(() => undefined);

/** Permanent. Throws ApiError `reauth_required` unless the user signed in within 10 minutes. */
export const serverDeleteAccount = () => apiDelete<void>("/me");

export const serverUpdateProfile = (
  patch: Partial<Pick<MockUser, "name" | "program" | "targetDate">>,
) => apiPatch<MockUser>("/me", patch).catch(() => undefined);
