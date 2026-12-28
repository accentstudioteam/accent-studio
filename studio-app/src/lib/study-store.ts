// Recording chunks are saved on the device every few seconds (IndexedDB) and kept until the server has
// confirmed the file, so a refresh, a dropped call or a locked screen never loses what was said.
const DB_NAME = "study-recordings";

export interface SegmentMeta {
  key: string; callId: string; sceneId: string; seq: number; mime: string; offsetMs: number; startedAt: number;
  closed: boolean; uploaded: boolean; chunks: number; bytes: number; seconds: number; attempts: number; lastError?: string;
}
export const segKey = (sceneId: string, seq: number) => `${sceneId}:${seq}`;

let dbp: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("segments")) db.createObjectStore("segments", { keyPath: "key" });
      if (!db.objectStoreNames.contains("chunks")) db.createObjectStore("chunks", { keyPath: ["key", "idx"] }).createIndex("byKey", "key");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}
function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then((db) => new Promise<T>((resolve, reject) => {
    const req = fn(db.transaction(store, mode).objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

export const putMeta = (m: SegmentMeta) => run("segments", "readwrite", (s) => s.put(m)).then(() => undefined);
export const getMeta = (key: string) => run<SegmentMeta | undefined>("segments", "readonly", (s) => s.get(key) as IDBRequest<SegmentMeta | undefined>);
export const listMetas = () => run<SegmentMeta[]>("segments", "readonly", (s) => s.getAll() as IDBRequest<SegmentMeta[]>);
export const addChunk = (key: string, idx: number, blob: Blob) => run("chunks", "readwrite", (s) => s.put({ key, idx, blob })).then(() => undefined);

export async function getBlob(key: string, mime: string): Promise<Blob> {
  const rows = await run<{ key: string; idx: number; blob: Blob }[]>("chunks", "readonly", (s) => s.index("byKey").getAll(key) as IDBRequest<{ key: string; idx: number; blob: Blob }[]>);
  rows.sort((a, b) => a.idx - b.idx);
  return new Blob(rows.map((r) => r.blob), { type: mime });
}

export async function deleteSegment(key: string): Promise<void> {
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["segments", "chunks"], "readwrite");
    tx.objectStore("segments").delete(key);
    const idx = tx.objectStore("chunks").index("byKey");
    const cur = idx.openKeyCursor(key);
    cur.onsuccess = () => {
      const c = cur.result;
      if (c) { tx.objectStore("chunks").delete(c.primaryKey); c.continue(); }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
