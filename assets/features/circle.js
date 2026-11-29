// 36-day circle: one ring, Phase 1 (1–18) on the right half and Phase 2
// (19–36) on the left, with a line joining each anchor to its echo.

import { ANCHORS } from "../core/constants.js";
import { getDayType, getPhase } from "../core/cycle.js";
import { t } from "../i18n/index.js";

const SIZE = 320;
const C = SIZE / 2;
const R = 128;
const DOT = 12;
const SVG_NS = "http://www.w3.org/2000/svg";

/** Position of day d (1..36) on the ring, starting at the top, clockwise. */
export function dayPoint(day, radius = R) {
  const angle = ((day - 1) * 10 - 90) * (Math.PI / 180);
  return { x: C + radius * Math.cos(angle), y: C + radius * Math.sin(angle) };
}

function el(name, attrs = {}, text) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (text != null) node.textContent = text;
  return node;
}

export function renderCircle(container, state, { onSelectDay } = {}) {
  if (!container) return;
  const waiting = state.dayInCycle == null;
  const today = state.dayInCycle ?? 0;
  const cycle = (!waiting && state.cycle) || {};
  const todayPair = ANCHORS.has(today) ? today : (today > 18 && ANCHORS.has(today - 18) ? today - 18 : null);

  const svg = el("svg", {
    viewBox: `0 0 ${SIZE} ${SIZE}`,
    class: `circleSvg${waiting ? " isWaiting" : ""}`,
    role: "group",
    "aria-label": t("circle.aria")
  });

  // Halves: sending (right) and receiving (left).
  svg.appendChild(el("path", { class: "circleHalf send", d: `M ${C} ${C - R - 22} A ${R + 22} ${R + 22} 0 0 1 ${C} ${C + R + 22}` }));
  svg.appendChild(el("path", { class: "circleHalf receive", d: `M ${C} ${C + R + 22} A ${R + 22} ${R + 22} 0 0 1 ${C} ${C - R - 22}` }));
  svg.appendChild(el("circle", { class: "circleRing", cx: C, cy: C, r: R }));

  // Anchor ↔ echo lines (diameters: day d and d + 18 sit opposite each other).
  for (const anchor of ANCHORS) {
    const a = dayPoint(anchor, R - DOT);
    const b = dayPoint(anchor + 18, R - DOT);
    svg.appendChild(el("line", { class: `circlePair${anchor === todayPair ? " isActive" : ""}`, x1: a.x, y1: a.y, x2: b.x, y2: b.y }));
  }

  // Centre label over the crossing point.
  svg.appendChild(el("circle", { class: "circleCenter", cx: C, cy: C, r: 54 }));
  svg.appendChild(el("text", { class: "circleCenterDay", x: C, y: C - 2, "text-anchor": "middle" }, waiting ? "—" : t("day.label", { day: today })));
  svg.appendChild(
    el("text", { class: "circleCenterPhase", x: C, y: C + 18, "text-anchor": "middle" }, waiting ? t("circle.waiting") : (getPhase(today).name.split(":").slice(1).join(":").trim() || getPhase(today).name))
  );

  for (let d = 1; d <= 36; d++) {
    const p = dayPoint(d);
    const type = getDayType(d);
    const key = String(d);
    const isDone = !!cycle.done?.[key];
    const hasNote = !!String(cycle.notes?.[key] || "").trim();
    const classes = ["circleDay", type];
    if (d === today) classes.push("today");
    if (d < today) classes.push("past");
    if (d > today) classes.push("future");
    if (isDone) classes.push("done");
    if (waiting && d === 1) classes.push("upcomingStart");

    const label = [t("day.label", { day: d }), t(`badge.${type}`), d === today && t("aria.today"), isDone && t("aria.marked"), hasNote && t("aria.note")]
      .filter(Boolean)
      .join(", ");
    const g = el("g", { class: classes.join(" "), role: "button", tabindex: 0, "aria-label": label });
    g.appendChild(el("circle", { class: "circleDot", cx: p.x, cy: p.y, r: DOT }));
    g.appendChild(el("text", { class: "circleNum", x: p.x, y: p.y + 3.5, "text-anchor": "middle" }, key));
    if (hasNote) g.appendChild(el("circle", { class: "circleNote", cx: p.x + DOT * 0.72, cy: p.y - DOT * 0.72, r: 3 }));

    const select = () => onSelectDay && onSelectDay(d);
    g.addEventListener("click", select);
    g.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        select();
      }
    });
    svg.appendChild(g);
  }

  container.replaceChildren(svg);
}
