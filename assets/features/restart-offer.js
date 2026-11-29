// "Welcome back" offer: on a start window (cycle Day 1 or 18) after a quiet
// stretch, let a returning user make today Day 1 of a fresh pattern instead of
// landing mid-count. Ignoring it, tapping Continue, or simply writing keeps the
// current count.

import { restartOfferFor, setPatternStart } from "../core/pattern.js";
import { $ } from "../ui/dom.js";
import { showToast } from "../ui/toast.js";

const DISMISS_KEY = "cosmic36_restart_offer_v1";

function dismissToken(state) {
  return `${state.dobStr}|${state.mode}|${state.todayAbs}`;
}

function isDismissedToday(state) {
  try {
    return localStorage.getItem(DISMISS_KEY) === dismissToken(state);
  } catch {
    return false;
  }
}

function currentOffer(state, store) {
  if (!state.dobStr || state.todayAbs == null) return null;
  if (isDismissedToday(state)) return null;
  return restartOfferFor(store, state.dobStr, state.mode, {
    status: state.patternStatus,
    patternDay: state.dayInCycle,
    todayAbs: state.todayAbs,
    cosmicDay: state.cosmicDay,
    bucketKey: state.cycleKey,
    dayKey: state.dayKey,
    bucket: state.cycle
  });
}

export function renderRestartOffer(state, store) {
  const box = $("restartOffer");
  if (!box) return;
  const offer = currentOffer(state, store);
  box.hidden = !offer;
  if (!offer) return;

  const text = $("restartOfferText");
  const continueBtn = $("restartOfferContinue");
  if (text) {
    text.textContent =
      `Welcome back. Today is cycle Day ${offer.cosmicDay} — a pattern start day. ` +
      `Start a fresh pattern with today as Day 1, or continue at Day ${offer.currentDay} of your current pattern.`;
  }
  if (continueBtn) continueBtn.textContent = `Continue at Day ${offer.currentDay}`;
}

export function initRestartOffer(state, store, { render }) {
  const startBtn = $("restartOfferStart");
  const continueBtn = $("restartOfferContinue");

  if (startBtn) {
    startBtn.addEventListener("click", () => {
      if (!currentOffer(state, store)) return;
      setPatternStart(store, state.dobStr, state.mode, state.todayAbs, { auto: false });
      if (render) render();
      showToast("New pattern — Day 1", "success");
    });
  }

  if (continueBtn) {
    continueBtn.addEventListener("click", () => {
      try {
        localStorage.setItem(DISMISS_KEY, dismissToken(state));
      } catch {
        // Storage blocked: hidden for now, but it may reappear on the next render.
      }
      const box = $("restartOffer");
      if (box) box.hidden = true;
      if (render) render();
    });
  }
}
