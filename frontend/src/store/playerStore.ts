import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { safeStorage } from "../lib/safeStorage";

export interface LoopRange {
  start: number;
  end: number;
}

interface PlayerState {
  videoId: string | null;
  playing: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  playbackRate: number;
  /** "auto" lets hls.js pick. Otherwise a rendition name such as "720p". */
  quality: string;
  loop: LoopRange | null;

  open: (videoId: string) => void;
  close: () => void;
  setPlaying: (playing: boolean) => void;
  setTime: (seconds: number) => void;
  setDuration: (seconds: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  setMuted: (muted: boolean) => void;
  setRate: (rate: number) => void;
  setQuality: (quality: string) => void;
  setLoop: (loop: LoopRange | null) => void;
}

export const usePlayerStore = create<PlayerState>()(
  persist(
    (set) => ({
      videoId: null,
      playing: false,
      currentTime: 0,
      duration: 0,
      volume: 1,
      muted: false,
      playbackRate: 1,
      quality: "auto",
      loop: null,

      open: (videoId) => set({ videoId, currentTime: 0, duration: 0, playing: false, loop: null }),
      close: () => set({ videoId: null, playing: false, currentTime: 0, duration: 0, loop: null }),
      setPlaying: (playing) => set({ playing }),
      setTime: (currentTime) => set({ currentTime }),
      setDuration: (duration) => set({ duration }),
      setVolume: (volume) => set({ volume: Math.min(1, Math.max(0, volume)), muted: false }),
      toggleMute: () => set((s) => ({ muted: !s.muted })),
      setMuted: (muted) => set({ muted }),
      setRate: (playbackRate) => set({ playbackRate }),
      setQuality: (quality) => set({ quality }),
      setLoop: (loop) => set({ loop }),
    }),
    {
      name: "rmt-player",
      storage: createJSONStorage(() => safeStorage),
      partialize: (s) => ({
        volume: s.volume,
        muted: s.muted,
        playbackRate: s.playbackRate,
        quality: s.quality,
      }),
    },
  ),
);
