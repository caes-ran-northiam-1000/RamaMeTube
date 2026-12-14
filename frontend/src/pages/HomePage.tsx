import { useEffect, useState } from "react";
import { useInfiniteFeed } from "../hooks/useInfiniteFeed";
import { useKeyboardShortcuts } from "../hooks/useKeyboardShortcuts";
import { useOfflineStatus } from "../hooks/useOfflineStatus";
import type { FeedMode } from "../api/feed";
import { historyApi } from "../api/history";
import { ContinueWatching } from "../components/feed/ContinueWatching";
import type { CardData } from "../components/feed/VideoCard";
import { FeedGrid } from "../components/feed/FeedGrid";
import { ModeTabs } from "../components/common/ModeTabs";
import { EmptyState } from "../components/common/EmptyState";
import { Spinner } from "../components/common/Spinner";
import { SectionError } from "../components/common/SectionError";

const MODES: { value: FeedMode; label: string }[] = [
  { value: "shuffle", label: "Shuffle" },
  { value: "recent", label: "Recent" },
  { value: "favorites", label: "Favorites" },
  { value: "unwatched", label: "Unwatched" },
];

export default function HomePage() {
  const [mode, setMode] = useState<FeedMode>("shuffle");
  const [continueWatching, setContinueWatching] = useState<CardData[]>([]);
  const feed = useInfiniteFeed(mode);
  const offline = useOfflineStatus();

  useEffect(() => {
    let cancelled = false;
    historyApi.watch()
      .then((response) => {
        if (cancelled) return;
        setContinueWatching(
          response.items
            .filter((item) => !item.completed && item.watch_percent > 0 && item.watch_percent < 95)
            .slice(0, 8)
            .map((item) => ({
              id: item.public_id,
              title: item.title,
              duration_seconds: item.duration_seconds,
              watch_percent: item.watch_percent,
              is_favorite: item.is_favorite,
            })),
        );
      })
      .catch(() => {
        if (!cancelled) setContinueWatching([]);
      });
    return () => { cancelled = true; };
  }, []);

  useKeyboardShortcuts({ r: () => feed.reshuffle() }, mode === "shuffle");

  return (
    <main className="page">
      <ContinueWatching items={continueWatching} />
      <header className="page-header">
        <ModeTabs options={MODES} value={mode} onChange={setMode} />
        {mode === "shuffle" && (
          <button type="button" onClick={() => feed.reshuffle()} disabled={feed.loading || offline}>
            Reshuffle
          </button>
        )}
      </header>

      {offline && <p role="status" className="notice">You're offline. Showing what's already loaded.</p>}
      {feed.error && <SectionError message={feed.error} onRetry={() => feed.loadMore()} />}

      {!feed.loading && feed.items.length === 0 && !feed.error ? (
        <EmptyState
          title="No videos here yet"
          body="Upload a video to start your library."
          action={{ label: "Upload", to: "/upload" }}
        />
      ) : (
        <FeedGrid items={feed.items} />
      )}

      {feed.loading && <Spinner label="Loading videos" />}
      {feed.hasMore && !feed.loading && feed.items.length > 0 && (
        <button type="button" className="load-more" onClick={() => feed.loadMore()} disabled={offline}>
          Load more
        </button>
      )}
    </main>
  );
}
