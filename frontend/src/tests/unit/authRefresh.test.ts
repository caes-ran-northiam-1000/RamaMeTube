import { afterEach, describe, expect, it, vi } from "vitest";

const pair = {
  access_token: "a2",
  refresh_token: "r2",
  expires_in: 900,
  token_type: "Bearer" as const,
};

function ok(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as unknown as Response;
}
function fail(status: number): Response {
  return { ok: false, status, json: async () => ({}) } as unknown as Response;
}

/** Load a fresh copy of the modules so the build-time auth mode is re-read. */
async function load(mode: "storage" | "cookie") {
  vi.resetModules();
  vi.stubEnv("VITE_AUTH_REFRESH", mode);
  const client = await import("../../api/client");
  const { useAuthStore } = await import("../../store/authStore");
  return { refreshSession: client.refreshSession, useAuthStore };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("token refresh (storage mode)", () => {
  it("rotates tokens using the stored refresh token", async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok(pair));
    vi.stubGlobal("fetch", fetchMock);
    const { refreshSession, useAuthStore } = await load("storage");
    useAuthStore.setState({ accessToken: null, refreshToken: "r1" });

    expect(await refreshSession()).toBe(true);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({ refresh_token: "r1" });
    expect(useAuthStore.getState().accessToken).toBe("a2");
    expect(useAuthStore.getState().refreshToken).toBe("r2");
  });

  it("shares one request between parallel callers", async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok(pair));
    vi.stubGlobal("fetch", fetchMock);
    const { refreshSession, useAuthStore } = await load("storage");
    useAuthStore.setState({ accessToken: null, refreshToken: "r1" });

    const results = await Promise.all([refreshSession(), refreshSession(), refreshSession()]);

    expect(results).toEqual([true, true, true]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("clears the whole session when the server rejects the refresh", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(fail(401)));
    const { refreshSession, useAuthStore } = await load("storage");
    useAuthStore.setState({ accessToken: "old", refreshToken: "r1", user: null });

    expect(await refreshSession()).toBe(false);
    expect(useAuthStore.getState().accessToken).toBeNull();
    expect(useAuthStore.getState().refreshToken).toBeNull();
  });

  it("does not call the server when there is no refresh token", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { refreshSession, useAuthStore } = await load("storage");
    useAuthStore.setState({ accessToken: null, refreshToken: null });

    expect(await refreshSession()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("token refresh (cookie mode)", () => {
  it("sends no body and never keeps the refresh token in JavaScript", async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok(pair));
    vi.stubGlobal("fetch", fetchMock);
    const { refreshSession, useAuthStore } = await load("cookie");
    useAuthStore.setState({ accessToken: null, refreshToken: null });

    expect(await refreshSession()).toBe(true);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.body).toBeUndefined();
    expect(init.credentials).toBe("same-origin");
    expect(useAuthStore.getState().accessToken).toBe("a2");
    // The server returned a refresh_token in the body, but cookie mode must drop it.
    expect(useAuthStore.getState().refreshToken).toBeNull();
  });

  it("persists only the user, never the refresh token", async () => {
    const { useAuthStore } = await load("cookie");
    useAuthStore.setState({ accessToken: "a", refreshToken: "r" });
    useAuthStore.getState().setSession(pair, true);

    const persisted = JSON.parse(window.localStorage.getItem("rmt-auth") ?? "{}") as {
      state?: { refreshToken?: unknown };
    };
    expect(persisted.state?.refreshToken ?? null).toBeNull();
  });
});
