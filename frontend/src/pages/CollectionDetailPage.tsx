import { useEffect, useState, type DragEvent, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { collectionsApi, type CollectionDetail } from "../api/collections";
import { videosApi } from "../api/videos";
import { AddToCollectionDialog } from "../components/collections/AddToCollectionDialog";
import { EmptyState } from "../components/common/EmptyState";
import { SectionError } from "../components/common/SectionError";
import { Spinner } from "../components/common/Spinner";
import { useQueueStore } from "../store/queueStore";
import { formatDateTime } from "../lib/formatDate";
import { formatTime } from "../lib/formatTime";

export default function CollectionDetailPage() {
  const { collectionId = "" } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<CollectionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [sortMode, setSortMode] = useState<"manual" | "newest">("manual");
  const [saving, setSaving] = useState(false);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [saveVideoId, setSaveVideoId] = useState<string | null>(null);
  const enqueue = useQueueStore((s) => s.enqueue);

  async function load() {
    try {
      const result = await collectionsApi.get(collectionId);
      setData(result);
      setName(result.name);
      setDescription(result.description ?? "");
      setSortMode(result.sort_mode ?? "manual");
      setError(null);
    } catch {
      setError("Could not load this playlist.");
    }
  }

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    collectionsApi.get(collectionId)
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setName(result.name);
        setDescription(result.description ?? "");
        setSortMode(result.sort_mode ?? "manual");
      })
      .catch(() => !cancelled && setError("Could not load this playlist."));
    return () => { cancelled = true; };
  }, [collectionId]);

  async function saveDetails(event: FormEvent) {
    event.preventDefault();
    if (!data) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await collectionsApi.update(data.id, {
        name: name.trim(),
        description: description.trim(),
        sort_mode: sortMode,
      });
      setData({ ...data, ...updated });
      setEditing(false);
    } catch {
      setError("Could not save playlist details.");
    } finally {
      setSaving(false);
    }
  }

  async function deletePlaylist() {
    if (!data || !window.confirm(`Delete "${data.name}"? The videos will remain in your library.`)) return;
    try {
      await collectionsApi.remove(data.id);
      navigate("/collections");
    } catch {
      setError("Could not delete this playlist.");
    }
  }

  async function reorder(from: number, to: number) {
    if (!data || data.kind !== "manual" || from === to || to < 0 || to >= data.videos.length) return;
    const videos = [...data.videos];
    const [video] = videos.splice(from, 1);
    videos.splice(to, 0, video);
    setSaving(true);
    setError(null);
    try {
      await collectionsApi.setVideos(data.id, videos.map((item) => item.public_id));
      setData({ ...data, videos });
    } catch {
      setError("Could not reorder playlist videos.");
    } finally {
      setSaving(false);
    }
  }

  async function removeVideo(videoId: string) {
    if (!data) return;
    try {
      await collectionsApi.updateVideos(data.id, [], [videoId]);
      setData({ ...data, videos: data.videos.filter((video) => video.public_id !== videoId), video_count: data.video_count - 1 });
    } catch {
      setError("Could not remove the video from this playlist.");
    }
  }

  async function toggleWatchLater(videoId: string, currentlySaved: boolean) {
    try {
      const updated = await videosApi.update(videoId, { watch_later: !currentlySaved });
      setData((current) => current && ({
        ...current,
        videos: current.videos.map((video) =>
          video.public_id === videoId ? { ...video, watch_later: updated.watch_later } : video),
      }));
    } catch {
      setError("Could not update Watch later.");
    }
  }

  async function copyPlaylistLink() {
    if (!data?.videos[0]) return;
    const url = `${window.location.origin}/videos/${data.videos[0].public_id}?list=${encodeURIComponent(data.id)}&autoplay=1`;
    try {
      await navigator.clipboard.writeText(url);
      setError(null);
    } catch {
      setError("Could not copy the private playlist link.");
    }
  }

  function playVideo(videoId: string, shuffle = false) {
    if (!data) return;
    navigate(`/videos/${videoId}?list=${encodeURIComponent(data.id)}&autoplay=1${shuffle ? "&shuffle=1" : ""}`);
  }

  function onDrop(event: DragEvent<HTMLLIElement>, targetIndex: number) {
    event.preventDefault();
    if (draggedIndex !== null) void reorder(draggedIndex, targetIndex);
    setDraggedIndex(null);
  }

  if (error && !data) return <main className="page"><SectionError message={error} onRetry={() => void load()} /></main>;
  if (!data) return <main className="page"><Spinner label="Loading playlist" /></main>;
  const totalSeconds = data.videos.reduce((sum, video) => sum + (video.duration_seconds ?? 0), 0);

  if (editing) {
    return (
      <main className="page">
        <form className="card stack" onSubmit={(event) => void saveDetails(event)}>
          <h1>Edit playlist</h1>
          <label>Name<input required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label>Description<textarea maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
          <label>
            New videos
            <select value={sortMode} onChange={(event) => setSortMode(event.target.value as "manual" | "newest")}>
              <option value="manual">Add to the end</option>
              <option value="newest">Place newest first</option>
            </select>
          </label>
          {error && <p role="alert" className="error">{error}</p>}
          <div className="row">
            <button type="submit" disabled={saving}>{saving ? "Saving…" : "Save changes"}</button>
            <button type="button" onClick={() => setEditing(false)}>Cancel</button>
            <button type="button" className="danger" onClick={() => void deletePlaylist()}>Delete playlist</button>
          </div>
        </form>
      </main>
    );
  }

  return (
    <main className="page">
      <header className="stack collection-header">
        <div className="row-between">
          <div>
            <p className="muted">{data.kind === "smart" ? "Smart collection" : "Private playlist"}</p>
            <h1>{data.name}</h1>
          </div>
          <div className="row">
            <button type="button" onClick={() => setEditing(true)}>Edit</button>
            <button type="button" onClick={() => void copyPlaylistLink()} disabled={!data.videos.length}>Copy playlist link</button>
          </div>
        </div>
        {data.description && <p>{data.description}</p>}
        <p className="muted">{data.video_count} videos · {formatTime(totalSeconds)} total · Updated {formatDateTime(data.updated_at)}</p>
        <div className="row">
          <button type="button" disabled={!data.videos.length} onClick={() => playVideo(data.videos[0].public_id)}>Play all</button>
          <button type="button" disabled={!data.videos.length} onClick={() => {
            const start = data.videos[Math.floor(Math.random() * data.videos.length)];
            if (start) playVideo(start.public_id, true);
          }}>Shuffle</button>
        </div>
      </header>
      {error && <p role="alert" className="error">{error}</p>}
      {data.videos.length === 0 ? (
        <EmptyState title="Nothing here yet" body={data.kind === "smart" ? "No videos match its rules yet." : "Save videos to this playlist from their pages."} />
      ) : (
        <ol className="list playlist-videos">
          {data.videos.map((video, index) => (
            <li
              key={video.public_id}
              draggable={data.kind === "manual" && !saving}
              onDragStart={() => setDraggedIndex(index)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => onDrop(event, index)}
              onDragEnd={() => setDraggedIndex(null)}
              className={draggedIndex === index ? "dragging" : undefined}
            >
              <span className="muted playlist-index">{index + 1}</span>
              {data.kind === "manual" && <button type="button" className="drag-handle" aria-label={`Drag ${video.title} to reorder`}>⠿</button>}
              <button type="button" className="link-button playlist-title" onClick={() => playVideo(video.public_id)}>{video.title}</button>
              <span className="muted">{video.duration_seconds ? formatTime(video.duration_seconds) : ""}</span>
              <div className="row playlist-actions">
                {data.kind === "manual" && <>
                  <button type="button" disabled={index === 0 || saving} onClick={() => void reorder(index, index - 1)} aria-label={`Move ${video.title} up`}>↑</button>
                  <button type="button" disabled={index === data.videos.length - 1 || saving} onClick={() => void reorder(index, index + 1)} aria-label={`Move ${video.title} down`}>↓</button>
                  <button type="button" disabled={index === 0 || saving} onClick={() => void reorder(index, 0)}>Move to top</button>
                  <button type="button" disabled={index === data.videos.length - 1 || saving} onClick={() => void reorder(index, data.videos.length - 1)}>Move to bottom</button>
                  <button type="button" onClick={() => void removeVideo(video.public_id)}>Remove</button>
                </>}
                <button type="button" onClick={() => enqueue({
                  id: video.public_id,
                  title: video.title,
                  duration_seconds: video.duration_seconds,
                })}>Add to queue</button>
                <button type="button" onClick={() => void toggleWatchLater(video.public_id, video.watch_later)}>
                  {video.watch_later ? "Remove from Watch later" : "Watch later"}
                </button>
                <button type="button" onClick={() => setSaveVideoId(video.public_id)}>Save to playlist</button>
              </div>
            </li>
          ))}
        </ol>
      )}
      <Link to="/collections">Back to Collections</Link>
      {saveVideoId && <AddToCollectionDialog videoId={saveVideoId} onClose={() => setSaveVideoId(null)} />}
    </main>
  );
}
