export type VideoStatus = "uploading" | "processing" | "ready" | "failed";

export interface User {
  public_id: string;
  email: string;
  display_name: string;
  is_admin: boolean;
  quota_bytes: number;
  used_bytes: number;
  two_factor_enabled: boolean;
  preferences: Record<string, unknown>;
  created_at: string;
  last_login_at: string | null;
}

export interface TokenPair {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: "Bearer";
}

export interface TwoFactorChallenge {
  two_factor_required: true;
  challenge_token: string;
  expires_in: number;
}

export type LoginResult = TokenPair | TwoFactorChallenge;

export function isTwoFactorChallenge(result: LoginResult): result is TwoFactorChallenge {
  return "two_factor_required" in result && result.two_factor_required === true;
}

export interface Video {
  public_id: string;
  title: string;
  folder_path: string;
  status: VideoStatus;
  duration_seconds: number | null;
  width: number | null;
  height: number | null;
  size_bytes: number;
  is_favorite: boolean;
  watch_later: boolean;
  created_at: string;
  updated_at: string;
}

export interface Rendition {
  name: string;
  width: number;
  height: number;
  bitrate_kbps: number | null;
}

export interface VideoDetail extends Video {
  description: string;
  original_filename: string;
  error_message: string | null;
  codec: string | null;
  fps: number | null;
  recorded_at: string | null;
  renditions: Rendition[];
  tags: string[];
  watch_position_seconds: number | null;
}

export interface VideoList {
  items: Video[];
  next_cursor: string | null;
}

export interface FeedItem {
  video_id: string;
  title: string;
  duration_seconds: number | null;
  is_favorite: boolean;
  watch_percent: number | null;
  thumb_url: string;
  thumb_path: string;
}

export interface FeedPage {
  items: FeedItem[];
  seed: number | null;
  page: number;
  has_more: boolean;
}

export interface Artefact {
  id: string;
  type: "note" | "memo" | "journal" | "photo_card" | "checklist" | "link" | "voice" | "sketch";
  title: string;
  body: string;
  data: {
    items?: { text: string; done: boolean }[];
    mood?: string;
    caption?: string;
    frame_style?: string;
    remind_at?: string | null;
    [key: string]: unknown;
  };
  timestamp_seconds: number | null;
  color: string | null;
  pinned: boolean;
  position: number;
  tags: string[];
  image_path: string | null;
  created_at: string;
  updated_at: string;
}

export interface Collection {
  id: string;
  name: string;
  description: string;
  sort_mode: "manual" | "newest";
  kind: "manual" | "smart";
  rules: Record<string, unknown> | null;
  sort_order: number;
  updated_at: string;
  video_count: number;
}

export interface Device {
  id: string;
  name: string;
  user_agent: string;
  ip: string | null;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  current: boolean;
}

export interface Usage {
  used_bytes: number;
  quota_bytes: number;
  percent: number;
  originals_bytes: number;
  transcodes_bytes: number;
  other_bytes?: number;
  available_bytes?: number;
  max_upload_bytes: number;
}

export interface ExportJob {
  id: string;
  status: "queued" | "running" | "ready" | "failed" | "expired";
  size_bytes: number | null;
  download_url: string | null;
  expires_at: string | null;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}
