import { Link } from "react-router-dom";
import type { VideoDetail } from "../../types";
import { formatBytes } from "../../lib/formatBytes";
import { formatDateTime } from "../../lib/formatDate";
import { formatTime } from "../../lib/formatTime";

export function VideoInfo({ video }: { video: VideoDetail }) {
  const tags = video.tags ?? [];

  return (
    <section className="video-info card stack" aria-labelledby="info-h">
      <h2 id="info-h">Details</h2>
      <dl className="info-grid">
        {video.duration_seconds ? (
          <>
            <dt>Length</dt>
            <dd>{formatTime(video.duration_seconds)}</dd>
          </>
        ) : null}
        {video.size_bytes ? (
          <>
            <dt>Size</dt>
            <dd>{formatBytes(video.size_bytes)}</dd>
          </>
        ) : null}
        {video.recorded_at ? (
          <>
            <dt>Recorded</dt>
            <dd>{formatDateTime(video.recorded_at)}</dd>
          </>
        ) : null}
        <dt>Added</dt>
        <dd>{formatDateTime(video.created_at)}</dd>
        {video.folder_path ? (
          <>
            <dt>Folder</dt>
            <dd>
              <Link to={`/library?folder=${encodeURIComponent(video.folder_path)}`}>{video.folder_path}</Link>
            </dd>
          </>
        ) : null}
      </dl>

      {tags.length > 0 && (
        <ul className="chips" aria-label="Tags">
          {tags.map((tag) => (
            <li key={tag}>
              <Link className="chip" to={`/search?q=${encodeURIComponent(`#${tag}`)}&scope=tags`}>
                {tag}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
