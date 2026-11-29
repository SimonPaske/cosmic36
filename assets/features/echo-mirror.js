// Echo mirror: on an echo day, show what was written on the anchor day it
// mirrors (21 ↔ 3, 24 ↔ 6 … 36 ↔ 18), so the user can see what came back.

import { ECHOES } from "../core/constants.js";
import { t } from "../i18n/index.js";
import { $ } from "../ui/dom.js";

const PREVIEW_CHARS = 220;
let expanded = false;
let shownFor = "";

/** The anchor day an echo day mirrors, or null. */
export function echoAnchorDay(day) {
  return ECHOES.has(day) ? day - 18 : null;
}

export function renderEchoMirror(state) {
  const box = $("echoMirror");
  if (!box) return;
  const anchor = state.cycle && state.density !== "silent" ? echoAnchorDay(state.dayInCycle) : null;
  if (!anchor) {
    box.hidden = true;
    return;
  }

  const showingFor = `${state.cycleKey}|${state.dayInCycle}`;
  if (showingFor !== shownFor) {
    shownFor = showingFor;
    expanded = false;
  }

  const key = String(anchor);
  const note = String(state.cycle.notes?.[key] || "").trim();
  const intention = String(state.cycle.intention?.[key] || "").trim();
  const text = [note, intention && `${t("echo.intention")}: ${intention}`].filter(Boolean).join("\n\n");

  const title = $("echoMirrorTitle");
  const body = $("echoMirrorText");
  const more = $("echoMirrorMore");
  const ask = $("echoMirrorAsk");

  if (title) title.textContent = text ? t("echo.title", { day: anchor }) : t("echo.titleEmpty", { day: anchor });
  if (body) {
    body.hidden = !text;
    const long = text.length > PREVIEW_CHARS;
    body.textContent = !long || expanded ? text : `${text.slice(0, PREVIEW_CHARS).trimEnd()}…`;
    if (more) {
      more.hidden = !long;
      more.textContent = expanded ? t("echo.less") : t("echo.more");
    }
  }
  if (ask) ask.textContent = text ? t("echo.ask") : t("echo.empty", { day: anchor });
  box.hidden = false;
}

export function initEchoMirror(state) {
  const more = $("echoMirrorMore");
  if (more) {
    more.addEventListener("click", () => {
      expanded = !expanded;
      renderEchoMirror(state);
    });
  }
}
