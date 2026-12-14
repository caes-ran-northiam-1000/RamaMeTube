import { useCallback } from "react";
import { ApiError } from "../api/client";
import { videosApi } from "../api/videos";
import { clearStoredUploadFiles, getUploadFile, removeUploadFile, saveUploadFile } from "../lib/uploadPersistence";
import { useUploadStore, type UploadItem } from "../store/uploadStore";

const CONCURRENCY = 2;
const MAX_ACTIVE_UPLOADS = 2;
const MAX_ATTEMPTS = 4;
const controllers = new Map<string, AbortController>();
const files = new Map<string, File>();
const pendingUploads: string[] = [];
const scheduledUploads = new Set<string>();
let activeUploads = 0;
let sessionGeneration = 0;

function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

function isTransient(err: unknown): boolean {
  if (err instanceof ApiError) return err.status >= 500;
  return err instanceof TypeError;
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

  try {
    store.update(localId, { status: "uploading", error: undefined, fileMissing: false });
    const existing = useUploadStore.getState().items.find((item) => item.localId === localId);
    const createSession = async (): Promise<string | null> => {
      const init = await videosApi.initUpload(file.name, file.size);
      if ("duplicate" in init) {
        store.update(localId, { status: "duplicate", videoId: init.video_id, progress: 1 });
        return null;
      }
      store.update(localId, { uploadId: init.upload_id, progress: 0 });
      return init.upload_id;
    };

    let uploadId = existing?.uploadId ?? null;
    if (!uploadId) {
      uploadId = await createSession();
      if (!uploadId) return;
    }
    if (controller.signal.aborted) throw new DOMException("aborted", "AbortError");

    let status = await videosApi.uploadStatus(uploadId);
    if (controller.signal.aborted) throw new DOMException("aborted", "AbortError");
    if (status.status === "expired" || status.status === "aborted") {
      // Expired/aborted sessions have released their quota and cannot accept more chunks.
      // Keep the local file and start a clean server session instead.
      uploadId = await createSession();
      if (!uploadId) return;
      status = await videosApi.uploadStatus(uploadId);
      if (controller.signal.aborted) throw new DOMException("aborted", "AbortError");
    }
    if (status.status === "complete") {
      if (!status.video_id) throw new ApiError(409, "upload_complete_missing_video", "Upload completed; refresh your library to find the video.");
      store.update(localId, { status: "processing", videoId: status.video_id, progress: 1 });
      return;
    }
    if (status.status !== "open") {
      throw new ApiError(409, "upload_session_unavailable", "This upload session has expired or was cancelled. Start a new upload.");
    }

    const chunkSize = status.chunk_size;
    const total = status.total_chunks;
    const received = new Set(status.received_chunks);
    let done = received.size;
    store.update(localId, { progress: total ? done / total : 0 });

    const pending = Array.from({ length: total }, (_, index) => index).filter((index) => !received.has(index));
    await runPool(pending, CONCURRENCY, async (index) => {
      if (controller.signal.aborted) throw new DOMException("aborted", "AbortError");
      const start = index * chunkSize;
      const blob = file.slice(start, Math.min(file.size, start + chunkSize));
      await withRetry(() => videosApi.putChunk(uploadId!, index, blob, controller.signal), controller.signal);
      done += 1;
      store.update(localId, { progress: total ? done / total : 1 });
    }, () => controller.abort());

    if (controller.signal.aborted) throw new DOMException("aborted", "AbortError");
    const finished = await videosApi.finishUpload(uploadId);
    store.update(localId, { status: "processing", videoId: finished.video_id, progress: 1 });
  } catch (err) {
    if (isAbort(err)) {
      store.update(localId, { status: controller.signal.reason === "cancel" ? "cancelled" : "paused" });
    } else {
      const message = err instanceof ApiError ? err.message : "Upload failed. Try again.";
      store.update(localId, { status: "failed", error: message });
    }
  } finally {
    controllers.delete(localId);
    const finalItem = useUploadStore.getState().items.find((item) => item.localId === localId);
    if (!finalItem || !["paused", "failed"].includes(finalItem.status)) {
      files.delete(localId);
      await removeUploadFile(localId);
    }
  }
}

function scheduleUpload(localId: string): void {
  if (scheduledUploads.has(localId) || controllers.has(localId)) return;
  pendingUploads.push(localId);
  scheduledUploads.add(localId);
  pumpUploadQueue();
}

function pumpUploadQueue(): void {
  const items = useUploadStore.getState().items;
  pendingUploads.sort((left, right) =>
    items.findIndex((item) => item.localId === left) - items.findIndex((item) => item.localId === right),
  );
  while (activeUploads < MAX_ACTIVE_UPLOADS && pendingUploads.length > 0) {
    const localId = pendingUploads.shift()!;
    scheduledUploads.delete(localId);
    const item = useUploadStore.getState().items.find((candidate) => candidate.localId === localId);
    const file = files.get(localId);
    if (!item || item.status !== "queued" || !file) continue;
    activeUploads += 1;
    void run(localId, file).finally(() => {
      activeUploads = Math.max(0, activeUploads - 1);
      pumpUploadQueue();
    });
  }
}

function removeFromUploadQueue(localId: string): void {
  scheduledUploads.delete(localId);
  const index = pendingUploads.indexOf(localId);
  if (index >= 0) pendingUploads.splice(index, 1);
}

export function clearUploadSession(): void {
  sessionGeneration += 1;
  pendingUploads.splice(0, pendingUploads.length);
  scheduledUploads.clear();
  const items = useUploadStore.getState().items;
  for (const [localId, controller] of controllers.entries()) {
    controller.abort("cancel");
    const item = items.find((candidate) => candidate.localId === localId);
    if (item && item.uploadId) void videosApi.abortUpload(item.uploadId).catch(() => {});
  }
  for (const item of items) {
    if (item.uploadId && !["processing", "ready", "duplicate"].includes(item.status) && !controllers.has(item.localId)) {
      void videosApi.abortUpload(item.uploadId).catch(() => {});
    }
  }
  controllers.clear();
  files.clear();
  void clearStoredUploadFiles();
  useUploadStore.getState().clearAll();
}

export function useChunkedUpload() {
  const start = useCallback((selected: File[]) => {
    const generation = sessionGeneration;
    const items: UploadItem[] = selected.map((file) => {
      const localId = file.name + "-" + file.size + "-" + crypto.randomUUID();
      files.set(localId, file);
      return { localId, name: file.name, size: file.size, lastModified: file.lastModified, status: "queued", progress: 0 };
    });
    useUploadStore.getState().add(items);
    for (const item of items) {
      const file = files.get(item.localId);
      if (file) {
        void saveUploadFile(item.localId, file).catch(() => false).then(() => {
          const stillQueued = useUploadStore.getState().items.find((candidate) => candidate.localId === item.localId);
          if (
            generation !== sessionGeneration ||
            !stillQueued ||
            stillQueued.status === "cancelled"
          ) {
            files.delete(item.localId);
            void removeUploadFile(item.localId);
            return;
          }
          // A pause can be requested while IndexedDB is still storing a large file.
          if (stillQueued.status !== "queued") return;
          scheduleUpload(item.localId);
        });
      }
    }
  }, []);

  const pause = useCallback((localId: string) => {
    removeFromUploadQueue(localId);
    const controller = controllers.get(localId);
    if (controller) {
      controller.abort("pause");
      return;
    }
    const item = useUploadStore.getState().items.find((candidate) => candidate.localId === localId);
    if (item?.status === "queued") {
      useUploadStore.getState().update(localId, { status: "paused" });
    }
  }, []);

  const resume = useCallback((localId: string) => {
    const file = files.get(localId);
    if (!file || controllers.has(localId)) {
      if (!file) {
        useUploadStore.getState().update(localId, {
          fileMissing: true,
          error: "Choose the original file to resume this upload.",
        });
      }
      return;
    }
    useUploadStore.getState().update(localId, { status: "queued", error: undefined, fileMissing: false });
    scheduleUpload(localId);
  }, []);

  const reattach = useCallback(async (localId: string, file: File): Promise<boolean> => {
    const generation = sessionGeneration;
    const item = useUploadStore.getState().items.find((candidate) => candidate.localId === localId);
    if (!item || item.status === "cancelled") return false;
    if (file.name !== item.name || file.size !== item.size || (item.lastModified != null && file.lastModified !== item.lastModified)) {
      useUploadStore.getState().update(localId, {
        fileMissing: true,
        error: "That file does not match the original name, size, and modification time.",
      });
      return false;
    }
    files.set(localId, file);
    await saveUploadFile(localId, file);
    const current = useUploadStore.getState().items.find((candidate) => candidate.localId === localId);
    if (generation !== sessionGeneration || !current || current.status === "cancelled") {
      files.delete(localId);
      void removeUploadFile(localId);
      return false;
    }
    useUploadStore.getState().update(localId, { fileMissing: false, error: undefined, status: "queued" });
    scheduleUpload(localId);
    return true;
  }, []);

  const restore = useCallback(async () => {
    const generation = sessionGeneration;
    const items = useUploadStore.getState().items.filter((item) => ["paused", "failed"].includes(item.status));
    await Promise.all(items.map(async (item) => {
      const file = await getUploadFile(item.localId);
      const current = useUploadStore.getState().items.find((candidate) => candidate.localId === item.localId);
      if (generation !== sessionGeneration || !current) return;
      if (file && file.name === item.name && file.size === item.size && (item.lastModified == null || file.lastModified === item.lastModified)) {
        files.set(item.localId, file);
        useUploadStore.getState().update(item.localId, { fileMissing: false });
      } else {
        useUploadStore.getState().update(item.localId, { fileMissing: true });
      }
    }));
  }, []);

  const pauseAll = useCallback(() => {
    const pending = useUploadStore.getState().items.filter((item) => item.status === "uploading" || item.status === "queued");
    for (const item of pending) {
      removeFromUploadQueue(item.localId);
      const controller = controllers.get(item.localId);
      if (controller) controller.abort("pause");
      else useUploadStore.getState().update(item.localId, { status: "paused" });
    }
  }, []);

  const resumeAll = useCallback(() => {
    const pending = useUploadStore.getState().items.filter((item) => item.status === "paused");
    for (const item of pending) {
      const file = files.get(item.localId);
      if (!file) {
        useUploadStore.getState().update(item.localId, {
          fileMissing: true,
          error: "Choose the original file to resume this upload.",
        });
        continue;
      }
      useUploadStore.getState().update(item.localId, { status: "queued", error: undefined, fileMissing: false });
      scheduleUpload(item.localId);
    }
  }, []);

  const move = useCallback((from: number, to: number) => {
    useUploadStore.getState().move(from, to);
    pumpUploadQueue();
  }, []);

  const clearFinished = useCallback(() => {
    const finished = useUploadStore.getState().items.filter((item) =>
      ["ready", "duplicate", "failed", "cancelled"].includes(item.status),
    );
    for (const item of finished) {
      files.delete(item.localId);
      void removeUploadFile(item.localId);
    }
    useUploadStore.getState().clearFinished();
  }, []);

  const cancel = useCallback((localId: string) => {
    removeFromUploadQueue(localId);
    const item = useUploadStore.getState().items.find((candidate) => candidate.localId === localId);
    controllers.get(localId)?.abort("cancel");
    if (item && item.uploadId && item.status !== "processing" && item.status !== "ready") {
      void videosApi.abortUpload(item.uploadId).catch(() => {});
    }
    files.delete(localId);
    void removeUploadFile(localId);
    useUploadStore.getState().update(localId, { status: "cancelled", fileMissing: false });
  }, []);

  return { start, pause, resume, reattach, restore, clearFinished, cancel, pauseAll, resumeAll, move };
}
