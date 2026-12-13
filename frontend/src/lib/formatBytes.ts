const UNITS = ["B", "KB", "MB", "GB", "TB"] as const;

/** Binary units (1 KB = 1024 B), matching how the quota is counted. */
export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const shown = unit === 0 || value >= 100 ? Math.round(value) : Number(value.toFixed(decimals));
  return `${shown} ${UNITS[unit]}`;
}

/** Percent of quota used, clamped to 0 to 100. */
export function quotaPercent(usedBytes: number, quotaBytes: number): number {
  if (!Number.isFinite(quotaBytes) || quotaBytes <= 0) return 0;
  return Math.min(100, Math.max(0, (usedBytes / quotaBytes) * 100));
}
