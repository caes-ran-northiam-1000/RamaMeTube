import { API_BASE, request } from "./client";

export interface ShareLink {
  id: string;
  requires_password: boolean;
  allow_download: boolean;
  include_notes: boolean;
  expires_at: string | null;
  revoked: boolean;
  access_count: number;
  last_accessed_at: string | null;
}

export interface ShareCreateInput {
  expires_in_days?: number | null;
  password?: string | null;
  allow_download?: boolean;
  include_notes?: boolean;
}

export interface SharedVideo {
  title: string;
  duration_seconds: number | null;
  requires_password: boolean;
  allow_download: boolean;
  include_notes: boolean;
  thumb_url: string;
  stream_path: string;
}

export const sharingApi = {
  list: (videoId: string) => request<{ items: ShareLink[] }>(`/videos/${videoId}/shares`),

  create: (videoId: string, input: ShareCreateInput) =>
    request<{ id: string; url: string; expires_at: string | null }>(`/videos/${videoId}/shares`, {
      method: "POST",
      json: input,
    }),

  revoke: (shareId: string) => request<void>(`/shares/${shareId}`, { method: "DELETE" }),

  // Public: no account required.
  view: (token: string) => request<SharedVideo>(`/s/${token}`, { auth: false }),

  unlock: (token: string, password: string) =>
    request<{ unlock_token: string | null; expires_in: number }>(`/s/${token}/unlock`, {
      method: "POST",
      json: { password },
      auth: false,
    }),

  streamInfo: (token: string, unlockToken: string | null) =>
    request<{ master_url: string; token_expires_in: number; duration_seconds: number | null; allow_download: boolean }>(
      `/s/${token}/stream`,
      {
        auth: false,
        headers: unlockToken ? { "X-Share-Unlock": unlockToken } : undefined,
      },
    ),

  playlistUrl: (masterPath: string) => `${API_BASE}${masterPath}`,
};
