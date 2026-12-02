import { CYCLE_DAYS } from "../core/constants.js";
import { getDayType, milestoneFor, partnerDay } from "../core/cycle.js";
import { isEntryKey } from "../core/pattern.js";
import { formatNumber, t } from "../i18n/index.js";
import { renderCircle } from "./circle.js";
import { $ } from "../ui/dom.js";

let progressBarEl = null;
let historyRowEl = null;
let streakNowEl = null;
let streakBestEl = null;
let markedCountEl = null;
let progressSectionEl = null;
let historySectionEl = null;

function ensureProgressBarMount() {
  if (progressBarEl && document.contains(progressBarEl)) return;
  progressBarEl = $("progressBar");
  historyRowEl = $("historyRow");
  streakNowEl = $("streakNow");
  streakBestEl = $("streakBest");
  markedCountEl = $("markedCount");
  progressSectionEl = $("progressSection");
  historySectionEl = $("historySection");
}

/** The thin 36-day strip under the top bar: past, today, anchors, echoes, milestones. */
export function renderStrip(state) {
  const strip = $("dayStrip");
  if (!strip) return;
  const today = state.dayInCycle ?? 0;
  const done = (today && state.cycle?.done) || {};
  let html = "";
  for (let d = 1; d <= CYCLE_DAYS; d++) {
    // Strip-only class names (s-*), so card styles like .today or .anchor never apply.
    const type = getDayType(d);
    const cls = [`s-${type === "light" ? "st" : type === "anchor" ? "an" : "ec"}`, d < today ? "s-past" : "", d === today ? "s-now" : "", done[String(d)] ? "s-done" : "", milestoneFor(d) ? "s-ms" : ""].filter(Boolean).join(" ");
    html += `<i class="${cls}"></i>`;
  }
  strip.innerHTML = html;
  strip.classList.toggle("isWaiting", !today);
}

/** Grid · Wheel · Rhythm tabs inside "Your pattern" (same setting as Settings → Progress view). */
export function initViewTabs(state, { saveSettings, onChange }) {
  const tabs = $("viewTabs");
  if (!tabs) return;
  tabs.addEventListener("click", (event) => {
    const tab = event.target.closest("[data-view]");
    if (!tab || tab.dataset.view === state.progressView) return;
    state.progressView = tab.dataset.view;
    saveSettings?.(state);
    const select = $("progressView");
    if (select) select.value = state.progressView;
    onChange?.();
  });
  tabs.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    const list = [...tabs.querySelectorAll("[data-view]")];
    const i = list.indexOf(document.activeElement);
    if (i < 0) return;
    const next = list[(i + (event.key === "ArrowRight" ? 1 : list.length - 1)) % list.length];
    next.focus();
    next.click();
  });
}

function renderTabs(view) {
  document.querySelectorAll("#viewTabs [data-view]").forEach((tab) => {
    const on = tab.dataset.view === view;
    tab.setAttribute("aria-selected", String(on));
    tab.tabIndex = on ? 0 : -1;
  });
}

export function renderProgressBar(state, store, { onSelectDay } = {}) {
  ensureProgressBarMount();
  const view = state.progressView || "overview";
  renderTabs(view);
  renderStrip(state);
  if (progressSectionEl && historySectionEl) {
    progressSectionEl.hidden = view === "history";
    historySectionEl.hidden = view !== "history";
  }
  if (!progressBarEl) return;
  const circleEl = $("progressCircle");
  progressBarEl.hidden = view === "circle";
  if (circleEl) {
    circleEl.hidden = view !== "circle";
    if (view === "circle") renderCircle(circleEl, state, { onSelectDay });
  }

  // Before a pattern starts the grid shows 36 upcoming days with nothing filled.
  const waiting = state.dayInCycle == null;
  const cycle = (!waiting && state.cycle) || { done: {}, notes: {}, intention: {}, reflection: {}, close: {} };
  const today = state.dayInCycle ?? 0;
  const frag = document.createDocumentFragment();

  for (let d = 1; d <= CYCLE_DAYS; d++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "dayBtn";

    const type = getDayType(d);
    btn.classList.add(type);

    const isToday = d === today;
    const isPast = d < today;
    const isDone = !!cycle.done[String(d)];
    const hasNote = !!(cycle.notes[String(d)] || "").trim();

    if (isToday) btn.classList.add("today");
    if (isPast) btn.classList.add("past");
    if (isDone) btn.classList.add("done");
    if (hasNote) btn.classList.add("hasNote");
    const isUpcomingStart = waiting && d === 1;
    if (isUpcomingStart) btn.classList.add("upcomingStart");
    const milestone = milestoneFor(d);
    if (milestone) btn.classList.add("milestone");
    // Today's anchor/echo partner glows, so the pair is visible on the grid.
    const partner = partnerDay(d);
    const isPartner = !waiting && today && partnerDay(today) === d;
    if (isPartner) btn.classList.add("partner");
    const pairText = partner ? t(type === "anchor" ? "aria.echoesOn" : "aria.mirrors", { day: partner }) : "";
    if (pairText) btn.title = pairText;

    btn.setAttribute(
      "aria-label",
      [
        t("day.label", { day: d }),
        t(`dayType.${type}`),
        milestone && t(`milestone.${milestone}`),
        pairText,
        isPartner && t("aria.partner"),
        isToday && t("aria.today"),
        isDone && t("aria.marked"),
        isUpcomingStart && t("aria.startsHere")
      ].filter(Boolean).join(", ")
    );

    btn.innerHTML = `
      <span class="dayNum">${d}</span>
      <span class="dayDots" aria-hidden="true">
        <span class="noteDot"></span>
        <span class="doneDot"></span>
      </span>
    `;

    btn.addEventListener("click", () => {
      if (!cycle) return;
      if (onSelectDay) onSelectDay(d);
    });

    frag.appendChild(btn);
  }

  progressBarEl.innerHTML = "";
  progressBarEl.appendChild(frag);

  if (historyRowEl && state.progressView === "history") {
    renderHistory(state, store, { onSelectDay });
  }
}

function computeCurrentStreak(state, today) {
  let streak = 0;
  let missRun = 0;
  for (let d = today; d >= 1; d--) {
    const marked = !!state.cycle?.done?.[String(d)];
    if (marked) {
      streak += 1;
      missRun = 0;
      continue;
    }
    missRun += 1;
    if (missRun >= 3) {
      break;
    }
  }
  return streak;
}

/** Longest run, by the same gentle rule as the current run: up to two missed
 *  days in a row are carried; the third resets it. So current ≤ best always. */
function computeBestStreak(state, today) {
  let best = 0;
  let run = 0;
  let missRun = 0;
  for (let d = 1; d <= today; d++) {
    if (state.cycle?.done?.[String(d)]) {
      run += 1;
      missRun = 0;
      if (run > best) best = run;
    } else {
      missRun += 1;
      if (missRun >= 3) run = 0;
    }
  }
  return Math.max(best, computeCurrentStreak(state, today));
}

function countWords(text) {
  return String(text || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

function formatDuration(ms) {
  const totalMinutes = Math.floor(ms / 60000);
  if (totalMinutes < 60) return t("duration.minutes", { m: totalMinutes });
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return t("duration.hours", { h, m });
}

function computeUsageStats(store) {
  if (!store) return { notesCount: 0, wordsCount: 0 };
  let notesCount = 0;
  let wordsCount = 0;
  for (const [key, cycle] of Object.entries(store)) {
    if (!isEntryKey(key) || !cycle) continue;
    const notes = cycle.notes || {};
    const intention = cycle.intention || {};
    const reflection = cycle.reflection || {};
    const close = cycle.close || {};
    for (const val of Object.values(notes)) {
      if ((val || "").trim()) notesCount += 1;
      wordsCount += countWords(val);
    }
    for (const val of Object.values(intention)) {
      if ((val || "").trim()) notesCount += 1;
      wordsCount += countWords(val);
    }
    for (const val of Object.values(reflection)) {
      if ((val || "").trim()) notesCount += 1;
      wordsCount += countWords(val);
    }
    for (const val of [close.lesson, close.carry, close.release]) {
      if ((val || "").trim()) notesCount += 1;
      wordsCount += countWords(val);
    }
  }
  return { notesCount, wordsCount };
}

function renderHistory(state, store, { onSelectDay } = {}) {
  if (!historyRowEl) return;
  const today = state.dayInCycle ?? 0;
  const doneCount = today ? Object.values(state.cycle?.done || {}).filter(Boolean).length : 0;

  const streakNow = computeCurrentStreak(state, today);
  const streakBest = computeBestStreak(state, today);
  if (streakNowEl) streakNowEl.textContent = t("streak.now", { n: streakNow });
  if (streakBestEl) streakBestEl.textContent = t("streak.best", { n: streakBest });
  if (markedCountEl) markedCountEl.textContent = t("streak.marked", { n: doneCount });
  const streakCountBig = $("streakCountBig");
  if (streakCountBig) streakCountBig.textContent = `${doneCount} / 36`; // days marked: a missed day never resets it
  const streakSub = $("streakSub");
  if (streakSub) {
    streakSub.textContent = streakNow >= 7 ? t("streak.fullWeek") : t("streak.keepRhythm");
  }
  const { notesCount, wordsCount } = computeUsageStats(store);
  const timeInApp = $("timeInApp");
  if (timeInApp) timeInApp.textContent = formatDuration(state.usageMs || 0);
  const wordsWritten = $("wordsWritten");
  if (wordsWritten) wordsWritten.textContent = formatNumber(wordsCount);
  const notesLeft = $("notesLeft");
  if (notesLeft) notesLeft.textContent = formatNumber(notesCount);

  const frag = document.createDocumentFragment();
  let missRun = 0;
  for (let d = today; d >= 1; d--) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "historyDayBtn";

    const type = getDayType(d);
    btn.classList.add(type);

    const isToday = d === today;
    const isPast = d < today;
    const isDone = !!state.cycle?.done?.[String(d)];
    const hasNote = !!(state.cycle?.notes?.[String(d)] || "").trim();

    if (isToday) btn.classList.add("today");
    if (isPast) btn.classList.add("past");
    if (isDone) btn.classList.add("done");
    if (hasNote) btn.classList.add("hasNote");

    btn.setAttribute(
      "aria-label",
      [t("day.label", { day: d }), isToday && t("aria.today"), isDone && t("aria.marked"), hasNote && t("aria.note")].filter(Boolean).join(", ")
    );

    btn.innerHTML = `
      <span class="historyDayNum">${t("day.short", { day: d })}</span>
      <span class="historyDayDots" aria-hidden="true">
        <span class="noteDot"></span>
        <span class="doneDot"></span>
      </span>
    `;

    btn.addEventListener("click", () => {
      if (!state.cycle) return;
      if (onSelectDay) onSelectDay(d);
    });

    frag.appendChild(btn);

    if (!isDone) {
      missRun += 1;
      if (missRun >= 3) break;
    } else {
      missRun = 0;
    }
  }

  historyRowEl.innerHTML = "";
  historyRowEl.appendChild(frag);
  renderEnergyLine(state);
}

/** 36-point energy line (1–5) with the two halves shaded: sending, then receiving. */
export function renderEnergyLine(state) {
  const box = $("energyLine");
  if (!box) return;
  const energy = state.dayInCycle != null ? state.cycle?.energy || {} : {};
  const points = Object.entries(energy)
    .map(([day, value]) => [Number(day), Number(value)])
    .filter(([day, value]) => day >= 1 && day <= 36 && value >= 1 && value <= 5)
    .sort((a, b) => a[0] - b[0]);
  box.hidden = points.length === 0;
  if (box.hidden) return;

  const W = 360, H = 96, top = 18, bottom = 82;
  const x = (day) => (day - 0.5) * (W / 36);
  const y = (value) => bottom - ((value - 1) / 4) * (bottom - top);
  // Break the line where days are missing, so gaps stay visible.
  const segments = [];
  points.forEach(([day, value], i) => {
    const point = `${x(day).toFixed(1)},${y(value).toFixed(1)}`;
    if (i > 0 && day === points[i - 1][0] + 1) segments[segments.length - 1].push(point);
    else segments.push([point]);
  });
  const avg = (from, to) => {
    const vals = points.filter(([d]) => d >= from && d <= to).map(([, v]) => v);
    return vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : "—";
  };
  box.innerHTML = `
    <div class="energyHead">
      <span>${t("energy.title")}</span>
      <span class="tiny">${t("energy.avg", { send: avg(1, 18), receive: avg(19, 36) })}</span>
    </div>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${t("energy.aria", { send: avg(1, 18), receive: avg(19, 36) })}">
      <rect class="energyHalf send" x="0" y="0" width="${W / 2}" height="${H}"></rect>
      <rect class="energyHalf receive" x="${W / 2}" y="0" width="${W / 2}" height="${H}"></rect>
      <text class="energyHalfLabel" x="6" y="12">${t("energy.send")}</text>
      <text class="energyHalfLabel" x="${W / 2 + 6}" y="12">${t("energy.receive")}</text>
      ${segments.map((seg) => (seg.length > 1 ? `<polyline class="energyPath" points="${seg.join(" ")}"></polyline>` : "")).join("")}
      ${points.map(([day, value]) => `<circle class="energyPoint" cx="${x(day).toFixed(1)}" cy="${y(value).toFixed(1)}" r="3"></circle>`).join("")}
    </svg>`;
}
