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
    void load(null);
  }, [load]);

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

      {error && <SectionError message={error} onRetry={() => load(null)} />}

      {!loading && !error && items.length === 0 ? (
        <EmptyState title="A little space to begin" body="Your library is ready. Add your first video or choose another folder." action={{ label: "Upload a video", to: "/upload" }} />
      ) : view === "grid" ? (
        <VideoGrid items={items.map((video) => ({ ...video, id: video.public_id }))} />
      ) : (
        <ul className="library-list">
          {items.map((video) => (
            <li key={video.public_id}>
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
