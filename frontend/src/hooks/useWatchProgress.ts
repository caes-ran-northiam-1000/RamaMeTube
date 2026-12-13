import { useEffect, useRef } from "react";
import { videosApi } from "../api/videos";
import { useOfflineStore } from "../lib/offlineStore";

const SAVE_EVERY_MS = 10_000;

export interface PlaybackSnapshot {
  position: number;
  duration: number;
}

/**
 * Saves the playback position every 10 seconds, when the tab is hidden, and when the page closes.
 * `read` returns the live position, so the hook never holds a stale value.
 */
export function useWatchProgress(videoId: string | null, read: () => PlaybackSnapshot | null) {
  const readRef = useRef(read);
  readRef.current = read;

  useEffect(() => {
    if (!videoId) return;

    const save = (keepalive: boolean) => {
      const snap = readRef.current();
      if (!snap || !Number.isFinite(snap.position) || snap.position < 0) return;
      videosApi
        .saveProgress(videoId, snap.position, snap.duration || undefined, keepalive)
        .catch(() => {
          useOfflineStore.getState().enqueueProgress({
            videoId,
            positionSeconds: snap.position,
            durationSeconds: snap.duration || undefined,
          });
        });
    };

    const timer = window.setInterval(() => save(false), SAVE_EVERY_MS);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") save(true);
    };
    const onPageHide = () => save(true);

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      save(true);
    };
  }, [videoId]);
}
