import type { LoopRange } from "../../store/playerStore";
import { formatTime } from "../../lib/formatTime";
import { Button } from "../common/Button";

interface Props {
  loop: LoopRange | null;
  currentTime: number;
  pendingStart: number | null;
  onMarkStart: (seconds: number) => void;
  onMarkEnd: (seconds: number) => void;
  onClear: () => void;
}

export function LoopSection({ loop, currentTime, pendingStart, onMarkStart, onMarkEnd, onClear }: Props) {
  return (
    <section className="loop-section" aria-label="Loop">
      <div className="row">
        <Button variant="secondary" onClick={() => onMarkStart(currentTime)}>
          Set start {formatTime(currentTime)}
        </Button>
        <Button
          variant="secondary"
          onClick={() => onMarkEnd(currentTime)}
          disabled={pendingStart === null && !loop}
        >
          Set end
        </Button>
        {(loop || pendingStart !== null) && <Button variant="ghost" onClick={onClear}>Clear loop</Button>}
      </div>

      {loop ? (
        <p className="muted" role="status">
          Looping {formatTime(loop.start)} to {formatTime(loop.end)}
        </p>
      ) : pendingStart !== null ? (
        <p className="muted" role="status">Start set at {formatTime(pendingStart)}. Choose an end point.</p>
      ) : null}
    </section>
  );
}
