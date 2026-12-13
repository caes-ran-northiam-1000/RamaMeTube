import { request } from "./client";
import type { Video } from "../types";

export interface WatchHistoryItem extends Video {
  position_seconds: number;
  watch_percent: number;
  completed: boolean;
  last_watched_at: string;
}

export interface SearchHistoryItem {
  id: string;
  query: string;
  created_at: string;
}

export interface HistorySettings {
  watch_paused: boolean;
  search_paused: boolean;
  retention_months: 3 | 18 | 36 | null;
}

export const historyApi = {
  settings: () => request<HistorySettings>("/history/settings"),

  updateSettings: (patch: Partial<HistorySettings>) =>
    request<HistorySettings>("/history/settings", { method: "PATCH", json: patch }),

  watch: (q = "") =>
    request<{ items: WatchHistoryItem[] }>("/history/watch", { query: q ? { q } : {} }),

  removeWatch: (videoId: string) =>
    request<void>(`/history/watch/${videoId}`, { method: "DELETE" }),

  clearWatch: () => request<void>("/history/watch", { method: "DELETE" }),

  search: () => request<{ items: SearchHistoryItem[] }>("/history/search"),

  removeSearch: (historyId: string) =>
    request<void>(`/history/search/${historyId}`, { method: "DELETE" }),

  clearSearch: () => request<void>("/history/search", { method: "DELETE" }),
};
