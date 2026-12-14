import { useCallback, useEffect, useState } from "react";
import { settingsApi, type SystemDiagnostics } from "../../api/settings";
import { formatDateTime } from "../../lib/formatDate";
import { Button } from "../common/Button";
import { Spinner } from "../common/Spinner";

const LABELS: Record<keyof SystemDiagnostics["checks"], string> = {
  api: "RamaMeTube API",
  database: "Database",
  broker: "Task broker",
  worker: "Background worker",
  storage: "Media storage",
};

export function SystemDiagnosticsSection() {
  const [result, setResult] = useState<SystemDiagnostics | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setResult(await settingsApi.diagnostics());
    } catch {
      setError("Could not reach the diagnostics endpoint.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  return (
    <section className="card stack diagnostics-panel" aria-labelledby="diagnostics-heading">
      <header className="row-between">
        <div>
          <h2 id="diagnostics-heading">System diagnostics</h2>
          <p className="muted">A safe status check of the services RamaMeTube depends on.</p>
        </div>
        <Button variant="ghost" onClick={() => void refresh()} loading={loading}>Check again</Button>
      </header>
      {error && <p role="alert" className="error">{error}</p>}
      {!result && loading && <Spinner label="Checking services" />}
      {result && (
        <>
          <div className={"diagnostics-summary " + result.overall}>
            <strong>{result.overall === "healthy" ? "All checked services are available" : "Some services need attention"}</strong>
            <span>Checked {formatDateTime(result.checked_at)} · {result.storage_backend.toUpperCase()} storage</span>
          </div>
          <ul className="diagnostics-list">
            {(Object.keys(LABELS) as (keyof SystemDiagnostics["checks"])[]).map((key) => {
              const check = result.checks[key];
              const healthy = check.status === "ok" || check.status === "configured";
              return (
                <li key={key}>
                  <span className={"diagnostics-dot " + (healthy ? "healthy" : "unavailable")} />
                  <span><strong>{LABELS[key]}</strong><small>{check.detail}</small></span>
                  <b>{check.status === "ok" ? "Available" : check.status === "configured" ? "Configured" : "Unavailable"}</b>
                </li>
              );
            })}
          </ul>
          <p className="diagnostics-note">This report contains service status only. It does not expose internal addresses, credentials or environment variables.</p>
        </>
      )}
    </section>
  );
}
