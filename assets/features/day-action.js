// Each day type gets one small job, built into the day card:
//   steady ("light" in code) → "Repeated ✓" + how many days until the next anchor/echo
//   anchor → one line "Today's action" + Done
//   echo   → the anchor's action + "Did it come back?" Returned / Partly / Not yet
//   Day 1  → pin the first sentence as the pattern's declaration
// Plus the kind line (◆ Anchor · Act …, ✦ milestone) and the pinned declaration.

import { ANCHORS, ECHOES } from "../core/constants.js";
import { getDayType, milestoneFor, nextSpecialDay, partnerDay } from "../core/cycle.js";
import { absToDate } from "../core/pattern.js";
import { formatDate, t } from "../i18n/index.js";
import { $ } from "../ui/dom.js";
import { showToast } from "../ui/toast.js";

export const ECHO_ANSWERS = ["yes", "partly", "no"];
const DECL_MAX = 160;

/** The pinned declaration, or the first real line of the Day 1 note. */
export function declarationOf(bucket) {
  const pinned = String(bucket?.declaration || "").trim();
  if (pinned) return pinned;
  const lines = String(bucket?.notes?.["1"] || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .filter((l) => !/[:：]$/.test(l)); // skip template labels like "Declaration (one sentence):"
  const first = lines[0] || "";
  return first.length > DECL_MAX ? `${first.slice(0, DECL_MAX).trimEnd()}…` : first;
}

/** Short date of a pattern day, e.g. "Sun, 20 Dec". */
function patternDate(state, day) {
  if (state.instanceStart == null || !state.dobStr) return "";
  const date = absToDate(state.dobStr, state.instanceStart + day - 1);
  return date ? formatDate(date, { weekday: "short", day: "numeric", month: "short" }) : "";
}

/** "◎ Echoes on Day 21 · Sun, 20 Dec" / "◆ Mirrors Day 3 · Wed, 2 Dec", or "". */
export function pairLine(state, day) {
  const partner = partnerDay(day);
  if (!partner) return "";
  const date = patternDate(state, partner);
  return getDayType(day) === "anchor"
    ? `◎ ${t("pair.echoesOn", { day: partner, date })}`
    : `◆ ${t("pair.mirrors", { day: partner, date })}`;
}

/** Next anchor or echo strictly after `day`: { kind, day, count } (count ≥ 1). */
export function nextSpecialAfter(day) {
  const from = day + 1 > 36 ? 1 : day + 1;
  const a = nextSpecialDay(from, ANCHORS);
  const e = nextSpecialDay(from, ECHOES);
  const pick = !a ? { kind: "echo", ...e } : !e ? { kind: "anchor", ...a } : a.inDays <= e.inDays ? { kind: "anchor", ...a } : { kind: "echo", ...e };
  return { kind: pick.kind, day: pick.day, count: pick.inDays + 1 };
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function button(label, className, onClick, { pressed = null } = {}) {
  const b = el("button", `btn ${className}`, label);
  b.type = "button";
  if (pressed != null) b.setAttribute("aria-pressed", String(pressed));
  b.addEventListener("click", onClick);
  return b;
}

/** The kind line above the day number: ◆ ANCHOR · ACT  ✦ TURN */
export function renderDayKind(state) {
  const box = $("dayKind");
  if (!box) return;
  box.replaceChildren();
  const day = state.dayInCycle;
  box.hidden = day == null;
  if (day == null) return;
  const type = getDayType(day);
  const tag = el("span", `kindTag ${type}`);
  tag.append(el("span", `dot ${type}`), document.createTextNode(t(`kind.${type}`)));
  box.append(tag);
  const milestone = milestoneFor(day);
  if (milestone) {
    const m = el("span", "kindTag milestone", `✦ ${t(`milestone.${milestone}`)}`);
    box.append(m);
  }
}

// ---- Declaration above the note --------------------------------------------
// One slim bar that unfolds to the full sentence. It opens by itself on the
// days that ask for it (every anchor and echo day, and Day 19 Receive) and
// stays folded on steady days. A tap overrides that for the rest of the day.
const DECL_OPEN_KEY = "cosmic36_decl_open_v1";

/** Should the declaration be open by default on this pattern day? */
export function declarationOpensOn(day) {
  if (day == null || day <= 1) return false;
  return getDayType(day) !== "light" || day === 19;
}

function todaysChoice(state) {
  try {
    const saved = JSON.parse(localStorage.getItem(DECL_OPEN_KEY) || "null");
    return saved && saved.key === `${state.cycleKey}|${state.dayKey}` ? !!saved.open : null;
  } catch {
    return null;
  }
}

function saveChoice(state, open) {
  try {
    localStorage.setItem(DECL_OPEN_KEY, JSON.stringify({ key: `${state.cycleKey}|${state.dayKey}`, open }));
  } catch {
    // Only a convenience.
  }
}

const noteHas = (text) => String($("noteBox")?.value || "").includes(text);

export function renderDeclaration(state) {
  const box = $("declBox");
  if (!box) return;
  const day = state.dayInCycle;
  const decl = day != null && day > 1 ? declarationOf(state.cycle) : "";
  box.hidden = !decl;
  if (!decl) return;
  const choice = todaysChoice(state);
  const open = choice ?? declarationOpensOn(day);
  const bar = $("declBar");
  const body = $("declBody");
  bar.setAttribute("aria-expanded", String(open));
  body.hidden = !open;
  $("declPeek").textContent = decl;
  $("declText").textContent = decl;
  const repeat = $("declRepeat");
  const added = noteHas(decl);
  repeat.textContent = added ? t("decl.repeated") : t("decl.repeat");
  repeat.disabled = added;
}

export function initDeclaration(state) {
  const bar = $("declBar");
  const repeat = $("declRepeat");
  if (!bar || !repeat) return;
  bar.addEventListener("click", () => {
    const open = bar.getAttribute("aria-expanded") !== "true";
    saveChoice(state, open);
    renderDeclaration(state);
  });
  // Put the sentence at the start of today's note, through the normal typing path.
  repeat.addEventListener("click", () => {
    const noteBox = $("noteBox");
    const decl = declarationOf(state.cycle);
    if (!noteBox || !decl || noteHas(decl)) return;
    noteBox.value = noteBox.value.trim() ? `${decl}\n\n${noteBox.value.trimStart()}` : decl;
    noteBox.dispatchEvent(new Event("input", { bubbles: true }));
    noteBox.dispatchEvent(new Event("blur"));
    renderDeclaration(state);
  });
  $("noteBox")?.addEventListener("input", () => renderDeclaration(state));
}

export function initDayAction(state, { persist, afterChange }) {
  const box = $("dayAction");
  if (!box) return { render() {} };
  let actionTimer = null;

  const isDone = () => !!state.cycle?.done?.[state.dayKey];
  const toggleMark = () => $("statusBtn")?.click();
  const markIfNeeded = () => {
    if (!isDone()) toggleMark();
  };

  function saveAction(value) {
    if (!state.cycle || !state.dayKey) return;
    const map = (state.cycle.action ||= {});
    const v = value.trim();
    if (v) map[state.dayKey] = v;
    else delete map[state.dayKey];
    persist();
    afterChange?.();
  }

  function steady(day) {
    const wrap = el("div", "dayActionRow");
    wrap.append(button(isDone() ? t("action.repeated") : t("action.repeat"), `actionMain light${isDone() ? " isOn" : ""}`, () => { toggleMark(); render(); }, { pressed: isDone() }));
    const next = nextSpecialAfter(day);
    const dots = el("div", "steadyDots");
    dots.setAttribute("aria-hidden", "true");
    for (let i = 0; i < next.count; i++) dots.append(el("span", `sd${i === 0 && isDone() ? " on" : ""}`));
    dots.append(el("span", `dot ${next.kind}`));
    const label = el("span", "steadyNext", next.count === 1 ? t(`steady.tomorrow.${next.kind}`) : t(`steady.next.${next.kind}`, { count: next.count }));
    const row = el("div", "steadyRow");
    row.append(dots, label);
    box.append(wrap, row);
  }

  function anchor(day) {
    const label = el("label", "actionLabel", t("action.label"));
    label.htmlFor = "actionInput";
    const input = el("input", "actionInput");
    input.id = "actionInput";
    input.type = "text";
    input.maxLength = 200;
    input.placeholder = t("action.placeholder");
    input.value = state.cycle?.action?.[state.dayKey] || "";
    input.addEventListener("input", () => {
      clearTimeout(actionTimer);
      actionTimer = setTimeout(() => saveAction(input.value), 600);
    });
    input.addEventListener("blur", () => {
      clearTimeout(actionTimer);
      if ((state.cycle?.action?.[state.dayKey] || "") !== input.value.trim()) saveAction(input.value);
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        input.blur();
      }
    });
    const row = el("div", "dayActionRow");
    row.append(button(isDone() ? t("action.doneOn") : t("action.done"), `actionMain anchor${isDone() ? " isOn" : ""}`, () => {
      clearTimeout(actionTimer);
      if (input.value.trim() !== (state.cycle?.action?.[state.dayKey] || "")) saveAction(input.value);
      toggleMark();
      render();
    }, { pressed: isDone() }));
    box.append(label, input, row, el("p", "pairLine", pairLine(state, day)));
  }

  function echo(day) {
    const anchorDay = partnerDay(day);
    const action = String(state.cycle?.action?.[String(anchorDay)] || "").trim();
    if (action) {
      box.append(el("div", "actionLabel", t("echo.action", { day: anchorDay })), el("blockquote", "echoQuote", action));
    }
    const q = el("div", "actionLabel", t("echo.q"));
    q.id = "echoQ";
    const group = el("div", "echoAnswers");
    group.setAttribute("role", "radiogroup");
    group.setAttribute("aria-labelledby", "echoQ");
    const current = state.cycle?.returned?.[state.dayKey] || "";
    ECHO_ANSWERS.forEach((answer) => {
      const b = button(t(`echo.answer.${answer}`), `echoAnswer${answer === current ? " isOn" : ""}`, () => {
        if (!state.cycle || !state.dayKey) return;
        const map = (state.cycle.returned ||= {});
        if (map[state.dayKey] === answer) delete map[state.dayKey];
        else map[state.dayKey] = answer;
        persist();
        if (map[state.dayKey]) markIfNeeded();
        afterChange?.();
        render();
      });
      b.dataset.answer = answer;
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(answer === current));
      group.append(b);
    });
    box.append(q, group, el("p", "pairLine", pairLine(state, day)));
  }

  function declare() {
    const pinned = String(state.cycle?.declaration || "").trim();
    const row = el("div", "dayActionRow");
    row.append(button(pinned ? t("decl.pinned") : t("decl.pin"), `actionMain milestone${pinned ? " isOn" : ""}`, () => {
      // Commit whatever is in the note box first, then pin its first line.
      const noteBox = $("noteBox");
      noteBox?.dispatchEvent(new Event("blur"));
      const bucket = { notes: { 1: noteBox ? noteBox.value : state.cycle?.notes?.["1"] } };
      const decl = declarationOf(bucket);
      if (!decl) {
        showToast(t("decl.needNote"), "warn");
        noteBox?.focus();
        return;
      }
      state.cycle.declaration = decl;
      persist();
      showToast(t("decl.saved"), "success");
      render();
    }, { pressed: !!pinned }));
    box.append(row);
    if (pinned) box.append(el("p", "pairLine", `✦ ${pinned}`));
  }

  let shown = "";

  function render() {
    // Never rebuild under the user's cursor (autosave re-renders the page).
    if (document.activeElement?.id === "actionInput") return;
    const day = state.dayInCycle;
    // Rebuild only when something shown here changed: a rebuild between
    // mousedown and click (e.g. the note box saving on blur) would swallow the tap.
    const c = state.cycle;
    const partner = day != null ? partnerDay(day) : null;
    const signature = JSON.stringify([
      state.cycleKey, day, state.instanceStart, !!c?.done?.[state.dayKey],
      c?.action?.[state.dayKey] || "", c?.returned?.[state.dayKey] || "", c?.declaration || "",
      partner ? c?.action?.[String(partner)] || "" : ""
    ]);
    if (signature === shown && box.childElementCount) return;
    shown = signature;
    box.replaceChildren();
    box.hidden = day == null || !state.cycle;
    if (box.hidden) return;
    const type = getDayType(day);
    box.className = `dayAction ${type}`;
    if (day === 1) declare();
    else if (type === "anchor") anchor(day);
    else if (type === "echo") echo(day);
    else steady(day);
  }

  return { render };
}
