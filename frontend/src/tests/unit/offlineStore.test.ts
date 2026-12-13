import { beforeEach, describe, expect, it, vi } from "vitest";
import { videosApi } from "../../api/videos";
import { useOfflineStore } from "../../lib/offlineStore";

vi.mock("../../api/videos", () => ({
  videosApi: { saveProgress: vi.fn() },
}));

describe("offline progress queue", () => {
  beforeEach(() => {
    useOfflineStore.setState({ queue: {} });
    vi.mocked(videosApi.saveProgress).mockReset();
  });

  it("keeps only the newest progress entry per video", () => {
    useOfflineStore.getState().enqueueProgress({ videoId: "video-a", positionSeconds: 10, durationSeconds: 90 });
    useOfflineStore.getState().enqueueProgress({ videoId: "video-a", positionSeconds: 42, durationSeconds: 90 });
    useOfflineStore.getState().enqueueProgress({ videoId: "video-b", positionSeconds: 5, durationSeconds: 20 });

    const queue = useOfflineStore.getState().queue;
    expect(Object.keys(queue).sort()).toEqual(["video-a", "video-b"]);
    expect(queue["video-a"].positionSeconds).toBe(42);
  });

  it("removes a successfully sent item and keeps a failed one", async () => {
    vi.mocked(videosApi.saveProgress).mockImplementation(async (videoId) => {
      if (videoId === "video-b") throw new Error("offline");
      return undefined;
    });
    useOfflineStore.getState().enqueueProgress({ videoId: "video-a", positionSeconds: 10 });
    useOfflineStore.getState().enqueueProgress({ videoId: "video-b", positionSeconds: 20 });

    const sent = await useOfflineStore.getState().flush();

    expect(sent).toBe(1);
    expect(Object.keys(useOfflineStore.getState().queue)).toEqual(["video-b"]);
  });
});
