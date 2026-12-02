// Day content in the user's language (see assets/i18n/*.js).
import { getDayType } from "./cycle.js";
import { content } from "../i18n/index.js";

export function guidanceFor(day) {
  return content("guidance")[String(day)] || "";
}

function contentKind(day) {
  if (day === 1) return "day1";
  if (day === 2) return "day2";
  // Milestones (18 turn, 19 receive, 36 close) get their own prompt.
  if (day === 18) return "turn";
  if (day === 19) return "receive";
  if (day === 36) return "close";
  return getDayType(day);
}

export function mindfulPrompt(day) {
  return content("prompts")[contentKind(day)];
}

export function mindfulTemplate(day) {
  return content("templates")[contentKind(day)];
}

/** Index 0..365 of a date on a leap-year calendar (Feb 29 = 59), the same every year. */
export function quoteIndex(date) {
  const start = Date.UTC(2028, 0, 1);
  return Math.round((Date.UTC(2028, date.getMonth(), date.getDate()) - start) / 86400000);
}

/** The quote for a calendar date (local month/day). */
export function quoteFor(date = new Date()) {
  const quotes = content("quotes");
  return quotes[quoteIndex(date)] || quotes[0];
}
