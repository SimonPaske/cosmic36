// One-minute pause: box breathing (4-4-4-4) for 4 rounds before writing.
// Optional and never automatic; anchor days just highlight the button.

import { getDayType } from "../core/cycle.js";
import { t } from "../i18n/index.js";
import { $ } from "../ui/dom.js";
import { openDialog, closeDialog } from "../ui/dialog.js";
import { createBreathFeedback, hapticsSupported, preloadBowlSample } from "./breath-feedback.js";

const PHASES = ["in", "hold", "out", "rest"];
const ROUNDS = 4;
// Box breathing (4-4-4-4) by default; on echo days a longer out-breath
// (4-2-6-2) for listening. Seconds per phase, in PHASES order.
export const BREATH_PATTERNS = { box: [4, 4, 4, 4], listen: [4, 2, 6, 2] };
const roundSeconds = (pattern) => pattern.reduce((a, b) => a + b, 0);
export const PAUSE_TOTAL_SECONDS = roundSeconds(BREATH_PATTERNS.box) * ROUNDS;

export function breathPatternFor(day) {
  return day != null && getDayType(day) === "echo" ? "listen" : "box";
}

/** Phase at second `elapsed` of a pattern: { phase, start } (start = phase begins now). */
export function phaseAt(pattern, elapsed) {
  let t = elapsed % roundSeconds(pattern);
  for (let i = 0; i < pattern.length; i++) {
    if (t < pattern[i]) return { phase: PHASES[i], start: t === 0, seconds: pattern[i] };
    t -= pattern[i];
  }
  return { phase: PHASES[0], start: true, seconds: pattern[0] };
}

export function renderPauseButton(state) {
  const btn = $("pauseBtn");
  if (!btn) return;
  const type = state.dayInCycle != null ? getDayType(state.dayInCycle) : null;
  btn.classList.toggle("isAnchor", type === "anchor");
  btn.classList.toggle("isEcho", type === "echo");
  btn.title = type === "anchor" ? t("pause.anchorHint") : type === "echo" ? t("pause.echoHint") : "";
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
  let pattern = BREATH_PATTERNS.box;
  let total = PAUSE_TOTAL_SECONDS;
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
    if (elapsed >= total) {
      cue("done");
      circle.dataset.phase = "done";
      text.textContent = t("pause.done");
      count.textContent = "";
      skip.textContent = t("pause.continue");
      return;
    }
    const { phase, start, seconds } = phaseAt(pattern, elapsed);
    circle.style.setProperty("--phase-s", `${seconds}s`);
    circle.dataset.phase = phase;
    // A new cue at every phase change (and again each round).
    if (start) {
      lastPhase = "";
      cue(phase);
    }
    text.textContent = t(`pause.phase.${phase}`);
    count.textContent = t("pause.remaining", { s: total - elapsed });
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
    pattern = BREATH_PATTERNS[breathPatternFor(state?.dayInCycle)];
    total = roundSeconds(pattern) * ROUNDS;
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
      if (elapsed >= total) {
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
