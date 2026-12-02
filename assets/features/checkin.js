// Daily check-in: energy (1–5) and one body word. Stored per day in the
// current bucket (bucket.energy / bucket.body), saved like any other entry.

import { t } from "../i18n/index.js";
import { $ } from "../ui/dom.js";

export const BODY_WORDS = ["tense", "calm", "open", "tired", "heavy", "light"];

let built = false;

function build(state, onChange) {
  const dots = $("energyDots");
  const words = $("bodyWords");
  if (!dots || !words) return false;

  for (let n = 1; n <= 5; n++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "energyDot";
    btn.dataset.value = String(n);
    btn.setAttribute("role", "radio");
    btn.textContent = String(n);
    btn.addEventListener("click", () => onChange("energy", n));
    dots.appendChild(btn);
  }
  BODY_WORDS.forEach((word) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "bodyWord";
    btn.dataset.value = word;
    btn.setAttribute("role", "radio");
    btn.addEventListener("click", () => onChange("body", word));
    words.appendChild(btn);
  });
  return true;
}

let unfolded = false;

/** Silent: the check-in folds into one line until tapped. */
function renderFold(state) {
  const row = $("checkinRow");
  const toggle = $("checkinToggle");
  if (!row || !toggle) return;
  const silent = state.density === "silent";
  const folded = silent && !unfolded;
  toggle.hidden = !silent;
  toggle.setAttribute("aria-expanded", String(!folded));
  row.classList.toggle("isFolded", folded);
}

export function renderCheckin(state) {
  const row = $("checkinRow");
  if (!row) return;
  row.hidden = !state.cycle || !state.dayKey;
  if (row.hidden) return;
  renderFold(state);

  const energy = Number(state.cycle.energy?.[state.dayKey] || 0);
  const body = state.cycle.body?.[state.dayKey] || "";
  document.querySelectorAll("#energyDots .energyDot").forEach((btn) => {
    const n = Number(btn.dataset.value);
    btn.classList.toggle("on", n <= energy);
    btn.setAttribute("aria-checked", String(n === energy));
    btn.setAttribute("aria-label", t("checkin.energyValue", { n }));
  });
  document.querySelectorAll("#bodyWords .bodyWord").forEach((btn) => {
    const word = btn.dataset.value;
    btn.textContent = t(`checkin.word.${word}`);
    btn.classList.toggle("on", word === body);
    btn.setAttribute("aria-checked", String(word === body));
  });
}

export function initCheckin(state, { persist, afterChange }) {
  if (built) return;
  $("checkinToggle")?.addEventListener("click", () => {
    unfolded = !unfolded;
    renderFold(state);
  });
  built = build(state, (field, value) => {
    if (!state.cycle || !state.dayKey) return;
    const map = (state.cycle[field] ||= {});
    // Tapping the current value again clears it.
    if (map[state.dayKey] === value) delete map[state.dayKey];
    else map[state.dayKey] = value;
    persist();
    renderCheckin(state);
    if (afterChange) afterChange();
  });
}
