import { useState, type FormEvent } from "react";
import type { ArtefactInput } from "../../api/canvas";
import { Button } from "../common/Button";

interface Props {
  kind: "note" | "journal";
  initialBody?: string;
  initialTitle?: string;
  timestamp: number | null;
  onSave: (input: ArtefactInput) => Promise<void>;
  onCancel?: () => void;
}

export function NoteEditor({ kind, initialBody = "", initialTitle = "", timestamp, onSave, onCancel }: Props) {
  const [title, setTitle] = useState(initialTitle);
  const [body, setBody] = useState(initialBody);
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setSaving(true);
    try {
      await onSave({
        kind,
        title: title.trim() || undefined,
        body: body.trim(),
        timestamp_seconds: timestamp,
      });
      setBody("");
      setTitle("");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="stack editor">
      <label>
        <span className="sr-only">Title</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" maxLength={200} />
      </label>
      <label>
        <span className="sr-only">{kind === "journal" ? "Journal entry" : "Note"}</span>
        <textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} placeholder={kind === "journal" ? "What did you notice?" : "Write a note"} />
      </label>
      <div className="row">
        <Button type="submit" variant="primary" loading={saving} disabled={!body.trim()}>Save</Button>
        {onCancel && <Button variant="ghost" onClick={onCancel}>Cancel</Button>}
      </div>
    </form>
  );
}
