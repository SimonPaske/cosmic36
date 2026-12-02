import { getDayType, getPhase, milestoneFor } from "../core/cycle.js";
import { nextSpecialAfter } from "./day-action.js";
import {
  absToDate,
  absToLongDate,
  absToYMD,
  cosmicDayForAbs,
  emptyBucket,
  getBucket,
  patternNumber,
  resolveToday
} from "../core/pattern.js";
import { guidanceFor, mindfulPrompt, mindfulTemplate, quoteFor } from "../core/content.js";
import { formatDate, formatNumber, t } from "../i18n/index.js";
import { $ } from "../ui/dom.js";

export function setDoneUI(state, done) {
  const stateDot = $("stateDot");
  const statusBtn = $("statusBtn");
  const statusText = $("statusText");
  if (!stateDot || !statusBtn || !statusText) return;

  stateDot.classList.toggle("done", done);
  statusBtn.setAttribute("aria-pressed", String(done));
  statusText.textContent = state.gentle
    ? (done ? t("status.marked") : t("status.notMarked"))
    : (done ? t("status.done") : t("status.notDone"));
}

function setCardType(type, milestone = null) {
  const todayCard = $("todayCard");
  if (!todayCard) return;
  todayCard.classList.remove("light", "anchor", "echo", "milestone");
  todayCard.classList.add(type);
  if (milestone) todayCard.classList.add("milestone");
  if (milestone) todayCard.dataset.milestone = milestone;
  else delete todayCard.dataset.milestone;
}

export function renderMain(state, store) {
  const subLine = $("subLine");
  const headerTitle = $("headerTitle");
  const headerPhase = $("headerPhase");
  const chipRow = $("chipRow");
  const patternLine = $("patternLine");
  const bigDay = $("bigDay");
  const guidanceLine = $("guidanceLine");
  const hintLine = $("hintLine");
  const insightBox = $("insightBox");
  const insightLine = $("insightLine");
  const notePrompt = $("notePrompt");
  const noteBox = $("noteBox");
  const extrasWrap = $("extrasWrap");
  const detailsClose = $("detailsClose");
  const intentionBox = $("intentionBox");
  const reflectionBox = $("reflectionBox");
  const cycleLessonBox = $("cycleLessonBox");
  const cycleCarryBox = $("cycleCarryBox");
  const cycleReleaseBox = $("cycleReleaseBox");

  const meta = resolveToday(store, state.dobStr, state.mode);
  if (!meta) {
    state.autoMarked = false;
    state.patternStatus = null;
    state.cycleKey = null;
    state.dayKey = null;

    if (headerTitle) headerTitle.textContent = `${t("day.label", { day: "—" })} / 36`;
    if (headerPhase) headerPhase.textContent = t("header.noDob");
    if (chipRow) chipRow.innerHTML = "";
    if (patternLine) {
      patternLine.textContent = "";
      patternLine.classList.remove("hasText");
    }
    if (bigDay) bigDay.innerHTML = `${t("day.label", { day: "—" })} <small>/ 36</small>`;
    if (guidanceLine) guidanceLine.textContent = "—";
    if (hintLine) hintLine.textContent = "—";
    if (insightBox) insightBox.hidden = true;
    if (notePrompt) notePrompt.textContent = t("note.prompt");
    if (noteBox) noteBox.value = "";
    setDoneUI(state, false);
    setCardType("light");
    if (detailsClose) detailsClose.hidden = true;
    if (subLine) subLine.textContent = t("header.subLine");
    if (extrasWrap) extrasWrap.hidden = true;
    state.cycle = null;
    delete document.documentElement.dataset.dayType;
    return false;
  }

  // `dayInCycle` / `cycle` are the user's personal pattern day and its bucket.
  // The cosmic (DOB-based) cycle day is kept separately in `cosmicDay`.
  state.daysLived = meta.daysLived;
  state.hoursLived = meta.hoursLived;
  state.todayAbs = meta.todayAbs;
  state.cosmicDay = meta.cosmicDay;
  state.patternStatus = meta.status;
  state.patternStartedToday = meta.startedToday;
  state.patternAutoStart = meta.autoStart;
  state.instanceStart = meta.instanceStart;
  state.nextStartAbs = meta.nextStartAbs;
  state.dayInCycle = meta.patternDay;
  state.cycleIndex = meta.instanceStart != null
    ? patternNumber(store, state.dobStr, state.mode, meta.instanceStart)
    : null;
  state.cycleStartYMD = meta.instanceStart != null ? absToYMD(state.dobStr, meta.instanceStart) : "";
  state.cycleKey = meta.bucketKey;
  state.dayKey = meta.dayKey;
  state.cycle = getBucket(store, meta.bucketKey);
  if (!state.cycle.close) state.cycle.close = emptyBucket().close;

  const waiting = meta.status === "waiting";
  const day = meta.patternDay;
  const nextStartIn = meta.nextStartAbs - meta.todayAbs;
  const nextStartYMD = absToYMD(state.dobStr, meta.nextStartAbs);
  const nextStartCosmic = cosmicDayForAbs(meta.nextStartAbs);
  const nextStartLong = absToLongDate(state.dobStr, meta.nextStartAbs);

  const dayType = waiting ? "light" : getDayType(day);

  const phaseShort = $("headerPhaseShort");
  const topSep = $("topSep");
  if (phaseShort) phaseShort.textContent = waiting ? "" : shortPhaseName(day);
  if (topSep) topSep.hidden = waiting;
  const todayCardEl = $("todayCard");
  if (todayCardEl) todayCardEl.classList.toggle("isWaiting", waiting);

  if (waiting) {
    if (headerTitle) {
      headerTitle.textContent = nextStartIn === 1
        ? t("waiting.titleTomorrow")
        : t("waiting.titleIn", { count: nextStartIn });
    }
    if (headerPhase) {
      headerPhase.textContent = t("waiting.phase", { date: nextStartLong, day: nextStartCosmic });
    }
    if (bigDay) {
      bigDay.innerHTML = nextStartIn === 1
        ? `${t("waiting.bigTomorrow")} <small class="bigDaySub">${t("waiting.bigTomorrowSub")}</small>`
        : `${t("waiting.bigIn", { count: nextStartIn })} <small class="bigDaySub">${t("waiting.bigInSub")}</small>`;
    }
  } else {
    const phase = getPhase(day);
    if (headerTitle) headerTitle.textContent = `${t("day.label", { day })} / 36`;
    if (headerPhase) headerPhase.textContent = `${phase.name} • ${phase.desc}`;
    if (bigDay) bigDay.innerHTML = `${t("day.label", { day })} <small>/ 36</small>`;
  }
  const milestone = waiting ? null : milestoneFor(day);
  setCardType(dayType, milestone);
  document.documentElement.dataset.dayType = waiting ? "waiting" : dayType;

  if (detailsClose) detailsClose.hidden = day !== 36;
  // Day 36 (Close) shows Lesson / Carry / Release to everyone, also in Compact.
  const closeOnly = day === 36 && state.experience !== "complete";
  if (extrasWrap) extrasWrap.hidden = state.experience !== "complete" && !closeOnly;
  ["detailsIntention", "detailsReflection"].forEach((id) => {
    const el = $(id);
    if (el) el.hidden = closeOnly;
  });
  if (closeOnly && detailsClose) detailsClose.setAttribute("open", "");

  // The strip under the top bar says what's next (never "in 0d" on the day itself).
  const stripNext = $("stripNext");
  if (stripNext) {
    if (waiting) stripNext.textContent = t("strip.waiting", { date: nextStartLong });
    else {
      const next = nextSpecialAfter(day);
      stripNext.innerHTML = `<span class="dot ${next.kind}"></span> ${t(`chip.next.${next.kind}`, { day: next.day, count: next.count })}`;
    }
  }

  if (chipRow) {
    // Facts under "Your pattern" (the day type and what's next live in the card and the strip).
    chipRow.innerHTML = [
      `<span class="chip">${t("chip.cycleDay", { day: meta.cosmicDay })}</span>`,
      `<span class="chip">${t("chip.daysOnEarth", { n: formatNumber(state.daysLived) })}</span>`,
      `<span class="chip">${t("chip.hours", { n: formatNumber(state.hoursLived) })}</span>`,
      // Filled in by renderEnergyChip (feelings.js); hidden until there is a check-in.
      `<button type="button" class="chip energyChip" id="energyChip" hidden><span class="energyChipDot" aria-hidden="true"></span><span class="energyChipText"></span></button>`
    ].filter(Boolean).join("");
  }

  let patternMsg = "";
  if (meta.status === "provisional") {
    patternMsg = t("pattern.provisional", { day: meta.cosmicDay });
  } else if (waiting) {
    patternMsg = t("pattern.waiting", { date: nextStartLong });
  } else {
    patternMsg = t("pattern.active", { n: state.cycleIndex, started: state.cycleStartYMD, day: nextStartCosmic, date: nextStartYMD, count: nextStartIn });
  }

  if (patternLine) {
    patternLine.textContent = patternMsg;
    patternLine.classList.toggle("hasText", !!patternMsg);
  }

  const density = state.density || "minimal";
  const supportive = density === "supportive";
  const showGuidance = density !== "silent";
  // Supportive's "why today" replaces the one-line hint; Minimal keeps it for milestones.
  const showHint = density !== "silent" && (waiting || (!supportive && !!milestone));
  // Quote of the day: near the writing in Supportive, at the end in Minimal, none in Silent.
  const showInsight = density !== "silent";
  if (insightBox) {
    const slot = $(supportive ? "quoteSlotWriting" : "quoteSlotEnd");
    if (slot && insightBox.parentElement !== slot) slot.appendChild(insightBox);
  }
  renderWhy(state, { waiting, day, milestone, dayType, show: supportive && !waiting });
  renderStarters(state, { show: supportive && !waiting, dayType });

  // The swipe hint is for learning: only until a few days have been marked.
  const swipeHint = $("swipeHint");
  if (swipeHint) {
    const marks = Object.values(state.cycle?.done || {}).filter(Boolean).length;
    swipeHint.hidden = density === "silent" || marks >= 5;
  }

  if (guidanceLine) {
    guidanceLine.style.display = showGuidance ? "block" : "none";
    if (showGuidance) guidanceLine.textContent = (waiting ? t("guidance.waiting", { date: nextStartLong }) : (guidanceFor(day) || t("guidance.fallback")));
  }

  if (hintLine) {
    hintLine.style.display = showHint ? "block" : "none";
    if (showHint) {
      hintLine.textContent = waiting
        ? t("hint.waiting")
        : milestone
          ? t(`hint.${milestone}`)
          : t(`hint.${dayType}`);
    }
  }

  if (insightBox && insightLine) {
    if (showInsight) {
      insightBox.hidden = false;
      insightLine.textContent = quoteFor(new Date());
    } else {
      insightBox.hidden = true;
    }
  }

  // Before a pattern the note is a free "before pattern" note, not Day 1's declaration.
  if (notePrompt) notePrompt.textContent = waiting ? t("note.waitingPrompt") : mindfulPrompt(day || 1);

  if (noteBox) {
    const existing = state.cycle.notes?.[state.dayKey] || "";
    if (document.activeElement !== noteBox && noteBox.value !== existing) noteBox.value = existing;
    noteBox.placeholder = waiting ? t("note.waitingPlaceholder") : mindfulTemplate(day || 1).split("\n").slice(0, 3).join("\n");
  }

  if (intentionBox) {
    const existing = state.cycle.intention?.[state.dayKey] || "";
    if (document.activeElement !== intentionBox && intentionBox.value !== existing) intentionBox.value = existing;
  }
  if (reflectionBox) {
    const existing = state.cycle.reflection?.[state.dayKey] || "";
    if (document.activeElement !== reflectionBox && reflectionBox.value !== existing) reflectionBox.value = existing;
  }

  if (cycleLessonBox && state.cycle.close) cycleLessonBox.value = state.cycle.close.lesson || "";
  if (cycleCarryBox && state.cycle.close) cycleCarryBox.value = state.cycle.close.carry || "";
  if (cycleReleaseBox && state.cycle.close) cycleReleaseBox.value = state.cycle.close.release || "";

  const done = !!state.cycle.done?.[state.dayKey];
  setDoneUI(state, done);
  state.autoMarked = done;

  const yearNow = $("yearNow");
  if (yearNow) yearNow.textContent = String(new Date().getFullYear());

  return true;
}

/** "Sending" / "Receiving" from "Phase 1: Sending". */
function shortPhaseName(day) {
  const name = getPhase(day).name;
  return name.includes(":") ? name.split(":").slice(1).join(":").trim() : name;
}

/** Supportive: a short "why today" under the guidance line. */
function renderWhy(state, { waiting, day, milestone, dayType, show }) {
  const el = $("whyLine");
  if (!el) return;
  el.hidden = !show;
  if (!show) return;
  let text;
  if (milestone === "declare") text = t("why.declare");
  else if (milestone === "turn") text = t("why.turn");
  else if (milestone === "receive") text = t("why.receive");
  else if (milestone === "close") text = t("why.close");
  else if (dayType === "anchor") {
    const date = state.instanceStart != null ? formatDate(absToDate(state.dobStr, state.instanceStart + day + 17), { weekday: "short", day: "numeric", month: "short" }) : "";
    text = t("why.anchor", { echo: day + 18, date });
  } else if (dayType === "echo") text = t("why.echo", { day, anchor: day - 18 });
  else {
    const next = nextSpecialAfter(day);
    text = `${t("why.light")} ${t(`why.next.${next.kind}`, { day: next.day })}`;
  }
  el.textContent = text;
}

/** Supportive: two starter questions under the note; a tap adds one to the note. */
function renderStarters(state, { show, dayType }) {
  const box = $("starters");
  if (!box) return;
  box.hidden = !show;
  if (!show) return;
  const kind = dayType === "anchor" || dayType === "echo" ? dayType : "light";
  if (box.dataset.kind === `${kind}|${getLanguageSafe()}`) return;
  box.dataset.kind = `${kind}|${getLanguageSafe()}`;
  box.replaceChildren();
  [1, 2].forEach((n) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "starter";
    b.textContent = t(`starter.${kind}.${n}`);
    b.addEventListener("click", () => {
      const noteBox = $("noteBox");
      if (!noteBox) return;
      const q = b.textContent;
      if (noteBox.value.includes(q)) return noteBox.focus();
      noteBox.value = noteBox.value.trim() ? `${noteBox.value.trimEnd()}\n\n${q}\n` : `${q}\n`;
      noteBox.dispatchEvent(new Event("input", { bubbles: true }));
      noteBox.focus();
      noteBox.setSelectionRange(noteBox.value.length, noteBox.value.length);
    });
    box.appendChild(b);
  });
}

function getLanguageSafe() {
  return document.documentElement.lang || "en";
}
