import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { canvasApi, type TimelineItem } from "../api/canvas";
import { formatDate } from "../lib/formatDate";
import { Spinner } from "../components/common/Spinner";
import { SectionError } from "../components/common/SectionError";
import { EmptyState } from "../components/common/EmptyState";

export default function JournalTimelinePage() {
  const [items, setItems] = useState<TimelineItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [started, setStarted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (next: string | null) => {
    setLoading(true);
    setError(null);
    try {
      const res = await canvasApi.timeline(next);
      setItems((prev) => (next ? [...prev, ...res.items] : res.items));
      setCursor(res.next_cursor);
    } catch {
      setError("Could not load your journal.");
    } finally {
      setLoading(false);
      setStarted(true);
    }
  }, []);

  useEffect(() => {
    void load(null);
  }, [load]);

  return (
    <main className="page">
      <h1>Journal</h1>

      {error && <SectionError message={error} onRetry={() => load(null)} />}
      {started && !loading && !error && items.length === 0 && (
        <EmptyState title="No journal entries yet" body="Journal entries you write on a video appear here, newest first." />
      )}

      <ol className="timeline">
        {items.map((item) => (
          <li key={item.artefact.id}>
            <time dateTime={item.artefact.created_at}>{formatDate(item.artefact.created_at)}</time>
            <Link to={`/videos/${item.video_public_id}?t=${Math.floor(item.artefact.timestamp_seconds ?? 0)}`}>
              {item.video_title}
            </Link>
            <p className="entry">{item.artefact.body}</p>
          </li>
        ))}
      </ol>

      {loading && <Spinner label="Loading journal" />}
      {cursor && !loading && <button type="button" className="load-more" onClick={() => load(cursor)}>Load more</button>}
    </main>
  );
}
