import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { videosApi } from "../api/videos";
import type { Video } from "../types";
import { VideoGrid } from "../components/feed/VideoGrid";
import { FolderNav } from "../components/library/FolderNav";
import { Spinner } from "../components/common/Spinner";
import { SectionError } from "../components/common/SectionError";
import { EmptyState } from "../components/common/EmptyState";
import { formatTime } from "../lib/formatTime";

type ViewMode = "grid" | "list";

export default function LibraryPage() {
  const [params, setParams] = useSearchParams();
  const folder = params.get("folder") ?? "";
  const [items, setItems] = useState<Video[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<ViewMode>("grid");
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkFolder, setBulkFolder] = useState("/");
  const [bulkTags, setBulkTags] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);

  const load = useCallback(
    async (next: string | null) => {
      setLoading(true);
      setError(null);
      try {
        const response = await videosApi.list({ mode: folder ? "folders" : "all", folder: folder || undefined, cursor: next });
        setItems((previous) => (next ? [...previous, ...response.items] : response.items));
        setCursor(response.next_cursor);
      } catch {
        setError("Your library couldn't load. Try again in a moment.");
      } finally {
        setLoading(false);
      }
    },
    [folder],
  );

  useEffect(() => {
    setItems([]);
    setSelectedIds(new Set());
    void load(null);
  }, [load]);

  function toggleSelected(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else if (next.size < 100) next.add(id);
      return next;
    });
  }

  function leaveSelection() {
    setSelectionMode(false);
    setSelectedIds(new Set());
  }

  async function applyBulk(patch: { folder_path?: string; is_favorite?: boolean; watch_later?: boolean; tags?: string[] }) {
    if (!selectedIds.size) return;
    setBulkBusy(true);
    try {
      await videosApi.bulkUpdate([...selectedIds], patch);
      leaveSelection();
      try {
        const refreshed = await videosApi.list({ mode: folder ? "folders" : "all", folder: folder || undefined });
        setItems(refreshed.items);
        setCursor(refreshed.next_cursor);
        setError(null);
      } catch {
        setError("Your changes were saved, but the library could not refresh.");
      }
    } catch {
      setError("Could not save the bulk action. Check the selected videos and try again.");
    } finally {
      setBulkBusy(false);
    }
  }

  return (
    <main className="page library-page">
      <header className="library-header">
        <div>
          <span className="eyebrow">ALL THE THINGS YOU KEEP</span>
          <h1>Your library</h1>
          <p>Every video, organised around the way you think.</p>
        </div>
        <div className="library-header-actions">
          <span className="library-count">{items.length}{cursor ? "+" : ""} {items.length === 1 ? "video" : "videos"}</span>
          <button type="button" className="quiet-action" onClick={() => selectionMode ? leaveSelection() : setSelectionMode(true)}>{selectionMode ? "Done selecting" : "Select videos"}</button>
          <Link className="home-primary-action" to="/upload">＋ Add videos</Link>
        </div>
      </header>

      <section className="library-tools">
        <FolderNav current={folder} onSelect={(value) => setParams(value ? { folder: value } : {})} />
        <div className="view-switch" role="group" aria-label="Library layout">
          <button type="button" aria-pressed={view === "grid"} className={view === "grid" ? "view-switch-active" : ""} onClick={() => setView("grid")}>Grid</button>
          <button type="button" aria-pressed={view === "list"} className={view === "list" ? "view-switch-active" : ""} onClick={() => setView("list")}>List</button>
        </div>
      </section>

      {selectionMode && (
        <section className="bulk-toolbar card stack" aria-label="Bulk library actions">
          <div className="row-between"><strong>{selectedIds.size} selected</strong><span className="muted">Select up to 100 videos</span></div>
          <div className="row bulk-actions">
            <button type="button" disabled={!selectedIds.size || bulkBusy} onClick={() => void applyBulk({ is_favorite: true })}>Like selected</button>
            <button type="button" disabled={!selectedIds.size || bulkBusy} onClick={() => void applyBulk({ is_favorite: false })}>Unlike selected</button>
            <button type="button" disabled={!selectedIds.size || bulkBusy} onClick={() => void applyBulk({ watch_later: true })}>Add to Watch later</button>
          </div>
          <div className="row bulk-actions">
            <label>Move to folder <input value={bulkFolder} onChange={(event) => setBulkFolder(event.target.value)} placeholder="/Trips/2026" /></label>
            <button type="button" disabled={!selectedIds.size || bulkBusy} onClick={() => void applyBulk({ folder_path: bulkFolder })}>Move selected</button>
          </div>
          <div className="row bulk-actions">
            <label>Replace tags <input value={bulkTags} onChange={(event) => setBulkTags(event.target.value)} placeholder="travel, family, ideas" /></label>
            <button type="button" disabled={!selectedIds.size || bulkBusy} onClick={() => void applyBulk({ tags: bulkTags.split(",").map((tag) => tag.trim()).filter(Boolean) })}>Apply tags</button>
            <button type="button" disabled={!selectedIds.size || bulkBusy} onClick={() => setSelectedIds(new Set(items.map((item) => item.public_id).slice(0, 100)))}>Select loaded</button>
          </div>
        </section>
      )}
      {error && <SectionError message={error} onRetry={() => load(null)} />}

      {!loading && !error && items.length === 0 ? (
        <EmptyState title="A little space to begin" body="Your library is ready. Add your first video or choose another folder." action={{ label: "Upload a video", to: "/upload" }} />
      ) : view === "grid" ? (
        <VideoGrid items={items.map((video) => ({ ...video, id: video.public_id }))} selectable={selectionMode} selectedIds={selectedIds} onToggleSelect={toggleSelected} />
      ) : (
        <ul className="library-list">
          {items.map((video) => (
            <li key={video.public_id}>
              {selectionMode && <input type="checkbox" aria-label={"Select " + video.title} checked={selectedIds.has(video.public_id)} onChange={() => toggleSelected(video.public_id)} />}
              <Link to={"/videos/" + video.public_id} className="library-list-link">
                <span className="library-list-mark">▶</span>
                <span className="library-list-copy"><strong>{video.title}</strong><small>{video.folder_path || "My library"}</small></span>
                <span className="library-list-detail">{video.duration_seconds == null ? "Duration pending" : formatTime(video.duration_seconds)}</span>
                <span className={"library-status status-" + video.status}>{video.status}</span>
                <span className="library-list-arrow" aria-hidden="true">↗</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {loading && <Spinner label="Loading library" />}
      {cursor && !loading && <button type="button" className="load-more" onClick={() => load(cursor)}>Load more</button>}
    </main>
  );
}
