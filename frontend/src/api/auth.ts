import { request } from "./client";
import type { LoginResult, TokenPair, User } from "../types";

export const authApi = {
  register: (email: string, password: string, displayName?: string) =>
    request<User>("/auth/register", {
      method: "POST",
      json: { email, password, display_name: displayName },
      auth: false,
    }),

  login: (email: string, password: string, keepSignedIn = true, deviceName?: string) =>
    request<LoginResult>("/auth/login", {
      method: "POST",
      json: { email, password, keep_signed_in: keepSignedIn, device_name: deviceName },
      auth: false,
    }),

  devLogin: () =>
    request<TokenPair>("/auth/dev-login", {
      method: "POST",
      auth: false,
    }),

  loginTwoFactor: (challengeToken: string, code: string) =>
    request<TokenPair>("/auth/login/2fa", {
      method: "POST",
      json: { challenge_token: challengeToken, code },
      auth: false,
    }),

  logout: () => request<void>("/auth/logout", { method: "POST" }),

  me: () => request<User>("/auth/me"),

  updateProfile: (patch: { display_name?: string; preferences?: Record<string, unknown> }) =>
    request<User>("/auth/me", { method: "PATCH", json: patch }),

  changePassword: (currentPassword: string, newPassword: string) =>
    request<void>("/auth/password", {
      method: "POST",
      json: { current_password: currentPassword, new_password: newPassword },
    }),

  twoFactorSetup: () =>
    request<{ secret: string; otpauth_uri: string }>("/auth/2fa/setup", { method: "POST" }),

  twoFactorEnable: (code: string) =>
    request<{ recovery_codes: string[] }>("/auth/2fa/enable", { method: "POST", json: { code } }),

  twoFactorDisable: (code: string) =>
    request<void>("/auth/2fa/disable", { method: "POST", json: { code } }),
};
