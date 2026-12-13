import { Link } from "react-router-dom";
import { formatTime } from "../../lib/formatTime";

interface Props {
  videoId: string;
  seconds: number;
  onJump?: (seconds: number) => void;
}

/** Jumps the player to a moment. Inside the player it seeks; elsewhere it navigates. */
export function TimestampChip({ videoId, seconds, onJump }: Props) {
  if (onJump) {
    return (
      <button type="button" className="chip timestamp" onClick={() => onJump(seconds)}>
        {formatTime(seconds)}
      </button>
    );
  }
  return (
    <Link className="chip timestamp" to={`/videos/${videoId}?t=${Math.floor(seconds)}`}>
      {formatTime(seconds)}
    </Link>
  );
}
