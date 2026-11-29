// One-minute pause: box breathing (4-4-4-4) for 4 rounds before writing.
// Optional and never automatic; anchor days just highlight the button.

import { getDayType } from "../core/cycle.js";
import { t } from "../i18n/index.js";
import { $ } from "../ui/dom.js";
import { openDialog, closeDialog } from "../ui/dialog.js";
import { createBreathFeedback, hapticsSupported, preloadBowlSample } from "./breath-feedback.js";

const PHASES = ["in", "hold", "out", "rest"];
const PHASE_SECONDS = 4;
const ROUNDS = 4;
export const PAUSE_TOTAL_SECONDS = PHASES.length * PHASE_SECONDS * ROUNDS;

export function renderPauseButton(state) {
  const btn = $("pauseBtn");
  if (!btn) return;
  const isAnchor = state.dayInCycle != null && getDayType(state.dayInCycle) === "anchor";
  btn.classList.toggle("isAnchor", isAnchor);
  btn.title = isAnchor ? t("pause.anchorHint") : "";
}

export function initPause(state, { saveSettings } = {}) {
  const btn = $("pauseBtn");
  const dialog = $("pauseDialog");
  const circle = $("breathCircle");
  const text = $("breathText");
  const count = $("breathCount");
  const skip = $("pauseSkip");
  if (!btn || !dialog || !circle || !text || !count || !skip) return;

  let timer = null;
  let elapsed = 0;
  let lastPhase = "";
  if (state?.breathSound !== false) preloadBowlSample();
  const feedback = createBreathFeedback();
  const hapticsBox = $("breathHaptics");
  const soundBox = $("breathSound");
  const hapticsWrap = $("breathHapticsWrap");
  if (hapticsWrap) hapticsWrap.hidden = !hapticsSupported();
  const prefs = () => ({ haptics: !!state?.breathHaptics && hapticsSupported(), sound: !!state?.breathSound });
  if (hapticsBox) {
    hapticsBox.checked = state?.breathHaptics !== false;
    hapticsBox.addEventListener("change", () => {
      state.breathHaptics = hapticsBox.checked;
      saveSettings?.(state);
      if (!hapticsBox.checked) navigator.vibrate?.(0);
    });
  }
  if (soundBox) {
    soundBox.checked = state?.breathSound !== false;
    soundBox.addEventListener("change", () => {
      state.breathSound = soundBox.checked;
      saveSettings?.(state);
      if (soundBox.checked) feedback.unlock(); // the tap itself unlocks audio
    });
  }

  function cue(phase) {
    if (phase === lastPhase) return;
    lastPhase = phase;
    feedback.cue(phase, prefs());
  }

  function show() {
    if (elapsed >= PAUSE_TOTAL_SECONDS) {
      cue("done");
      circle.dataset.phase = "done";
      text.textContent = t("pause.done");
      count.textContent = "";
      skip.textContent = t("pause.continue");
      return;
    }
    const phase = PHASES[Math.floor(elapsed / PHASE_SECONDS) % PHASES.length];
    circle.dataset.phase = phase;
    // A new cue at every phase change (and again each round).
    if (elapsed % PHASE_SECONDS === 0) {
      lastPhase = "";
      cue(phase);
    }
    text.textContent = t(`pause.phase.${phase}`);
    count.textContent = t("pause.remaining", { s: PAUSE_TOTAL_SECONDS - elapsed });
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
    feedback.stop();
    lastPhase = "";
    if (dialog.open) closeDialog(dialog, btn);
    const noteBox = $("noteBox");
    if (noteBox) noteBox.focus();
  }

  btn.addEventListener("click", () => {
    elapsed = 0;
    lastPhase = "";
    if (prefs().sound) feedback.unlock();
    skip.textContent = t("pause.skip");
    circle.dataset.phase = "start";
    openDialog(dialog, btn);
    // Let the start size paint first, so the first "breathe in" animates.
    requestAnimationFrame(() => requestAnimationFrame(show));
    timer = setInterval(() => {
      elapsed += 1;
      show();
      if (elapsed >= PAUSE_TOTAL_SECONDS) {
        clearInterval(timer);
        timer = null;
      }
    }, 1000);
  });

  skip.addEventListener("click", stop);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    stop();
  });
}
