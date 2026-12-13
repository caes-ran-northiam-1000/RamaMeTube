import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { videosApi, type SearchHit } from "../api/videos";
import { Spinner } from "../components/common/Spinner";
import { SectionError } from "../components/common/SectionError";
import { EmptyState } from "../components/common/EmptyState";
import { formatTime } from "../lib/formatTime";

type Scope = "all" | "titles" | "tags" | "notes" | "journal" | "transcripts";
const SCOPES: { value: Scope; label: string }[] = [
  { value: "all", label: "Everything" },
  { value: "titles", label: "Titles" },
  { value: "tags", label: "Tags" },
  { value: "notes", label: "Notes" },
  { value: "journal", label: "Journal" },
  { value: "transcripts", label: "Transcripts" },
];

export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const scope = (params.get("scope") as Scope | null) ?? "all";

  const [draft, setDraft] = useState(q);
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(q);
    if (!q.trim()) {
      setHits(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    videosApi
      .search(q, scope)
      .then((res) => !cancelled && setHits(res.results))
      .catch(() => !cancelled && setError("Search failed. Try again."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [q, scope]);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setParams({ q: draft.trim(), scope });
  }

  return (
    <main className="page">
      <form onSubmit={onSubmit} className="search-form" role="search">
        <label className="sr-only" htmlFor="q">Search your library</label>
        <input id="q" type="search" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Search your library" />
        <button type="submit">Search</button>
      </form>

      <div className="chips" role="radiogroup" aria-label="Search in">
        {SCOPES.map((s) => (
          <button
            key={s.value}
            type="button"
            role="radio"
            aria-checked={scope === s.value}
            className={scope === s.value ? "chip active" : "chip"}
            onClick={() => setParams({ q, scope: s.value })}
          >
            {s.label}
          </button>
        ))}
      </div>

      {loading && <Spinner label="Searching" />}
      {error && <SectionError message={error} />}
      {!loading && q && hits?.length === 0 && <EmptyState title="No matches" body={`Nothing matched "${q}".`} />}

      <ul className="list">
        {hits?.map((hit, i) => (
          <li key={`${hit.kind}-${hit.video_id}-${i}`}>
            <Link to={`/videos/${hit.video_id}${hit.timestamp_seconds != null ? `?t=${Math.floor(hit.timestamp_seconds)}` : ""}`}>
              <span className="badge">{hit.kind}</span>
              {hit.timestamp_seconds != null && <span className="muted"> {formatTime(hit.timestamp_seconds)} </span>}
              <span>{hit.snippet}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
