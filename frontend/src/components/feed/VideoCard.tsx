import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { videosApi } from "../../api/videos";
import { formatTime, formatDurationWords } from "../../lib/formatTime";

export interface CardData {
  id: string;
  title: string;
  duration_seconds: number | null;
  watch_percent?: number | null;
  is_favorite?: boolean;
  thumb_url?: string;
}

function useThumb(videoId: string, enabled: boolean): string | null {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    videosApi.retainThumbObjectUrl(videoId)
      .then((url) => { if (!cancelled) setSrc(url); })
      .catch(() => {});
    return () => {
      cancelled = true;
      videosApi.releaseThumbObjectUrl(videoId);
    };
  }, [videoId, enabled]);
  return src;
}

export function VideoCard({ video }: { video: CardData }) {
  const [useFallback, setUseFallback] = useState(!video.thumb_url);
  useEffect(() => setUseFallback(!video.thumb_url), [video.thumb_url]);
  const fallbackThumb = useThumb(video.id, useFallback);
  const thumb = useFallback ? fallbackThumb : video.thumb_url ?? null;
  const duration = video.duration_seconds ?? 0;

  return (
    <li className="video-card">
      <Link to={"/videos/" + video.id} aria-label={video.title + ", " + formatDurationWords(duration)}>
        <div className="thumb">
          {thumb ? (
            <img
              src={thumb}
              alt=""
              loading="lazy"
              onError={() => { if (!useFallback && video.thumb_url) setUseFallback(true); }}
            />
          ) : <div className="thumb-placeholder" aria-hidden="true" />}
          {duration > 0 && <span className="duration">{formatTime(duration)}</span>}
          {!!video.watch_percent && video.watch_percent > 0 && (
            <span className="progress" style={{ width: Math.min(100, video.watch_percent) + "%" }} aria-hidden="true" />
          )}
        </div>
        <h3 className="card-title">{video.title}</h3>
      </Link>
    </li>
  );
}
