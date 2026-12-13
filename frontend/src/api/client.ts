import { useAuthStore } from "../store/authStore";
import type { ApiErrorBody, TokenPair } from "../types";
import { COOKIE_REFRESH } from "../lib/authMode";

export const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "/api";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type Query = Record<string, string | number | boolean | null | undefined>;

export interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: BodyInit | null;
  json?: unknown;
  query?: Query;
  /** Send the access token and retry once after a refresh. Defaults to true. */
  auth?: boolean;
}

// One refresh at a time. Parallel requests that all get a 401 share the same refresh.
let refreshInFlight: Promise<boolean> | null = null;

export function refreshSession(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const refreshToken = useAuthStore.getState().refreshToken;
      if (!COOKIE_REFRESH && !refreshToken) return false;

      // Cookie mode: the browser sends the HttpOnly refresh cookie itself, so the body stays empty.
      const init: RequestInit = COOKIE_REFRESH
        ? { method: "POST", credentials: "same-origin" }
        : {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ refresh_token: refreshToken }),
          };
      const res = await fetch(`${API_BASE}/auth/refresh`, init);
      if (!res.ok) {
        useAuthStore.getState().clear();
        return false;
      }
      const pair = (await res.json()) as TokenPair;
      // In cookie mode the refresh token is never kept in JavaScript, even if the body includes it.
      useAuthStore.getState().setTokens(pair.access_token, COOKIE_REFRESH ? null : pair.refresh_token);
      return true;
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

function buildUrl(path: string, query?: Query): string {
  const url = new URL(`${API_BASE}${path}`, window.location.origin);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function send(path: string, opts: RequestOptions): Promise<Response> {
  const headers = new Headers(opts.headers);
  let body = opts.body;

  if (opts.json !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(opts.json);
  }
  if (opts.auth !== false) {
    const token = useAuthStore.getState().accessToken;
    if (token) headers.set("Authorization", `Bearer ${token}`);
  }

  return fetch(buildUrl(path, opts.query), {
    method: opts.method,
    headers,
    body,
    signal: opts.signal,
    credentials: opts.credentials,
    keepalive: opts.keepalive,
  });
}

async function parseBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    // A proxy error page or a truncated response. Keep the raw text for the error message.
    return { __raw: text };
  }
}

export async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  let res = await send(path, opts);

  if (res.status === 401 && opts.auth !== false) {
    if (await refreshSession()) {
      res = await send(path, opts);
    }
  }

  if (res.status === 204) return undefined as T;

  const data = await parseBody(res);
  if (!res.ok) {
    const envelope = (data as { error?: ApiErrorBody["error"] } | undefined)?.error;
    throw new ApiError(
      res.status,
      envelope?.code ?? "http_error",
      envelope?.message ?? `Request failed (${res.status})`,
      envelope?.details,
    );
  }
  return data as T;
}


/** Authenticated binary request with the same single-refresh behavior as request(). */
export async function requestBlob(path: string, opts: RequestOptions = {}): Promise<Blob> {
  let res = await send(path, opts);
  if (res.status === 401 && opts.auth !== false && await refreshSession()) {
    res = await send(path, opts);
  }
  if (!res.ok) {
    const data = await parseBody(res);
    const envelope = (data as { error?: ApiErrorBody["error"] } | undefined)?.error;
    throw new ApiError(
      res.status,
      envelope?.code ?? "http_error",
      envelope?.message ?? `Request failed (${res.status})`,
      envelope?.details,
    );
  }
  return res.blob();
}
