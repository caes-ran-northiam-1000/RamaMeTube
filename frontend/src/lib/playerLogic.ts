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
