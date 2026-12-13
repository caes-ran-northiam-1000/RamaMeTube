import { useCallback, useEffect, useMemo, useState } from "react";
import { canvasApi, type ArtefactInput } from "../../api/canvas";
import { ApiError } from "../../api/client";
import type { Artefact } from "../../types";
import { useToastStore } from "../../store/toastStore";
import { CanvasTabs, type CanvasKind } from "./CanvasTabs";
import { ArtefactCard } from "./ArtefactCard";
import { NoteEditor } from "./NoteEditor";
import { MemoEditor } from "./MemoEditor";
import { JournalEditor } from "./JournalEditor";
import { ChecklistEditor } from "./ChecklistEditor";
import { PhotoCardCreator } from "./PhotoCardCreator";
import { ExportMenu } from "./ExportMenu";
import { Button } from "../common/Button";
import { Spinner } from "../common/Spinner";
import { SectionError } from "../common/SectionError";
import { ConfirmDialog } from "../common/ConfirmDialog";

type Composer = "note" | "memo" | "journal" | "checklist" | "photo" | null;

interface Props {
  videoId: string;
  videoTitle: string;
  videoElement: () => HTMLVideoElement | null;
  onJump?: (seconds: number) => void;
}

export function CanvasPanel({ videoId, videoTitle, videoElement, onJump }: Props) {
  const [items, setItems] = useState<Artefact[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<CanvasKind | "all">("all");
  const [composer, setComposer] = useState<Composer>(null);
  const [editing, setEditing] = useState<Artefact | null>(null);
  const [deleting, setDeleting] = useState<Artefact | null>(null);
  const toast = useToastStore((s) => s.push);

  const refresh = useCallback(async () => {
    try {
      setItems((await canvasApi.list(videoId)).items);
      setError(null);
    } catch {
      setError("Could not load notes.");
    }
  }, [videoId]);

  useEffect(() => {
    setItems(null);
    void refresh();
  }, [refresh]);

  const counts = useMemo(() => {
    const c: Partial<Record<CanvasKind, number>> = {};
    for (const a of items ?? []) {
      const k: CanvasKind = a.type === "photo_card" ? "photo" : a.type as CanvasKind;
      c[k] = (c[k] ?? 0) + 1;
    }
    return c;
  }, [items]);

  const visible = (items ?? []).filter((a) => filter === "all" || (a.type === "photo_card" ? "photo" : a.type) === filter);

  async function create(input: ArtefactInput) {
    try {
      await canvasApi.create(videoId, input);
      setComposer(null);
      toast("Saved", "success");
      await refresh();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Could not save.", "error");
    }
  }

  async function saveEdit(input: ArtefactInput) {
    if (!editing) return;
    try {
      await canvasApi.update(editing.id, input);
      setEditing(null);
      toast("Changes saved", "success");
      await refresh();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Could not save changes.", "error");
    }
  }

  async function toggleItem(artefact: Artefact, index: number) {
    if (!artefact.data.items) return;
    const next = artefact.data.items.map((item, i) => (i === index ? { ...item, done: !item.done } : item));
    // Optimistic update, rolled back if the server refuses.
    setItems((prev) => prev?.map((a) => (a.id === artefact.id ? { ...a, data: { ...a.data, items: next } } : a)) ?? prev);
    try {
      await canvasApi.update(artefact.id, { items: next });
    } catch {
      toast("Could not update that item.", "error");
      await refresh();
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    const target = deleting;
    setDeleting(null);
    try {
      await canvasApi.remove(target.id);
      await refresh();
    } catch {
      toast("Could not delete that entry.", "error");
    }
  }

  return (
    <section className="card stack canvas-panel" aria-labelledby="canvas-h">
      <header className="row-between">
        <h2 id="canvas-h">Notes</h2>
        <ExportMenu videoId={videoId} title={videoTitle} onError={(m) => toast(m, "error")} />
      </header>

      <div className="row composer-tabs" role="toolbar" aria-label="Add">
        {(["note", "memo", "journal", "checklist", "photo"] as const).map((k) => (
          <Button key={k} variant={composer === k ? "primary" : "secondary"} onClick={() => setComposer(composer === k ? null : k)}>
            {k === "photo" ? "Card" : k[0].toUpperCase() + k.slice(1)}
          </Button>
        ))}
      </div>

      {composer === "note" && <NoteEditor kind="note" timestamp={null} onSave={create} onCancel={() => setComposer(null)} />}
      {composer === "memo" && <MemoEditor onSave={create} onCancel={() => setComposer(null)} />}
      {composer === "journal" && <JournalEditor onSave={create} />}
      {composer === "checklist" && <ChecklistEditor onSave={create} onCancel={() => setComposer(null)} />}
      {composer === "photo" && (
        <PhotoCardCreator
          videoId={videoId}
          videoElement={videoElement}
          onCreated={() => {
            setComposer(null);
            void refresh();
          }}
          onError={(m) => toast(m, "error")}
        />
      )}

      {items && items.length > 0 && <CanvasTabs value={filter} counts={counts} onChange={setFilter} />}

      {error && <SectionError message={error} onRetry={refresh} />}
      {items === null && !error && <Spinner label="Loading notes" />}
      {items && visible.length === 0 && !error && (
        <p className="muted">{items.length === 0 ? "Nothing here yet. Add a note while you watch." : "Nothing in this filter."}</p>
      )}

      <ul className="list canvas-list">
        {visible.map((a) => (
          <li key={a.id}>
            {editing?.id === a.id ? (
              a.type === "checklist" ? (
                <ChecklistEditor
                  initialTitle={a.title ?? ""}
                  initialItems={a.data.items ?? []}
                  onSave={saveEdit}
                  onCancel={() => setEditing(null)}
                />
              ) : a.type === "memo" ? (
                <MemoEditor onSave={saveEdit} onCancel={() => setEditing(null)} />
              ) : a.type === "note" || a.type === "journal" ? (
                <NoteEditor
                  kind={a.type}
                  initialTitle={a.title ?? ""}
                  initialBody={a.body ?? ""}
                  timestamp={a.timestamp_seconds ?? null}
                  onSave={saveEdit}
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <p className="muted">Photo cards can't be edited. Delete and make a new one.</p>
              )
            ) : (
              <ArtefactCard
                artefact={a}
                videoId={videoId}
                onEdit={() => setEditing(a)}
                onDelete={() => setDeleting(a)}
                onJump={onJump}
                onToggleItem={a.type === "checklist" ? (i) => toggleItem(a, i) : undefined}
              />
            )}
          </li>
        ))}
      </ul>

      {deleting && (
        <ConfirmDialog
          title="Delete this entry?"
          body="This can't be undone."
          confirmLabel="Delete"
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(null)}
        />
      )}
    </section>
  );
}
