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
      .then((u) => !cancelled && setUsage(u))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!usage) return null;
  const percent = Math.round(quotaPercent(usage.used_bytes, usage.quota_bytes));

  return (
    <div className="storage-meter">
      <div className="meter" role="meter" aria-label="Storage used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <span style={{ width: `${percent}%` }} />
      </div>
      <p className="muted">
        {formatBytes(usage.used_bytes)} of {formatBytes(usage.quota_bytes)} used
        {percent >= 90 && <strong> · almost full</strong>}
      </p>
    </div>
  );
}
