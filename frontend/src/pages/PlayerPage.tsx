import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { collectionsApi, type CollectionDetail } from "../api/collections";
import { feedApi } from "../api/feed";
import { videosApi, type PlaybackInfo } from "../api/videos";
import { ApiError } from "../api/client";
import type { VideoDetail } from "../types";
import { usePlayerStore } from "../store/playerStore";
import { VideoPlayer, type VideoPlayerHandle } from "../components/player/VideoPlayer";
import { VideoMeta } from "../components/player/VideoMeta";
import { TranscriptPanel } from "../components/player/TranscriptPanel";
import { UpNextPanel } from "../components/player/UpNextPanel";
import { PlaylistPanel } from "../components/collections/PlaylistPanel";
import { CanvasPanel } from "../components/canvas/CanvasPanel";
import { ShareDialog } from "../components/sharing/ShareDialog";
import type { CardData } from "../components/feed/VideoCard";
import { Spinner } from "../components/common/Spinner";
import { SectionError } from "../components/common/SectionError";
import { useQueueStore } from "../store/queueStore";

export default function PlayerPage() {
  const { videoId = "" } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const playlistId = searchParams.get("list");
  const open = usePlayerStore((s) => s.open);
  const takeNext = useQueueStore((s) => s.takeNext);
  const playerRef = useRef<VideoPlayerHandle>(null);
  const jumpTo = (seconds: number) => {
    const player = playerRef.current?.getVideo();
    if (player) {
      player.currentTime = Math.max(0, seconds);
      void player.play().catch(() => undefined);
    }
  };

  const [video, setVideo] = useState<VideoDetail | null>(null);
  const [playback, setPlayback] = useState<PlaybackInfo | null>(null);
  const [related, setRelated] = useState<CardData[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [playlist, setPlaylist] = useState<CollectionDetail | null>(null);
  const [playlistError, setPlaylistError] = useState<string | null>(null);
  const [autoplay, setAutoplay] = useState(searchParams.get("autoplay") === "1");
  const [shuffle, setShuffle] = useState(searchParams.get("shuffle") === "1");
  const [loopPlaylist, setLoopPlaylist] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setVideo(null);
    setPlayback(null);
    setError(null);
    setNotFound(false);
    open(videoId);

    (async () => {
      try {
        const detail = await videosApi.get(videoId);
        if (cancelled) return;
        setVideo(detail);
        if (detail.status === "ready") {
          const info = await videosApi.playback(videoId);
          if (!cancelled) setPlayback(info);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) setNotFound(true);
        else setError("Could not open this video.");
      }
    })();

    // "Up next" is best effort. The feed also supplies short-lived thumbnail URLs.
    feedApi
      .page({ mode: "recent", page: 1 })
      .then((res) => {
        if (cancelled) return;
        setRelated(
          res.items
            .filter((v) => v.video_id !== videoId)
            .map((v) => ({
              id: v.video_id,
              title: v.title,
              duration_seconds: v.duration_seconds,
              is_favorite: v.is_favorite,
              thumb_url: v.thumb_url,
            })),
        );
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [videoId, open]);

  useEffect(() => {
    setShuffle(searchParams.get("shuffle") === "1");
    setAutoplay(searchParams.get("autoplay") === "1");
    if (!playlistId) {
      setPlaylist(null);
      setPlaylistError(null);
      return;
    }
    let cancelled = false;
    setPlaylist(null);
    setPlaylistError(null);
    collectionsApi.get(playlistId)
      .then((result) => !cancelled && setPlaylist(result))
      .catch(() => !cancelled && setPlaylistError("Could not load this playlist."));
    return () => { cancelled = true; };
  }, [playlistId, searchParams]);

  const advancePlayback = useCallback(() => {
    const queued = takeNext();
    if (queued) {
      navigate(`/videos/${queued.id}?autoplay=1`);
      return;
    }
    if (!playlist || !autoplay) return;
    const currentIndex = playlist.videos.findIndex((item) => item.public_id === videoId);
    if (currentIndex < 0 || playlist.videos.length === 0) return;
    let nextIndex: number;
    if (shuffle && playlist.videos.length > 1) {
      const candidates = playlist.videos.map((_, index) => index).filter((index) => index !== currentIndex);
      nextIndex = candidates[Math.floor(Math.random() * candidates.length)];
    } else {
      nextIndex = currentIndex + 1;
    }
    if (nextIndex >= playlist.videos.length) {
      if (!loopPlaylist) return;
      nextIndex = 0;
    }
    const nextVideo = playlist.videos[nextIndex];
    if (nextVideo) {
      navigate(`/videos/${nextVideo.public_id}?list=${encodeURIComponent(playlist.id)}&autoplay=1${shuffle ? "&shuffle=1" : ""}`);
    }
  }, [autoplay, loopPlaylist, navigate, playlist, shuffle, takeNext, videoId]);

  if (notFound) return <main className="page"><h1>Video not found</h1></main>;
  if (error) return <main className="page"><SectionError message={error} /></main>;
  if (!video) return <main className="page"><Spinner label="Loading video" /></main>;

  return (
    <main className="player-page">
      <div className="watch">
        <div className="watch-main">
          {video.status === "ready" && playback ? (
            <VideoPlayer
              ref={playerRef}
              videoId={video.public_id}
              info={playback}
              title={video.title}
              autoPlay={searchParams.get("autoplay") === "1"}
              onEnded={advancePlayback}
            />
          ) : (
            <div className="processing-note" role="status">
              {video.status === "failed"
                ? `Processing failed: ${video.error_message ?? "unknown error"}`
                : "This video is still processing. It will play when it's ready."}
            </div>
          )}

          <VideoMeta video={video} onShare={() => setShareOpen(true)} onChange={setVideo} />
        </div>

        <aside className="watch-side" aria-label="Up next">
          {playlistId
            ? playlist
              ? <PlaylistPanel
                  collection={playlist}
                  videoId={video.public_id}
                  autoplay={autoplay}
                  shuffle={shuffle}
                  loop={loopPlaylist}
                  onAutoplayChange={setAutoplay}
                  onShuffleChange={setShuffle}
                  onLoopChange={setLoopPlaylist}
                />
              : playlistError
                ? <p role="alert" className="error">{playlistError}</p>
                : <Spinner label="Loading playlist" />
            : <UpNextPanel items={related} />}
        </aside>

        <div className="watch-details">
          {video.status === "ready" && <TranscriptPanel videoId={video.public_id} onJump={jumpTo} />}
          <CanvasPanel videoId={video.public_id} videoTitle={video.title} videoElement={() => playerRef.current?.getVideo() ?? null} onJump={jumpTo} />
        </div>
      </div>

      {shareOpen && <ShareDialog videoId={video.public_id} onClose={() => setShareOpen(false)} />}
    </main>
  );
}
