import { request } from "./client";
import type { Collection, Video } from "../types";

export type CollectionKind = "manual" | "smart";

export interface CollectionRules {
  unwatched?: boolean;
  favorite?: boolean;
  min_duration_seconds?: number;
  added_within_days?: number;
  tag?: string;
  folder_prefix?: string;
}

export interface CollectionInput {
  name: string;
  description?: string;
  sort_mode?: "manual" | "newest";
  kind: CollectionKind;
  sort_order?: number;
  /** Required for smart collections, rejected for manual ones. */
  rules?: CollectionRules;
}

export interface CollectionDetail extends Collection {
  videos: Video[];
}

export const collectionsApi = {
  list: () => request<{ items: Collection[] }>("/collections"),

  create: (input: CollectionInput) =>
    request<Collection>("/collections", { method: "POST", json: input }),

  get: (collectionId: string) =>
    request<CollectionDetail>(`/collections/${collectionId}`),

  update: (collectionId: string, patch: Partial<CollectionInput>) =>
    request<Collection>(`/collections/${collectionId}`, { method: "PATCH", json: patch }),

  remove: (collectionId: string) =>
    request<void>(`/collections/${collectionId}`, { method: "DELETE" }),

  /**
   * Replaces the ordered membership of a manual collection.
   * Smart collections are rejected by the server.
   */
  setVideos: (collectionId: string, videoIds: string[]) =>
    request<void>(`/collections/${collectionId}/videos`, {
      method: "PUT",
      json: { video_ids: videoIds },
    }),

  updateVideos: (collectionId: string, add: string[] = [], remove: string[] = []) =>
    request<Collection>(`/collections/${collectionId}/videos`, {
      method: "PUT",
      json: { video_ids: [], add, remove },
    }),
};
