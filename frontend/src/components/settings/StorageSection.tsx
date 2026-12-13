import { useCallback, useState } from "react";
import { settingsApi } from "../../api/settings";
import { useToastStore } from "../../store/toastStore";
import { formatBytes } from "../../lib/formatBytes";
import { StorageMeter } from "../upload/StorageMeter";
import { Button } from "../common/Button";

export function StorageSection() {
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const toast = useToastStore((s) => s.push);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);


  async function clearGenerated() {
    setBusy(true);
    try {
      const res = await settingsApi.deleteTranscodes();
      toast(`Freed ${formatBytes(res.freed_bytes)}. Originals were kept.`, "success");
      refresh();
    } catch {
      toast("Could not clear the generated files.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card stack" aria-labelledby="storage-h">
      <h2 id="storage-h">Storage</h2>
      <StorageMeter key={version} />
      <p className="muted">Clearing generated files removes streaming versions only. Your originals and notes stay.</p>
      <div>
        <Button variant="secondary" loading={busy} onClick={clearGenerated}>Clear generated files</Button>
      </div>
    </section>
  );
}
