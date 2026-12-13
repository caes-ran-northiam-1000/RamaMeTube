import { useState, type FormEvent } from "react";
import type { ArtefactInput } from "../../api/canvas";
import { Button } from "../common/Button";

const MOODS = ["calm", "curious", "moved", "bored", "inspired", "unsure"] as const;

interface Props {
  onSave: (input: ArtefactInput) => Promise<void>;
  onCancel?: () => void;
}

export function MemoEditor({ onSave, onCancel }: Props) {
  const [body, setBody] = useState("");
  const [mood, setMood] = useState<string>("");
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setSaving(true);
    try {
      await onSave({ kind: "memo", body: body.trim(), mood: mood || undefined });
      setBody("");
      setMood("");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="stack editor">
      <label>
        <span className="sr-only">Memo</span>
        <textarea rows={3} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="A quick thought about this video" />
      </label>
      <fieldset className="chips-fieldset">
        <legend className="muted">Mood (optional)</legend>
        <div className="chips" role="radiogroup">
          {MOODS.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mood === m}
              className={mood === m ? "chip active" : "chip"}
              onClick={() => setMood(mood === m ? "" : m)}
            >
              {m}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="row">
        <Button type="submit" variant="primary" loading={saving} disabled={!body.trim()}>Save memo</Button>
        {onCancel && <Button variant="ghost" onClick={onCancel}>Cancel</Button>}
      </div>
    </form>
  );
}
