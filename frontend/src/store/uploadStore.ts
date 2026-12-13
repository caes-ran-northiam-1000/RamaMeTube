import { create } from "zustand";

export type UploadStatus =
  | "queued"
  | "uploading"
  | "paused"
  | "processing"
  | "ready"
  | "duplicate"
  | "failed"
  | "cancelled";

export interface UploadItem {
  localId: string;
  name: string;
  size: number;
  status: UploadStatus;
  /** 0 to 1, by chunks received. */
  progress: number;
  uploadId?: string;
  videoId?: string;
  error?: string;
}

interface UploadState {
  items: UploadItem[];
  add: (items: UploadItem[]) => void;
  update: (localId: string, patch: Partial<UploadItem>) => void;
  remove: (localId: string) => void;
  clearFinished: () => void;
}

const FINISHED: UploadStatus[] = ["ready", "duplicate", "failed", "cancelled"];

export const useUploadStore = create<UploadState>()((set) => ({
  items: [],
  add: (items) => set((s) => ({ items: [...s.items, ...items] })),
  update: (localId, patch) =>
    set((s) => ({
      items: s.items.map((item) => (item.localId === localId ? { ...item, ...patch } : item)),
    })),
  remove: (localId) => set((s) => ({ items: s.items.filter((item) => item.localId !== localId) })),
  clearFinished: () => set((s) => ({ items: s.items.filter((item) => !FINISHED.includes(item.status)) })),
}));
