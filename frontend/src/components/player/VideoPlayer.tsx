import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import Hls from "hls.js";
import { videosApi, type PlaybackInfo } from "../../api/videos";
import { usePlayerStore, type LoopRange } from "../../store/playerStore";
import { useWatchProgress } from "../../hooks/useWatchProgress";
import { loopTarget, qualityLevelIndex } from "../../lib/playerLogic";
import { useKeyboardShortcuts } from "../../hooks/useKeyboardShortcuts";
import { ProgressBar } from "./ProgressBar";
import { Controls } from "./Controls";
import { QualityMenu } from "./QualityMenu";
import { SpeedMenu } from "./SpeedMenu";
import { LoopSection } from "./LoopSection";

export interface VideoPlayerHandle {
  getVideo: () => HTMLVideoElement | null;
}

interface Props {
  videoId: string;
  info: PlaybackInfo;
  title: string;
  autoPlay?: boolean;
  onEnded?: () => void;
}

export const VideoPlayer = forwardRef<VideoPlayerHandle, Props>(function VideoPlayer(
  { videoId, info, title, autoPlay = false, onEnded },
  ref,
) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const autoPlayRef = useRef(autoPlay);
  autoPlayRef.current = autoPlay;
  const [pendingLoopStart, setPendingLoopStart] = useState<number | null>(null);
  const [canSwitchQuality, setCanSwitchQuality] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [sourceAttempt, setSourceAttempt] = useState(0);
  useImperativeHandle(ref, () => ({ getVideo: () => videoRef.current }), []);

  const playing = usePlayerStore((s) => s.playing);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const volume = usePlayerStore((s) => s.volume);
  const muted = usePlayerStore((s) => s.muted);
  const rate = usePlayerStore((s) => s.playbackRate);
  const quality = usePlayerStore((s) => s.quality);
  const loop = usePlayerStore((s) => s.loop);
  const setVolume = usePlayerStore((s) => s.setVolume);
  const toggleMute = usePlayerStore((s) => s.toggleMute);
  const setMuted = usePlayerStore((s) => s.setMuted);
  const setRate = usePlayerStore((s) => s.setRate);
  const setQuality = usePlayerStore((s) => s.setQuality);
  const setLoop = usePlayerStore((s) => s.setLoop);
  const setTime = usePlayerStore((s) => s.setTime);
  const setDuration = usePlayerStore((s) => s.setDuration);
  const setPlaying = usePlayerStore((s) => s.setPlaying);

  // Attach the source. Re-runs only when the stream changes.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let active = true;
    const src = videosApi.masterPlaylistUrl(info);
    setPlaybackError(null);
    setCanSwitchQuality(Hls.isSupported());

    if (Hls.isSupported()) {
      const hls = new Hls({ capLevelToPlayerSize: true });
      hlsRef.current = hls;
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal && active) {
          setPlaybackError("This video stream could not be loaded. Check your connection and try again.");
          hls.destroy();
          if (hlsRef.current === hls) hlsRef.current = null;
        }
      });
      hls.loadSource(src);
      hls.attachMedia(video);
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = src; // Safari plays HLS natively. Quality switching isn't available here.
    } else {
      setPlaybackError("This browser cannot play this video format. Try a current version of Safari, Chrome, or Firefox.");
    }

    const resume = info.resume_seconds;
    const onLoaded = () => {
      if (resume > 0 && resume < video.duration - 5) video.currentTime = resume;
      if (autoPlayRef.current) {
        void video.play().catch(() => {
          if (active) setPlaybackError("Playback was blocked by the browser. Press Play to start the video.");
        });
      }
    };
    video.addEventListener("loadedmetadata", onLoaded, { once: true });

    return () => {
      active = false;
      video.removeEventListener("loadedmetadata", onLoaded);
      hlsRef.current?.destroy();
      hlsRef.current = null;
      video.removeAttribute("src");
      video.load();
    };
  }, [info, sourceAttempt]);

  // Apply the remembered volume, mute and speed.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = volume;
    video.muted = muted;
    video.playbackRate = rate;
  }, [volume, muted, rate]);

  // Quality. Renditions are named by height ("720p"), so match each hls level by its height.
  useEffect(() => {
    const hls = hlsRef.current;
    if (!hls) return;
    const index = qualityLevelIndex(hls.levels, quality);
    if (index >= -1) hls.currentLevel = index;
  }, [quality, info, sourceAttempt]);

  // A-B loop: when playback reaches the end point, jump back to the start.
  const onTimeUpdate = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    setTime(v.currentTime);
    const target = loopTarget(v.currentTime, loop);
    if (target !== null) v.currentTime = target;
  }, [loop, setTime]);

  useWatchProgress(videoId, () => {
    const v = videoRef.current;
    return v ? { position: v.currentTime, duration: v.duration || 0 } : null;
  });

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play().catch(() => setPlaybackError("Playback could not start. Check the media connection and try again."));
    } else v.pause();
  };

  const seekTo = (seconds: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.max(0, Math.min(v.duration || 0, seconds));
  };

  const seekBy = (delta: number) => seekTo((videoRef.current?.currentTime ?? 0) + delta);

  const fullscreen = () => void videoRef.current?.requestFullscreen?.();

  function markStart(seconds: number) {
    setPendingLoopStart(seconds);
    setLoop(null);
  }

  function markEnd(seconds: number) {
    const start = pendingLoopStart ?? loop?.start;
    if (start === undefined || start === null || seconds <= start) return;
    const range: LoopRange = { start, end: seconds };
    setLoop(range);
    setPendingLoopStart(null);
  }

  function clearLoop() {
    setLoop(null);
    setPendingLoopStart(null);
  }

  useKeyboardShortcuts({
    " ": togglePlay,
    k: togglePlay,
    ArrowLeft: () => seekBy(-5),
    ArrowRight: () => seekBy(5),
    j: () => seekBy(-10),
    l: () => seekBy(10),
    m: toggleMute,
    f: fullscreen,
  });

  return (
    <div className="player">
      <video
        ref={videoRef}
        className="player-video"
        playsInline
        preload="metadata"
        aria-label={title}
        onPlay={() => {
          setPlaying(true);
          setPlaybackError(null);
        }}
        onPause={() => setPlaying(false)}
        onError={() => setPlaybackError("The video could not be played. Check the stream and try again.")}
        onTimeUpdate={onTimeUpdate}
        onEnded={onEnded}
        onDurationChange={(e) => setDuration(e.currentTarget.duration || 0)}
        onVolumeChange={(e) => {
          const video = e.currentTarget;
          if (Math.abs(video.volume - volume) > 0.001) setVolume(video.volume);
          if (video.muted !== muted) setMuted(video.muted);
        }}
      />

      {playbackError && (
        <div className="player-error" role="alert">
          <p>{playbackError}</p>
          <button type="button" onClick={() => setSourceAttempt((attempt) => attempt + 1)}>Try again</button>
        </div>
      )}

      <ProgressBar currentTime={currentTime} duration={duration} loop={loop} onSeek={seekTo} />

      <Controls
        playing={playing}
        currentTime={currentTime}
        duration={duration}
        volume={volume}
        muted={muted}
        onTogglePlay={togglePlay}
        onSeekBy={seekBy}
        onVolume={setVolume}
        onToggleMute={toggleMute}
        onFullscreen={fullscreen}
      >
        {canSwitchQuality && <QualityMenu options={info.renditions} value={quality} onChange={setQuality} />}
        <SpeedMenu value={rate} onChange={setRate} />
      </Controls>

      <LoopSection
        loop={loop}
        currentTime={currentTime}
        pendingStart={pendingLoopStart}
        onMarkStart={markStart}
        onMarkEnd={markEnd}
        onClear={clearLoop}
      />
    </div>
  );
});
