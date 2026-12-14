import { useCallback } from "react";
import { ApiError } from "../api/client";
import { videosApi } from "../api/videos";
import { useUploadStore, type UploadItem } from "../store/uploadStore";

const CONCURRENCY = 2;
const MAX_ATTEMPTS = 4;

// Controllers live at module level, so they survive a component unmounting.
const controllers = new Map<string, AbortController>();

function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

function isTransient(err: unknown): boolean {
  if (err instanceof ApiError) return err.status >= 500;
  return err instanceof TypeError; // network failure
}

async function withRetry<T>(fn: () => Promise<T>, signal: AbortSignal): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (isAbort(err) || !isTransient(err) || attempt === MAX_ATTEMPTS) throw err;
      lastError = err;
      if (signal.aborted) throw new DOMException("aborted", "AbortError");
      await new Promise<void>((resolve, reject) => {
        const onAbort = () => {
          window.clearTimeout(timer);
          reject(new DOMException("aborted", "AbortError"));
        };
        const timer = window.setTimeout(() => {
          signal.removeEventListener("abort", onAbort);
          resolve();
        }, 1000 * 2 ** (attempt - 1));
        signal.addEventListener("abort", onAbort, { once: true });
      });
    }
  }
  throw lastError;
}

async function runPool<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
  abortSiblings: () => void,
): Promise<void> {
  let next = 0;
  let failed = false;
  let firstError: unknown;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length && !failed) {
      const item = items[next++];
      try {
        await worker(item);
      } catch (error) {
        // Preserve the original failure while cancelling other in-flight chunks.
        if (!failed) {
          failed = true;
          firstError = error;
          abortSiblings();
        }
        return;
      }
    }
  });
  await Promise.all(runners);
  if (failed) throw firstError;
}

async function run(localId: string, file: File): Promise<void> {
  const store = useUploadStore.getState();
  const controller = new AbortController();
  controllers.set(localId, controller);
  const { signal } = controller;

  try {
    store.update(localId, { status: "uploading", error: undefined });

    const existing = useUploadStore.getState().items.find((i) => i.localId === localId);
    let uploadId = existing?.uploadId;
    if (!uploadId) {
      const init = await videosApi.initUpload(file.name, file.size);
      if ("duplicate" in init) {
        store.update(localId, { status: "duplicate", videoId: init.video_id, progress: 1 });
        return;
      }
      uploadId = init.upload_id;
      store.update(localId, { uploadId });
      // The chunk size comes from the server, so it is kept for this upload's lifetime.
      chunkSizes.set(uploadId, init.chunk_size);
      totals.set(uploadId, init.total_chunks);
    }

    const status = await videosApi.uploadStatus(uploadId);
    const chunkSize = chunkSizes.get(uploadId) ?? status.chunk_size;
    const total = status.total_chunks;
    const received = new Set(status.received_chunks);
    let done = received.size;
    store.update(localId, { progress: total ? done / total : 0 });

    const pending = Array.from({ length: total }, (_, i) => i).filter((i) => !received.has(i));

    await runPool(pending, CONCURRENCY, async (index) => {
      if (signal.aborted) throw new DOMException("aborted", "AbortError");
      const start = index * chunkSize;
      const blob = file.slice(start, Math.min(file.size, start + chunkSize));
      await withRetry(() => videosApi.putChunk(uploadId!, index, blob, signal), signal);
      done += 1;
      store.update(localId, { progress: done / total });
    }, () => controller.abort());

    const finished = await videosApi.finishUpload(uploadId);
    store.update(localId, { status: "processing", videoId: finished.video_id, progress: 1 });
  } catch (err) {
    if (isAbort(err)) {
      // Paused and cancelled look the same to the runner. The reason decides the status.
      const reason = controller.signal.reason;
      store.update(localId, { status: reason === "cancel" ? "cancelled" : "paused" });
    } else {
      const message = err instanceof ApiError ? err.message : "Upload failed. Try again.";
      store.update(localId, { status: "failed", error: message });
    }
  } finally {
    controllers.delete(localId);
    const finalItem = useUploadStore.getState().items.find((item) => item.localId === localId);
    // Keep the selected File only for paused/failed items that the user may retry.
    // Successful, duplicate and cancelled uploads should release potentially large blobs.
    if (!finalItem || !["paused", "failed"].includes(finalItem.status)) {
      files.delete(localId);
      if (finalItem?.uploadId) {
        chunkSizes.delete(finalItem.uploadId);
        totals.delete(finalItem.uploadId);
      }
    }
  }
}

// Only needed while the page is open. The server holds the real state.
const chunkSizes = new Map<string, number>();
const totals = new Map<string, number>();

const files = new Map<string, File>();

export function useChunkedUpload() {
  const start = useCallback((selected: File[]) => {
    const items: UploadItem[] = selected.map((file) => {
      const localId = `${file.name}-${file.size}-${crypto.randomUUID()}`;
      files.set(localId, file);
      return { localId, name: file.name, size: file.size, status: "queued", progress: 0 };
    });
    useUploadStore.getState().add(items);
    for (const item of items) void run(item.localId, files.get(item.localId)!);
  }, []);

  const pause = useCallback((localId: string) => {
    controllers.get(localId)?.abort("pause");
  }, []);

  const resume = useCallback((localId: string) => {
    const file = files.get(localId);
    if (!file || controllers.has(localId)) return;
    void run(localId, file);
  }, []);

  const cancel = useCallback((localId: string) => {
    const item = useUploadStore.getState().items.find((i) => i.localId === localId);
    controllers.get(localId)?.abort("cancel");
    if (item?.uploadId && item.status !== "processing" && item.status !== "ready") {
      void videosApi.abortUpload(item.uploadId).catch(() => {});
    }
    files.delete(localId);
    useUploadStore.getState().update(localId, { status: "cancelled" });
  }, []);

  return { start, pause, resume, cancel };
}
