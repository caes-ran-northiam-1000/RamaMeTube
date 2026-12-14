import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { safeStorage } from "../lib/safeStorage";

export interface QueueItem {
  key: string;
  id: string;
  title: string;
  duration_seconds: number | null;
}

interface QueueState {
  items: QueueItem[];
  enqueue: (video: Omit<QueueItem, "key">) => void;
  remove: (key: string) => void;
  clear: () => void;
  takeNext: () => QueueItem | undefined;
  move: (from: number, to: number) => void;
}

let nextKey = 0;

function createQueueKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  nextKey += 1;
  return String(Date.now()) + "-" + String(nextKey) + "-" + Math.random().toString(36).slice(2, 8);
}

export const useQueueStore = create<QueueState>()(
  persist<QueueState, [], [], Pick<QueueState, "items">>(
    (set, get) => ({
      items: [],
      enqueue: (video) =>
        set((state) => ({
          items: [...state.items, { ...video, key: createQueueKey() }],
        })),
      remove: (key) => set((state) => ({ items: state.items.filter((item) => item.key !== key) })),
      clear: () => set({ items: [] }),
      takeNext: () => {
        const [item, ...items] = get().items;
        if (item) set({ items });
        return item;
      },
      move: (from, to) =>
        set((state) => {
          if (from < 0 || from >= state.items.length || to < 0 || to >= state.items.length || from === to) {
            return state;
          }
          const items = [...state.items];
          const [item] = items.splice(from, 1);
          items.splice(to, 0, item);
          return { items };
        }),
    }),
    {
      name: "rmt-play-queue",
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({ items: state.items }),
    },
  ),
);
