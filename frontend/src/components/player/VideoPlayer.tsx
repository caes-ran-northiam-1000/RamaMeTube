import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import Hls from "hls.js";
import { videosApi, type PlaybackInfo } from "../../api/videos";
import { usePlayerStore, type LoopRange } from "../../store/playerStore";
import { useWatchProgress } from "../../hooks/useWatchProgress";
import { useMediaSession } from "../../hooks/useMediaSession";
import { loopTarget, playbackRecoveryAction, qualityLevelIndex } from "../../lib/playerLogic";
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
  const recoveryTimerRef = useRef<number | null>(null);
  const usesHlsRef = useRef(false);
  autoPlayRef.current = autoPlay;
  const [pendingLoopStart, setPendingLoopStart] = useState<number | null>(null);
  const [canSwitchQuality, setCanSwitchQuality] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [playbackNotice, setPlaybackNotice] = useState<string | null>(null);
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

  // Attach the source and recover from a bounded number of fatal HLS faults.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let active = true;
    let networkRecoveries = 0;
    let mediaRecoveries = 0;
    const src = videosApi.masterPlaylistUrl(info);
    setPlaybackError(null);
    setPlaybackNotice(null);
    setCanSwitchQuality(Hls.isSupported());
    usesHlsRef.current = Hls.isSupported();

    if (Hls.isSupported()) {
      const hls = new Hls({ capLevelToPlayerSize: true });
      hlsRef.current = hls;
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal || !active) return;

        const recoveryAction = playbackRecoveryAction(data.type, networkRecoveries, mediaRecoveries);
        if (recoveryAction === "retry-network") {
          networkRecoveries += 1;
          setPlaybackNotice("Connection interrupted. Reconnecting stream (" + networkRecoveries + "/2)…");
          if (recoveryTimerRef.current !== null) window.clearTimeout(recoveryTimerRef.current);
          recoveryTimerRef.current = window.setTimeout(() => {
            recoveryTimerRef.current = null;
            if (active && hlsRef.current === hls) hls.startLoad();
          }, 800 * networkRecoveries);
          return;
        }

        if (recoveryAction === "recover-media") {
          mediaRecoveries += 1;
          setPlaybackNotice("Recovering the video decoder (" + mediaRecoveries + "/2)…");
          hls.recoverMediaError();
          return;
        }

        setPlaybackError("This video stream could not be loaded. Check your connection and try again.");
        hls.destroy();
        if (hlsRef.current === hls) hlsRef.current = null;
      });
      hls.loadSource(src);
      hls.attachMedia(video);
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = src;
      video.load();
    } else {
      setPlaybackError("This browser cannot play this video format. Try a current version of Safari, Chrome, or Firefox.");
    }

    const resume = info.resume_seconds;
    const onLoaded = () => {
      if (resume > 0 && resume < video.duration - 5) video.currentTime = resume;
      if (autoPlayRef.current) {
        void video.play().catch(() => {
          if (active) setPlaybackNotice("Autoplay was blocked. Press Play when you are ready.");
        });
      }
    };
    video.addEventListener("loadedmetadata", onLoaded, { once: true });

    return () => {
      active = false;
      video.removeEventListener("loadedmetadata", onLoaded);
      if (recoveryTimerRef.current !== null) {
        window.clearTimeout(recoveryTimerRef.current);
        recoveryTimerRef.current = null;
      }
      hlsRef.current?.destroy();
      hlsRef.current = null;
      video.removeAttribute("src");
      video.load();
    };
  }, [info, sourceAttempt]);

  // Retry automatically when connectivity returns instead of leaving a dead stream on screen.
  useEffect(() => {
    const onOffline = () => setPlaybackNotice("You are offline. Playback will reconnect when your connection returns.");
    const onOnline = () => {
      setPlaybackNotice("Connection restored. Reconnecting…");
      if (hlsRef.current) hlsRef.current.startLoad();
      else setSourceAttempt((attempt) => attempt + 1);
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, []);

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

  const requestPlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    void video.play().catch(() => setPlaybackNotice("Playback could not start. Press Play to retry."));
  }, []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) requestPlay();
    else video.pause();
  }, [requestPlay]);

  const pausePlayback = useCallback(() => videoRef.current?.pause(), []);

  const seekTo = useCallback((seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = Math.max(0, Math.min(video.duration || 0, seconds));
  }, []);

  const seekBy = useCallback((delta: number) => {
    seekTo((videoRef.current?.currentTime ?? 0) + delta);
  }, [seekTo]);

  const fullscreen = useCallback(() => {
    void videoRef.current?.requestFullscreen?.();
  }, []);

  // Expose playback to system media keys, headset buttons and lock-screen controls.
  useMediaSession({
    videoId,
    title,
    playing,
    currentTime,
    duration,
    playbackRate: rate,
    onPlay: requestPlay,
    onPause: pausePlayback,
    onSeek: seekTo,
  });

  // A-B loop: when playback reaches the end point, jump back to the start.
  const onTimeUpdate = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setTime(video.currentTime);
    const target = loopTarget(video.currentTime, loop);
    if (target !== null) video.currentTime = target;
  }, [loop, setTime]);

  useWatchProgress(videoId, () => {
    const video = videoRef.current;
    return video ? { position: video.currentTime, duration: video.duration || 0 } : null;
  });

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
          setPlaybackNotice(null);
        }}
        onPause={() => setPlaying(false)}
        onError={() => {
          if (!usesHlsRef.current) {
            setPlaybackError("The video could not be played. Check the stream and try again.");
          }
        }}
        onTimeUpdate={onTimeUpdate}
        onEnded={() => {
          setPlaying(false);
          onEnded?.();
        }}
        onDurationChange={(event) => setDuration(event.currentTarget.duration || 0)}
        onVolumeChange={(event) => {
          const video = event.currentTarget;
          if (Math.abs(video.volume - volume) > 0.001) setVolume(video.volume);
          if (video.muted !== muted) setMuted(video.muted);
        }}
      />

      {playbackError && (
        <div className="player-error" role="alert">
          <p>{playbackError}</p>
          <button
            type="button"
            onClick={() => {
              setPlaybackNotice(null);
              setSourceAttempt((attempt) => attempt + 1);
            }}
          >
            Reload stream
          </button>
        </div>
      )}
      {playbackNotice && !playbackError && (
        <p className="player-notice" role="status">{playbackNotice}</p>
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
