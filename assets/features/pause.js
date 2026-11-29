// One-minute pause: box breathing (4-4-4-4) for 4 rounds before writing.
// Optional and never automatic; anchor days just highlight the button.

import { getDayType } from "../core/cycle.js";
import { t } from "../i18n/index.js";
import { $ } from "../ui/dom.js";
import { openDialog, closeDialog } from "../ui/dialog.js";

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

export function initPause() {
  const btn = $("pauseBtn");
  const dialog = $("pauseDialog");
  const circle = $("breathCircle");
  const text = $("breathText");
  const count = $("breathCount");
  const skip = $("pauseSkip");
  if (!btn || !dialog || !circle || !text || !count || !skip) return;

  let timer = null;
  let elapsed = 0;

  function show() {
    if (elapsed >= PAUSE_TOTAL_SECONDS) {
      circle.dataset.phase = "done";
      text.textContent = t("pause.done");
      count.textContent = "";
      skip.textContent = t("pause.continue");
      return;
    }
    const phase = PHASES[Math.floor(elapsed / PHASE_SECONDS) % PHASES.length];
    circle.dataset.phase = phase;
    text.textContent = t(`pause.phase.${phase}`);
    count.textContent = t("pause.remaining", { s: PAUSE_TOTAL_SECONDS - elapsed });
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
    if (dialog.open) closeDialog(dialog, btn);
    const noteBox = $("noteBox");
    if (noteBox) noteBox.focus();
  }

  btn.addEventListener("click", () => {
    elapsed = 0;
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
