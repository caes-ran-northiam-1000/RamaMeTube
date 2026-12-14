import { useEffect, useState } from "react";
import { settingsApi } from "../../api/settings";
import type { Usage } from "../../types";
import { formatBytes, quotaPercent } from "../../lib/formatBytes";

export function StorageMeter() {
  const [usage, setUsage] = useState<Usage | null>(null);

  useEffect(() => {
    let cancelled = false;
    settingsApi
      .usage()
      .then((value) => !cancelled && setUsage(value))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!usage) return null;
  const percent = Math.round(quotaPercent(usage.used_bytes, usage.quota_bytes));
  const quota = Math.max(usage.quota_bytes, 0);
  const width = (bytes: number) => quota > 0
    ? String(Math.min(100, Math.max(0, bytes) / quota * 100)) + "%"
    : "0%";
  const breakdown = [
    { key: "originals", label: "Original videos", value: usage.originals_bytes },
    { key: "generated", label: "Generated streaming files", value: usage.transcodes_bytes },
    { key: "other", label: "Other / in progress", value: usage.other_bytes ?? Math.max(0, usage.used_bytes - usage.originals_bytes - usage.transcodes_bytes) },
  ];

  return (
    <div className="storage-meter">
      <div className="storage-summary">
        <strong>{formatBytes(usage.used_bytes)}</strong>
        <span>of {formatBytes(usage.quota_bytes)} used</span>
        <b>{percent}%</b>
      </div>
      <div className="storage-breakdown-bar" role="meter" aria-label="Storage quota used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        {breakdown.map((item) => (
          <span
            key={item.key}
            className={"storage-segment storage-" + item.key}
            style={{ width: width(item.value) }}
            title={item.label + ": " + formatBytes(item.value)}
          />
        ))}
      </div>
      <ul className="storage-breakdown-list">
        {breakdown.map((item) => (
          <li key={item.key}>
            <span className={"storage-dot storage-" + item.key} />
            <span>{item.label}</span>
            <strong>{formatBytes(item.value)}</strong>
          </li>
        ))}
      </ul>
      <div className="storage-footnote">
        <span>{formatBytes(usage.available_bytes ?? Math.max(0, usage.quota_bytes - usage.used_bytes))} available</span>
        <span>Maximum upload: {formatBytes(usage.max_upload_bytes)}</span>
      </div>
      {percent >= 90 && <p className="storage-warning" role="status">Storage is almost full. Clear generated files or export your data before adding more videos.</p>}
    </div>
  );
}
