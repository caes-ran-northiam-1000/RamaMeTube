import { beforeEach, describe, expect, it } from "vitest";
import { useQueueStore } from "../../store/queueStore";

describe("temporary playback queue", () => {
  beforeEach(() => useQueueStore.setState({ items: [] }));

  it("adds, reorders, and consumes queue items in order", () => {
    const queue = useQueueStore.getState();
    queue.enqueue({ id: "one", title: "One", duration_seconds: 10 });
    queue.enqueue({ id: "two", title: "Two", duration_seconds: 20 });

    const [first, second] = useQueueStore.getState().items;
    useQueueStore.getState().move(1, 0);
    expect(useQueueStore.getState().items.map((item) => item.id)).toEqual(["two", "one"]);
    expect(useQueueStore.getState().takeNext()?.key).toBe(second.key);
    expect(useQueueStore.getState().items[0]?.key).toBe(first.key);
  });
});
