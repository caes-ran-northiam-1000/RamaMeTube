import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { videosApi, type SearchHit } from "../api/videos";
import { historyApi, type SearchHistoryItem } from "../api/history";
import { Spinner } from "../components/common/Spinner";
import { SectionError } from "../components/common/SectionError";
import { EmptyState } from "../components/common/EmptyState";
import { formatTime } from "../lib/formatTime";
import { Icon } from "../components/layout/icons";

type Scope = "all" | "titles" | "tags" | "notes" | "journal" | "transcripts";
const SCOPES: { value: Scope; label: string }[] = [
  { value: "all", label: "Everything" },
  { value: "titles", label: "Titles" },
  { value: "tags", label: "Tags" },
  { value: "notes", label: "Notes" },
  { value: "journal", label: "Journal" },
  { value: "transcripts", label: "Transcripts" },
];

function isScope(value: string | null): value is Scope {
  return SCOPES.some((scope) => scope.value === value);
}

export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const scopeParam = params.get("scope");
  const scope: Scope = isScope(scopeParam) ? scopeParam : "all";
  const [draft, setDraft] = useState(q);
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [recentSearches, setRecentSearches] = useState<SearchHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    setDraft(q);
    if (!q.trim()) {
      setHits(null);
      setError(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setHits(null);
    videosApi
      .search(q, scope)
      .then((response) => { if (!cancelled) setHits(response.results); })
      .catch(() => { if (!cancelled) setError("Search couldn't finish. Check your connection and try again."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [q, scope, retryKey]);

  useEffect(() => {
    if (q.trim()) return;
    let cancelled = false;
    historyApi.search()
      .then((response) => { if (!cancelled) setRecentSearches(response.items.slice(0, 8)); })
      .catch(() => { if (!cancelled) setRecentSearches([]); });
    return () => { cancelled = true; };
  }, [q]);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const query = draft.trim();
    setParams(query ? { q: query, ...(scope === "all" ? {} : { scope }) } : (scope === "all" ? {} : { scope }));
  }

  function chooseRecent(query: string) {
    setDraft(query);
    setParams({ q: query, ...(scope === "all" ? {} : { scope }) });
  }

  return (
    <main className="page search-page">
      <header className="search-intro">
        <span className="eyebrow">FIND YOUR NEXT MOMENT</span>
        <h1>Search your world.</h1>
        <p>Search across videos, tags, notes, journal entries and the words inside your transcripts.</p>
      </header>

      <form onSubmit={onSubmit} className="search-form search-form-premium" role="search">
        <Icon name="search" />
        <label className="sr-only" htmlFor="q">Search your library</label>
        <input
          id="q"
          type="search"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Try a title, a place, a person or a phrase…"
          autoComplete="off"
        />
        {draft && <button type="button" className="search-clear" onClick={() => { setDraft(""); setParams(scope === "all" ? {} : { scope }); }} aria-label="Clear search">×</button>}
        <button type="submit" className="search-submit-premium">Search</button>
      </form>

      <div className="search-scope-row">
        <span className="scope-label">SEARCH IN</span>
        <div className="chips search-scopes" role="radiogroup" aria-label="Search in">
          {SCOPES.map((item) => (
            <button
              key={item.value}
              type="button"
              role="radio"
              aria-checked={scope === item.value}
              className={scope === item.value ? "chip active" : "chip"}
              onClick={() => setParams(q ? { q, ...(item.value === "all" ? {} : { scope: item.value }) } : (item.value === "all" ? {} : { scope: item.value }))}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {loading && <div className="search-loading"><Spinner label="Searching your library" /><span>Looking across your personal archive…</span></div>}
      {error && <SectionError message={error} onRetry={() => setRetryKey((value) => value + 1)} />}

      {!q.trim() && (
        <section className="recent-search-section">
          <div className="section-heading compact-heading">
            <div><span className="eyebrow">PICK UP A THREAD</span><h2>Recent searches</h2></div>
          </div>
          {recentSearches.length ? (
            <div className="recent-searches">
              {recentSearches.map((item) => (
                <button type="button" className="recent-search" key={item.id} onClick={() => chooseRecent(item.query)}>
                  <Icon name="history" /><span>{item.query}</span><span className="recent-search-arrow" aria-hidden="true">↗</span>
                </button>
              ))}
            </div>
          ) : (
            <EmptyState title="Nothing searched yet" body="Your recent searches will appear here, ready for another look." />
          )}
        </section>
      )}

      {!loading && q && hits?.length === 0 && (
        <EmptyState title="No matches this time" body={"Nothing matched “" + q + "”. Try another phrase or search a different part of your library."} />
      )}

      {!loading && hits && hits.length > 0 && (
        <section className="search-results-section">
          <div className="results-heading">
            <div><span className="eyebrow">YOUR ARCHIVE</span><h2>Results for “{q}”</h2></div>
            <span className="results-count">{hits.length} {hits.length === 1 ? "match" : "matches"}</span>
          </div>
          <ul className="search-results">
            {hits.map((hit, index) => <SearchResult key={hit.kind + "-" + hit.video_id + "-" + index} hit={hit} />)}
          </ul>
        </section>
      )}
    </main>
  );
}

function SearchResult({ hit }: { hit: SearchHit }) {
  return (
    <li className="search-result">
      <Link
        to={"/videos/" + hit.video_id + (hit.timestamp_seconds != null ? "?t=" + Math.floor(hit.timestamp_seconds) : "")}
        className="search-result-link"
      >
        <span className="search-result-kind">{hit.kind.replace("_", " ")}</span>
        <span className="search-result-content">
          <span className="search-result-snippet">{hit.snippet}</span>
          <span className="search-result-meta">
            {hit.timestamp_seconds != null ? <><Icon name="clock" /> {formatTime(hit.timestamp_seconds)} in video</> : "Open video"}
          </span>
        </span>
        <span className="search-result-arrow" aria-hidden="true">↗</span>
      </Link>
    </li>
  );
}
