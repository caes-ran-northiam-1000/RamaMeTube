import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { videosApi } from "../../api/videos";
import type { CardData } from "../feed/VideoCard";
import { formatTime } from "../../lib/formatTime";

interface Props {
  items: CardData[];
  title?: string;
}

export function UpNextPanel({ items, title = "Up next" }: Props) {
  if (items.length === 0) return null;

  return (
    <section className="up-next" aria-labelledby="up-next-h">
      <h2 id="up-next-h">{title}</h2>
      <ol className="up-next-list">
        {items.map((item) => (
          <Recommendation key={item.id} item={item} />
        ))}
      </ol>
    </section>
  );
}

function Recommendation({ item }: { item: CardData }) {
  const [thumbnail, setThumbnail] = useState<string | null>(item.thumb_url ?? null);
  const [thumbnailFailed, setThumbnailFailed] = useState(false);

  useEffect(() => {
    if (item.thumb_url) {
      setThumbnail(item.thumb_url);
      setThumbnailFailed(false);
      return;
    }

    let cancelled = false;
    setThumbnail(null);
    setThumbnailFailed(false);
    videosApi.retainThumbObjectUrl(item.id)
      .then((url) => {
        if (!cancelled) setThumbnail(url);
      })
      .catch(() => {
        if (!cancelled) setThumbnailFailed(true);
      });
    return () => {
      cancelled = true;
      videosApi.releaseThumbObjectUrl(item.id);
    };
  }, [item.id, item.thumb_url]);

  return (
    <li>
      <Link to={`/videos/${item.id}`} className="up-next-link">
        <span className="up-next-thumb">
          {thumbnail && !thumbnailFailed ? (
            <img src={thumbnail} alt="" loading="lazy" onError={() => setThumbnailFailed(true)} />
          ) : (
            <span className="up-next-placeholder" aria-hidden="true" />
          )}
          {item.duration_seconds ? <span className="duration">{formatTime(item.duration_seconds)}</span> : null}
        </span>
        <span className="up-next-content">
          <span className="up-next-title">{item.title}</span>
          <span className="up-next-meta">{item.is_favorite ? "Favorite" : "In your library"}</span>
        </span>
      </Link>
    </li>
  );
}
