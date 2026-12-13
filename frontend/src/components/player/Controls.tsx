import type { ReactNode } from "react";
import { formatTime } from "../../lib/formatTime";

interface Props {
  playing: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  onTogglePlay: () => void;
  onSeekBy: (delta: number) => void;
  onVolume: (value: number) => void;
  onToggleMute: () => void;
  onFullscreen: () => void;
  children?: ReactNode;
}

export function Controls({
  playing,
  currentTime,
  duration,
  volume,
  muted,
  onTogglePlay,
  onSeekBy,
  onVolume,
  onToggleMute,
  onFullscreen,
  children,
}: Props) {
  return (
    <div className="controls" role="toolbar" aria-label="Player controls">
      <button type="button" onClick={onTogglePlay} aria-label={playing ? "Pause" : "Play"}>
        {playing ? "Pause" : "Play"}
      </button>
      <button type="button" onClick={() => onSeekBy(-10)} aria-label="Back 10 seconds">−10s</button>
      <button type="button" onClick={() => onSeekBy(10)} aria-label="Forward 10 seconds">+10s</button>

      <span className="time" aria-live="off">
        {formatTime(currentTime)} / {formatTime(duration)}
      </span>

      <div className="controls-volume">
        <button type="button" onClick={onToggleMute} aria-pressed={muted} aria-label={muted ? "Unmute" : "Mute"}>
          {muted ? "Muted" : "Sound"}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={muted ? 0 : volume}
          aria-label="Volume"
          onChange={(e) => onVolume(Number(e.target.value))}
        />
      </div>

      <div className="controls-end">
        {children}
        <button type="button" onClick={onFullscreen} aria-label="Full screen">Full screen</button>
      </div>
    </div>
  );
}
