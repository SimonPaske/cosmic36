// Voice memos: record audio for the day, play it back, and transcribe it on
// the device (Whisper) when you want text. Audio stays in IndexedDB; the day's
// bucket keeps metadata in bucket.voice[day] = [{ id, at, duration, mime, transcript? }].

import { putMemo, getMemo, deleteMemo } from "../core/audio-store.js";
import { MODEL_SIZES_MB, isModelDownloaded, resolveModel, transcribeBlob, onTranscriberProgress } from "../core/transcriber.js";
import { formatTime, getLanguage, t } from "../i18n/index.js";
import { $ } from "../ui/dom.js";
import { showToast } from "../ui/toast.js";
import { showConfirm } from "../ui/confirm.js";

export const MAX_SECONDS = 300;
// Transcription is English only: the on-device model misses too many words in
// the other app languages. Recording and playback work in every language.
export const TRANSCRIBE_LANGUAGE = "en";

export function recordingSupported() {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
}

export function formatDuration(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function voiceLanguage() {
  return TRANSCRIBE_LANGUAGE;
}

function pickMime() {
  const options = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"];
  return options.find((m) => MediaRecorder.isTypeSupported?.(m)) || "";
}

function newId() {
  return crypto.randomUUID ? crypto.randomUUID() : `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** Append text to today's note through the normal typing path (autosave, marks, pattern start). */
function addToNote(text) {
  const noteBox = $("noteBox");
  if (!noteBox || !text) return;
  noteBox.value = noteBox.value.trim() ? `${noteBox.value.trimEnd()}\n\n${text}` : text;
  noteBox.dispatchEvent(new Event("input", { bubbles: true }));
  noteBox.dispatchEvent(new Event("blur"));
}

// ---- playback (one at a time) -------------------------------------------------
const player = typeof Audio !== "undefined" ? new Audio() : null;
let playingId = null;
let playingUrl = null;
const playListeners = new Set();

function notifyPlay() {
  playListeners.forEach((fn) => fn(playingId));
}

function stopPlayback() {
  if (!player) return;
  player.pause();
  if (playingUrl) URL.revokeObjectURL(playingUrl);
  playingUrl = null;
  playingId = null;
  notifyPlay();
}

if (player) player.addEventListener("ended", stopPlayback);

/** Play (or stop) a stored memo. Shared with Review. */
export async function togglePlayMemo(id) {
  if (!player) return;
  if (playingId === id) {
    stopPlayback();
    return;
  }
  stopPlayback();
  const memo = await getMemo(id).catch(() => null);
  if (!memo?.blob) {
    showToast(t("memo.missing"), "warn");
    return;
  }
  playingUrl = URL.createObjectURL(memo.blob);
  playingId = id;
  player.src = playingUrl;
  notifyPlay();
  player.play().catch(() => {
    showToast(t("memo.playFailed"), "warn");
    stopPlayback();
  });
}

export function onPlaybackChange(fn) {
  playListeners.add(fn);
  return () => playListeners.delete(fn);
}

export function isPlaying(id) {
  return playingId === id;
}

// ---- transcription progress ---------------------------------------------------
const transcribing = new Map(); // id → status text
const downloadProgress = new Map(); // file → { loaded, total }
let rerender = null;

onTranscriberProgress(({ file, loaded, total }) => {
  downloadProgress.set(file, { loaded, total });
  const all = [...downloadProgress.values()];
  const pct = Math.round((all.reduce((a, p) => a + p.loaded, 0) / Math.max(1, all.reduce((a, p) => a + p.total, 0))) * 100);
  for (const id of transcribing.keys()) transcribing.set(id, t("memo.preparing", { pct }));
  rerender?.();
});

// ---- list ---------------------------------------------------------------------
function memosFor(state) {
  return state.cycle?.voice?.[state.dayKey] || [];
}

function button(label, className, onClick, { disabled = false } = {}) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = `btn ${className}`;
  b.textContent = label;
  b.disabled = disabled;
  b.addEventListener("click", onClick);
  return b;
}

export function renderMemos(state, api) {
  const list = $("memoList");
  if (!list) return;
  const memos = memosFor(state);
  list.hidden = memos.length === 0;
  list.replaceChildren();

  memos.forEach((meta) => {
    const item = document.createElement("div");
    item.className = "memoItem";

    const head = document.createElement("div");
    head.className = "memoHead";
    const play = button(isPlaying(meta.id) ? "■" : "▶", "memoPlay", () => togglePlayMemo(meta.id));
    play.setAttribute("aria-label", isPlaying(meta.id) ? t("memo.stopPlay") : t("memo.play"));
    const info = document.createElement("span");
    info.className = "memoInfo";
    info.textContent = t("memo.info", { duration: formatDuration(meta.duration), time: formatTime(new Date(meta.at), { hour: "2-digit", minute: "2-digit" }) });
    head.append(play, info);

    const actions = document.createElement("div");
    actions.className = "memoActions";
    const busy = transcribing.get(meta.id);
    if (!meta.transcript) {
      actions.append(button(busy || t("memo.transcribe"), "memoTranscribe", () => api.transcribe(meta), { disabled: !!busy }));
    } else {
      actions.append(button(meta.added ? t("memo.added") : t("memo.addToNote"), "memoAdd", () => api.addTranscript(meta), { disabled: !!meta.added }));
      if (!busy) actions.append(button(t("memo.again"), "memoAgain", () => api.transcribe(meta, { again: true })));
      else actions.append(button(busy, "memoTranscribe", () => {}, { disabled: true }));
    }
    actions.append(button(t("memo.delete"), "memoDelete", () => api.remove(meta)));

    item.append(head);
    if (meta.transcript) {
      const text = document.createElement("p");
      text.className = "memoTranscript";
      text.textContent = meta.transcript;
      item.append(text);
    }
    item.append(actions);
    // Speakers of other languages should know before they wait for a transcript.
    if (!meta.transcript && getLanguage() !== TRANSCRIBE_LANGUAGE) {
      const hint = document.createElement("p");
      hint.className = "memoHint";
      hint.textContent = t("memo.englishOnly");
      item.append(hint);
    }
    list.append(item);
  });
}

export function initMemos(state, { persist, saveSettings, afterChange }) {
  const btn = $("micBtn");
  const label = $("micLabel");
  const live = $("micLive");
  if (!btn) return { render() {} };
  if (!recordingSupported()) {
    btn.hidden = true;
    return { render() {} };
  }
  btn.hidden = false;

  let recorder = null;
  let stream = null;
  let chunks = [];
  let startedAt = 0;
  let tick = null;

  const api = {
    async transcribe(meta, { again = false } = {}) {
      const memo = await getMemo(meta.id).catch(() => null);
      if (!memo?.blob) {
        showToast(t("memo.missing"), "warn");
        return;
      }
      const lang = voiceLanguage();
      const auto = !state.transcriptionQuality || state.transcriptionQuality === "auto";
      let model = resolveModel(state.transcriptionQuality, lang);
      if (model === "high" && !isModelDownloaded("high")) {
        const ok = await showConfirm({
          title: t("memo.hq.title"),
          message: t("memo.hq.message", { mb: MODEL_SIZES_MB.high }),
          confirmText: t("memo.hq.ok"),
          // In Auto, saying no means "use the quick model", not "do nothing".
          cancelText: auto ? t("memo.hq.useStandard", { mb: MODEL_SIZES_MB.standard }) : t("common.cancel")
        });
        if (!ok && !auto) return;
        if (!ok) model = "standard";
      }
      transcribing.set(meta.id, t("memo.preparing", { pct: 0 }));
      render();
      try {
        const text = await transcribeBlob(memo.blob, lang, {
          model,
          onStatus: () => {
            transcribing.set(meta.id, t("memo.transcribing"));
            render();
          }
        });
        if (!text) showToast(t("memo.noWords"), "warn");
        else {
          if (again) meta.added = false;
          meta.transcript = text;
          meta.transcriptLang = lang;
          meta.transcriptModel = model;
          persist();
        }
      } catch (error) {
        console.error(error);
        showToast(navigator.onLine === false ? t("memo.err.offline") : t("memo.err.transcribe"), "warn");
      } finally {
        transcribing.delete(meta.id);
        render();
      }
    },
    addTranscript(meta) {
      if (!meta.transcript) return;
      addToNote(meta.transcript);
      meta.added = true;
      persist();
      render();
    },
    async remove(meta) {
      const ok = await showConfirm({
        title: t("memo.deleteTitle"),
        message: t("memo.deleteMessage"),
        confirmText: t("memo.delete"),
        cancelText: t("common.cancel"),
        tone: "danger"
      });
      if (!ok) return;
      if (isPlaying(meta.id)) stopPlayback();
      await deleteMemo(meta.id).catch(() => {});
      const day = state.dayKey;
      const list = (state.cycle.voice?.[day] || []).filter((m) => m.id !== meta.id);
      if (list.length) state.cycle.voice[day] = list;
      else delete state.cycle.voice[day];
      persist();
      render();
      afterChange?.();
    }
  };

  function render() {
    renderMemos(state, api);
  }
  rerender = render;
  onPlaybackChange(render);

  function setUi(on) {
    btn.classList.toggle("isListening", on);
    btn.setAttribute("aria-pressed", String(on));
    if (label) label.textContent = on ? t("memo.stop") : t("memo.record");
    if (live) {
      live.hidden = !on;
      if (on) live.textContent = t("memo.recording", { time: formatDuration(0), max: formatDuration(MAX_SECONDS) });
    }
  }

  async function start() {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      showToast(error?.name === "NotAllowedError" ? t("memo.err.blocked") : t("memo.err.noMic"), "warn");
      return;
    }
    const mime = pickMime();
    recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    chunks = [];
    recorder.ondataavailable = (e) => e.data?.size && chunks.push(e.data);
    recorder.onstop = save;
    recorder.start(1000);
    startedAt = Date.now();
    setUi(true);
    tick = setInterval(() => {
      const secs = (Date.now() - startedAt) / 1000;
      if (live) live.textContent = t("memo.recording", { time: formatDuration(secs), max: formatDuration(MAX_SECONDS) });
      if (secs >= MAX_SECONDS) stop();
    }, 250);
  }

  function stop() {
    if (tick) clearInterval(tick);
    tick = null;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    stream?.getTracks().forEach((track) => track.stop());
    setUi(false);
  }

  async function save() {
    const duration = (Date.now() - startedAt) / 1000;
    const mime = recorder?.mimeType || chunks[0]?.type || "audio/webm";
    recorder = null;
    if (duration < 0.6 || !chunks.length) {
      showToast(t("memo.tooShort"), "warn");
      return;
    }
    if (!state.cycle || !state.dayKey) return;
    const blob = new Blob(chunks, { type: mime });
    const id = newId();
    try {
      await putMemo({ id, blob, mime, createdAt: new Date().toISOString(), duration });
    } catch (error) {
      console.error(error);
      showToast(t("memo.err.save"), "warn");
      return;
    }
    const voice = (state.cycle.voice ||= {});
    (voice[state.dayKey] ||= []).push({ id, at: Date.now(), duration: Math.round(duration * 10) / 10, mime });
    // A voice memo is today's entry, like writing: mark the day.
    state.cycle.done[state.dayKey] = true;
    persist();
    render();
    afterChange?.();
    showToast(t("memo.saved"), "success");
  }

  btn.addEventListener("click", () => {
    if (recorder && recorder.state === "recording") stop();
    else start();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && recorder?.state === "recording") stop();
  });

  setUi(false);
  return { render };
}
