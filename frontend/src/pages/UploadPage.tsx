import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { useChunkedUpload } from "../hooks/useChunkedUpload";
import { useUploadStore } from "../store/uploadStore";
import { UploadList } from "../components/upload/UploadList";

const ACCEPT = ".mp4,.mov,.mkv,.webm,.m4v";

export default function UploadPage() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [reattachTarget, setReattachTarget] = useState<string | null>(null);
  const [reattachError, setReattachError] = useState<string | null>(null);
  const { start, pause, resume, reattach, restore, clearFinished, cancel } = useChunkedUpload();
  const items = useUploadStore((state) => state.items);

  useEffect(() => {
    void restore();
  }, [restore]);

  function onPick(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (reattachTarget) {
      const target = reattachTarget;
      setReattachTarget(null);
      if (selected[0]) {
        void reattach(target, selected[0]).then((ok) => {
          setReattachError(ok ? null : "Select the same original file (name, size, and modification time must match when available).");
        });
      }
      return;
    }
    if (selected.length) start(selected);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const selected = Array.from(event.dataTransfer.files).filter(
      (file) => file.type.startsWith("video/") || /\.(mp4|mov|mkv|webm|m4v)$/i.test(file.name),
    );
    if (selected.length) start(selected);
  }

  function chooseOriginalFile(localId: string) {
    setReattachError(null);
    setReattachTarget(localId);
    inputRef.current?.click();
  }

  return (
    <main className="page">
      <h1>Upload</h1>
      <div
        className={"dropzone" + (dragging ? " dragging" : "")}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <p>Drop videos here, or</p>
        <button type="button" onClick={() => { setReattachTarget(null); inputRef.current?.click(); }}>
          Choose files
        </button>
        <input ref={inputRef} type="file" accept={ACCEPT} multiple hidden onChange={onPick} />
        <p className="muted">
          Uploads are saved on this device so you can resume after a reload. Keep this tab open while an upload is active.
        </p>
        {reattachError && <p className="error" role="alert">{reattachError}</p>}
      </div>
      <UploadList
        items={items}
        onPause={pause}
        onResume={resume}
        onChooseFile={chooseOriginalFile}
        onCancel={cancel}
        onClearFinished={clearFinished}
      />
    </main>
  );
}
