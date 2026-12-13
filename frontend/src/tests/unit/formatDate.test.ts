import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime } from "../../lib/formatDate";

describe("formatDate", () => {
  it("returns an empty string for absent or invalid values", () => {
    expect(formatDate(null)).toBe("");
    expect(formatDate(undefined)).toBe("");
    expect(formatDate("not-a-date")).toBe("");
  });

  it("formats a valid ISO date", () => {
    expect(formatDate("2026-12-13T12:00:00Z")).toMatch(/Dec 13, 2026/);
  });

  it("formats a valid date-time", () => {
    expect(formatDateTime("2026-12-13T12:00:00Z")).toMatch(/Dec 13, 2026/);
  });
});
