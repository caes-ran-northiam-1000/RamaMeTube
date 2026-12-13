import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { useChunkedUpload } from "../hooks/useChunkedUpload";
import { useUploadStore } from "../store/uploadStore";
import { UploadList } from "../components/upload/UploadList";

const ACCEPT = ".mp4,.mov,.mkv,.webm,.m4v";

export default function UploadPage() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const { start, pause, resume, cancel } = useChunkedUpload();
  const items = useUploadStore((s) => s.items);
  const clearFinished = useUploadStore((s) => s.clearFinished);

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    if (e.target.files?.length) start(Array.from(e.target.files));
    e.target.value = "";
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("video/") || /\.(mp4|mov|mkv|webm|m4v)$/i.test(f.name));
    if (files.length) start(files);
  }

  return (
    <main className="page">
      <h1>Upload</h1>

      <div
        className={`dropzone${dragging ? " dragging" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <p>Drop videos here, or</p>
        <button type="button" onClick={() => inputRef.current?.click()}>Choose files</button>
        <input ref={inputRef} type="file" accept={ACCEPT} multiple hidden onChange={onPick} />
        <p className="muted">Uploads resume if interrupted. Keep this tab open until they finish.</p>
      </div>

      <UploadList
        items={items}
        onPause={pause}
        onResume={resume}
        onCancel={cancel}
        onClearFinished={clearFinished}
      />
    </main>
  );
}
