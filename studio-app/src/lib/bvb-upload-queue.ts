import {
  uploadBVBRecording,
  insertRecording,
  incrementRecordingsUploaded,
} from "@/lib/bvb-api";

export interface QueuedUpload {
  id: string;
  participantId: string;
  prolificPid: string;
  utteranceId: string | null;
  utteranceCode: string;
  blob: Blob;
  mime: string;
  path: string;
  metadata: Record<string, unknown>;
  status: "queued" | "uploading" | "uploaded" | "failed";
  attempts: number;
  error?: string;
}

type Listener = (queue: QueuedUpload[]) => void;

const RETRY_DELAYS = [2000, 5000, 15000];
const MAX_ATTEMPTS = 3;

let queue: QueuedUpload[] = [];
let processing = false;
let listeners: Listener[] = [];

function notify() {
  const snapshot = [...queue];
  listeners.forEach((fn) => fn(snapshot));
}

export function subscribe(fn: Listener): () => void {
  listeners.push(fn);
  return () => { listeners = listeners.filter((l) => l !== fn); };
}

export function getQueue(): QueuedUpload[] {
  return [...queue];
}

export function allSettled(): boolean {
  return queue.length === 0 || queue.every((u) => u.status === "uploaded" || u.status === "failed");
}

export function pendingCount(): number {
  return queue.filter((u) => u.status === "queued" || u.status === "uploading").length;
}

export function uploadedCount(): number {
  return queue.filter((u) => u.status === "uploaded").length;
}

export function failedCount(): number {
  return queue.filter((u) => u.status === "failed").length;
}

export function enqueue(item: Omit<QueuedUpload, "status" | "attempts">): void {
  queue.push({ ...item, status: "queued", attempts: 0 });
  notify();
  void processNext();
}

export function resetQueue(): void {
  queue = [];
  processing = false;
  listeners = [];
}

async function processNext(): Promise<void> {
  if (processing) return;
  const next = queue.find((u) => u.status === "queued");
  if (!next) return;

  processing = true;
  next.status = "uploading";
  notify();

  try {
    await uploadBVBRecording(next.path, next.blob, next.mime, () => {});
    await insertRecording(next.prolificPid, {
      ...next.metadata,
      upload_status: "uploaded",
    });
    await incrementRecordingsUploaded(next.prolificPid, next.participantId);
    next.status = "uploaded";
    next.blob = new Blob();
  } catch (e) {
    next.attempts += 1;
    if (next.attempts >= MAX_ATTEMPTS) {
      next.status = "failed";
      next.error = e instanceof Error ? e.message : "Upload failed";
      try {
        await insertRecording(next.prolificPid, {
          ...next.metadata,
          upload_status: "failed",
        });
      } catch {
        // metadata save for failed recording is best-effort
      }
    } else {
      next.status = "queued";
      const delay = RETRY_DELAYS[next.attempts - 1] ?? 15000;
      processing = false;
      notify();
      setTimeout(() => void processNext(), delay);
      return;
    }
  }

  processing = false;
  notify();
  void processNext();
}
