import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { safeStorage } from "../lib/safeStorage";
import { COOKIE_REFRESH } from "../lib/authMode";
import type { TokenPair, User } from "../types";

interface AuthState {
  /** Held in memory only. It is never written to storage. */
  accessToken: string | null;
  /**
   * Storage mode only. In cookie mode the refresh token sits in an HttpOnly cookie
   * that JavaScript cannot read, so this stays null.
   */
  refreshToken: string | null;
  user: User | null;
  setTokens: (accessToken: string, refreshToken: string | null) => void;
  setSession: (tokens: TokenPair, keepSignedIn: boolean) => void;
  setUser: (user: User | null) => void;
  clear: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      refreshToken: null,
      user: null,
      setTokens: (accessToken, refreshToken) =>
        set({ accessToken, refreshToken: COOKIE_REFRESH ? null : refreshToken }),
      setSession: (tokens, keepSignedIn) =>
        set({
          accessToken: tokens.access_token,
          refreshToken: COOKIE_REFRESH || !keepSignedIn ? null : tokens.refresh_token,
        }),
      setUser: (user) => set({ user }),
      clear: () => set({ accessToken: null, refreshToken: null, user: null }),
    }),
    {
      name: "rmt-auth",
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({
        refreshToken: COOKIE_REFRESH ? null : state.refreshToken,
        user: state.user,
      }),
    },
  ),
);
