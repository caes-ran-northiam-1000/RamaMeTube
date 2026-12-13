import { useRef, useState, type FormEvent } from "react";
import { canvasApi } from "../../api/canvas";
import { captureVideoFrame } from "../../lib/captureFrame";
import { usePlayerStore } from "../../store/playerStore";
import { Button } from "../common/Button";

type FrameStyle = "polaroid" | "film" | "plain" | "postcard";
const STYLES: FrameStyle[] = ["plain", "polaroid", "film", "postcard"];

interface Props {
  videoId: string;
  videoElement: () => HTMLVideoElement | null;
  onCreated: () => void;
  onError: (message: string) => void;
}

export function PhotoCardCreator({ videoId, videoElement, onCreated, onError }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [caption, setCaption] = useState("");
  const [style, setStyle] = useState<FrameStyle>("plain");
  const [busy, setBusy] = useState(false);
  const currentTime = usePlayerStore((s) => s.currentTime);

  async function fromFrame() {
    setBusy(true);
    try {
      const v = videoElement();
      const timestamp = Math.floor(currentTime);
      // Tries the browser capture first. Segments from another origin block it, so use the server frame.
      const blob = v ? await captureVideoFrame(v) : null;
      if (blob) {
        const file = new File([blob], "frame.jpg", { type: "image/jpeg" });
        await canvasApi.createPhotoCard(videoId, { caption: caption.trim() || undefined, frameStyle: style, timestampSeconds: timestamp, image: file });
      } else {
        await canvasApi.createPhotoCard(videoId, { caption: caption.trim() || undefined, frameStyle: style, timestampSeconds: timestamp });
      }
      setCaption("");
      onCreated();
    } catch {
      onError("Could not make a card from this frame.");
    } finally {
      setBusy(false);
    }
  }

  async function fromFile(e: FormEvent<HTMLInputElement>) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = "";
    if (!file) return;
    setBusy(true);
    try {
      await canvasApi.createPhotoCard(videoId, { caption: caption.trim() || undefined, frameStyle: style, image: file });
      setCaption("");
      onCreated();
    } catch {
      onError("Could not add that image.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="stack editor" aria-label="Make a photo card">
      <label>
        Caption
        <input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={200} />
      </label>
      <fieldset className="chips-fieldset">
        <legend className="muted">Frame</legend>
        <div className="chips" role="radiogroup">
          {STYLES.map((s) => (
            <button key={s} type="button" role="radio" aria-checked={style === s} className={style === s ? "chip active" : "chip"} onClick={() => setStyle(s)}>
              {s}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="row">
        <Button variant="primary" loading={busy} onClick={fromFrame}>Card from this frame</Button>
        <Button variant="secondary" disabled={busy} onClick={() => fileRef.current?.click()}>Upload image</Button>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={fromFile} />
      </div>
      <p className="muted">Uses the frame at {Math.floor(currentTime)}s.</p>
    </section>
  );
}
