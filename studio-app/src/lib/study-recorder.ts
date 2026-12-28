// One recorder per segment. A segment is one unbroken run of the microphone inside a scene: it ends when the
// scene ends, or when the page is refreshed or the call drops, and the next run becomes the next numbered segment.
import { StudyError, study } from "@/lib/study-api";
import { supabase } from "@/lib/supabase";
import * as store from "@/lib/study-store";
import type { SegmentMeta } from "@/lib/study-store";

const BUCKET = "study-recordings";

function pickMime(): string | undefined {
  const cands = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  return cands.find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t));
}

export class SegmentRecorder {
  readonly meta: SegmentMeta;
  private rec: MediaRecorder;
  private idx = 0;
  private pending: Promise<unknown> = Promise.resolve();

  constructor(stream: MediaStream, callId: string, sceneId: string, seq: number, offsetMs: number) {
    const mime = pickMime();
    this.meta = { key: store.segKey(sceneId, seq), callId, sceneId, seq, mime: mime ?? "audio/webm", offsetMs, startedAt: Date.now(), closed: false, uploaded: false, chunks: 0, bytes: 0, seconds: 0, attempts: 0 };
    this.rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 96_000 } : { audioBitsPerSecond: 96_000 });
    this.meta.mime = this.rec.mimeType || this.meta.mime;
    this.rec.ondataavailable = (ev) => {
      if (!ev.data || ev.data.size === 0) return;
      const i = this.idx++;
      this.meta.chunks = this.idx;
      this.meta.bytes += ev.data.size;
      this.meta.seconds = Math.round((Date.now() - this.meta.startedAt) / 100) / 10;
      this.pending = this.pending.then(() => store.addChunk(this.meta.key, i, ev.data)).then(() => store.putMeta(this.meta)).catch(() => undefined);
    };
  }
  async start() {
    await store.putMeta(this.meta);
    this.rec.start(3000);
  }
  get recording() { return this.rec.state === "recording"; }
  stop(): Promise<SegmentMeta> {
    return new Promise((resolve) => {
      const done = async () => {
        await this.pending;
        this.meta.closed = true;
        this.meta.seconds = Math.round((Date.now() - this.meta.startedAt) / 100) / 10;
        await store.putMeta(this.meta);
        resolve(this.meta);
      };
      if (this.rec.state === "inactive") { void done(); return; }
      this.rec.onstop = () => void done();
      try { this.rec.stop(); } catch { void done(); }
    });
  }
}

export interface UploadStatus { total: number; sent: number; failed: number; sending: boolean }

// A test switch: ?failupload=3 makes the first three uploads fail, to check the retries and the "Send again" button.
const FAIL_FIRST = typeof window !== "undefined" ? Number(new URLSearchParams(window.location.search).get("failupload") ?? 0) : 0;
let failed = 0;

export async function uploadSegment(meta: SegmentMeta): Promise<void> {
  const blob = await store.getBlob(meta.key, meta.mime);
  if (blob.size === 0) { await store.deleteSegment(meta.key); return; }
  let r: { id: string; path: string; received: boolean; upload_token: string };
  try {
    r = await study("segment_new", { scene: meta.sceneId, seq: meta.seq, mime: meta.mime, offset_ms: meta.offsetMs });
  } catch (e) {
    // A scene that no longer exists (a cancelled test call, say) has nothing to receive the file: drop it.
    if (e instanceof StudyError && (e.code === "no_scene" || e.code === "not_yours")) { await store.deleteSegment(meta.key); return; }
    throw e;
  }
  if (failed < FAIL_FIRST) { failed++; throw new Error("test failure"); }
  if (!r.received) {
    const up = await supabase.storage.from(BUCKET).uploadToSignedUrl(r.path, r.upload_token, blob, { contentType: meta.mime, upsert: true });
    if (up.error) throw new Error(up.error.message);
  }
  await study("segment_done", { segment: r.id, bytes: blob.size, seconds: meta.seconds });
  meta.uploaded = true;
  await store.deleteSegment(meta.key);
}

let running: Promise<UploadStatus> | null = null;
/** Sends every closed, unsent segment on this device. Three tries each; after that the page shows "Send again".
 * Only one pass runs at a time; a second caller waits for it and then makes its own pass, so it always gets a report. */
export async function uploadPending(onStatus?: (s: UploadStatus) => void, tries = 3): Promise<UploadStatus> {
  while (running) await running.catch(() => undefined);
  running = uploadPass(onStatus, tries).finally(() => { running = null; });
  return running;
}
function uploadPass(onStatus?: (s: UploadStatus) => void, tries = 3): Promise<UploadStatus> {
  return (async () => {
    const metas = (await store.listMetas()).filter((m) => !m.uploaded);
    for (const m of metas) if (!m.closed) { m.closed = true; m.seconds = m.seconds || m.chunks * 3; await store.putMeta(m); }
    const status: UploadStatus = { total: metas.length, sent: 0, failed: 0, sending: true };
    onStatus?.({ ...status });
    for (const m of metas) {
      let ok = false;
      for (let t = 0; t < tries && !ok; t++) {
        try { await uploadSegment(m); ok = true; } catch (e) {
          m.attempts++; m.lastError = e instanceof Error ? e.message : String(e);
          await store.putMeta(m).catch(() => undefined);
          if (t < tries - 1) await new Promise((r) => setTimeout(r, [2000, 5000, 10000][t] ?? 10000));
        }
      }
      if (ok) status.sent++; else status.failed++;
      onStatus?.({ ...status });
    }
    status.sending = false;
    onStatus?.({ ...status });
    return status;
  })();
}
export async function pendingCount(): Promise<number> {
  return (await store.listMetas()).filter((m) => !m.uploaded).length;
}
