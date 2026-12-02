// "How I felt": statistics from the daily check-in (energy 1–5 + one body
// word). Periods: this pattern, last 7 / 30 / 365 days, everything, or a
// custom date range. Every check-in is placed on its calendar day (abs day =
// days since birth), so periods can cross patterns and pre-pattern days.

import { getDayType } from "../core/cycle.js";
import { listPatterns, getBucket, preKey, absToDate, absToYMD, ymdToAbs } from "../core/pattern.js";
import { formatDate, formatNumber, getLanguage, t } from "../i18n/index.js";
import { $ } from "../ui/dom.js";
import { openDialog, closeDialog, refreshFocusTrap } from "../ui/dialog.js";
import { BODY_WORDS } from "./checkin.js";
import { ECHO_ANSWERS } from "./day-action.js";

const DAYS = 36;
export const PERIODS = ["pattern", "week", "month", "year", "all", "custom"];
const PERIOD_DAYS = { week: 7, month: 30, year: 365 };

/** One check-in from a bucket day, or null if the day has none. */
function readDay(bucket, key) {
  const energy = Number(bucket?.energy?.[key]) || 0;
  const body = BODY_WORDS.includes(bucket?.body?.[key]) ? bucket.body[key] : "";
  if (!(energy >= 1 && energy <= 5) && !body) return null;
  return { energy: energy >= 1 && energy <= 5 ? energy : 0, body };
}

/** Check-ins of one pattern bucket as [{ day, energy, body }], days 1..36. */
export function checkinsOf(bucket) {
  const out = [];
  for (let day = 1; day <= DAYS; day++) {
    const c = readDay(bucket, String(day));
    if (c) out.push({ day, ...c });
  }
  return out;
}

/**
 * Every check-in for this DOB/mode as [{ abs, day, patternNo, energy, body }].
 * `day` is the personal pattern day (null for notes before a pattern started).
 * The live in-memory bucket wins over the stored copy.
 */
export function collectCheckins(state, store) {
  if (!state.dobStr) return [];
  const live = (key) => (state.cycleKey === key && state.cycle ? state.cycle : getBucket(store, key));
  const out = [];
  for (const p of listPatterns(store, state.dobStr, state.mode)) {
    checkinsOf(live(p.key)).forEach((c) => out.push({ ...c, abs: p.startAbs + c.day - 1, patternNo: p.no }));
  }
  const pre = live(preKey(state.dobStr, state.mode));
  Object.keys(pre?.energy || {}).concat(Object.keys(pre?.body || {})).forEach((key) => {
    const abs = Number(key);
    if (!Number.isInteger(abs) || out.some((c) => c.abs === abs)) return;
    const c = readDay(pre, key);
    if (c) out.push({ ...c, abs, day: null, patternNo: null });
  });
  return out.sort((a, b) => a.abs - b.abs);
}

const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);

/** Totals over a list of check-ins. Pure, so it can be unit-tested. */
export function summarize(list) {
  const all = list.flat();
  const energies = all.filter((c) => c.energy).map((c) => c.energy);
  const body = Object.fromEntries(BODY_WORDS.map((w) => [w, 0]));
  all.forEach((c) => c.body && (body[c.body] += 1));
  const energyCounts = [1, 2, 3, 4, 5].map((n) => energies.filter((e) => e === n).length);
  // Sending/receiving and day types only exist inside a pattern (day != null).
  const energyWhere = (pred) => mean(all.filter((c) => c.energy && c.day != null && pred(c.day)).map((c) => c.energy));
  const bodyTotal = Object.values(body).reduce((a, b) => a + b, 0);
  const top = bodyTotal ? BODY_WORDS.reduce((best, w) => (body[w] > body[best] ? w : best), BODY_WORDS[0]) : "";
  return {
    days: all.length,
    avg: mean(energies),
    send: energyWhere((d) => d <= 18),
    receive: energyWhere((d) => d > 18),
    byType: {
      anchor: energyWhere((d) => getDayType(d) === "anchor"),
      echo: energyWhere((d) => getDayType(d) === "echo"),
      light: energyWhere((d) => getDayType(d) === "light")
    },
    energyCounts,
    body,
    bodyTotal,
    top
  };
}

/** Abs-day range [from, to] for a period, or null for "pattern"/"all". */
export function periodRange(period, todayAbs, custom = {}) {
  if (PERIOD_DAYS[period]) return { from: todayAbs - PERIOD_DAYS[period] + 1, to: todayAbs };
  if (period === "custom" && custom.from != null && custom.to != null) {
    return custom.from <= custom.to ? { from: custom.from, to: custom.to } : { from: custom.to, to: custom.from };
  }
  return null;
}

/** Echo-day answers ("Did it come back?") as [{ key, abs, day, answer }]. */
export function collectEchoAnswers(state, store) {
  if (!state.dobStr) return [];
  const out = [];
  for (const p of listPatterns(store, state.dobStr, state.mode)) {
    const bucket = state.cycleKey === p.key && state.cycle ? state.cycle : getBucket(store, p.key);
    for (const [day, answer] of Object.entries(bucket?.returned || {})) {
      if (ECHO_ANSWERS.includes(answer)) out.push({ key: p.key, abs: p.startAbs + Number(day) - 1, day: Number(day), answer });
    }
  }
  return out;
}

function echoSection(echoes) {
  const sec = el("section", "feelSection");
  sec.append(el("h3", "feelSectionTitle", t("feel.echoes")));
  const counts = Object.fromEntries(ECHO_ANSWERS.map((a) => [a, echoes.filter((e) => e.answer === a).length]));
  const max = Math.max(...Object.values(counts));
  ECHO_ANSWERS.forEach((a) => sec.append(bar(t(`echo.answer.${a}`), counts[a], max, "echoBar", a)));
  return sec;
}

export const formatAvg = (v) =>
  v == null ? "—" : new Intl.NumberFormat(getLanguage(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function stat(label, value, swatch) {
  const box = el("div", "feelStat");
  const v = el("div", "feelStatValue", value);
  if (swatch) v.dataset.value = swatch;
  box.append(v, el("div", "feelStatLabel", label));
  return box;
}

/** One horizontal bar: label, coloured fill sized by share, count. */
function bar(label, count, max, className, value) {
  const row = el("div", `feelBar ${className}`);
  row.dataset.value = value;
  const track = el("div", "feelBarTrack");
  const fill = el("div", "feelBarFill");
  fill.style.width = `${max ? Math.round((count / max) * 100) : 0}%`;
  track.append(fill);
  row.append(el("span", "feelBarLabel", label), track, el("span", "feelBarCount", formatNumber(count)));
  return row;
}

function describe(c, heading) {
  const parts = [heading];
  if (c?.energy) parts.push(t("checkin.energyValue", { n: c.energy }));
  if (c?.body) parts.push(t(`checkin.word.${c.body}`));
  if (!c) parts.push(t("feel.noCheckin"));
  return parts.join(", ");
}

/**
 * A two-tone cell: energy colour on top, body colour below. `single` (tiny
 * year cells) shows one colour: energy, or the body word when there is none.
 */
function cell(c, className, label, { single = false } = {}) {
  const node = el("span", `feelCell ${className}`);
  node.setAttribute("role", "listitem");
  if (single) {
    const only = el("span", c?.energy ? "feelCellEnergy" : "feelCellBody");
    if (c?.energy) only.dataset.value = String(c.energy);
    else if (c?.body) only.dataset.value = c.body;
    node.append(only);
  } else {
    const top = el("span", "feelCellEnergy");
    const bottom = el("span", "feelCellBody");
    if (c?.energy) top.dataset.value = String(c.energy);
    if (c?.body) bottom.dataset.value = c.body;
    node.append(top, bottom);
  }
  node.setAttribute("aria-label", label);
  node.title = label.replaceAll(", ", " · ");
  return node;
}

/** 36 cells for one pattern (personal days). */
function patternStrip(checkins, label, today) {
  const row = el("div", "feelStripRow");
  if (label) row.append(el("div", "feelStripLabel", label));
  const cells = el("div", "feelStrip");
  cells.setAttribute("role", "list");
  const byDay = new Map(checkins.map((c) => [c.day, c]));
  for (let day = 1; day <= DAYS; day++) {
    const c = byDay.get(day);
    const node = cell(c, getDayType(day), describe(c, t("day.label", { day })));
    if (today && day > today) node.classList.add("future");
    if (day === 19) node.classList.add("phaseStart");
    cells.append(node);
  }
  row.append(cells);
  return row;
}

const mondayIndex = (date) => (date.getDay() + 6) % 7;

/** Calendar grid for a date range: weeks as rows (≤ 62 days) or a 7-row heatmap. */
function calendar(state, byAbs, from, to) {
  const wrap = el("div", "feelCalendar");
  const span = to - from + 1;
  const compact = span > 62;
  const grid = el("div", compact ? "feelHeat" : "feelMonth");
  grid.setAttribute("role", "list");
  const first = absToDate(state.dobStr, from);
  const weekdayFmt = new Intl.DateTimeFormat(getLanguage(), { weekday: "narrow" });
  if (!compact) {
    // Weekday header, Monday first.
    for (let i = 0; i < 7; i++) {
      const d = new Date(2024, 0, 1 + i); // 1 Jan 2024 is a Monday
      grid.append(el("span", "feelWeekday", weekdayFmt.format(d)));
    }
  }
  const lead = mondayIndex(first);
  // Heatmap: one column per week, all fitting the dialog width.
  if (compact) grid.style.gridTemplateColumns = `repeat(${Math.ceil((lead + span) / 7)}, 1fr)`;
  for (let i = 0; i < lead; i++) grid.append(el("span", "feelCell blank"));
  for (let abs = from; abs <= to; abs++) {
    const c = byAbs.get(abs);
    const date = absToDate(state.dobStr, abs);
    const label = describe(c, formatDate(date, { weekday: "short", day: "numeric", month: "short", year: span > 300 ? "numeric" : undefined }));
    const node = cell(c, abs > state.todayAbs ? "future" : "", label, { single: compact });
    if (abs === state.todayAbs) node.classList.add("isToday");
    if (!compact) node.append(el("span", "feelDate", String(date.getDate())));
    grid.append(node);
  }
  wrap.append(grid);
  const range = el("div", "feelRange tiny", `${formatDate(first, { day: "numeric", month: "short", year: "numeric" })} – ${formatDate(absToDate(state.dobStr, to), { day: "numeric", month: "short", year: "numeric" })}`);
  wrap.append(range);
  return wrap;
}

function insight(s) {
  if (s.send == null || s.receive == null) return "";
  const diff = s.receive - s.send;
  if (Math.abs(diff) < 0.3) return t("feel.insight.even");
  return diff > 0 ? t("feel.insight.receive") : t("feel.insight.send");
}

export function renderFeelings(state, store, view) {
  const body = $("feelBody");
  if (!body) return;
  body.replaceChildren();
  const { period, custom } = view;

  const all = collectCheckins(state, store);
  const current = state.dayInCycle != null && state.cycle ? checkinsOf(state.cycle) : [];
  const range = periodRange(period, state.todayAbs, custom);
  const list =
    period === "pattern" ? current : range ? all.filter((c) => c.abs >= range.from && c.abs <= range.to) : all;
  const s = summarize(list);
  const echoes = collectEchoAnswers(state, store).filter((e) =>
    period === "pattern" ? e.key === state.cycleKey : range ? e.abs >= range.from && e.abs <= range.to : true
  );

  if (period === "custom" && !range) {
    body.append(el("p", "feelEmpty", t("feel.pickDates")));
    return;
  }
  if (!s.days && !echoes.length) {
    body.append(el("p", "feelEmpty", period === "pattern" || period === "all" ? t("feel.empty") : t("feel.emptyPeriod")));
    return;
  }
  if (!s.days) {
    body.append(echoSection(echoes));
    return;
  }

  const stats = el("div", "feelStats");
  stats.append(
    stat(t("feel.days"), formatNumber(s.days)),
    stat(t("feel.avgEnergy"), formatAvg(s.avg)),
    stat(t("feel.mostOften"), s.top ? t(`checkin.word.${s.top}`) : "—", s.top || undefined)
  );
  body.append(stats);

  const note = insight(s);
  if (note) body.append(el("p", "feelInsight", note));

  // Day by day
  const days = el("section", "feelSection");
  const head = el("div", "feelSectionHead");
  const yearly = range && range.to - range.from + 1 > 62 && period !== "pattern" && period !== "all";
  head.append(el("h3", "feelSectionTitle", t("feel.daysTitle")), el("span", "tiny", t(yearly ? "feel.legendYear" : "feel.legend")));
  days.append(head);
  if (period === "pattern" || period === "all") {
    const rows =
      period === "pattern"
        ? [{ no: null, checkins: current, today: state.dayInCycle }]
        : listPatterns(store, state.dobStr, state.mode)
            .map((p) => ({ no: p.no, checkins: all.filter((c) => c.patternNo === p.no), today: state.cycleKey === p.key ? state.dayInCycle : null }))
            .filter((r) => r.checkins.length)
            .reverse();
    rows.forEach((r) => days.append(patternStrip(r.checkins, period === "all" ? t("feel.patternRow", { n: r.no }) : "", r.today)));
    const phases = el("div", "feelPhaseLabels tiny");
    phases.append(el("span", "", t("energy.send")), el("span", "", t("energy.receive")));
    days.append(phases);
    const before = period === "all" ? all.filter((c) => c.day == null).length : 0;
    if (before) days.append(el("p", "tiny", t("feel.beforePattern", { count: before })));
  } else {
    days.append(calendar(state, new Map(list.map((c) => [c.abs, c])), range.from, range.to));
  }
  body.append(days);

  if (echoes.length) body.append(echoSection(echoes));

  // Body words
  if (s.bodyTotal) {
    const sec = el("section", "feelSection");
    sec.append(el("h3", "feelSectionTitle", t("checkin.body")));
    const max = Math.max(...Object.values(s.body));
    BODY_WORDS.slice()
      .sort((a, b) => s.body[b] - s.body[a])
      .forEach((w) => sec.append(bar(t(`checkin.word.${w}`), s.body[w], max, "body", w)));
    body.append(sec);
  }

  // Energy spread + averages
  if (s.avg != null) {
    const sec = el("section", "feelSection");
    sec.append(el("h3", "feelSectionTitle", t("checkin.energy")));
    const max = Math.max(...s.energyCounts);
    [5, 4, 3, 2, 1].forEach((n) => sec.append(bar(String(n), s.energyCounts[n - 1], max, "energy", String(n))));
    const avgs = el("div", "feelStats compact");
    avgs.append(
      stat(t("energy.send"), formatAvg(s.send)),
      stat(t("energy.receive"), formatAvg(s.receive)),
      stat(t("feel.type.anchor"), formatAvg(s.byType.anchor)),
      stat(t("feel.type.echo"), formatAvg(s.byType.echo)),
      stat(t("feel.type.light"), formatAvg(s.byType.light))
    );
    sec.append(el("div", "feelSubTitle tiny", t("feel.avgTitle")), avgs);
    body.append(sec);
  }

  const how = el("details", "feelHow");
  how.append(el("summary", "", t("feel.how.title")), el("p", "tiny", t("feel.how.text")));
  body.append(how);
}

/** Header chip next to the hours lived: average energy of the current pattern. */
export function renderEnergyChip(state) {
  const chip = $("energyChip");
  if (!chip) return;
  const energies = state.dayInCycle != null && state.cycle ? checkinsOf(state.cycle).filter((c) => c.energy).map((c) => c.energy) : [];
  const avg = mean(energies);
  chip.hidden = avg == null;
  if (avg == null) return;
  chip.dataset.level = String(Math.min(5, Math.max(1, Math.round(avg))));
  chip.querySelector(".energyChipText").textContent = t("chip.energy", { avg: formatAvg(avg) });
  chip.setAttribute("aria-label", t("chip.energyAria", { avg: formatAvg(avg), count: energies.length }));
}

export function initFeelings(state, store) {
  const btn = $("feelBtn");
  const dialog = $("feelDialog");
  const close = $("feelClose");
  if (!dialog) return { open() {} };
  const periodBtns = [...dialog.querySelectorAll("[data-feel-period]")];
  const customRow = $("feelCustom");
  const fromInput = $("feelFrom");
  const toInput = $("feelTo");
  const view = { period: "pattern", custom: {} };
  let opener = null;

  function draw() {
    periodBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.feelPeriod === view.period)));
    if (customRow) customRow.hidden = view.period !== "custom";
    view.custom = { from: ymdToAbs(state.dobStr, fromInput?.value), to: ymdToAbs(state.dobStr, toInput?.value) };
    renderFeelings(state, store, view);
    refreshFocusTrap(dialog);
  }

  periodBtns.forEach((b) =>
    b.addEventListener("click", () => {
      view.period = b.dataset.feelPeriod;
      if (view.period === "custom" && fromInput && toInput && !fromInput.value) {
        // Start the custom range as "the last 14 days"; easy to change.
        toInput.value = absToYMD(state.dobStr, state.todayAbs);
        fromInput.value = absToYMD(state.dobStr, state.todayAbs - 13);
      }
      draw();
    })
  );
  [fromInput, toInput].forEach((input) => input?.addEventListener("change", draw));

  function open(from) {
    opener = from || null;
    // Open on the pattern if it has check-ins; otherwise on everything.
    view.period = state.cycle && state.dayInCycle != null && checkinsOf(state.cycle).length ? "pattern" : "all";
    const today = absToYMD(state.dobStr, state.todayAbs);
    [fromInput, toInput].forEach((input) => input && (input.max = today));
    openDialog(dialog, opener);
    draw();
  }

  btn?.addEventListener("click", () => open(btn));
  // The header chip is re-rendered with the chip row, so listen on the row.
  $("chipRow")?.addEventListener("click", (event) => {
    const chip = event.target.closest?.("#energyChip");
    if (chip) open(chip);
  });
  close?.addEventListener("click", () => closeDialog(dialog, opener));
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeDialog(dialog, opener);
  });
  return { open };
}
