import { useEffect, useRef, useState } from "react";
import { videosApi } from "../../api/videos";

interface Props {
  videoId: string;
  onFinished: (status: "ready" | "failed") => void;
  intervalMs?: number;
}

export function ProcessingStatus({ videoId, onFinished, intervalMs = 3000 }: Props) {
  const [status, setStatus] = useState<string>("processing");
  // Read through a ref so the parent's callback never needs to restart polling.
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;

    const poll = async () => {
      try {
        const video = await videosApi.get(videoId);
        if (cancelled) return;
        setStatus(video.status);
        if (video.status === "ready" || video.status === "failed") {
          onFinishedRef.current(video.status);
          return;
        }
      } catch {
        // A failed poll is fine. The next tick tries again.
      }
      if (!cancelled) timer = window.setTimeout(poll, intervalMs);
    };

    void poll();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [videoId, intervalMs]);

  return <span role="status">{status === "processing" || status === "queued" ? "Processing…" : status}</span>;
}
