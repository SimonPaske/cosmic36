// "How I felt": statistics from the daily check-in (energy 1–5 + one body
// word). Shows the current pattern or every stored pattern: a day-by-day
// colour strip, how often each body word came up, how energy was spread,
// and energy while sending vs receiving and by day type.

import { getDayType } from "../core/cycle.js";
import { listPatterns, getBucket } from "../core/pattern.js";
import { formatNumber, getLanguage, t } from "../i18n/index.js";
import { $ } from "../ui/dom.js";
import { openDialog, closeDialog, refreshFocusTrap } from "../ui/dialog.js";
import { BODY_WORDS } from "./checkin.js";

const DAYS = 36;

/** Check-ins of one bucket as [{ day, energy, body }], days 1..36 that have any. */
export function checkinsOf(bucket) {
  const out = [];
  for (let day = 1; day <= DAYS; day++) {
    const key = String(day);
    const energy = Number(bucket?.energy?.[key]) || 0;
    const body = BODY_WORDS.includes(bucket?.body?.[key]) ? bucket.body[key] : "";
    if (energy >= 1 && energy <= 5) out.push({ day, energy, body });
    else if (body) out.push({ day, energy: 0, body });
  }
  return out;
}

const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);

/** Totals over any number of check-in lists. Pure, so it can be unit-tested. */
export function summarize(lists) {
  const all = lists.flat();
  const energies = all.filter((c) => c.energy).map((c) => c.energy);
  const body = Object.fromEntries(BODY_WORDS.map((w) => [w, 0]));
  all.forEach((c) => c.body && (body[c.body] += 1));
  const energyCounts = [1, 2, 3, 4, 5].map((n) => energies.filter((e) => e === n).length);
  const energyWhere = (pred) => mean(all.filter((c) => c.energy && pred(c.day)).map((c) => c.energy));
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

const fmt = (v) =>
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

function strip(checkins, label, today) {
  const row = el("div", "feelStripRow");
  if (label) row.append(el("div", "feelStripLabel", label));
  const cells = el("div", "feelStrip");
  cells.setAttribute("role", "list");
  const byDay = new Map(checkins.map((c) => [c.day, c]));
  for (let day = 1; day <= DAYS; day++) {
    const c = byDay.get(day);
    const cell = el("span", `feelCell ${getDayType(day)}`);
    cell.setAttribute("role", "listitem");
    if (today && day > today) cell.classList.add("future");
    if (day === 19) cell.classList.add("phaseStart");
    const top = el("span", "feelCellEnergy");
    const bottom = el("span", "feelCellBody");
    if (c?.energy) top.dataset.value = String(c.energy);
    if (c?.body) bottom.dataset.value = c.body;
    cell.append(top, bottom);
    const parts = [t("day.label", { day })];
    if (c?.energy) parts.push(t("checkin.energyValue", { n: c.energy }));
    if (c?.body) parts.push(t(`checkin.word.${c.body}`));
    if (!c) parts.push(t("feel.noCheckin"));
    cell.setAttribute("aria-label", parts.join(", "));
    cell.title = parts.join(" · ");
    cells.append(cell);
  }
  row.append(cells);
  return row;
}

function insight(s) {
  if (s.send == null || s.receive == null) return "";
  const diff = s.receive - s.send;
  if (Math.abs(diff) < 0.3) return t("feel.insight.even");
  return diff > 0 ? t("feel.insight.receive") : t("feel.insight.send");
}

export function renderFeelings(state, store, scope) {
  const body = $("feelBody");
  if (!body) return;
  body.replaceChildren();

  const patterns = state.dobStr ? listPatterns(store, state.dobStr, state.mode) : [];
  const current = state.dayInCycle != null && state.cycle ? [{ no: null, checkins: checkinsOf(state.cycle), today: state.dayInCycle }] : [];
  const rows =
    scope === "all"
      ? patterns
          .map((p) => ({ no: p.no, checkins: checkinsOf(state.cycleKey === p.key ? state.cycle : getBucket(store, p.key)), today: state.cycleKey === p.key ? state.dayInCycle : null }))
          .filter((r) => r.checkins.length)
          .reverse()
      : current;
  const s = summarize(rows.map((r) => r.checkins));

  if (!s.days) {
    body.append(el("p", "feelEmpty", t("feel.empty")));
    return;
  }

  const stats = el("div", "feelStats");
  stats.append(
    stat(t("feel.days"), formatNumber(s.days)),
    stat(t("feel.avgEnergy"), fmt(s.avg)),
    stat(t("feel.mostOften"), s.top ? t(`checkin.word.${s.top}`) : "—", s.top || undefined)
  );
  body.append(stats);

  const note = insight(s);
  if (note) body.append(el("p", "feelInsight", note));

  // Day by day
  const days = el("section", "feelSection");
  const head = el("div", "feelSectionHead");
  head.append(el("h3", "feelSectionTitle", t("feel.daysTitle")), el("span", "tiny", t("feel.legend")));
  days.append(head);
  rows.forEach((r) => days.append(strip(r.checkins, scope === "all" ? t("feel.patternRow", { n: r.no }) : "", r.today)));
  const phases = el("div", "feelPhaseLabels tiny");
  phases.append(el("span", "", t("energy.send")), el("span", "", t("energy.receive")));
  days.append(phases);
  body.append(days);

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
      stat(t("energy.send"), fmt(s.send)),
      stat(t("energy.receive"), fmt(s.receive)),
      stat(t("feel.type.anchor"), fmt(s.byType.anchor)),
      stat(t("feel.type.echo"), fmt(s.byType.echo)),
      stat(t("feel.type.light"), fmt(s.byType.light))
    );
    sec.append(el("div", "feelSubTitle tiny", t("feel.avgTitle")), avgs);
    body.append(sec);
  }
}

export function initFeelings(state, store) {
  const btn = $("feelBtn");
  const dialog = $("feelDialog");
  const close = $("feelClose");
  if (!btn || !dialog) return;
  let scope = "current";
  const scopeBtns = [...dialog.querySelectorAll("[data-feel-scope]")];

  function draw() {
    scopeBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.feelScope === scope)));
    renderFeelings(state, store, scope);
    refreshFocusTrap(dialog);
  }

  scopeBtns.forEach((b) =>
    b.addEventListener("click", () => {
      scope = b.dataset.feelScope;
      draw();
    })
  );
  btn.addEventListener("click", () => {
    // Open on "all" when there is nothing yet in the current pattern.
    scope = state.cycle && checkinsOf(state.cycle).length ? "current" : "all";
    openDialog(dialog, btn);
    draw();
  });
  close?.addEventListener("click", () => closeDialog(dialog, btn));
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeDialog(dialog, btn);
  });
}
