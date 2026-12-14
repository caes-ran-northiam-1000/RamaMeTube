import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { safeStorage } from "../lib/safeStorage";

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
  lastModified?: number;
  status: UploadStatus;
  progress: number;
  uploadId?: string;
  videoId?: string;
  error?: string;
  fileMissing?: boolean;
}

interface UploadState {
  items: UploadItem[];
  add: (items: UploadItem[]) => void;
  update: (localId: string, patch: Partial<UploadItem>) => void;
  remove: (localId: string) => void;
  clearFinished: () => void;
  clearAll: () => void;
  recoverInterrupted: () => void;
}

const FINISHED: UploadStatus[] = ["ready", "duplicate", "failed", "cancelled"];

export const useUploadStore = create<UploadState>()(
  persist<UploadState, [], [], Pick<UploadState, "items">>(
    (set) => ({
      items: [],
      add: (items) => set((state) => ({ items: [...state.items, ...items] })),
      update: (localId, patch) =>
        set((state) => ({
          items: state.items.map((item) => (item.localId === localId ? { ...item, ...patch } : item)),
        })),
      remove: (localId) => set((state) => ({ items: state.items.filter((item) => item.localId !== localId) })),
      clearFinished: () => set((state) => ({ items: state.items.filter((item) => !FINISHED.includes(item.status)) })),
      clearAll: () => set({ items: [] }),
      recoverInterrupted: () =>
        set((state) => ({
          items: state.items.map((item) =>
            item.status === "uploading" || item.status === "queued"
              ? { ...item, status: "paused", error: undefined }
              : item,
          ),
        })),
    }),
    {
      name: "rmt-upload-queue",
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({ items: state.items }),
      onRehydrateStorage: () => (state) => {
        state?.recoverInterrupted();
      },
    },
  ),
);
