import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { videosApi } from "../../api/videos";
import { ApiError } from "../../api/client";
import { getUploadFile, saveUploadFile } from "../../lib/uploadPersistence";
import { useChunkedUpload } from "../../hooks/useChunkedUpload";
import { useUploadStore } from "../../store/uploadStore";

vi.mock("../../api/videos", () => ({
  videosApi: {
    initUpload: vi.fn(),
    uploadStatus: vi.fn(),
    putChunk: vi.fn(),
    finishUpload: vi.fn(),
    abortUpload: vi.fn(),
  },
}));
vi.mock("../../lib/uploadPersistence", () => ({
  saveUploadFile: vi.fn(),
  getUploadFile: vi.fn(),
  removeUploadFile: vi.fn(),
  clearStoredUploadFiles: vi.fn(),
}));

const api = vi.mocked(videosApi);

function newFile(name = "clip.mp4") {
  return new File(["0123456789"], name, { type: "video/mp4" });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(saveUploadFile).mockResolvedValue(true);
  vi.mocked(getUploadFile).mockResolvedValue(null);
  useUploadStore.setState({ items: [] });
  window.localStorage.removeItem("rmt-upload-queue");
});

describe("useChunkedUpload", () => {
  it("uploads every chunk and marks the item as processing", async () => {
    api.initUpload.mockResolvedValue({ upload_id: "u1", chunk_size: 5, total_chunks: 2 } as never);
    api.uploadStatus.mockResolvedValue({ status: "open", chunk_size: 5, total_chunks: 2, received_chunks: [] } as never);
    api.putChunk.mockResolvedValue(undefined as never);
    api.finishUpload.mockResolvedValue({ video_id: "v1" } as never);

    const { result } = renderHook(() => useChunkedUpload());
    act(() => result.current.start([newFile()]));

    await waitFor(() => expect(useUploadStore.getState().items[0]?.status).toBe("processing"));
    expect(api.putChunk).toHaveBeenCalledTimes(2);
    expect(api.finishUpload).toHaveBeenCalledWith("u1");
    expect(useUploadStore.getState().items[0]?.videoId).toBe("v1");
    expect(saveUploadFile).toHaveBeenCalledWith(expect.any(String), expect.any(File));
  });

  it("reports a duplicate without uploading any bytes", async () => {
    api.initUpload.mockResolvedValue({ duplicate: true, video_id: "v9" } as never);

    const { result } = renderHook(() => useChunkedUpload());
    act(() => result.current.start([newFile()]));

    await waitFor(() => expect(useUploadStore.getState().items[0]?.status).toBe("duplicate"));
    expect(useUploadStore.getState().items[0]?.videoId).toBe("v9");
    expect(api.putChunk).not.toHaveBeenCalled();
  });

  it("aborts sibling chunk requests when a chunk fails permanently", async () => {
    api.initUpload.mockResolvedValue({ upload_id: "u4", chunk_size: 5, total_chunks: 3 } as never);
    api.uploadStatus.mockResolvedValue({
      status: "open", chunk_size: 5, total_chunks: 3, received_chunks: [], missing_chunks: [0, 1, 2],
    } as never);

    const signals: AbortSignal[] = [];
    api.putChunk.mockImplementation((_uploadId, index, _blob, signal) => {
      if (signal) signals.push(signal);
      if (index === 0) return Promise.reject(new ApiError(400, "bad_chunk", "Chunk rejected"));
      return new Promise((_resolve, reject) => {
        signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true });
      });
    });

    const { result } = renderHook(() => useChunkedUpload());
    act(() => result.current.start([new File(["0123456789abcde"], "long.mp4", { type: "video/mp4" })]));

    await waitFor(() => expect(useUploadStore.getState().items[0]?.status).toBe("failed"));
    expect(api.putChunk).toHaveBeenCalledTimes(2);
    expect(signals).toHaveLength(2);
    expect(signals[1].aborted).toBe(true);
    expect(useUploadStore.getState().items[0]?.error).toBe("Chunk rejected");
  });

  it("resumes an interrupted upload from the file saved in IndexedDB", async () => {
    const file = newFile();
    vi.mocked(getUploadFile).mockResolvedValue(file);
    useUploadStore.setState({
      items: [{
        localId: "persisted-upload",
        name: file.name,
        size: file.size,
        uploadId: "u5",
        status: "paused",
        progress: 0.5,
      }],
    });
    api.uploadStatus.mockResolvedValue({ status: "open", chunk_size: 5, total_chunks: 2, received_chunks: [0] } as never);
    api.putChunk.mockResolvedValue(undefined as never);
    api.finishUpload.mockResolvedValue({ video_id: "v5" } as never);

    const { result } = renderHook(() => useChunkedUpload());
    await act(async () => result.current.restore());
    act(() => result.current.resume("persisted-upload"));

    await waitFor(() => expect(useUploadStore.getState().items[0]?.status).toBe("processing"));
    expect(api.initUpload).not.toHaveBeenCalled();
    expect(api.putChunk).toHaveBeenCalledTimes(1);
    expect(api.putChunk).toHaveBeenCalledWith("u5", 1, expect.any(Blob), expect.anything());
  });

  it("starts a new server session when the previous session expired", async () => {
    const file = newFile();
    vi.mocked(getUploadFile).mockResolvedValue(file);
    useUploadStore.setState({
      items: [{
        localId: "expired-upload",
        name: file.name,
        size: file.size,
        uploadId: "u-expired",
        status: "paused",
        progress: 0.5,
      }],
    });
    api.uploadStatus
      .mockResolvedValueOnce({
        status: "expired",
        chunk_size: 5,
        total_chunks: 2,
        received_chunks: [0],
      } as never)
      .mockResolvedValueOnce({
        status: "open",
        chunk_size: 5,
        total_chunks: 2,
        received_chunks: [],
      } as never);
    api.initUpload.mockResolvedValue({ upload_id: "u-fresh", chunk_size: 5, total_chunks: 2 } as never);
    api.putChunk.mockResolvedValue(undefined as never);
    api.finishUpload.mockResolvedValue({ video_id: "v-fresh" } as never);

    const { result } = renderHook(() => useChunkedUpload());
    await act(async () => result.current.restore());
    act(() => result.current.resume("expired-upload"));

    await waitFor(() => expect(useUploadStore.getState().items[0]?.status).toBe("processing"));
    expect(api.initUpload).toHaveBeenCalledWith(file.name, file.size);
    expect(useUploadStore.getState().items[0]?.uploadId).toBe("u-fresh");
    expect(api.putChunk).toHaveBeenCalledTimes(2);
    expect(useUploadStore.getState().items[0]?.videoId).toBe("v-fresh");
  });

  it("recovers a server-completed upload after the client missed the finish response", async () => {
    const file = newFile();
    vi.mocked(getUploadFile).mockResolvedValue(file);
    useUploadStore.setState({
      items: [{
        localId: "completed-on-server",
        name: file.name,
        size: file.size,
        uploadId: "u6",
        status: "paused",
        progress: 1,
      }],
    });
    api.uploadStatus.mockResolvedValue({
      status: "complete",
      video_id: "v6",
      chunk_size: 5,
      total_chunks: 2,
      received_chunks: [0, 1],
    } as never);

    const { result } = renderHook(() => useChunkedUpload());
    await act(async () => result.current.restore());
    act(() => result.current.resume("completed-on-server"));

    await waitFor(() => expect(useUploadStore.getState().items[0]?.status).toBe("processing"));
    expect(useUploadStore.getState().items[0]?.videoId).toBe("v6");
    expect(api.finishUpload).not.toHaveBeenCalled();
  });

  it("requires the selected replacement file to match the original metadata", async () => {
    useUploadStore.setState({
      items: [{
        localId: "lost-file",
        name: "original.mp4",
        size: 10,
        status: "paused",
        progress: 0.25,
        fileMissing: true,
      }],
    });
    const { result } = renderHook(() => useChunkedUpload());
    let attached = true;
    await act(async () => {
      attached = await result.current.reattach("lost-file", new File(["wrong-size"], "other.mp4"));
    });

    expect(attached).toBe(false);
    expect(useUploadStore.getState().items[0]?.fileMissing).toBe(true);
    expect(useUploadStore.getState().items[0]?.error).toContain("does not match");
    expect(api.initUpload).not.toHaveBeenCalled();
  });
});
