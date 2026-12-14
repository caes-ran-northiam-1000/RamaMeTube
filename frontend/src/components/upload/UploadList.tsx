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
}

const FINISHED = ["ready", "duplicate", "failed", "cancelled"];

export function UploadList({ items, onPause, onResume, onChooseFile, onCancel, onClearFinished }: Props) {
  if (items.length === 0) return null;
  const hasFinished = items.some((item) => FINISHED.includes(item.status));

  return (
    <section className="stack" aria-label="Uploads">
      <div className="row-between">
        <span className="muted">{items.length} saved upload{items.length === 1 ? "" : "s"}</span>
        {hasFinished && <Button variant="ghost" onClick={onClearFinished}>Clear finished</Button>}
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
          />
        ))}
      </ul>
    </section>
  );
}
