import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { videosApi } from "../api/videos";
import type { Video } from "../types";
import { VideoGrid } from "../components/feed/VideoGrid";
import { FolderNav } from "../components/library/FolderNav";
import { Spinner } from "../components/common/Spinner";
import { SectionError } from "../components/common/SectionError";
import { EmptyState } from "../components/common/EmptyState";

export default function LibraryPage() {
  const [params, setParams] = useSearchParams();
  const folder = params.get("folder") ?? "";

  const [items, setItems] = useState<Video[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (next: string | null) => {
      setLoading(true);
      setError(null);
      try {
        const res = await videosApi.list({ mode: folder ? "folders" : "all", folder: folder || undefined, cursor: next });
        setItems((prev) => (next ? [...prev, ...res.items] : res.items));
        setCursor(res.next_cursor);
      } catch {
        setError("Could not load your library.");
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
    <main className="page">
      <h1 className="sr-only">Library</h1>
      <FolderNav
        current={folder}
        onSelect={(f) => setParams(f ? { folder: f } : {})}
      />

      {error && <SectionError message={error} onRetry={() => load(null)} />}

      {!loading && !error && items.length === 0 ? (
        <EmptyState title="Nothing in this folder" body="Move videos here, or upload new ones." action={{ label: "Upload", to: "/upload" }} />
      ) : (
        <VideoGrid items={items.map((video) => ({ ...video, id: video.public_id }))} />
      )}

      {loading && <Spinner label="Loading library" />}
      {cursor && !loading && (
        <button type="button" className="load-more" onClick={() => load(cursor)}>Load more</button>
      )}
    </main>
  );
}
