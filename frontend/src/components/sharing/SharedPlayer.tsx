import { useEffect, useRef } from "react";
import Hls from "hls.js";

interface Props {
  title: string;
  src: string;
  unlockToken: string | null;
  allowDownload: boolean;
  thumbUrl: string;
}

export function SharedPlayer({ title, src, unlockToken, allowDownload, thumbUrl }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let hls: Hls | null = null;

    if (Hls.isSupported()) {
      hls = new Hls({
        xhrSetup: (xhr) => {
          if (unlockToken) xhr.setRequestHeader("X-Share-Unlock", unlockToken);
        },
      });
      hls.loadSource(src);
      hls.attachMedia(video);
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) hls?.destroy();
      });
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = src;
    }

    return () => {
      hls?.destroy();
      video.removeAttribute("src");
      video.load();
    };
  }, [src, unlockToken]);

  return (
    <div className="player">
      <video
        ref={videoRef}
        className="player-video"
        controls
        playsInline
        preload="metadata"
        poster={thumbUrl}
        aria-label={title}
        controlsList={allowDownload ? undefined : "nodownload"}
        onContextMenu={allowDownload ? undefined : (e) => e.preventDefault()}
      />
    </div>
  );
}
