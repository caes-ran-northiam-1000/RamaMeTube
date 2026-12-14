import type { LoopRange } from "../store/playerStore";

export function loopTarget(currentTime: number, loop: LoopRange | null): number | null {
  return loop && currentTime >= loop.end ? loop.start : null;
}

export function qualityLevelIndex(
  levels: ReadonlyArray<{ height: number }>,
  quality: string,
): number {
  if (quality === "auto") return -1;
  const height = Number.parseInt(quality, 10);
  if (!Number.isFinite(height)) return -1;
  return levels.findIndex((level) => level.height === height);
}

export type PlaybackRecoveryAction = "retry-network" | "recover-media" | "fatal";

/** Keeps stream recovery bounded so a broken source cannot retry forever. */
export function playbackRecoveryAction(
  errorType: string,
  networkRecoveries: number,
  mediaRecoveries: number,
): PlaybackRecoveryAction {
  if (errorType === "networkError" && networkRecoveries < 2) return "retry-network";
  if (errorType === "mediaError" && mediaRecoveries < 2) return "recover-media";
  return "fatal";
}
