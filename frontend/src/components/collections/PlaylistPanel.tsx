import { Link } from "react-router-dom";
import type { CollectionDetail } from "../../api/collections";

interface Props {
  collection: CollectionDetail;
  videoId: string;
  autoplay: boolean;
  shuffle: boolean;
  loop: boolean;
  onAutoplayChange: (value: boolean) => void;
  onShuffleChange: (value: boolean) => void;
  onLoopChange: (value: boolean) => void;
}

export function PlaylistPanel({
  collection,
  videoId,
  autoplay,
  shuffle,
  loop,
  onAutoplayChange,
  onShuffleChange,
  onLoopChange,
}: Props) {
  const index = collection.videos.findIndex((video) => video.public_id === videoId);
  return (
    <section className="up-next playlist-panel" aria-labelledby="playlist-panel-title">
      <header className="stack">
        <h2 id="playlist-panel-title">{collection.name}</h2>
        <p className="muted">{index >= 0 ? `${index + 1} / ${collection.videos.length}` : "Playlist"}</p>
        <div className="row playlist-toggles">
          <label><input type="checkbox" checked={autoplay} onChange={(event) => onAutoplayChange(event.target.checked)} /> Autoplay</label>
          <label><input type="checkbox" checked={shuffle} onChange={(event) => onShuffleChange(event.target.checked)} /> Shuffle</label>
          <label><input type="checkbox" checked={loop} onChange={(event) => onLoopChange(event.target.checked)} /> Loop</label>
        </div>
      </header>
      <ol className="up-next-list">
        {collection.videos.map((video, videoIndex) => (
          <li key={video.public_id} className={video.public_id === videoId ? "playlist-current" : undefined}>
            <Link
              to={`/videos/${video.public_id}?list=${encodeURIComponent(collection.id)}&autoplay=1${shuffle ? "&shuffle=1" : ""}`}
              className="up-next-link"
              aria-current={video.public_id === videoId ? "true" : undefined}
            >
              <span className="playlist-index">{videoIndex + 1}</span>
              <span className="up-next-content">
                <span className="up-next-title">{video.title}</span>
                <span className="up-next-meta">{video.duration_seconds ? `${Math.round(video.duration_seconds)} sec` : "In your library"}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
