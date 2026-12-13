import { useEffect, useState } from "react";
import { collectionsApi, type CollectionDetail } from "../../api/collections";

interface Props {
  videoId: string;
  onClose: () => void;
}

export function AddToCollectionDialog({ videoId, onClose }: Props) {
  const [collections, setCollections] = useState<CollectionDetail[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [newName, setNewName] = useState("");
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const { items } = await collectionsApi.list();
      const manual = items.filter((item) => item.kind === "manual");
      const details = await Promise.all(manual.map((item) => collectionsApi.get(item.id)));
      setCollections(details);
      setSelected(details.filter((item) => item.videos.some((video) => video.public_id === videoId)).map((item) => item.id));
    } catch {
      setError("Could not load playlists.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function createPlaylist() {
    const trimmed = newName.trim();
    if (!trimmed) return;
    setError(null);
    try {
      const created = await collectionsApi.create({ name: trimmed, kind: "manual" });
      setNewName("");
      await load();
      setSelected((current) => current.includes(created.id) ? current : [...current, created.id]);
    } catch {
      setError("Could not create that playlist.");
    }
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await Promise.all(
        collections.map((collection) => {
          const wasSelected = collection.videos.some((video) => video.public_id === videoId);
          const isSelected = selected.includes(collection.id);
          if (wasSelected === isSelected) return Promise.resolve();
          return collectionsApi.updateVideos(
            collection.id,
            isSelected ? [videoId] : [],
            isSelected ? [] : [videoId],
          );
        }),
      );
      onClose();
    } catch {
      setError("Some playlist changes could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="dialog card stack" role="dialog" aria-modal="true" aria-labelledby="save-playlist-title">
        <div className="row-between">
          <h2 id="save-playlist-title">Save to playlist</h2>
          <button type="button" onClick={onClose} aria-label="Close">×</button>
        </div>
        {loading ? <p>Loading playlists…</p> : (
          <div className="stack">
            <label>
              Search playlists
              <input value={filter} onChange={(event) => setFilter(event.target.value)} />
            </label>
            {collections.length === 0 && <p className="muted">No playlists yet.</p>}
            {collections.filter((collection) => collection.name.toLowerCase().includes(filter.trim().toLowerCase())).map((collection) => (
              <label className="row" key={collection.id}>
                <input
                  type="checkbox"
                  checked={selected.includes(collection.id)}
                  onChange={(event) => setSelected((current) =>
                    event.target.checked
                      ? [...current, collection.id]
                      : current.filter((id) => id !== collection.id))}
                />
                <span>{collection.name}</span>
                <span className="muted">Private</span>
              </label>
            ))}
          </div>
        )}
        <form className="row" onSubmit={(event) => { event.preventDefault(); void createPlaylist(); }}>
          <label className="sr-only" htmlFor="inline-playlist-name">New playlist name</label>
          <input id="inline-playlist-name" value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="New playlist" />
          <button type="submit" disabled={!newName.trim()}>Create</button>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row">
          <button type="button" onClick={() => void save()} disabled={loading || saving}>
            {saving ? "Saving…" : "Done"}
          </button>
          <button type="button" onClick={onClose}>Cancel</button>
        </div>
      </section>
    </div>
  );
}
