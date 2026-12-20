/**
 * Unified HTTP client for the FastAPI backend (/api/v1).
 *
 * - On the server (Next.js SSR), uses API_INTERNAL_URL (e.g. http://backend:8000/api/v1 inside
 *   Docker) falling back to NEXT_PUBLIC_API_BASE_URL / http://localhost:8000/api/v1.
 * - In the browser, uses NEXT_PUBLIC_API_BASE_URL (falling back to NEXT_PUBLIC_AUTH_API_URL or
 *   http://localhost:8000/api/v1), sends cookies (`credentials: "include"`), and transparently
 *   refreshes expired access tokens once on 401.
 */

const PUBLIC_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  process.env.NEXT_PUBLIC_AUTH_API_URL ||
  "http://localhost:8000/api/v1"
).replace(/\/$/, "");

export function apiBaseUrl(): string {
  if (typeof window === "undefined") {
    const internal = process.env.API_INTERNAL_URL;
    if (internal) return internal.replace(/\/$/, "");
  }
  return PUBLIC_BASE;
}

export const API_PUBLIC_URL = PUBLIC_BASE;

export interface ApiErrorDetail {
  field: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: ApiErrorDetail[],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type ErrorEnvelope = {
  error?: {
    code?: string;
    message?: string;
    details?: ApiErrorDetail[];
  };
};

async function parseError(res: Response): Promise<ApiError> {
  const body = (await res.json().catch(() => null)) as ErrorEnvelope | null;
  const code =
    body?.error?.code ??
    (res.status === 401
      ? "not_authenticated"
      : res.status === 403
        ? "forbidden"
        : res.status === 404
          ? "not_found"
          : res.status === 429
            ? "rate_limited"
            : "http_error");
  const message = body?.error?.message ?? `Request failed with status ${res.status}`;
  return new ApiError(res.status, code, message, body?.error?.details);
}

let refreshInFlight: Promise<boolean> | null = null;

/** Browser only: swap the refresh cookie for a new access token. Resolves to success. */
export function tryRefreshSession(): Promise<boolean> {
  return refreshSession();
}

async function refreshSession(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (!refreshInFlight) {
    refreshInFlight = fetch(`${PUBLIC_BASE}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers: { Accept: "application/json" },
    })
      .then((r) => r.ok)
      .catch(() => false)
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Record<
    string,
    string | number | boolean | null | undefined | readonly (string | number)[]
  >;
  headers?: HeadersInit;
  signal?: AbortSignal;
  cache?: RequestCache;
  next?: NextFetchRequestConfig;
  skipRefresh?: boolean;
  /** Let the request outlive the page (saving answers as the tab closes). */
  keepalive?: boolean;
}

export function buildQuery(query?: RequestOptions["query"]): string {
  if (!query) return "";
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v)) {
      for (const item of v) params.append(k, String(item));
      continue;
    }
    params.set(k, String(v));
  }
  const s = params.toString();
  return s ? `?${s}` : "";
}

export async function apiRequest<T>(path: string, opts: RequestOptions = {}, retried = false): Promise<T> {
  const method = opts.method ?? "GET";
  const url = `${apiBaseUrl()}${path}${buildQuery(opts.query)}`;
  const isBrowser = typeof window !== "undefined";

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      credentials: isBrowser ? "include" : undefined,
      headers: {
        Accept: "application/json",
        ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...opts.headers,
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: opts.signal,
      keepalive: opts.keepalive,
      cache: opts.cache ?? (isBrowser ? undefined : "no-store"),
      next: opts.next,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiError(0, "network", "Could not reach the server. Check your connection.");
  }

  if (res.status === 401 && isBrowser && !retried && !opts.skipRefresh) {
    const refreshed = await refreshSession();
    if (refreshed) return apiRequest<T>(path, opts, true);
  }

  if (!res.ok) {
    throw await parseError(res);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

export const apiGet = <T>(
  path: string,
  query?: RequestOptions["query"],
  opts?: Omit<RequestOptions, "method" | "query" | "body">,
) => apiRequest<T>(path, { ...opts, method: "GET", query });

export const apiPost = <T>(path: string, body?: unknown, opts?: Omit<RequestOptions, "method" | "body">) =>
  apiRequest<T>(path, { ...opts, method: "POST", body });

export const apiPut = <T>(path: string, body?: unknown, opts?: Omit<RequestOptions, "method" | "body">) =>
  apiRequest<T>(path, { ...opts, method: "PUT", body });

export const apiPatch = <T>(path: string, body?: unknown, opts?: Omit<RequestOptions, "method" | "body">) =>
  apiRequest<T>(path, { ...opts, method: "PATCH", body });

export const apiDelete = <T = void>(
  path: string,
  query?: RequestOptions["query"],
  opts?: Omit<RequestOptions, "method" | "query" | "body">,
) => apiRequest<T>(path, { ...opts, method: "DELETE", query });

/**
 * Helper for Server Components that want to forward the incoming browser cookie header
 * to authenticated endpoints (e.g. premium exam detail).
 */
export async function ssrCookieHeaders(): Promise<HeadersInit | undefined> {
  if (typeof window !== "undefined") return undefined;
  try {
    const { cookies } = await import("next/headers");
    const store = await cookies();
    const raw = store.toString();
    return raw ? { Cookie: raw } : undefined;
  } catch {
    return undefined;
  }
}
