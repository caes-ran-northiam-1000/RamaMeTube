import { NoteEditor } from "./NoteEditor";
import type { ArtefactInput } from "../../api/canvas";
import { usePlayerStore } from "../../store/playerStore";

interface Props {
  onSave: (input: ArtefactInput) => Promise<void>;
}

export function JournalEditor({ onSave }: Props) {
  const currentTime = usePlayerStore((s) => s.currentTime);
  return (
    <NoteEditor
      kind="journal"
      timestamp={Math.floor(currentTime)}
      onSave={onSave}
    />
  );
}
