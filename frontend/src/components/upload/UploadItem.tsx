import { Link } from "react-router-dom";
import type { UploadItem as Item } from "../../store/uploadStore";
import { formatBytes } from "../../lib/formatBytes";
import { ProcessingStatus } from "./ProcessingStatus";
import { Button } from "../common/Button";
import { useUploadStore } from "../../store/uploadStore";
import { videosApi } from "../../api/videos";

const LABELS: Record<Item["status"], string> = {
  queued: "Waiting",
  uploading: "Uploading",
  paused: "Paused",
  processing: "Processing",
  ready: "Ready",
  duplicate: "Already in your library",
  failed: "Failed",
  cancelled: "Cancelled",
};

interface Props {
  item: Item;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onChooseFile: (id: string) => void;
  onCancel: (id: string) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
}

export function UploadItem({ item, onPause, onResume, onChooseFile, onCancel, onMoveUp, onMoveDown, canMoveUp, canMoveDown }: Props) {
  const update = useUploadStore((state) => state.update);
  const percent = Math.round(item.progress * 100);

  async function retryProcessing() {
    if (!item.videoId) return;
    update(item.localId, { status: "processing", error: undefined });
    try {
      await videosApi.retry(item.videoId);
    } catch (error) {
      update(item.localId, {
        status: "failed",
        error: error instanceof Error ? error.message : "Could not retry processing",
      });
    }
  }

  const active = item.status === "uploading" || item.status === "queued";
  const recoverable = item.status === "paused" || (item.status === "failed" && !item.videoId);

  return (
    <li className="upload-item">
      <div className="row-between">
        <strong className="truncate">{item.name}</strong>
        <span className="muted">{formatBytes(item.size)}</span>
      </div>
      {(active || item.status === "paused") && (
        <div className="meter" role="progressbar" aria-label={item.name + " upload"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <span style={{ width: percent + "%" }} />
        </div>
      )}
      <div className="row-between">
        <span role="status">
          {item.status === "processing" && item.videoId ? (
            <ProcessingStatus
              videoId={item.videoId}
              onFinished={(status) =>
                update(item.localId, {
                  status: status === "ready" ? "ready" : "failed",
                  error: status === "failed" ? "Processing failed" : undefined,
                })
              }
            />
          ) : (
            <>{LABELS[item.status]}{item.error ? ": " + item.error : ""}</>
          )}
        </span>
        <div className="row">
          {(item.status === "queued" || item.status === "paused") && <>
            <Button variant="ghost" disabled={!canMoveUp} onClick={onMoveUp} aria-label={"Move " + item.name + " earlier"}>↑</Button>
            <Button variant="ghost" disabled={!canMoveDown} onClick={onMoveDown} aria-label={"Move " + item.name + " later"}>↓</Button>
          </>}
          {active && <Button variant="secondary" onClick={() => onPause(item.localId)}>Pause</Button>}
          {recoverable && item.fileMissing && (
            <Button variant="secondary" onClick={() => onChooseFile(item.localId)}>Choose file</Button>
          )}
          {recoverable && !item.fileMissing && (
            <Button variant="secondary" onClick={() => onResume(item.localId)}>
              {item.status === "failed" ? "Retry upload" : "Resume"}
            </Button>
          )}
          {item.status === "failed" && item.videoId && (
            <Button variant="secondary" onClick={() => void retryProcessing()}>Retry processing</Button>
          )}
          {(active || item.status === "paused") && (
            <Button variant="ghost" className="danger" onClick={() => onCancel(item.localId)}>Cancel</Button>
          )}
          {item.status === "ready" && item.videoId && <Link className="button" to={"/videos/" + item.videoId}>Open</Link>}
          {item.status === "duplicate" && item.videoId && <Link className="button" to={"/videos/" + item.videoId}>Open existing</Link>}
        </div>
      </div>
    </li>
  );
}
