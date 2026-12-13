import type { UploadItem as Item } from "../../store/uploadStore";
import { UploadItem } from "./UploadItem";
import { Button } from "../common/Button";

interface Props {
  items: Item[];
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onCancel: (id: string) => void;
  onClearFinished: () => void;
}

const FINISHED = ["ready", "duplicate", "failed", "cancelled"];

export function UploadList({ items, onPause, onResume, onCancel, onClearFinished }: Props) {
  if (items.length === 0) return null;
  const hasFinished = items.some((i) => FINISHED.includes(i.status));

  return (
    <section className="stack" aria-label="Uploads">
      <div className="row-between">
        <span className="muted">{items.length} this session</span>
        {hasFinished && <Button variant="ghost" onClick={onClearFinished}>Clear finished</Button>}
      </div>
      <ul className="list">
        {items.map((item) => (
          <UploadItem key={item.localId} item={item} onPause={onPause} onResume={onResume} onCancel={onCancel} />
        ))}
      </ul>
    </section>
  );
}
