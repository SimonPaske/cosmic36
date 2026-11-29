import { ANCHORS, ECHOES } from "../core/constants.js";
import { getDayType, getPhase, nextSpecialDay } from "../core/cycle.js";
import {
  absToLongDate,
  absToYMD,
  cosmicDayForAbs,
  emptyBucket,
  getBucket,
  patternNumber,
  resolveToday
} from "../core/pattern.js";
import { GUIDANCE, INSIGHTS, mindfulPrompt, mindfulTemplate } from "../core/content.js";
import { $ } from "../ui/dom.js";

export function setDoneUI(state, done) {
  const stateDot = $("stateDot");
  const statusBtn = $("statusBtn");
  const statusText = $("statusText");
  if (!stateDot || !statusBtn || !statusText) return;

  stateDot.classList.toggle("done", done);
  statusBtn.setAttribute("aria-pressed", String(done));
  statusText.textContent = state.gentle
    ? (done ? "Marked ✓" : "Not marked")
    : (done ? "Done ✓" : "Not done");
}

function setCardType(type) {
  const todayCard = $("todayCard");
  if (!todayCard) return;
  todayCard.classList.remove("light", "anchor", "echo");
  todayCard.classList.add(type);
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

    if (headerTitle) headerTitle.textContent = "Day — / 36";
    if (headerPhase) headerPhase.textContent = "Open Settings and enter your date of birth.";
    if (chipRow) chipRow.innerHTML = "";
    if (patternLine) {
      patternLine.textContent = "";
      patternLine.classList.remove("hasText");
    }
    if (bigDay) bigDay.innerHTML = "Day — <small>/ 36</small>";
    if (guidanceLine) guidanceLine.textContent = "—";
    if (hintLine) hintLine.textContent = "—";
    if (insightBox) insightBox.hidden = true;
    if (notePrompt) notePrompt.textContent = "Mindful note";
    if (noteBox) noteBox.value = "";
    setDoneUI(state, false);
    setCardType("light");
    if (detailsClose) detailsClose.hidden = true;
    if (subLine) subLine.textContent = "One screen. One day. One note.";
    if (extrasWrap) extrasWrap.hidden = true;
    state.cycle = null;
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
  const startsInText = nextStartIn === 1 ? "tomorrow" : `in ${nextStartIn} days`;

  const t = waiting ? "light" : getDayType(day);

  if (waiting) {
    if (headerTitle) headerTitle.textContent = `Your pattern starts ${startsInText}`;
    if (headerPhase) {
      headerPhase.textContent = `${nextStartLong} (cycle Day ${nextStartCosmic}) becomes your Day 1.`;
    }
    if (bigDay) {
      bigDay.innerHTML = nextStartIn === 1
        ? `Tomorrow <small class="bigDaySub">is your Day 1</small>`
        : `In ${nextStartIn} days <small class="bigDaySub">until your Day 1</small>`;
    }
  } else {
    const phase = getPhase(day);
    if (headerTitle) headerTitle.textContent = `Day ${day} / 36`;
    if (headerPhase) headerPhase.textContent = `${phase.name} • ${phase.desc}`;
    if (bigDay) bigDay.innerHTML = `Day ${day} <small>/ 36</small>`;
  }
  setCardType(t);

  if (detailsClose) detailsClose.hidden = day !== 36;

  let specialChip = "";
  if (!waiting) {
    const nextA = nextSpecialDay(day, ANCHORS);
    const nextE = nextSpecialDay(day, ECHOES);
    const nextSpecial =
      (nextA && nextE)
        ? (nextA.inDays <= nextE.inDays ? { kind: "anchor", ...nextA } : { kind: "echo", ...nextE })
        : (nextA ? { kind: "anchor", ...nextA } : (nextE ? { kind: "echo", ...nextE } : null));
    specialChip = nextSpecial
      ? `<span class="chip"><span class="dot ${nextSpecial.kind}"></span> Next ${nextSpecial.kind}: Day ${nextSpecial.day} (in ${nextSpecial.inDays}d)</span>`
      : "";
  }

  if (chipRow) {
    const typeChip = waiting
      ? ""
      : `<span class="chip"><span class="dot ${t}"></span> ${t === "light" ? "Light" : (t === "anchor" ? "Anchor" : "Echo")} day</span>`;
    chipRow.innerHTML = [
      typeChip,
      `<span class="chip">Cycle day ${meta.cosmicDay}</span>`,
      `<span class="chip">Days on Earth: ${state.daysLived.toLocaleString()}</span>`,
      `<span class="chip">Hours: ${state.hoursLived.toLocaleString()}</span>`,
      specialChip
    ].filter(Boolean).join("");
  }

  let patternMsg = "";
  if (meta.status === "provisional") {
    patternMsg = `Today is a pattern start day (cycle Day ${meta.cosmicDay}). Write your note to begin — today becomes your Day 1.`;
  } else if (waiting) {
    patternMsg = `Day 1: ${nextStartLong}. Notes you write before then are kept as “before pattern” notes.`;
  } else {
    patternMsg = `Pattern ${state.cycleIndex} • started ${state.cycleStartYMD} • next pattern start: cycle Day ${nextStartCosmic} — ${nextStartYMD} (in ${nextStartIn}d).`;
  }

  if (patternLine) {
    patternLine.textContent = patternMsg;
    patternLine.classList.toggle("hasText", !!patternMsg);
  }

  const showGuidance = state.density !== "silent";
  const showHint = state.density !== "silent";
  const showInsight = state.density === "supportive";

  if (guidanceLine) {
    guidanceLine.style.display = showGuidance ? "block" : "none";
    if (showGuidance) guidanceLine.textContent = (waiting ? `Your 36 days begin on ${nextStartLong}. Until then, write freely.` : (GUIDANCE[day] || "Stay with the rhythm."));
  }

  if (hintLine) {
    hintLine.style.display = showHint ? "block" : "none";
    if (showHint) {
      hintLine.textContent = waiting
        ? "Before your pattern: notice what is already moving."
        : t === "anchor"
          ? "Pressure day: keep it clean and exact."
          : t === "echo"
            ? "Mirror day: repeat and observe what returns."
            : "Light day: do the small repetition and breathe.";
    }
  }

  if (insightBox && insightLine) {
    if (showInsight) {
      insightBox.hidden = false;
      const idx = ((day || meta.cosmicDay) + state.daysLived) % INSIGHTS.length;
      insightLine.textContent = INSIGHTS[idx];
    } else {
      insightBox.hidden = true;
    }
  }

  if (notePrompt) notePrompt.textContent = mindfulPrompt(day || 1);

  if (noteBox) {
    const existing = state.cycle.notes?.[state.dayKey] || "";
    if (document.activeElement !== noteBox && noteBox.value !== existing) noteBox.value = existing;
    noteBox.placeholder = mindfulTemplate(day || 1).split("\n").slice(0, 3).join("\n");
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
