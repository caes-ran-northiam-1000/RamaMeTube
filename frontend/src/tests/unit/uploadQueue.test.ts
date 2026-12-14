import { beforeEach, describe, expect, it } from "vitest";
import { useUploadStore, type UploadItem } from "../../store/uploadStore";

function upload(localId: string, status: UploadItem["status"] = "queued"): UploadItem {
  return { localId, name: localId + ".mp4", size: 100, status, progress: 0 };
}

describe("upload queue priority", () => {
  beforeEach(() => {
    localStorage.removeItem("rmt-upload-queue");
    useUploadStore.setState({ items: [] });
  });

  it("reorders queued and paused uploads", () => {
    useUploadStore.getState().add([upload("one"), upload("two", "paused"), upload("three")]);
    useUploadStore.getState().move(2, 0);
    expect(useUploadStore.getState().items.map((item) => item.localId)).toEqual(["three", "one", "two"]);
  });

  it("keeps active uploads fixed in the queue", () => {
    useUploadStore.getState().add([upload("one"), upload("active", "uploading"), upload("three")]);
    useUploadStore.getState().move(1, 0);
    useUploadStore.getState().move(0, 1);
    expect(useUploadStore.getState().items.map((item) => item.localId)).toEqual(["one", "active", "three"]);
  });

  it("persists the new order for the next app session", () => {
    useUploadStore.getState().add([upload("first"), upload("second"), upload("third")]);
    useUploadStore.getState().move(2, 0);
    const stored = JSON.parse(localStorage.getItem("rmt-upload-queue") ?? "{}");
    expect(stored.state.items.map((item: UploadItem) => item.localId)).toEqual(["third", "first", "second"]);
  });
});
