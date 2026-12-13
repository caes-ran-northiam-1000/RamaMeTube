import { useRef, useState, type ChangeEvent, type DragEvent, type ReactNode } from "react";
import { Button } from "../common/Button";

export const VIDEO_ACCEPT = ".mp4,.mov,.mkv,.webm,.m4v";
const VIDEO_EXT = /\.(mp4|mov|mkv|webm|m4v)$/i;

interface Props {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  children?: ReactNode;
}

export function DropZone({ onFiles, disabled = false, children }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function accept(list: FileList | null | undefined) {
    const files = Array.from(list ?? []).filter((f) => f.type.startsWith("video/") || VIDEO_EXT.test(f.name));
    if (files.length) onFiles(files);
  }

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    accept(e.target.files);
    e.target.value = "";
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    if (!disabled) accept(e.dataTransfer.files);
  }

  return (
    <div
      className={`dropzone${dragging ? " dragging" : ""}${disabled ? " disabled" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
    >
      <p>Drop videos here, or</p>
      <Button variant="primary" disabled={disabled} onClick={() => inputRef.current?.click()}>
        Choose files
      </Button>
      <input ref={inputRef} type="file" accept={VIDEO_ACCEPT} multiple hidden onChange={onPick} disabled={disabled} />
      {children}
    </div>
  );
}
