import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { videosApi } from "../../api/videos";
import type { UploadItem as UploadItemData } from "../../store/uploadStore";
import { UploadItem as UploadItemComponent } from "../../components/upload/UploadItem";

vi.mock("../../api/videos", () => ({ videosApi: { retry: vi.fn() } }));
vi.mock("../../components/upload/ProcessingStatus", () => ({
  ProcessingStatus: () => <span>Processing status</span>,
}));

const base: UploadItemData = {
  localId: "local-1",
  name: "holiday.mp4",
  size: 1024,
  status: "uploading",
  progress: 0.5,
};

function renderUpload(item: UploadItemData, onPause = vi.fn(), onResume = vi.fn(), onChooseFile = vi.fn()) {
  return {
    ...render(
      <MemoryRouter>
        <ul>
          <UploadItemComponent
            item={item}
            onPause={onPause}
            onResume={onResume}
            onChooseFile={onChooseFile}
            onCancel={vi.fn()}
            onMoveUp={vi.fn()}
            onMoveDown={vi.fn()}
            canMoveUp={false}
            canMoveDown={false}
          />
        </ul>
      </MemoryRouter>,
    ),
    onPause,
    onResume,
    onChooseFile,
  };
}

describe("UploadItem", () => {
  beforeEach(() => vi.mocked(videosApi.retry).mockReset());

  it("exposes pause and resume for their respective upload states", () => {
    const active = renderUpload(base);
    fireEvent.click(active.getByRole("button", { name: "Pause" }));
    expect(active.onPause).toHaveBeenCalledWith("local-1");

    active.unmount();
    const paused = renderUpload({ ...base, status: "paused" });
    fireEvent.click(paused.getByRole("button", { name: "Resume" }));
    expect(paused.onResume).toHaveBeenCalledWith("local-1");
  });

  it("asks for the original file when local browser storage no longer has it", () => {
    const view = renderUpload({ ...base, status: "paused", fileMissing: true });
    fireEvent.click(view.getByRole("button", { name: "Choose file" }));
    expect(view.onChooseFile).toHaveBeenCalledWith("local-1");
    expect(view.queryByRole("button", { name: "Resume" })).not.toBeInTheDocument();
  });

  it("retries a failed transcode rather than retrying the upload", async () => {
    vi.mocked(videosApi.retry).mockResolvedValue({ video_id: "v_demo", status: "processing" });
    renderUpload({ ...base, status: "failed", videoId: "v_demo", error: "Transcode failed" });

    fireEvent.click(screen.getByRole("button", { name: "Retry processing" }));
    await waitFor(() => expect(videosApi.retry).toHaveBeenCalledWith("v_demo"));
  });

  it("shows an already-existing video without another upload action", () => {
    renderUpload({ ...base, status: "duplicate", videoId: "v_existing" });
    expect(screen.getByRole("link", { name: "Open existing" })).toHaveAttribute("href", "/videos/v_existing");
  });
});
