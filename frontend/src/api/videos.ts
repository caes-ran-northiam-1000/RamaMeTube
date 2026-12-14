import { API_BASE, request, requestBlob, type RequestOptions } from "./client";
import type { Video, VideoDetail, VideoList, Rendition, ApiErrorBody } from "../types";

export interface PlaybackInfo {
  master_url: string;
  token_expires_in: number;
  duration_seconds: number | null;
  resume_seconds: number;
  renditions: string[];
}
export interface UploadInit { upload_id: string; chunk_size: number; total_chunks: number; expires_at: string; }
export interface DuplicateInit { duplicate: true; video_id: string; }
export interface UploadStatus {
  upload_id: string;
  status: "open" | "complete" | "aborted" | "expired";
  total_chunks: number;
  received_chunks: number[];
  missing_chunks: number[];
  chunk_size: number;
  video_id?: string | null;
}
export interface TrashItem { video_id: string; title: string; size_bytes: number; deleted_at: string; purge_after: string | null; }
export interface TagCount { name: string; count: number; }
export interface TranscriptSegment { id: number; language: string; start_seconds: number; end_seconds: number; text: string; }
export interface TranscriptPage { items: TranscriptSegment[]; total: number; }
export interface SuggestedChapter { title: string; start_seconds: number; reason: "opening" | "pause" | "interval"; }
export interface TagSuggestion { name: string; reason: string; score: number; }
export interface SearchHit {
  kind: "video" | "tag" | "note" | "journal" | "transcript";
  video_id: string;
  snippet: string;
  timestamp_seconds: number | null;
}
export interface VideoListParams {
  mode?: "all" | "recent" | "favorites" | "watch_later" | "unwatched" | "folders";
  folder?: string;
  limit?: number;
  cursor?: string | null;
}

const THUMB_CACHE_LIMIT = 96;
interface ThumbEntry { promise: Promise<string>; references: number; }
const thumbCache = new Map<string, ThumbEntry>();

function trimThumbCache(): void {
  while (thumbCache.size > THUMB_CACHE_LIMIT) {
    let evicted = false;
    for (const [videoId, entry] of thumbCache) {
      if (entry.references !== 0) continue;
      thumbCache.delete(videoId);
      void entry.promise.then((url) => URL.revokeObjectURL(url)).catch(() => {});
      evicted = true;
      break;
    }
    if (!evicted) break;
  }
}

export const videosApi = {
  list: (params: VideoListParams = {}) => request<VideoList>("/videos", { query: { ...params } }),
  duplicates: () => request<{ groups: { content_hash: string; videos: { video_id: string; title: string; size_bytes: number; created_at: string }[] }[] }>("/videos/duplicates"),
  get: (videoId: string) => request<VideoDetail>("/videos/" + videoId),
  tagSuggestions: (videoId: string) => request<{ items: TagSuggestion[]; based_on: string }>("/videos/" + videoId + "/tag-suggestions"),
  bulkUpdate: (videoIds: string[], patch: { folder_path?: string; is_favorite?: boolean; watch_later?: boolean; tags?: string[] }) =>
    request<{ updated: number; video_ids: string[] }>("/videos/bulk", { method: "PATCH", json: { video_ids: videoIds, ...patch } }),
  update: (videoId: string, patch: { title?: string; folder_path?: string; is_favorite?: boolean; watch_later?: boolean; tags?: string[] }) =>
    request<VideoDetail>("/videos/" + videoId, { method: "PATCH", json: patch }),
  moveToTrash: (videoId: string) => request<void>("/videos/" + videoId, { method: "DELETE" }),
  playback: (videoId: string) => request<PlaybackInfo>("/videos/" + videoId + "/stream"),
  chapters: (videoId: string) => request<{ items: SuggestedChapter[]; source_count: number }>("/videos/" + videoId + "/chapters"),
  transcript: (videoId: string, params: { q?: string; limit?: number; offset?: number } = {}) =>
    request<TranscriptPage>("/videos/" + videoId + "/transcript", { query: params }),
  masterPlaylistUrl: (info: PlaybackInfo) => API_BASE + info.master_url,

  retainThumbObjectUrl: (videoId: string): Promise<string> => {
    let entry = thumbCache.get(videoId);
    if (!entry) {
      const pending = requestBlob("/videos/" + videoId + "/thumb").then((blob) => URL.createObjectURL(blob));
      entry = { promise: pending, references: 0 };
      thumbCache.set(videoId, entry);
      pending.catch(() => {
        if (thumbCache.get(videoId) === entry) thumbCache.delete(videoId);
      });
    } else {
      thumbCache.delete(videoId);
      thumbCache.set(videoId, entry);
    }
    entry.references += 1;
    trimThumbCache();
    return entry.promise;
  },

  releaseThumbObjectUrl: (videoId: string): void => {
    const entry = thumbCache.get(videoId);
    if (!entry) return;
    entry.references = Math.max(0, entry.references - 1);
    trimThumbCache();
  },

  clearThumbCache: (): void => {
    for (const entry of thumbCache.values()) {
      void entry.promise.then((url) => URL.revokeObjectURL(url)).catch(() => {});
    }
    thumbCache.clear();
  },

  frame: (videoId: string, seconds: number) => requestBlob("/videos/" + videoId + "/frame", { query: { t: seconds } }),
  saveProgress: (videoId: string, positionSeconds: number, durationSeconds?: number, keepalive = false) =>
    request<void>("/videos/" + videoId + "/progress", {
      method: "PUT",
      json: { position_seconds: positionSeconds, duration_seconds: durationSeconds },
      keepalive,
    } as RequestOptions),
  retry: (videoId: string) => request<{ video_id: string; status: string }>("/videos/" + videoId + "/retry", { method: "POST" }),
  tags: () => request<{ items: TagCount[] }>("/tags"),
  search: (q: string, scope: "all" | "titles" | "tags" | "notes" | "journal" | "transcripts" = "all", limit = 20) =>
    request<{ query: string; results: SearchHit[] }>("/search", { query: { q, scope, limit } }),

  initUpload: (filename: string, sizeBytes: number, contentSha256?: string) =>
    request<UploadInit | DuplicateInit>("/videos/upload/init", {
      method: "POST", json: { filename, size_bytes: sizeBytes, content_sha256: contentSha256 },
    }),
  uploadStatus: (uploadId: string) => request<UploadStatus>("/videos/upload/" + uploadId),
  putChunk: (uploadId: string, index: number, blob: Blob, signal?: AbortSignal) =>
    request<void>("/videos/upload/" + uploadId, {
      method: "PUT",
      body: blob,
      headers: { "X-Chunk-Index": String(index), "Content-Type": "application/octet-stream" },
      signal,
    }),
  finishUpload: (uploadId: string) => request<{ video_id: string; status: string }>("/videos/upload/" + uploadId + "/done", { method: "POST" }),
  abortUpload: (uploadId: string) => request<void>("/videos/upload/" + uploadId, { method: "DELETE" }),

  trash: () => request<{ items: TrashItem[] }>("/trash"),
  restore: (videoId: string) => request<{ video_id: string; restored: boolean }>("/trash/" + videoId + "/restore", { method: "POST" }),
  purge: (videoId: string) => request<{ video_id: string; queued: boolean }>("/trash/" + videoId, { method: "DELETE" }),
  emptyTrash: () => request<{ queued: number }>("/trash", { method: "DELETE" }),
};

export type { Rendition, Video, ApiErrorBody };
