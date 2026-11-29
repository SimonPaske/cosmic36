// Voice note → text, using the browser's speech recognition (Chrome, Edge,
// Safari). Only the transcribed text is kept — no audio is stored. The
// browser may send audio to its speech service (Google / Apple), so the first
// use shows a short privacy notice.

import { getLanguage, t } from "../i18n/index.js";
import { $ } from "../ui/dom.js";
import { showToast } from "../ui/toast.js";
import { showConfirm } from "../ui/confirm.js";

const LOCALES = { en: "en-US", es: "es-ES", de: "de-DE", fr: "fr-FR", ru: "ru-RU", lt: "lt-LT" };

export function speechSupported() {
  return typeof window !== "undefined" && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

/** Speech locale: the device locale if it matches the app language, else a default for it. */
export function speechLocale(lang = getLanguage()) {
  const device = (navigator.languages || [navigator.language]).find((tag) => String(tag).toLowerCase().split("-")[0] === lang);
  return device || LOCALES[lang] || "en-US";
}

/** Join a new phrase onto existing text with sensible spacing. */
export function appendPhrase(existing, phrase) {
  const add = String(phrase || "").trim();
  if (!add) return existing;
  if (!existing) return add;
  const sep = /\s$/.test(existing) ? "" : /[.!?…]$/.test(existing.trim()) ? " " : existing.endsWith("\n") ? "" : " ";
  return existing + sep + add;
}

export function initVoice(state, { saveSettings }) {
  const btn = $("micBtn");
  const label = $("micLabel");
  const live = $("micLive");
  const noteBox = $("noteBox");
  if (!btn || !noteBox) return;
  if (!speechSupported()) {
    btn.hidden = true;
    return;
  }
  btn.hidden = false;

  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;
  let listening = false;

  function setUi(on) {
    listening = on;
    btn.classList.toggle("isListening", on);
    btn.setAttribute("aria-pressed", String(on));
    if (label) label.textContent = on ? t("voice.stop") : t("voice.start");
    if (live) {
      live.hidden = !on;
      live.textContent = on ? t("voice.listening") : "";
    }
  }

  function commit(phrase) {
    noteBox.value = appendPhrase(noteBox.value, phrase);
    // Same path as typing: autosave, auto-mark, pattern start detection.
    noteBox.dispatchEvent(new Event("input", { bubbles: true }));
    // Not focused (e.g. the mic button was tapped): save now, so a re-render
    // can't replace the box with the older stored text.
    if (document.activeElement !== noteBox) noteBox.dispatchEvent(new Event("blur"));
  }

  function stop() {
    if (recognition) {
      try {
        recognition.stop();
      } catch {
        // already stopped
      }
    }
    setUi(false);
  }

  function start() {
    recognition = new Recognition();
    recognition.lang = speechLocale();
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) commit(result[0].transcript);
        else interim += result[0].transcript;
      }
      if (live) live.textContent = interim ? `${t("voice.listening")} ${interim}` : t("voice.listening");
    };
    recognition.onerror = (event) => {
      const kind = event.error;
      if (kind === "aborted") return;
      const key = kind === "not-allowed" || kind === "service-not-allowed"
        ? "voice.err.blocked"
        : kind === "no-speech"
          ? "voice.err.noSpeech"
          : kind === "network"
            ? "voice.err.network"
            : kind === "language-not-supported"
              ? "voice.err.language"
              : "voice.err.generic";
      showToast(t(key), "warn");
      setUi(false);
    };
    recognition.onend = () => setUi(false);

    try {
      recognition.start();
      setUi(true);
    } catch {
      showToast(t("voice.err.generic"), "warn");
      setUi(false);
    }
  }

  btn.addEventListener("click", async () => {
    if (listening) {
      stop();
      return;
    }
    if (!state.voiceNoticeSeen) {
      const ok = await showConfirm({
        title: t("voice.notice.title"),
        message: t("voice.notice.message"),
        confirmText: t("voice.notice.ok"),
        cancelText: t("common.cancel")
      });
      if (!ok) return;
      state.voiceNoticeSeen = true;
      saveSettings(state);
    }
    noteBox.focus();
    start();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && listening) stop();
  });

  setUi(false);
}
