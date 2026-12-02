// Each day type gets one small job, built into the day card:
//   steady ("light" in code) → "Repeated ✓" + how many days until the next anchor/echo
//   anchor → one line "Today's action" + Done
//   echo   → the anchor's action + "Did it come back?" Returned / Partly / Not yet
//   Day 1  → pin the first sentence as the pattern's declaration
// Plus the kind line (◆ Anchor · Act …, ✦ milestone) and the pinned declaration.

import { ANCHORS, ECHOES } from "../core/constants.js";
import { getDayType, milestoneFor, nextSpecialDay, partnerDay } from "../core/cycle.js";
import { absToDate, absToLongDate } from "../core/pattern.js";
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
// One slim bar that unfolds to the full sentence. Inside a pattern it opens by
// itself on the days that ask for it (every anchor and echo day, and Day 19)
// and stays folded on steady days; a tap overrides that for the rest of the
// day. Before a pattern it shows the sentence kept for Day 1 (or lets you
// write one now). On Day 1 itself the card's "Pin" button takes over.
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

const noteHas = (text) => !!text && String($("noteBox")?.value || "").includes(text);

/** What the bar shows today: { mode: "pattern" | "waiting" | null, text }. */
export function declarationView(state) {
  if (!state.dobStr || !state.cycle) return { mode: null, text: "" };
  const day = state.dayInCycle;
  if (day == null) return { mode: "waiting", text: String(state.pendingDeclaration || "").trim() };
  if (day <= 1) return { mode: null, text: "" };
  return { mode: "pattern", text: declarationOf(state.cycle) };
}

let editing = false;

export function renderDeclaration(state) {
  const box = $("declBox");
  if (!box) return;
  const { mode, text } = declarationView(state);
  box.hidden = !mode;
  if (!mode) return;
  const day = state.dayInCycle;
  const choice = todaysChoice(state);
  // Silent keeps it folded unless you open it yourself.
  const auto = mode === "pattern" && state.density !== "silent" ? declarationOpensOn(day) : false;
  const open = editing || (choice ?? auto);
  $("declBar").setAttribute("aria-expanded", String(open));
  $("declBody").hidden = !open;
  $("declPeek").textContent = text || t("decl.empty");
  $("declPeek").classList.toggle("isEmpty", !text);
  const shown = $("declText");
  shown.textContent = text;
  shown.hidden = !text || editing;
  $("declActions").hidden = editing || !text;
  $("declEdit").hidden = !editing && !!text;
  const repeat = $("declRepeat");
  const added = noteHas(text);
  repeat.textContent = added ? t("decl.repeated") : t("decl.repeat");
  repeat.disabled = added;
  $("declNote").textContent =
    mode === "waiting" && state.nextStartAbs != null
      ? t("decl.startsOn", { date: absToLongDate(state.dobStr, state.nextStartAbs) })
      : t("decl.pinnedOn");
}

export function initDeclaration(state, { persist, saveSettings }) {
  const bar = $("declBar");
  const repeat = $("declRepeat");
  const form = $("declEdit");
  const input = $("declInput");
  if (!bar || !repeat || !form || !input) return;

  bar.addEventListener("click", () => {
    const open = bar.getAttribute("aria-expanded") !== "true";
    if (!open) editing = false;
    saveChoice(state, open);
    renderDeclaration(state);
  });

  // Put the sentence at the start of today's note, through the normal typing path.
  repeat.addEventListener("click", () => {
    const noteBox = $("noteBox");
    const { text } = declarationView(state);
    if (!noteBox || !text || noteHas(text)) return;
    noteBox.value = noteBox.value.trim() ? `${text}\n\n${noteBox.value.trimStart()}` : text;
    noteBox.dispatchEvent(new Event("input", { bubbles: true }));
    noteBox.dispatchEvent(new Event("blur"));
    renderDeclaration(state);
  });

  $("declEditBtn")?.addEventListener("click", () => {
    editing = true;
    input.value = declarationView(state).text;
    renderDeclaration(state);
    input.focus();
  });

  $("declCancel")?.addEventListener("click", () => {
    editing = false;
    renderDeclaration(state);
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = input.value.replace(/\s+/g, " ").trim();
    const { mode } = declarationView(state);
    if (mode === "waiting") {
      // Kept for Day 1: the start card offers it, and Pin uses it.
      state.pendingDeclaration = text;
      saveSettings?.(state);
      if (text) showToast(t("decl.savedPending"), "success");
    } else if (mode === "pattern" && state.cycle) {
      state.cycle.declaration = text;
      persist?.();
      if (text) showToast(t("decl.updated"), "success");
    }
    editing = false;
    input.value = "";
    renderDeclaration(state);
  });

  $("noteBox")?.addEventListener("input", () => renderDeclaration(state));
}

export function initDayAction(state, { persist, afterChange, saveSettings }) {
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
      const fromNote = declarationOf({ notes: { 1: noteBox ? noteBox.value : state.cycle?.notes?.["1"] } });
      const pending = String(state.pendingDeclaration || "").trim();
      const decl = fromNote || pending;
      // A sentence kept from before the pattern, with an empty note: write it
      // into the note first (the normal typing path, which starts the pattern).
      if (!fromNote && pending && noteBox) {
        noteBox.value = pending;
        noteBox.dispatchEvent(new Event("input", { bubbles: true }));
        noteBox.dispatchEvent(new Event("blur"));
      }
      if (!decl) {
        showToast(t("decl.needNote"), "warn");
        noteBox?.focus();
        return;
      }
      state.cycle.declaration = decl;
      persist();
      if (state.pendingDeclaration) {
        state.pendingDeclaration = "";
        saveSettings?.(state);
      }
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
