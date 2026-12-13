import { request } from "./client";
import type { FeedPage } from "../types";

export type FeedMode = "shuffle" | "recent" | "favorites" | "unwatched";

export const feedApi = {
  page: (params: { mode: FeedMode; seed?: number; page: number }) =>
    request<FeedPage>("/feed", { query: params }),
};
