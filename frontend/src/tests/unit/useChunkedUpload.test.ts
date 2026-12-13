import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { videosApi } from "../../api/videos";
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

const api = vi.mocked(videosApi);

function newFile(name = "clip.mp4") {
  return new File(["0123456789"], name, { type: "video/mp4" });
}

beforeEach(() => {
  vi.resetAllMocks();
  useUploadStore.setState({ items: [] });
});

describe("useChunkedUpload", () => {
  it("uploads every chunk and marks the item as processing", async () => {
    api.initUpload.mockResolvedValue({ upload_id: "u1", chunk_size: 5, total_chunks: 2 } as never);
    api.uploadStatus.mockResolvedValue({ chunk_size: 5, total_chunks: 2, received_chunks: [] } as never);
    api.putChunk.mockResolvedValue(undefined as never);
    api.finishUpload.mockResolvedValue({ video_id: "v1" } as never);

    const { result } = renderHook(() => useChunkedUpload());
    act(() => result.current.start([newFile()]));

    await waitFor(() => expect(useUploadStore.getState().items[0]?.status).toBe("processing"));
    expect(api.putChunk).toHaveBeenCalledTimes(2);
    expect(api.finishUpload).toHaveBeenCalledWith("u1");
    expect(useUploadStore.getState().items[0]?.videoId).toBe("v1");
  });

  it("reports a duplicate without uploading any bytes", async () => {
    api.initUpload.mockResolvedValue({ duplicate: true, video_id: "v9" } as never);

    const { result } = renderHook(() => useChunkedUpload());
    act(() => result.current.start([newFile()]));

    await waitFor(() => expect(useUploadStore.getState().items[0]?.status).toBe("duplicate"));
    expect(useUploadStore.getState().items[0]?.videoId).toBe("v9");
    expect(api.putChunk).not.toHaveBeenCalled();
  });

  it("resumes by sending only the chunks the server has not received", async () => {
    api.initUpload.mockResolvedValue({ upload_id: "u3", chunk_size: 5, total_chunks: 2 } as never);
    api.uploadStatus.mockResolvedValue({ chunk_size: 5, total_chunks: 2, received_chunks: [0] } as never);
    api.putChunk.mockResolvedValue(undefined as never);
    api.finishUpload.mockResolvedValue({ video_id: "v3" } as never);

    const { result } = renderHook(() => useChunkedUpload());
    act(() => result.current.start([newFile()]));

    await waitFor(() => expect(useUploadStore.getState().items[0]?.status).toBe("processing"));
    expect(api.putChunk).toHaveBeenCalledTimes(1);
    expect(api.putChunk).toHaveBeenCalledWith("u3", 1, expect.any(Blob), expect.anything());
  });
});
