import { useState, type FormEvent } from "react";
import type { ArtefactInput } from "../../api/canvas";
import { Button } from "../common/Button";

interface Props {
  initialTitle?: string;
  initialItems?: { text: string; done: boolean }[];
  onSave: (input: ArtefactInput) => Promise<void>;
  onCancel?: () => void;
}

export function ChecklistEditor({ initialTitle = "", initialItems = [], onSave, onCancel }: Props) {
  const [title, setTitle] = useState(initialTitle);
  const [items, setItems] = useState(initialItems.length ? initialItems : [{ text: "", done: false }]);
  const [saving, setSaving] = useState(false);

  const update = (i: number, patch: Partial<{ text: string; done: boolean }>) =>
    setItems((prev) => prev.map((item, idx) => (idx === i ? { ...item, ...patch } : item)));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const cleaned = items.map((i) => ({ ...i, text: i.text.trim() })).filter((i) => i.text);
    if (cleaned.length === 0) return;
    setSaving(true);
    try {
      await onSave({ kind: "checklist", title: title.trim() || undefined, items: cleaned });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="stack editor">
      <label>
        <span className="sr-only">Checklist title</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Checklist title" maxLength={200} />
      </label>

      <ol className="checklist-editor">
        {items.map((item, i) => (
          <li key={i} className="row">
            <input type="checkbox" checked={item.done} onChange={(e) => update(i, { done: e.target.checked })} aria-label={`Item ${i + 1} done`} />
            <input value={item.text} onChange={(e) => update(i, { text: e.target.value })} placeholder="Item" aria-label={`Item ${i + 1}`} />
            <Button variant="ghost" aria-label={`Remove item ${i + 1}`} onClick={() => setItems(items.filter((_, idx) => idx !== i))}>×</Button>
          </li>
        ))}
      </ol>

      <Button variant="ghost" onClick={() => setItems([...items, { text: "", done: false }])}>Add item</Button>

      <div className="row">
        <Button type="submit" variant="primary" loading={saving}>Save checklist</Button>
        {onCancel && <Button variant="ghost" onClick={onCancel}>Cancel</Button>}
      </div>
    </form>
  );
}
