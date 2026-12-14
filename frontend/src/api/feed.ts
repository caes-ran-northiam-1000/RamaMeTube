import { request } from "./client";
import type { FeedPage } from "../types";

export type FeedMode = "shuffle" | "recent" | "favorites" | "unwatched";

export const feedApi = {
  recommendations: (limit = 12) => request<{ items: FeedPage["items"]; cold_start: boolean }>("/recommendations", { query: { limit } }),
  page: (params: { mode: FeedMode; seed?: number; page: number }) =>
    request<FeedPage>("/feed", { query: params }),
};
