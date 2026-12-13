import { Button } from "../common/Button";

interface Props {
  onReshuffle: () => void;
  loading: boolean;
  offline: boolean;
  itemCount: number;
}

export function ShuffleBar({ onReshuffle, loading, offline, itemCount }: Props) {
  return (
    <div className="shuffle-bar">
      <span className="muted" aria-live="polite">
        {itemCount} {itemCount === 1 ? "video" : "videos"} in this shuffle
      </span>
      <Button variant="secondary" onClick={onReshuffle} loading={loading} disabled={offline}>
        Reshuffle
      </Button>
    </div>
  );
}
