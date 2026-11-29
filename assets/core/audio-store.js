// Voice memo audio lives in IndexedDB (localStorage is far too small).
// The day's bucket only keeps light metadata: bucket.voice[day] = [{ id, at, duration, mime, transcript? }].

const DB_NAME = "cosmic36_audio";
const STORE = "memos";

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function run(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const result = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(result?.result ?? result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** { id, blob, mime, createdAt, duration } */
export function putMemo(memo) {
  return run("readwrite", (store) => store.put(memo));
}

export async function getMemo(id) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export function deleteMemo(id) {
  return run("readwrite", (store) => store.delete(id));
}

export async function allMemos() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function base64ToBlob(data, mime) {
  const bytes = atob(data);
  const buf = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) buf[i] = bytes.charCodeAt(i);
  return new Blob([buf], { type: mime || "audio/webm" });
}

/** All memos as JSON-safe objects for backups. */
export async function exportAudio() {
  const memos = await allMemos().catch(() => []);
  const out = [];
  for (const m of memos) {
    if (!m?.blob) continue;
    out.push({ id: m.id, mime: m.mime, createdAt: m.createdAt, duration: m.duration, data: await blobToBase64(m.blob) });
  }
  return out;
}

/** Add memos from a backup; never overwrites or deletes ones already here. */
export async function importAudio(list) {
  if (!Array.isArray(list) || !list.length) return 0;
  const existing = new Set((await allMemos().catch(() => [])).map((m) => m.id));
  let added = 0;
  for (const m of list) {
    if (!m?.id || !m.data || existing.has(m.id)) continue;
    await putMemo({ id: m.id, mime: m.mime, createdAt: m.createdAt, duration: m.duration, blob: base64ToBlob(m.data, m.mime) });
    added++;
  }
  return added;
}

/** Union two backup audio lists by id. */
export function mergeAudioLists(a = [], b = []) {
  const byId = new Map();
  [...(b || []), ...(a || [])].forEach((m) => m?.id && byId.set(m.id, m));
  return [...byId.values()];
}
