// Main-thread side of on-device transcription: decode the memo to 16 kHz mono
// and hand it to the Whisper worker.

let worker = null;
let nextId = 1;
const pending = new Map();
const progressListeners = new Set();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL("../workers/whisper-worker.js", import.meta.url), { type: "module" });
  worker.onmessage = ({ data }) => {
    if (data.type === "progress") {
      progressListeners.forEach((fn) => fn({ kind: "download", loaded: data.loaded, total: data.total, file: data.file }));
      return;
    }
    const job = pending.get(data.id);
    if (!job) return;
    if (data.type === "status") job.onStatus?.(data.status);
    if (data.type === "result") {
      pending.delete(data.id);
      job.resolve(data.text);
    }
    if (data.type === "error") {
      pending.delete(data.id);
      job.reject(new Error(data.message));
    }
  };
  worker.onerror = (event) => {
    pending.forEach((job) => job.reject(new Error(event.message || "Worker failed")));
    pending.clear();
    worker = null;
  };
  return worker;
}

export function onTranscriberProgress(fn) {
  progressListeners.add(fn);
  return () => progressListeners.delete(fn);
}

/** Decode any recorded blob into 16 kHz mono samples (what Whisper expects). */
export async function decodeTo16kMono(blob) {
  const buffer = await blob.arrayBuffer();
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx({ sampleRate: 16000 });
  try {
    const audio = await ctx.decodeAudioData(buffer);
    if (audio.numberOfChannels === 1) return audio.getChannelData(0).slice();
    const out = new Float32Array(audio.length);
    for (let c = 0; c < audio.numberOfChannels; c++) {
      const data = audio.getChannelData(c);
      for (let i = 0; i < data.length; i++) out[i] += data[i] / audio.numberOfChannels;
    }
    return out;
  } finally {
    ctx.close?.();
  }
}

export const MODEL_SIZES_MB = { standard: 80, high: 620 };
const DOWNLOADED_KEY = "cosmic36_speech_models_v1";

/**
 * Which model to use. "auto" picks high accuracy in every app language: on
 * FLEURS test speech it cut word errors from 7–88 % (standard) to 0–34 %
 * (en 4.8, es 2.3, de 2.6, fr 11.8, ru 0, lt 34). If the user declines the
 * one-time download, memos.js falls back to standard.
 */
export function resolveModel(quality, language) {
  if (quality === "standard" || quality === "high") return quality;
  return "high";
}

export function isModelDownloaded(model) {
  try {
    return !!JSON.parse(localStorage.getItem(DOWNLOADED_KEY) || "{}")[model];
  } catch {
    return false;
  }
}

function markDownloaded(model) {
  try {
    const all = JSON.parse(localStorage.getItem(DOWNLOADED_KEY) || "{}");
    all[model] = true;
    localStorage.setItem(DOWNLOADED_KEY, JSON.stringify(all));
  } catch {
    // storage blocked: we'll just ask again next time
  }
}

/** Transcribe a recorded blob in the given language code (en, es, de, fr, ru, lt). */
export async function transcribeBlob(blob, language, { onStatus, model = "standard" } = {}) {
  const audio = await decodeTo16kMono(blob);
  const id = nextId++;
  const text = await new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, onStatus });
    getWorker().postMessage({ type: "transcribe", id, audio, language, model }, [audio.buffer]);
  });
  markDownloaded(model);
  return text;
}
