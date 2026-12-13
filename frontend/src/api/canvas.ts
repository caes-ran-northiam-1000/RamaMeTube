import { request, requestBlob } from "./client";
import type { Artefact } from "../types";

export interface ArtefactInput {
  kind: "note" | "memo" | "journal" | "checklist";
  title?: string;
  body?: string;
  timestamp_seconds?: number | null;
  color?: string | null;
  tags?: string[];
  mood?: string;
  items?: { text: string; done: boolean }[];
}

export interface ArtefactPatch {
  title?: string;
  body?: string;
  timestamp_seconds?: number | null;
  color?: string | null;
  tags?: string[];
  mood?: string;
  items?: { text: string; done: boolean }[];
}

export interface TimelineItem {
  video_public_id: string;
  video_title: string;
  artefact: Artefact;
}

export const canvasApi = {
  list: (videoId: string, kind?: string) =>
    request<{ items: Artefact[] }>(`/videos/${videoId}/canvas`, { query: { kind } }),

  create: (videoId: string, input: ArtefactInput) =>
    request<Artefact>(`/videos/${videoId}/canvas`, { method: "POST", json: input }),

  /** Multipart: either an uploaded image or a captured frame at timestampSeconds. */
  createPhotoCard: (
    videoId: string,
    opts: { caption?: string; frameStyle?: "polaroid" | "film" | "plain" | "postcard"; timestampSeconds?: number; image?: File },
  ) => {
    const form = new FormData();
    if (opts.caption) form.append("caption", opts.caption);
    form.append("frame_style", opts.frameStyle ?? "plain");
    if (opts.timestampSeconds !== undefined) form.append("timestamp_seconds", String(opts.timestampSeconds));
    if (opts.image) form.append("image", opts.image);
    return request<Artefact>(`/videos/${videoId}/canvas/photocards`, { method: "POST", body: form });
  },

  saveOrder: (videoId: string, artefactIds: string[]) =>
    request<void>(`/videos/${videoId}/canvas/order`, { method: "PUT", json: { artefact_ids: artefactIds } }),

  exportMarkdown: (videoId: string) =>
    requestBlob(`/videos/${videoId}/canvas/export`, { query: { format: "markdown" } }),

  timeline: (cursor?: string | null, limit = 50) =>
    request<{ items: TimelineItem[]; next_cursor: string | null }>("/canvas/timeline", {
      query: { cursor, limit },
    }),

  get: (artefactId: string) => request<Artefact>(`/canvas/${artefactId}`),

  update: (artefactId: string, patch: ArtefactPatch) =>
    request<Artefact>(`/canvas/${artefactId}`, { method: "PUT", json: patch }),

  remove: (artefactId: string) => request<void>(`/canvas/${artefactId}`, { method: "DELETE" }),

  imageObjectUrl: async (artefactId: string) =>
    URL.createObjectURL(await requestBlob(`/canvas/${artefactId}/image`)),
};
