import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { videosApi } from "../../api/videos";
import { ApiError } from "../../api/client";
import type { VideoDetail } from "../../types";
import { formatDateTime } from "../../lib/formatDate";
import { formatBytes } from "../../lib/formatBytes";
import { formatTime } from "../../lib/formatTime";
import { useQueueStore } from "../../store/queueStore";
import { AddToCollectionDialog } from "../collections/AddToCollectionDialog";

interface Props {
  video: VideoDetail;
  onShare: () => void;
  onChange: (video: VideoDetail) => void;
}

export function VideoMeta({ video, onShare, onChange }: Props) {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(video.title);
  const [folder, setFolder] = useState(video.folder_path ?? "");
  const [tags, setTags] = useState((video.tags ?? []).join(", "));
  const [error, setError] = useState<string | null>(null);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<{ name: string; reason: string }[]>([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const enqueue = useQueueStore((s) => s.enqueue);
  const description = video.description?.trim() ?? "";
  const descriptionCanCollapse = description.length > 260;

  async function loadTagSuggestions() {
    setSuggestionsLoading(true);
    try {
      const result = await videosApi.tagSuggestions(video.public_id);
      setSuggestions(result.items);
    } catch {
      setError("Could not suggest tags from your library.");
    } finally {
      setSuggestionsLoading(false);
    }
  }

  function addSuggestedTag(name: string) {
    const current = tags.split(",").map((tag) => tag.trim()).filter(Boolean);
    if (!current.some((tag) => tag.toLowerCase() === name.toLowerCase())) {
      setTags([...current, name].join(", "));
    }
  }

  async function save() {
    setError(null);
    try {
      const updated = await videosApi.update(video.public_id, {
        title: title.trim(),
        folder_path: folder.trim(),
        tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
      });
      onChange(updated);
      setEditing(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save changes.");
    }
  }

  async function toggleFavorite() {
    try {
      onChange(await videosApi.update(video.public_id, { is_favorite: !video.is_favorite }));
    } catch {
      setError("Could not update favorite.");
    }
  }

  async function toggleWatchLater() {
    try {
      onChange(await videosApi.update(video.public_id, { watch_later: !video.watch_later }));
    } catch {
      setError("Could not update Watch later.");
    }
  }

  async function moveToTrash() {
    try {
      await videosApi.moveToTrash(video.public_id);
      navigate("/trash");
    } catch {
      setError("Could not move this video to the trash.");
    }
  }

  if (editing) {
    return (
      <form className="card stack" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} required /></label>
        <label>Folder<input value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="Trips/2026" /></label>
        <label>Tags, comma separated<input value={tags} onChange={(e) => setTags(e.target.value)} /></label>
        <div className="tag-suggestion-tools">
          <button type="button" onClick={() => void loadTagSuggestions()} disabled={suggestionsLoading}>
            {suggestionsLoading ? "Finding related tags…" : "Suggest tags from my library"}
          </button>
          {suggestions.length > 0 && (
            <ul className="tag-suggestions" aria-label="Suggested tags">
              {suggestions.map((suggestion) => (
                <li key={suggestion.name}>
                  <button type="button" onClick={() => addSuggestedTag(suggestion.name)}>
                    + {suggestion.name}<small>{suggestion.reason}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="row">
          <button type="submit">Save</button>
          <button type="button" onClick={() => setEditing(false)}>Cancel</button>
        </div>
      </form>
    );
  }

  return (
    <section className="card stack video-meta">
      <div className="row-between">
        <h1>{video.title}</h1>
        <div className="row">
          <button type="button" onClick={toggleFavorite} aria-pressed={!!video.is_favorite}>
            {video.is_favorite ? "★ Favorite" : "☆ Favorite"}
          </button>
          <button type="button" onClick={() => void toggleWatchLater()} aria-pressed={!!video.watch_later}>
            {video.watch_later ? "Saved for later" : "Watch later"}
          </button>
          <button type="button" onClick={() => setSaveOpen(true)}>Save to playlist</button>
          <button type="button" onClick={() => enqueue({
            id: video.public_id,
            title: video.title,
            duration_seconds: video.duration_seconds,
          })}>Add to queue</button>
          <button type="button" onClick={() => setEditing(true)}>Edit</button>
          <button type="button" onClick={onShare}>Share</button>
          <button type="button" className="danger" onClick={moveToTrash}>Move to trash</button>
        </div>
      </div>
      <p className="muted">
        {video.duration_seconds ? formatTime(video.duration_seconds) : ""}
        {video.size_bytes ? ` · ${formatBytes(video.size_bytes)}` : ""}
        {video.recorded_at ? ` · recorded ${formatDateTime(video.recorded_at)}` : ""}
      </p>
      {description && (
        <div className="video-description">
          <p className={descriptionCanCollapse && !descriptionExpanded ? "description-preview" : undefined}>
            {description}
          </p>
          {descriptionCanCollapse && (
            <button
              type="button"
              aria-expanded={descriptionExpanded}
              onClick={() => setDescriptionExpanded((expanded) => !expanded)}
            >
              {descriptionExpanded ? "Show less" : "Show more"}
            </button>
          )}
        </div>
      )}
      {error && <p role="alert" className="error">{error}</p>}
      {saveOpen && <AddToCollectionDialog videoId={video.public_id} onClose={() => setSaveOpen(false)} />}
    </section>
  );
}
