import { describe, expect, it } from "vitest";
import { formatBytes, quotaPercent } from "../../lib/formatBytes";

describe("formatBytes", () => {
  it("formats binary units", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1024)).toBe("1 KB");
    expect(formatBytes(1024 ** 2)).toBe("1 MB");
    expect(formatBytes(1024 ** 3)).toBe("1 GB");
  });

  it("handles invalid and negative values safely", () => {
    expect(formatBytes(-1)).toBe("0 B");
    expect(formatBytes(Number.NaN)).toBe("0 B");
    expect(formatBytes(Number.POSITIVE_INFINITY)).toBe("0 B");
  });

  it("clamps quota usage", () => {
    expect(quotaPercent(25, 100)).toBe(25);
    expect(quotaPercent(150, 100)).toBe(100);
    expect(quotaPercent(-10, 100)).toBe(0);
    expect(quotaPercent(10, 0)).toBe(0);
  });
});
