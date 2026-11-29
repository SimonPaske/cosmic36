import { $ } from "../ui/dom.js";
import { absToYMD } from "../core/pattern.js";
import { formatNumber, t } from "../i18n/index.js";

export function renderAside(state) {
  if (!state || state.layout !== "desktop") return;
  const asideText = $("asideText");
  const kv = $("kv");
  if (!asideText || !kv || !state.cycle) return;

  const waiting = state.dayInCycle == null;
  const doneCount = waiting ? 0 : Object.values(state.cycle.done || {}).filter(Boolean).length;
  const patternRow = waiting
    ? `<div class="row"><span>${t("aside.patternStarts")}</span><b>${absToYMD(state.dobStr, state.nextStartAbs)}</b></div>`
    : `<div class="row"><span>${t("aside.patternStarted")}</span><b>${state.cycleStartYMD}</b></div>`;
  asideText.textContent = t("aside.intro");
  kv.innerHTML = `
    <div class="row"><span>${t("aside.totalDays")}</span><b>${formatNumber(state.daysLived)}</b></div>
    <div class="row"><span>${t("aside.totalHours")}</span><b>${formatNumber(state.hoursLived)}</b></div>
    <div class="row"><span>${t("aside.markedThisPattern")}</span><b>${doneCount} / 36</b></div>
    ${patternRow}
    <div class="row"><span>${t("aside.cycleDay")}</span><b>${state.cosmicDay} / 36</b></div>
  `;
}
