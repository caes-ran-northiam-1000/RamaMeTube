import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { videosApi, type TranscriptSegment } from "../../api/videos";
import { formatTime } from "../../lib/formatTime";
import { usePlayerStore } from "../../store/playerStore";

const PAGE_SIZE = 100;

interface Props {
  videoId: string;
  onJump: (seconds: number) => void;
}

export function TranscriptPanel({ videoId, onJump }: Props) {
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [total, setTotal] = useState(0);
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const nextOffset = useRef(0);
  const requestId = useRef(0);
  const currentTime = usePlayerStore((state) => state.currentTime);

  const loadPage = useCallback(async (term: string, offset: number, append: boolean) => {
    const id = ++requestId.current;
    if (!append) {
      setSegments([]);
      setTotal(0);
    }
    setLoading(true);
    setError(null);
    try {
      const result = await videosApi.transcript(videoId, {
        q: term || undefined,
        limit: PAGE_SIZE,
        offset,
      });
      if (requestId.current !== id) return;
      setSegments((previous) => append ? [...previous, ...result.items] : result.items);
      setTotal(result.total);
      nextOffset.current = offset + result.items.length;
    } catch {
      if (requestId.current === id) setError("Could not load the transcript.");
    } finally {
      if (requestId.current === id) setLoading(false);
    }
  }, [videoId]);

  useEffect(() => {
    setSegments([]);
    setTotal(0);
    setInput("");
    setQuery("");
    nextOffset.current = 0;
    void loadPage("", 0, false);
    return () => {
      requestId.current += 1;
    };
  }, [loadPage]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = input.trim();
    setQuery(term);
    nextOffset.current = 0;
    void loadPage(term, 0, false);
  }

  const activeSegment = segments.find(
    (segment) => currentTime >= segment.start_seconds && currentTime <= segment.end_seconds,
  );

  return (
    <section className="card stack transcript-panel" aria-labelledby="transcript-heading">
      <header className="row-between">
        <h2 id="transcript-heading">Transcript</h2>
        {total > 0 && <span className="muted">{segments.length} of {total}</span>}
      </header>

      {(total > 0 || query) && (
        <form className="transcript-search" onSubmit={search}>
          <label className="sr-only" htmlFor="transcript-search">Search transcript</label>
          <input
            id="transcript-search"
            type="search"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Search transcript"
          />
          <button type="submit" disabled={loading}>Search</button>
        </form>
      )}

      {error && <p className="error" role="alert">{error}</p>}
      {!error && loading && segments.length === 0 && <p className="muted">Loading transcript…</p>}
      {!error && !loading && total === 0 && (
        <p className="muted">
          {query ? "No transcript matches that search." : "No transcript is available for this video."}
        </p>
      )}

      {segments.length > 0 && (
        <ol className="transcript-lines">
          {segments.map((segment) => (
            <li key={segment.id}>
              <button
                type="button"
                className="transcript-line"
                aria-current={activeSegment?.id === segment.id ? "true" : undefined}
                onClick={() => onJump(segment.start_seconds)}
              >
                <span className="transcript-time">{formatTime(segment.start_seconds)}</span>
                <span>{segment.text}</span>
              </button>
            </li>
          ))}
        </ol>
      )}

      {segments.length < total && (
        <button
          type="button"
          className="transcript-more"
          disabled={loading}
          onClick={() => void loadPage(query, nextOffset.current, true)}
        >
          {loading ? "Loading…" : "Load more"}
        </button>
      )}
    </section>
  );
}
