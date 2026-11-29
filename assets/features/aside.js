import { $ } from "../ui/dom.js";
import { absToYMD } from "../core/pattern.js";

export function renderAside(state) {
  if (!state || state.layout !== "desktop") return;
  const asideText = $("asideText");
  const kv = $("kv");
  if (!asideText || !kv || !state.cycle) return;

  const waiting = state.dayInCycle == null;
  const doneCount = waiting ? 0 : Object.values(state.cycle.done || {}).filter(Boolean).length;
  const patternRow = waiting
    ? `<div class="row"><span>Pattern starts</span><b>${absToYMD(state.dobStr, state.nextStartAbs)}</b></div>`
    : `<div class="row"><span>Pattern started</span><b>${state.cycleStartYMD}</b></div>`;
  asideText.textContent = "Perspective metrics (not pressure).";
  kv.innerHTML = `
    <div class="row"><span>Total days on Earth</span><b>${state.daysLived.toLocaleString()}</b></div>
    <div class="row"><span>Total hours</span><b>${state.hoursLived.toLocaleString()}</b></div>
    <div class="row"><span>Marked this pattern</span><b>${doneCount} / 36</b></div>
    ${patternRow}
    <div class="row"><span>Cycle day</span><b>${state.cosmicDay} / 36</b></div>
  `;
}
