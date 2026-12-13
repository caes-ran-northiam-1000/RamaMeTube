import { useCallback, useEffect, useState } from "react";
import { settingsApi } from "../../api/settings";
import { useAuthStore } from "../../store/authStore";
import { useToastStore } from "../../store/toastStore";
import type { Device } from "../../types";
import { formatDateTime } from "../../lib/formatDate";
import { Spinner } from "../common/Spinner";
import { Button } from "../common/Button";
import { ConfirmDialog } from "../common/ConfirmDialog";

export function DevicesSection() {
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const clear = useAuthStore((s) => s.clear);
  const toast = useToastStore((s) => s.push);

  const refresh = useCallback(async () => {
    try {
      setDevices(await settingsApi.devices());
    } catch {
      toast("Could not load devices.", "error");
    }
  }, [toast]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function signOut(id: string) {
    try {
      await settingsApi.signOutDevice(id);
      await refresh();
    } catch {
      toast("Could not sign that device out.", "error");
    }
  }

  return (
    <section className="card stack" aria-labelledby="devices-h">
      <h2 id="devices-h">Signed-in devices</h2>

      {devices === null ? (
        <Spinner label="Loading devices" />
      ) : (
        <ul className="list">
          {devices.map((d) => (
            <li key={d.id} className="row-between">
              <span>
                {d.name ?? "Device"}
                {d.current && <span className="badge"> this device</span>}
                <span className="muted"> · last used {formatDateTime(d.last_seen_at)}</span>
              </span>
              {!d.current && <Button variant="ghost" onClick={() => signOut(d.id)}>Sign out</Button>}
            </li>
          ))}
        </ul>
      )}

      <div>
        <Button variant="secondary" onClick={() => setConfirmAll(true)}>Sign out everywhere</Button>
      </div>

      {confirmAll && (
        <ConfirmDialog
          title="Sign out everywhere?"
          body="Every device, including this one, will need to sign in again."
          confirmLabel="Sign out everywhere"
          onCancel={() => setConfirmAll(false)}
          onConfirm={async () => {
            setConfirmAll(false);
            try {
              await settingsApi.signOutEverywhere();
              clear();
              window.location.assign("/login");
            } catch {
              toast("Could not sign out everywhere.", "error");
            }
          }}
        />
      )}
    </section>
  );
}
