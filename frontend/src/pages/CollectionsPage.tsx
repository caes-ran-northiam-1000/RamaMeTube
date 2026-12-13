import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { collectionsApi, type CollectionKind, type CollectionRules } from "../api/collections";
import { historyApi, type HistorySettings, type SearchHistoryItem, type WatchHistoryItem } from "../api/history";
import { ApiError } from "../api/client";
import { videosApi } from "../api/videos";
import type { Collection, Video } from "../types";
import { AddToCollectionDialog } from "../components/collections/AddToCollectionDialog";
import { EmptyState } from "../components/common/EmptyState";
import { Spinner } from "../components/common/Spinner";
import { SectionError } from "../components/common/SectionError";
import { useQueueStore } from "../store/queueStore";

type Tab = "playlists" | "watch-later" | "favorites" | "history" | "queue";
const TABS: { id: Tab; label: string }[] = [
  { id: "playlists", label: "Playlists" },
  { id: "watch-later", label: "Watch later" },
  { id: "favorites", label: "Liked videos" },
  { id: "history", label: "History" },
  { id: "queue", label: "Queue" },
];

export default function CollectionsPage() {
  const [params, setParams] = useSearchParams();
  const requestedTab = params.get("tab") as Tab | null;
  const tab = TABS.some((item) => item.id === requestedTab) ? requestedTab! : "playlists";
  const [items, setItems] = useState<Collection[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [sortMode, setSortMode] = useState<"manual" | "newest">("manual");
  const [kind, setKind] = useState<CollectionKind>("manual");
  const [rules, setRules] = useState<CollectionRules>({});
  const [formError, setFormError] = useState<string | null>(null);

  async function refresh() {
    try {
      setItems((await collectionsApi.list()).items);
      setError(null);
    } catch {
      setError("Could not load playlists.");
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    try {
      await collectionsApi.create({
        name: name.trim(),
        description: description.trim(),
        sort_mode: sortMode,
        kind,
        rules: kind === "smart" ? rules : undefined,
      });
      setName("");
      setDescription("");
      setSortMode("manual");
      setRules({});
      await refresh();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not create the playlist.");
    }
  }

  return (
    <main className="page">
      <h1>Collections</h1>
      <nav className="chips" aria-label="Collections">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={tab === item.id ? "chip active" : "chip"}
            aria-current={tab === item.id ? "page" : undefined}
            onClick={() => setParams(item.id === "playlists" ? {} : { tab: item.id })}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {tab === "playlists" && (
        <>
          <form onSubmit={onCreate} className="stack card">
            <h2>Create a playlist</h2>
            <label>
              Name
              <input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              Description
              <textarea maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />
            </label>
            <label>
              New videos
              <select value={sortMode} onChange={(e) => setSortMode(e.target.value as "manual" | "newest")}>
                <option value="manual">Add to the end</option>
                <option value="newest">Place newest first</option>
              </select>
            </label>
            <fieldset>
              <legend>Type</legend>
              <label className="row">
                <input type="radio" name="kind" checked={kind === "manual"} onChange={() => setKind("manual")} />
                Manual playlist
              </label>
              <label className="row">
                <input type="radio" name="kind" checked={kind === "smart"} onChange={() => setKind("smart")} />
                Smart collection
              </label>
            </fieldset>
            {kind === "smart" && (
              <fieldset className="stack">
                <legend>Rules</legend>
                <label className="row">
                  <input type="checkbox" checked={!!rules.unwatched} onChange={(e) => setRules({ ...rules, unwatched: e.target.checked })} />
                  Unwatched only
                </label>
                <label className="row">
                  <input type="checkbox" checked={!!rules.favorite} onChange={(e) => setRules({ ...rules, favorite: e.target.checked })} />
                  Favorites only
                </label>
                <label>
                  Tag
                  <input value={rules.tag ?? ""} onChange={(e) => setRules({ ...rules, tag: e.target.value || undefined })} />
                </label>
                <label>
                  Folder starts with
                  <input value={rules.folder_prefix ?? ""} onChange={(e) => setRules({ ...rules, folder_prefix: e.target.value || undefined })} />
                </label>
              </fieldset>
            )}
            {formError && <p role="alert" className="error">{formError}</p>}
            <button type="submit">Create playlist</button>
          </form>

          {error && <SectionError message={error} onRetry={refresh} />}
          {items === null && !error && <Spinner label="Loading playlists" />}
          {items?.length === 0 && <EmptyState title="No playlists yet" body="Create a manual playlist or a smart collection." />}
          <ul className="list collection-list">
            {items?.map((collection) => (
              <li key={collection.id}>
                <Link to={`/collections/${collection.id}`}>
                  <strong>{collection.name}</strong>
                  {collection.description && <span className="muted"> · {collection.description}</span>}
                </Link>
                <span className="muted">
                  {collection.kind === "smart" ? "Smart" : "Private"} · {collection.video_count} videos
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {tab === "watch-later" && <BuiltInVideos mode="watch_later" title="Watch later" />}
      {tab === "favorites" && <BuiltInVideos mode="favorites" title="Liked videos" />}
      {tab === "history" && <HistoryPanel />}
      {tab === "queue" && <QueuePanel />}
    </main>
  );
}

function BuiltInVideos({ mode, title }: { mode: "watch_later" | "favorites"; title: string }) {
  const [items, setItems] = useState<Video[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    videosApi.list({ mode, limit: 100 })
      .then((response) => !cancelled && setItems(response.items))
      .catch(() => !cancelled && setError(`Could not load ${title.toLowerCase()}.`));
    return () => { cancelled = true; };
  }, [mode, title]);

  async function removeFromList(video: Video) {
    try {
      await videosApi.update(video.public_id, mode === "watch_later"
        ? { watch_later: false }
        : { is_favorite: false });
      setItems((current) => current?.filter((item) => item.public_id !== video.public_id) ?? []);
    } catch {
      setError(`Could not remove the video from ${title.toLowerCase()}.`);
    }
  }

  if (error) return <SectionError message={error} />;
  if (!items) return <Spinner label={`Loading ${title}`} />;
  if (!items.length) return <EmptyState title={`No ${title.toLowerCase()} videos`} body="Save videos here from the video page." />;
  return (
    <section className="stack">
      <h2>{title}</h2>
      <VideoActionList items={items} onRemove={removeFromList} removeLabel={mode === "watch_later" ? "Remove from Watch later" : "Unlike"} />
    </section>
  );
}

function VideoActionList({
  items,
  onRemove,
  removeLabel,
}: {
  items: Video[];
  onRemove: (video: Video) => void;
  removeLabel: string;
}) {
  const enqueue = useQueueStore((s) => s.enqueue);
  const [saveVideoId, setSaveVideoId] = useState<string | null>(null);
  return (
    <>
      <ul className="list">
        {items.map((video) => (
          <li key={video.public_id}>
            <Link to={`/videos/${video.public_id}`}>{video.title}</Link>
            <div className="row">
              <button type="button" onClick={() => enqueue({
                id: video.public_id,
                title: video.title,
                duration_seconds: video.duration_seconds,
              })}>Add to queue</button>
              <button type="button" onClick={() => setSaveVideoId(video.public_id)}>Save to playlist</button>
              <button type="button" onClick={() => void onRemove(video)}>{removeLabel}</button>
            </div>
          </li>
        ))}
      </ul>
      {saveVideoId && <AddToCollectionDialog videoId={saveVideoId} onClose={() => setSaveVideoId(null)} />}
    </>
  );
}

function HistoryPanel() {
  const [settings, setSettings] = useState<HistorySettings | null>(null);
  const [watchItems, setWatchItems] = useState<WatchHistoryItem[]>([]);
  const [searchItems, setSearchItems] = useState<SearchHistoryItem[]>([]);
  const [watchQuery, setWatchQuery] = useState("");
  const [draftQuery, setDraftQuery] = useState("");
  const [section, setSection] = useState<"watch" | "search">("watch");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveVideoId, setSaveVideoId] = useState<string | null>(null);
  const enqueue = useQueueStore((s) => s.enqueue);

  async function refresh() {
    setLoading(true);
    setError(null);
    try {
      const [nextSettings, watch, search] = await Promise.all([
        historyApi.settings(),
        historyApi.watch(watchQuery),
        historyApi.search(),
      ]);
      setSettings(nextSettings);
      setWatchItems(watch.items);
      setSearchItems(search.items);
    } catch {
      setError("Could not load history.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, [watchQuery]);

  async function changeSetting(patch: Partial<HistorySettings>) {
    try {
      setSettings(await historyApi.updateSettings(patch));
    } catch {
      setError("Could not update history settings.");
    }
  }

  async function removeWatch(videoId: string) {
    try {
      await historyApi.removeWatch(videoId);
      setWatchItems((current) => current.filter((item) => item.public_id !== videoId));
    } catch {
      setError("Could not remove this watch-history entry.");
    }
  }

  async function toggleWatchLater(item: WatchHistoryItem) {
    try {
      const updated = await videosApi.update(item.public_id, { watch_later: !item.watch_later });
      setWatchItems((current) => current.map((entry) =>
        entry.public_id === item.public_id ? { ...entry, watch_later: updated.watch_later } : entry));
    } catch {
      setError("Could not save this video to Watch later.");
    }
  }

  async function clearWatch() {
    if (!window.confirm("Clear all watch history? This also clears saved playback positions.")) return;
    try {
      await historyApi.clearWatch();
      setWatchItems([]);
    } catch {
      setError("Could not clear watch history.");
    }
  }

  async function removeSearch(id: string) {
    try {
      await historyApi.removeSearch(id);
      setSearchItems((current) => current.filter((item) => item.id !== id));
    } catch {
      setError("Could not remove this search.");
    }
  }

  async function clearSearch() {
    if (!window.confirm("Clear all search history?")) return;
    try {
      await historyApi.clearSearch();
      setSearchItems([]);
    } catch {
      setError("Could not clear search history.");
    }
  }

  if (loading && !settings) return <Spinner label="Loading history" />;
  return (
    <section className="stack">
      <h2>History</h2>
      {error && <p role="alert" className="error">{error}</p>}
      {settings && (
        <div className="card stack">
          <h3>History controls</h3>
          <label className="row">
            <input type="checkbox" checked={settings.watch_paused} onChange={(e) => void changeSetting({ watch_paused: e.target.checked })} />
            Pause watch history
          </label>
          <label className="row">
            <input type="checkbox" checked={settings.search_paused} onChange={(e) => void changeSetting({ search_paused: e.target.checked })} />
            Pause search history
          </label>
          <label>
            Auto-delete watch and search history
            <select
              value={settings.retention_months ?? ""}
              onChange={(e) => void changeSetting({ retention_months: e.target.value ? Number(e.target.value) as 3 | 18 | 36 : null })}
            >
              <option value="">Off</option>
              <option value="3">After 3 months</option>
              <option value="18">After 18 months</option>
              <option value="36">After 36 months</option>
            </select>
          </label>
        </div>
      )}
      <div className="chips" role="tablist" aria-label="History type">
        <button type="button" role="tab" aria-selected={section === "watch"} className={section === "watch" ? "chip active" : "chip"} onClick={() => setSection("watch")}>Watch history</button>
        <button type="button" role="tab" aria-selected={section === "search"} className={section === "search" ? "chip active" : "chip"} onClick={() => setSection("search")}>Search history</button>
      </div>

      {section === "watch" && (
        <>
          <form className="row" role="search" onSubmit={(event) => {
            event.preventDefault();
            setWatchQuery(draftQuery.trim());
          }}>
            <label className="sr-only" htmlFor="watch-history-search">Search watch history</label>
            <input id="watch-history-search" value={draftQuery} onChange={(event) => setDraftQuery(event.target.value)} placeholder="Find watched videos" />
            <button type="submit">Search</button>
          </form>
          <div className="row">
            <h3>Recently watched</h3>
            <button type="button" className="danger" onClick={() => void clearWatch()}>Clear watch history</button>
          </div>
          {watchItems.length === 0 ? <EmptyState title="No watch history" body="Videos you watch will appear here." /> : (
            <ul className="list">
              {watchItems.map((item) => (
                <li key={item.public_id} className="history-item">
                  <div className="stack">
                    <Link to={`/videos/${item.public_id}`}>{item.title}</Link>
                    <span className="muted">{new Date(item.last_watched_at).toLocaleString()} · {Math.round(item.watch_percent)}% watched</span>
                    <div className="history-progress" role="progressbar" aria-valuenow={item.watch_percent} aria-valuemin={0} aria-valuemax={100}>
                      <span style={{ width: `${Math.min(100, item.watch_percent)}%` }} />
                    </div>
                  </div>
                  <div className="row">
                    <button type="button" onClick={() => enqueue({
                      id: item.public_id,
                      title: item.title,
                      duration_seconds: item.duration_seconds,
                    })}>Add to queue</button>
                    <button type="button" onClick={() => void toggleWatchLater(item)}>
                      {item.watch_later ? "Remove from Watch later" : "Watch later"}
                    </button>
                    <button type="button" onClick={() => setSaveVideoId(item.public_id)}>Save to playlist</button>
                    <button type="button" onClick={() => void removeWatch(item.public_id)}>Remove</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {section === "search" && (
        <>
          <div className="row">
            <h3>Recent searches</h3>
            <button type="button" className="danger" onClick={() => void clearSearch()}>Clear search history</button>
          </div>
          {searchItems.length === 0 ? <EmptyState title="No search history" body="Searches you make will appear here." /> : (
            <ul className="list">
              {searchItems.map((item) => (
                <li key={item.id}>
                  <Link to={`/search?q=${encodeURIComponent(item.query)}`}>{item.query}</Link>
                  <span className="muted">{new Date(item.created_at).toLocaleString()}</span>
                  <button type="button" onClick={() => void removeSearch(item.id)}>Remove</button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {saveVideoId && <AddToCollectionDialog videoId={saveVideoId} onClose={() => setSaveVideoId(null)} />}
    </section>
  );
}

function QueuePanel() {
  const navigate = useNavigate();
  const items = useQueueStore((s) => s.items);
  const remove = useQueueStore((s) => s.remove);
  const clear = useQueueStore((s) => s.clear);
  const move = useQueueStore((s) => s.move);

  if (items.length === 0) return <EmptyState title="Queue is empty" body="Add videos to the temporary queue from a video or playlist." />;
  return (
    <section className="stack">
      <div className="row-between">
        <h2>Up next · {items.length}</h2>
        <button type="button" className="danger" onClick={clear}>Clear queue</button>
      </div>
      <ol className="list">
        {items.map((item, index) => (
          <li key={item.key}>
            <span className="muted">{index + 1}</span>
            <button type="button" className="link-button" onClick={() => {
              remove(item.key);
              navigate(`/videos/${item.id}`);
            }}>{item.title}</button>
            <div className="row">
              <button type="button" disabled={index === 0} onClick={() => move(index, index - 1)} aria-label={`Move ${item.title} up`}>↑</button>
              <button type="button" disabled={index === items.length - 1} onClick={() => move(index, index + 1)} aria-label={`Move ${item.title} down`}>↓</button>
              <button type="button" onClick={() => remove(item.key)}>Remove</button>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
