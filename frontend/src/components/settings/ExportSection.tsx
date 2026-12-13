import { useEffect, useState } from "react";
import { settingsApi } from "../../api/settings";
import type { ExportJob } from "../../types";
import { useToastStore } from "../../store/toastStore";
import { Spinner } from "../common/Spinner";
import { Button } from "../common/Button";

const DONE = ["ready", "failed", "expired"];

export function ExportSection() {
  const [job, setJob] = useState<ExportJob | null>(null);
  const toast = useToastStore((s) => s.push);

  async function start() {
    try {
      setJob(await settingsApi.startExport());
    } catch {
      toast("Could not start the export.", "error");
    }
  }

  // Poll while the export runs. The loop stops once the job is finished.
  useEffect(() => {
    if (!job || DONE.includes(job.status)) return;
    const timer = window.setTimeout(async () => {
      try {
        setJob(await settingsApi.exportStatus(job.id));
      } catch {
        toast("Lost contact while the export was running.", "error");
      }
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [job, toast]);

  const running = job && (job.status === "queued" || job.status === "running");

  return (
    <section className="card stack" aria-labelledby="export-h">
      <h2 id="export-h">Export your data</h2>
      <p className="muted">
        A ZIP with your originals, notes, photo cards and a manifest. The download link expires after 7 days.
      </p>

      {job?.status === "ready" && job.download_url ? (
        <a className="button" href={job.download_url} download>Download export</a>
      ) : running ? (
        <Spinner label="Preparing export" />
      ) : (
        <Button variant="secondary" onClick={start}>Start export</Button>
      )}

      {job?.status === "failed" && <p role="alert" className="error">The export failed. Try again.</p>}
      {job?.status === "expired" && <p className="muted">That export has expired. Start a new one.</p>}
    </section>
  );
}
