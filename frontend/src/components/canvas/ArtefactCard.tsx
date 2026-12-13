import { useEffect, useState } from "react";
import { canvasApi } from "../../api/canvas";
import type { Artefact } from "../../types";
import { formatDateTime } from "../../lib/formatDate";
import { TimestampChip } from "./TimestampChip";
import { Button } from "../common/Button";

interface Props {
  artefact: Artefact;
  videoId: string;
  onEdit: () => void;
  onDelete: () => void;
  onJump?: (seconds: number) => void;
  onToggleItem?: (index: number) => void;
}

function usePhoto(id: string, enabled: boolean): string | null {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let url: string | null = null;
    let cancelled = false;
    canvasApi
      .imageObjectUrl(id)
      .then((u) => {
        if (cancelled) URL.revokeObjectURL(u);
        else {
          url = u;
          setSrc(u);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, enabled]);
  return src;
}

export function ArtefactCard({ artefact, videoId, onEdit, onDelete, onJump, onToggleItem }: Props) {
  const isPhoto = artefact.type === "photo_card";
  const photo = usePhoto(artefact.id, isPhoto);
  const items = artefact.data.items;

  return (
    <article className={`artefact artefact-${artefact.type}`} style={artefact.color ? { borderLeftColor: artefact.color } : undefined}>
      <header className="artefact-head">
        <span className="badge">{isPhoto ? "photo" : artefact.type}</span>
        {artefact.timestamp_seconds != null && (
          <TimestampChip videoId={videoId} seconds={artefact.timestamp_seconds} onJump={onJump} />
        )}
        <time className="muted" dateTime={artefact.created_at}>{formatDateTime(artefact.created_at)}</time>
      </header>

      {artefact.title && <h3 className="artefact-title">{artefact.title}</h3>}
      {artefact.data.mood && <p className="muted">Mood: {artefact.data.mood}</p>}

      {isPhoto && photo && <img className="artefact-photo" src={photo} alt={artefact.title || "Photo card"} />}

      {artefact.type === "checklist" && items ? (
        <ul className="checklist">
          {items.map((item, i) => (
            <li key={i}>
              <label className="row">
                <input type="checkbox" checked={item.done} onChange={() => onToggleItem?.(i)} disabled={!onToggleItem} />
                <span className={item.done ? "done" : undefined}>{item.text}</span>
              </label>
            </li>
          ))}
        </ul>
      ) : (
        artefact.body && <p className="artefact-body">{artefact.body}</p>
      )}

      <footer className="artefact-actions">
        <Button variant="ghost" onClick={onEdit}>Edit</Button>
        <Button variant="ghost" className="danger" onClick={onDelete}>Delete</Button>
      </footer>
    </article>
  );
}
