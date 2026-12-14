import { beforeEach, describe, expect, it } from "vitest";
import { useQueueStore } from "../../store/queueStore";

describe("persistent playback queue", () => {
  beforeEach(() => {
    localStorage.clear();
    useQueueStore.setState({ items: [] });
  });

  it("persists queue items and their order in local storage", () => {
    const queue = useQueueStore.getState();
    queue.enqueue({ id: "v1", title: "First", duration_seconds: 30 });
    queue.enqueue({ id: "v2", title: "Second", duration_seconds: 60 });
    const saved = JSON.parse(localStorage.getItem("rmt-play-queue") ?? "{}");
    expect(saved.state.items.map((item: { id: string }) => item.id)).toEqual(["v1", "v2"]);
    expect(saved.state.items[0].key).toBeTruthy();
  });

  it("persists reorder and advances the first item without losing the rest", () => {
    const queue = useQueueStore.getState();
    queue.enqueue({ id: "v1", title: "First", duration_seconds: 30 });
    queue.enqueue({ id: "v2", title: "Second", duration_seconds: 60 });
    useQueueStore.getState().move(1, 0);
    expect(useQueueStore.getState().takeNext()?.id).toBe("v2");
    const saved = JSON.parse(localStorage.getItem("rmt-play-queue") ?? "{}");
    expect(saved.state.items.map((item: { id: string }) => item.id)).toEqual(["v1"]);
  });

  it("clears persisted queue state", () => {
    useQueueStore.getState().enqueue({ id: "v1", title: "First", duration_seconds: 30 });
    useQueueStore.getState().clear();
    const saved = JSON.parse(localStorage.getItem("rmt-play-queue") ?? "{}");
    expect(saved.state.items).toEqual([]);
  });
});
