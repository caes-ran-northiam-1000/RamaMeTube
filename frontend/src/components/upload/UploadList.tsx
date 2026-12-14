import type { UploadItem as Item } from "../../store/uploadStore";
import { UploadItem } from "./UploadItem";
import { Button } from "../common/Button";

interface Props {
  items: Item[];
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onChooseFile: (id: string) => void;
  onCancel: (id: string) => void;
  onClearFinished: () => void;
  onPauseAll: () => void;
  onResumeAll: () => void;
  onMove: (from: number, to: number) => void;
}

const FINISHED = ["ready", "duplicate", "failed", "cancelled"];

export function UploadList({ items, onPause, onResume, onChooseFile, onCancel, onClearFinished, onPauseAll, onResumeAll, onMove }: Props) {
  if (items.length === 0) return null;
  const hasFinished = items.some((item) => FINISHED.includes(item.status));

  return (
    <section className="stack" aria-label="Uploads">
      <div className="row-between upload-queue-toolbar">
        <span className="muted">{items.length} saved upload{items.length === 1 ? "" : "s"} · two files at a time</span>
        <div className="row">
          {items.some((item) => item.status === "queued" || item.status === "uploading") && <Button variant="secondary" onClick={onPauseAll}>Pause all</Button>}
          {items.some((item) => item.status === "paused" && !item.fileMissing) && <Button variant="secondary" onClick={onResumeAll}>Resume available</Button>}
          {hasFinished && <Button variant="ghost" onClick={onClearFinished}>Clear finished</Button>}
        </div>
      </div>
      <ul className="list">
        {items.map((item) => (
          <UploadItem
            key={item.localId}
            item={item}
            onPause={onPause}
            onResume={onResume}
            onChooseFile={onChooseFile}
            onCancel={onCancel}
            onMoveUp={() => onMove(items.findIndex((candidate) => candidate.localId === item.localId), Math.max(0, items.findIndex((candidate) => candidate.localId === item.localId) - 1))}
            onMoveDown={() => onMove(items.findIndex((candidate) => candidate.localId === item.localId), Math.min(items.length - 1, items.findIndex((candidate) => candidate.localId === item.localId) + 1))}
            canMoveUp={items.findIndex((candidate) => candidate.localId === item.localId) > 0 && ["queued", "paused"].includes(items[items.findIndex((candidate) => candidate.localId === item.localId) - 1].status)}
            canMoveDown={items.findIndex((candidate) => candidate.localId === item.localId) < items.length - 1 && ["queued", "paused"].includes(items[items.findIndex((candidate) => candidate.localId === item.localId) + 1].status)}
          />
        ))}
      </ul>
    </section>
  );
}
