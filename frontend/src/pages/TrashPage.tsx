import { useCallback, useEffect, useState } from "react";
import { videosApi, type TrashItem } from "../api/videos";
import { formatBytes } from "../lib/formatBytes";
import { formatDate } from "../lib/formatDate";
import { Spinner } from "../components/common/Spinner";
import { SectionError } from "../components/common/SectionError";
import { EmptyState } from "../components/common/EmptyState";
import { ConfirmDialog } from "../components/common/ConfirmDialog";

export default function TrashPage() {
  const [items, setItems] = useState<TrashItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ kind: "one" | "all"; videoId?: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems((await videosApi.trash()).items);
      setError(null);
    } catch {
      setError("Could not load the trash.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function restore(videoId: string) {
    await videosApi.restore(videoId);
    setNotice("Video restored.");
    await load();
  }

  async function runConfirmed() {
    if (!confirm) return;
    const action = confirm;
    setConfirm(null);
    try {
      if (action.kind === "one" && action.videoId) {
        await videosApi.purge(action.videoId);
        setNotice("Deleting permanently. This can take a few minutes.");
      } else {
        const res = await videosApi.emptyTrash();
        setNotice(`Deleting ${res.queued} ${res.queued === 1 ? "video" : "videos"} permanently.`);
      }
      await load();
    } catch {
      setError("That didn't work. Try again.");
    }
  }

  return (
    <main className="page">
      <header className="page-header">
        <h1>Trash</h1>
        {items && items.length > 0 && (
          <button type="button" className="danger" onClick={() => setConfirm({ kind: "all" })}>Empty trash</button>
        )}
      </header>

      <p className="muted">Items here are deleted permanently after their retention period.</p>
      {notice && <p role="status" className="notice">{notice}</p>}
      {error && <SectionError message={error} onRetry={load} />}
      {items === null && !error && <Spinner label="Loading trash" />}
      {items?.length === 0 && <EmptyState title="Trash is empty" body="Deleted videos appear here for a while." />}

      <ul className="list">
        {items?.map((item) => (
          <li key={item.video_id} className="row-between">
            <div>
              <strong>{item.title}</strong>
              <div className="muted">
                {formatBytes(item.size_bytes)} · deleted {formatDate(item.deleted_at)}
                {item.purge_after && ` · removed on ${formatDate(item.purge_after)}`}
              </div>
            </div>
            <div className="row">
              <button type="button" onClick={() => restore(item.video_id)}>Restore</button>
              <button type="button" className="danger" onClick={() => setConfirm({ kind: "one", videoId: item.video_id })}>
                Delete now
              </button>
            </div>
          </li>
        ))}
      </ul>

      {confirm && (
        <ConfirmDialog
          title={confirm.kind === "all" ? "Empty trash?" : "Delete this video now?"}
          body="Permanent deletion can't be undone. The file and its notes are removed."
          confirmLabel={confirm.kind === "all" ? "Empty trash" : "Delete permanently"}
          onConfirm={runConfirmed}
          onCancel={() => setConfirm(null)}
        />
      )}
    </main>
  );
}
