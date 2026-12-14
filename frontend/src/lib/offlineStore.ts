import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { safeStorage } from "./safeStorage";
import { videosApi } from "../api/videos";

export interface PendingProgress {
  videoId: string;
  positionSeconds: number;
  durationSeconds?: number;
  savedAt: number;
}

interface OfflineState {
  queue: Record<string, PendingProgress>;
  enqueueProgress: (item: Omit<PendingProgress, "savedAt">) => void;
  flush: () => Promise<number>;
}

let flushInFlight: Promise<number> | null = null;

export const useOfflineStore = create<OfflineState>()(
  persist(
    (set, get) => ({
      queue: {},

      enqueueProgress: (item) =>
        set((s) => ({
          queue: { ...s.queue, [item.videoId]: { ...item, savedAt: Date.now() } },
        })),

      /** Sends queued progress. Entries that still fail stay queued. */
      flush: () => {
        if (flushInFlight) return flushInFlight;
        flushInFlight = (async () => {
          const entries = Object.values(get().queue);
          let sent = 0;
          for (const entry of entries) {
            try {
              await videosApi.saveProgress(entry.videoId, entry.positionSeconds, entry.durationSeconds);
              set((s) => {
                const next = { ...s.queue };
                // Only drop the entry if nothing newer replaced it while the request ran.
                if (next[entry.videoId]?.savedAt === entry.savedAt) delete next[entry.videoId];
                return { queue: next };
              });
              sent += 1;
            } catch {
              // Keep it queued for the next attempt.
            }
          }
          return sent;
        })().finally(() => {
          flushInFlight = null;
        });
        return flushInFlight;
      },
    }),
    {
      name: "rmt-offline",
      storage: createJSONStorage(() => safeStorage),
    },
  ),
);
