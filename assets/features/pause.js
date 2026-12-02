// One-minute pause: the "breathe bubble" (after Calm Sage's 1 Minute
// Breathing Exercise). A bubble grows as you breathe in and shrinks as you
// breathe out — no holds, nothing to count, think nothing. In 5 s, out 5 s,
// six breaths: one minute. Optional and never automatic.

import { getDayType } from "../core/cycle.js";
import { t } from "../i18n/index.js";
import { $ } from "../ui/dom.js";
import { openDialog, closeDialog } from "../ui/dialog.js";
import { createBreathFeedback, hapticsSupported, preloadBowlSample } from "./breath-feedback.js";

/** One breath: [phase, seconds]. Change the seconds here to retune the bubble. */
export const BREATH = [["in", 5], ["out", 5]];
const ROUNDS = 6;
const breathSeconds = BREATH.reduce((a, [, s]) => a + s, 0);
export const PAUSE_TOTAL_SECONDS = breathSeconds * ROUNDS;

/** Phase at second `elapsed`: { phase, start (phase begins now), seconds }. */
export function phaseAt(elapsed) {
  let t = elapsed % breathSeconds;
  for (const [phase, seconds] of BREATH) {
    if (t < seconds) return { phase, start: t === 0, seconds };
    t -= seconds;
  }
  return { phase: BREATH[0][0], start: true, seconds: BREATH[0][1] };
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
  const total = PAUSE_TOTAL_SECONDS;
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
    const { phase, start, seconds } = phaseAt(elapsed);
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
