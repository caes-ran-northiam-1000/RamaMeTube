/**
 * Build-time switch for where the refresh token lives.
 *
 * "cookie": the server sets an HttpOnly refresh cookie. JavaScript never sees the
 *           refresh token, so an XSS bug cannot steal it. Requires backend support.
 * "storage" (default): the refresh token is kept in localStorage so "stay signed in"
 *           survives a reload. Works with the current backend.
 */
export const COOKIE_REFRESH = import.meta.env.VITE_AUTH_REFRESH === "cookie";
