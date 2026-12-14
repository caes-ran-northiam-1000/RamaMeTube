import { useEffect, useRef } from "react";

interface MediaSessionOptions {
  videoId: string;
  title: string;
  playing: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  onPlay: () => void;
  onPause: () => void;
  onSeek: (seconds: number) => void;
}

/**
 * Bridges the active player to operating-system media controls where supported.
 * Unsupported actions are ignored so browsers without Media Session remain unaffected.
 */
export function useMediaSession({
  videoId,
  title,
  playing,
  currentTime,
  duration,
  playbackRate,
  onPlay,
  onPause,
  onSeek,
}: MediaSessionOptions) {
  const lastPositionRef = useRef(-1);
  const currentTimeRef = useRef(currentTime);
  const durationRef = useRef(duration);
  currentTimeRef.current = currentTime;
  durationRef.current = duration;

  useEffect(() => {
    lastPositionRef.current = -1;
  }, [videoId]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;

    const session = navigator.mediaSession;
    if (typeof MediaMetadata !== "undefined") {
      session.metadata = new MediaMetadata({
        title,
        artist: "RamaMeTube",
        album: "Personal video library",
      });
    }

    const handlers: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
      ["play", onPlay],
      ["pause", onPause],
      ["seekbackward", (details) => onSeek(Math.max(0, currentTimeRef.current - (details.seekOffset ?? 10)))],
      ["seekforward", (details) => onSeek(Math.min(durationRef.current || Number.MAX_SAFE_INTEGER, currentTimeRef.current + (details.seekOffset ?? 10)))],
      ["seekto", (details) => {
        if (typeof details.seekTime === "number" && Number.isFinite(details.seekTime)) {
          onSeek(details.seekTime);
        }
      }],
    ];

    for (const [action, handler] of handlers) {
      try {
        session.setActionHandler(action, handler);
      } catch {
        // The browser may implement Media Session but omit an individual action.
      }
    }

    return () => {
      for (const [action] of handlers) {
        try {
          session.setActionHandler(action, null);
        } catch {
          // Ignore actions that are unsupported by this browser.
        }
      }
      session.metadata = null;
      session.playbackState = "none";
    };
  }, [videoId, title, onPlay, onPause, onSeek]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    navigator.mediaSession.playbackState = playing ? "playing" : "paused";
  }, [playing, videoId]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    if (!Number.isFinite(duration) || duration <= 0) return;
    if (!Number.isFinite(currentTime) || currentTime < 0) return;
    if (!Number.isFinite(playbackRate) || playbackRate <= 0) return;
    if (lastPositionRef.current >= 0 && Math.abs(currentTime - lastPositionRef.current) < 1.5) return;

    try {
      navigator.mediaSession.setPositionState({
        duration,
        position: Math.min(currentTime, duration),
        playbackRate,
      });
      lastPositionRef.current = currentTime;
    } catch {
      // Position state is optional and can be rejected for transient media states.
    }
  }, [currentTime, duration, playbackRate, videoId]);
}
