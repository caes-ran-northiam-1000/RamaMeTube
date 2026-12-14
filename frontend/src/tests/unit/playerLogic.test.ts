import { describe, expect, it } from "vitest";
import { loopTarget, playbackRecoveryAction, qualityLevelIndex } from "../../lib/playerLogic";

describe("player helpers", () => {
  it("wraps playback to the start once the loop end is reached", () => {
    const loop = { start: 12, end: 18 };
    expect(loopTarget(17.99, loop)).toBeNull();
    expect(loopTarget(18, loop)).toBe(12);
    expect(loopTarget(23, loop)).toBe(12);
    expect(loopTarget(23, null)).toBeNull();
  });

  it("maps rendition quality by its video height", () => {
    const levels = [{ height: 360 }, { height: 720 }, { height: 1080 }];
    expect(qualityLevelIndex(levels, "auto")).toBe(-1);
    expect(qualityLevelIndex(levels, "720p")).toBe(1);
    expect(qualityLevelIndex(levels, "1080p")).toBe(2);
    expect(qualityLevelIndex(levels, "1440p")).toBe(-1);
    expect(qualityLevelIndex(levels, "bad")).toBe(-1);
  });

  it("retries network and decoder faults only within the recovery budget", () => {
    expect(playbackRecoveryAction("networkError", 0, 0)).toBe("retry-network");
    expect(playbackRecoveryAction("networkError", 1, 0)).toBe("retry-network");
    expect(playbackRecoveryAction("networkError", 2, 0)).toBe("fatal");
    expect(playbackRecoveryAction("mediaError", 0, 0)).toBe("recover-media");
    expect(playbackRecoveryAction("mediaError", 0, 1)).toBe("recover-media");
    expect(playbackRecoveryAction("mediaError", 0, 2)).toBe("fatal");
    expect(playbackRecoveryAction("otherError", 0, 0)).toBe("fatal");
  });
});
