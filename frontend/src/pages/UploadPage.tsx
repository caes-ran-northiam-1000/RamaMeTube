import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { Link } from "react-router-dom";
import { useChunkedUpload } from "../hooks/useChunkedUpload";
import { useUploadStore } from "../store/uploadStore";
import { UploadList } from "../components/upload/UploadList";
import { Icon } from "../components/layout/icons";

const ACCEPT = ".mp4,.mov,.mkv,.webm,.m4v";

export default function UploadPage() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [reattachTarget, setReattachTarget] = useState<string | null>(null);
  const [reattachError, setReattachError] = useState<string | null>(null);
  const { start, pause, resume, reattach, restore, clearFinished, cancel, pauseAll, resumeAll, move } = useChunkedUpload();
  const items = useUploadStore((state) => state.items);

  useEffect(() => { void restore(); }, [restore]);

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
    <main className="page upload-page">
      <header className="upload-header">
        <div>
          <span className="eyebrow">ADD TO YOUR COLLECTION</span>
          <h1>Bring your moments in.</h1>
          <p>Drop in a video. RamaMeTube will take care of the rest.</p>
        </div>
        <Link to="/library" className="upload-library-link">Back to library <span aria-hidden="true">↗</span></Link>
      </header>

      <div
        className={"dropzone upload-dropzone" + (dragging ? " dragging" : "")}
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <div className="upload-drop-icon"><Icon name="upload" /></div>
        <div className="upload-drop-copy">
          <h2>Drop your videos here</h2>
          <p>or choose a file from your device</p>
        </div>
        <button type="button" className="home-primary-action" onClick={() => { setReattachTarget(null); inputRef.current?.click(); }}>
          <Icon name="folder" /> Choose videos
        </button>
        <input ref={inputRef} type="file" accept={ACCEPT} multiple hidden onChange={onPick} />
        <p className="upload-format-note">MP4, MOV, MKV, WebM and M4V · Your files stay private</p>
        {reattachError && <p className="error" role="alert">{reattachError}</p>}
      </div>

      <div className="upload-assurances">
        <div><span className="assurance-icon">↻</span><span><strong>Resumable by design</strong><small>Pick up interrupted uploads from this device.</small></span></div>
        <div><span className="assurance-icon">◈</span><span><strong>Private by default</strong><small>Your videos belong to your account.</small></span></div>
        <div><span className="assurance-icon">✦</span><span><strong>Ready for playback</strong><small>Videos are prepared for smooth streaming.</small></span></div>
      </div>

      <UploadList
        items={items}
        onPause={pause}
        onResume={resume}
        onChooseFile={chooseOriginalFile}
        onCancel={cancel}
        onClearFinished={clearFinished}
        onPauseAll={pauseAll}
        onResumeAll={resumeAll}
        onMove={move}
      />
    </main>
  );
}
