/**
 * Real authentication against the FastAPI backend (cookie sessions).
 * Opt-in via NEXT_PUBLIC_AUTH_API_URL (e.g. http://localhost:8000/api/v1). While unset, the app
 * keeps using the localStorage mock in lib/store/app-store.ts. Independent of
 * NEXT_PUBLIC_API_BASE_URL, which switches *content* to REST.
 */
import type { MockUser } from "@/lib/store/app-store";

export const AUTH_API_URL = process.env.NEXT_PUBLIC_AUTH_API_URL ?? "";
export const USE_REAL_AUTH = AUTH_API_URL !== "";

const call = (method: string, path: string, body?: unknown) =>
  fetch(`${AUTH_API_URL}${path}`, {
    method,
    credentials: "include",
    headers: { Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });

export function googleLoginUrl(next: string) {
  return `${AUTH_API_URL}/auth/google/login?next=${encodeURIComponent(next)}`;
}

/** Current user, transparently refreshing an expired access token once. null = signed out. */
export async function fetchSession(): Promise<MockUser | null> {
  let res = await call("GET", "/me");
  if (res.status === 401) {
    const refreshed = await call("POST", "/auth/refresh");
    if (!refreshed.ok) return null;
    res = await call("GET", "/me");
  }
  if (!res.ok) throw new Error(`GET /me failed: ${res.status}`);
  return (await res.json()) as MockUser;
}

export const serverLogout = () => call("POST", "/auth/logout").catch(() => undefined);

export const serverUpdateProfile = (patch: Partial<Pick<MockUser, "name" | "program" | "targetDate">>) =>
  call("PATCH", "/me", patch).catch(() => undefined);
