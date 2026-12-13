import { useEffect, useRef, useState, type ReactNode } from "react";

interface Props {
  /** Fetches the preview URL on first use. Resolves to an object URL or a signed URL. */
  loadSrc: () => Promise<string>;
  children: ReactNode;
}

const DELAY_MS = 400;

export function HoverPreview({ loadSrc, children }: Props) {
  const [src, setSrc] = useState<string | null>(null);
  const [active, setActive] = useState(false);
  const timer = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const loaded = useRef(false);

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  useEffect(() => {
    if (active && src) void videoRef.current?.play().catch(() => {});
  }, [active, src]);

  function onEnter() {
    timer.current = window.setTimeout(async () => {
      setActive(true);
      if (loaded.current) return;
      loaded.current = true;
      try {
        setSrc(await loadSrc());
      } catch {
        // No preview is fine. The thumbnail stays.
        loaded.current = false;
      }
    }, DELAY_MS);
  }

  function onLeave() {
    if (timer.current) window.clearTimeout(timer.current);
    setActive(false);
    videoRef.current?.pause();
  }

  return (
    <div className="hover-preview" onPointerEnter={onEnter} onPointerLeave={onLeave}>
      {children}
      {src && (
        <video
          ref={videoRef}
          className={active ? "preview-video visible" : "preview-video"}
          src={src}
          muted
          loop
          playsInline
          preload="none"
          aria-hidden="true"
        />
      )}
    </div>
  );
}
