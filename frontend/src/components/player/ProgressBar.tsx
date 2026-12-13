import type { LoopRange } from "../../store/playerStore";
import { formatTime } from "../../lib/formatTime";

interface Props {
  currentTime: number;
  duration: number;
  loop: LoopRange | null;
  onSeek: (seconds: number) => void;
}

export function ProgressBar({ currentTime, duration, loop, onSeek }: Props) {
  const max = duration > 0 ? duration : 0;
  const percent = max > 0 ? (currentTime / max) * 100 : 0;
  const loopLeft = loop && max > 0 ? (loop.start / max) * 100 : null;
  const loopWidth = loop && max > 0 ? ((loop.end - loop.start) / max) * 100 : null;

  return (
    <div className="progress-bar">
      <div className="progress-track" aria-hidden="true">
        <span className="progress-fill" style={{ width: `${percent}%` }} />
        {loopLeft !== null && loopWidth !== null && (
          <span className="progress-loop" style={{ left: `${loopLeft}%`, width: `${loopWidth}%` }} />
        )}
      </div>
      <input
        type="range"
        className="progress-input"
        min={0}
        max={max}
        step={0.1}
        value={Math.min(currentTime, max)}
        aria-label="Seek"
        aria-valuetext={`${formatTime(currentTime)} of ${formatTime(max)}`}
        onChange={(e) => onSeek(Number(e.target.value))}
        disabled={max === 0}
      />
    </div>
  );
}
