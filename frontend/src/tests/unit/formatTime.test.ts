import { describe, expect, it } from "vitest";
import { formatDurationWords, formatTime } from "../../lib/formatTime";

describe("formatTime", () => {
  it("formats short and long durations", () => {
    expect(formatTime(0)).toBe("0:00");
    expect(formatTime(75)).toBe("1:15");
    expect(formatTime(3725)).toBe("1:02:05");
  });

  it("handles fractional, negative and non-finite values", () => {
    expect(formatTime(75.9)).toBe("1:15");
    expect(formatTime(-1)).toBe("0:00");
    expect(formatTime(Number.NaN)).toBe("0:00");
  });

  it("creates a readable duration label", () => {
    expect(formatDurationWords(3720)).toBe("1 hour 2 minutes");
    expect(formatDurationWords(1)).toBe("1 second");
  });
});
