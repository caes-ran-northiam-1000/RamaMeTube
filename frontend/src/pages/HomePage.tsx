import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useInfiniteFeed } from "../hooks/useInfiniteFeed";
import { useKeyboardShortcuts } from "../hooks/useKeyboardShortcuts";
import { useOfflineStatus } from "../hooks/useOfflineStatus";
import type { FeedMode } from "../api/feed";
import { historyApi } from "../api/history";
import { feedApi } from "../api/feed";
import { ContinueWatching } from "../components/feed/ContinueWatching";
import type { CardData } from "../components/feed/VideoCard";
import { FeedGrid } from "../components/feed/FeedGrid";
import { VideoGrid } from "../components/feed/VideoGrid";
import { ModeTabs } from "../components/common/ModeTabs";
import { EmptyState } from "../components/common/EmptyState";
import { Spinner } from "../components/common/Spinner";
import { SectionError } from "../components/common/SectionError";
import { Icon } from "../components/layout/icons";

const MODES: { value: FeedMode; label: string }[] = [
  { value: "shuffle", label: "For you" },
  { value: "recent", label: "Recently added" },
  { value: "favorites", label: "Favorites" },
  { value: "unwatched", label: "Unwatched" },
];

export default function HomePage() {
  const [mode, setMode] = useState<FeedMode>("shuffle");
  const [continueWatching, setContinueWatching] = useState<CardData[]>([]);
  const [recommended, setRecommended] = useState<CardData[]>([]);
  const [recommendationsColdStart, setRecommendationsColdStart] = useState(false);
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

  useEffect(() => {
    let cancelled = false;
    feedApi.recommendations(8).then((response) => {
      if (cancelled) return;
      setRecommendationsColdStart(response.cold_start);
      setRecommended(response.items.map((item) => ({
        id: item.video_id,
        title: item.title,
        duration_seconds: item.duration_seconds,
        watch_percent: item.watch_percent,
        is_favorite: item.is_favorite,
        thumb_url: item.thumb_url,
      })));
    }).catch(() => { if (!cancelled) setRecommended([]); });
    return () => { cancelled = true; };
  }, []);

  useKeyboardShortcuts({ r: () => feed.reshuffle() }, mode === "shuffle");

  return (
    <main className="page home-page">
      <section className="home-hero">
        <div className="home-hero-copy">
          <span className="eyebrow">YOUR PERSONAL VIDEO SPACE</span>
          <h1>Your library.<br /><span>Your way.</span></h1>
          <p>A considered home for the videos, ideas and moments you want to keep close.</p>
          <div className="home-hero-actions">
            <Link className="home-primary-action" to="/upload"><Icon name="upload" /> Add a video</Link>
            <Link className="home-secondary-action" to="/library">Explore your library <span aria-hidden="true">↗</span></Link>
          </div>
        </div>
        <div className="home-hero-art" aria-hidden="true">
          <div className="hero-orbit hero-orbit-one" />
          <div className="hero-orbit hero-orbit-two" />
          <div className="hero-play"><span>▶</span></div>
          <span className="hero-spark hero-spark-one">✦</span>
          <span className="hero-spark hero-spark-two">✧</span>
          <span className="hero-art-label">A LITTLE MORE YOU</span>
        </div>
      </section>

      <ContinueWatching items={continueWatching} />

      {recommended.length > 0 && (
        <section className="feed-section" aria-labelledby="recommendations-heading">
          <div className="section-heading">
            <div>
              <span className="eyebrow">PERSONAL DISCOVERY</span>
              <h2 id="recommendations-heading">{recommendationsColdStart ? "Recently added to your library" : "Picked from your interests"}</h2>
              <p className="section-subtitle">{recommendationsColdStart ? "As you watch and organise videos, suggestions will become more personal." : "Suggestions shaped by the topics and videos you return to."}</p>
            </div>
          </div>
          <VideoGrid items={recommended} />
        </section>
      )}

      <section className="feed-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">DISCOVER</span>
            <h2>Your videos, your rhythm</h2>
            <p className="section-subtitle">Pick up where you left off, or find something worth watching again.</p>
          </div>
          {mode === "shuffle" && (
            <button type="button" className="quiet-action" onClick={() => feed.reshuffle()} disabled={feed.loading || offline}>
              <Icon name="shuffle" /> Surprise me
            </button>
          )}
        </div>

        <header className="feed-toolbar">
          <ModeTabs options={MODES} value={mode} onChange={setMode} />
          {mode === "shuffle" && <span className="shortcut-hint">Press <kbd>R</kbd> to reshuffle</span>}
        </header>

        {offline && <p role="status" className="notice">You're offline. Showing what's already loaded.</p>}
        {feed.error && <SectionError message={feed.error} onRetry={() => feed.loadMore()} />}

        {!feed.loading && feed.items.length === 0 && !feed.error ? (
          <EmptyState
            title="Your story starts here"
            body="Upload your first video and make this space your own."
            action={{ label: "Upload a video", to: "/upload" }}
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
      </section>
    </main>
  );
}
