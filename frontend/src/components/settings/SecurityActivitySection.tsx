import { useCallback, useEffect, useState } from "react";
import { settingsApi, type AccountActivity } from "../../api/settings";
import { formatDateTime } from "../../lib/formatDate";
import { Button } from "../common/Button";
import { Spinner } from "../common/Spinner";

const LABELS: Record<string, string> = {
  login: "Signed in",
  login_failed: "Unsuccessful sign-in attempt",
  logout: "Signed out",
  password_changed: "Password changed",
  two_factor_enabled: "Two-factor sign-in enabled",
  two_factor_disabled: "Two-factor sign-in disabled",
  device_signed_out: "A device was signed out",
  all_devices_signed_out: "All devices were signed out",
  refresh_token_reuse_blocked: "A reused session token was blocked",
  account_delete_queued: "Account deletion requested",
};

export function SecurityActivitySection() {
  const [items, setItems] = useState<AccountActivity[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems((await settingsApi.activity(50)).items);
    } catch {
      setError("Could not load account activity.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  return (
    <section className="card stack security-activity" aria-labelledby="security-activity-h">
      <header className="row-between">
        <div>
          <h2 id="security-activity-h">Account activity</h2>
          <p className="muted">Recent sign-ins and security changes for this account.</p>
        </div>
        <Button variant="ghost" onClick={() => void refresh()} loading={loading}>Refresh</Button>
      </header>
      {error && <p role="alert" className="error">{error}</p>}
      {items === null && loading && <Spinner label="Loading account activity" />}
      {items && items.length === 0 && <p className="muted">No account activity has been recorded yet.</p>}
      {items && items.length > 0 && (
        <ol className="security-activity-list">
          {items.map((item) => (
            <li key={item.id}>
              <span className="security-activity-mark" aria-hidden="true">•</span>
              <span className="security-activity-copy">
                <strong>{LABELS[item.action] ?? item.action.replaceAll("_", " ")}</strong>
                <time dateTime={item.created_at}>{formatDateTime(item.created_at)}</time>
              </span>
            </li>
          ))}
        </ol>
      )}
      <p className="security-activity-note">This view omits IP addresses, session tokens and internal event metadata.</p>
    </section>
  );
}
