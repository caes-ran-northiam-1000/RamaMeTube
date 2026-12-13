import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { feedApi, type FeedMode } from "../../api/feed";
import { useInfiniteFeed } from "../../hooks/useInfiniteFeed";
import type { FeedItem } from "../../types";

vi.mock("../../api/feed", () => ({ feedApi: { page: vi.fn() } }));

const item = (video_id: string): FeedItem => ({
  video_id,
  title: video_id,
  duration_seconds: 10,
  is_favorite: false,
  watch_percent: null,
  thumb_url: "",
  thumb_path: `/videos/${video_id}/thumb`,
});

describe("useInfiniteFeed", () => {
  beforeEach(() => vi.mocked(feedApi.page).mockReset());

  it("reuses the returned shuffle seed when loading the next page", async () => {
    vi.mocked(feedApi.page)
      .mockResolvedValueOnce({ items: [item("a")], seed: 1234, page: 1, has_more: true })
      .mockResolvedValueOnce({ items: [item("b")], seed: 1234, page: 2, has_more: false });

    const { result } = renderHook(() => useInfiniteFeed("shuffle"));
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    await act(async () => result.current.loadMore());

    expect(feedApi.page).toHaveBeenNthCalledWith(1, { mode: "shuffle", seed: undefined, page: 1 });
    expect(feedApi.page).toHaveBeenNthCalledWith(2, { mode: "shuffle", seed: 1234, page: 2 });
    expect(result.current.items.map((entry) => entry.video_id)).toEqual(["a", "b"]);
  });

  it("drops a stale response when the feed mode changes", async () => {
    let finishOld!: (value: Awaited<ReturnType<typeof feedApi.page>>) => void;
    const oldRequest = new Promise<Awaited<ReturnType<typeof feedApi.page>>>((resolve) => {
      finishOld = resolve;
    });
    vi.mocked(feedApi.page)
      .mockReturnValueOnce(oldRequest)
      .mockResolvedValueOnce({ items: [item("new-mode")], seed: null, page: 1, has_more: false });

    const { result, rerender } = renderHook(({ mode }) => useInfiniteFeed(mode), {
      initialProps: { mode: "shuffle" as FeedMode },
    });
    rerender({ mode: "recent" });
    await waitFor(() => expect(result.current.items.map((entry) => entry.video_id)).toEqual(["new-mode"]));
    await act(async () => {
      finishOld({ items: [item("stale")], seed: 987, page: 1, has_more: false });
      await oldRequest;
    });

    expect(result.current.items.map((entry) => entry.video_id)).toEqual(["new-mode"]);
  });
});
