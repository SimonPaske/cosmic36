import { CYCLE_DAYS, ANCHORS, ECHOES } from "./constants.js";
import { dayNumber, parseDob, formatYMD } from "./time.js";
import { t } from "../i18n/index.js";

export function getDayType(day) {
  if (ANCHORS.has(day)) return "anchor";
  if (ECHOES.has(day)) return "echo";
  return "light";
}

export function getPhase(day) {
  const n = day <= 18 ? 1 : 2;
  return { name: t(`phase.${n}.name`), desc: t(`phase.${n}.desc`) };
}

/** Days that turn the pattern: declare, turn (last anchor), receive, close. */
export const MILESTONES = { 1: "declare", 18: "turn", 19: "receive", 36: "close" };

export function milestoneFor(day) {
  return MILESTONES[day] || null;
}

/** An anchor's echo (3 → 21) or an echo's anchor (21 → 3); null on steady days. */
export function partnerDay(day) {
  const type = getDayType(day);
  if (type === "anchor") return day + 18;
  if (type === "echo") return day - 18;
  return null;
}

export function nextSpecialDay(fromDay, set) {
  for (let i = 0; i < CYCLE_DAYS; i++) {
    const d = ((fromDay - 1 + i) % CYCLE_DAYS) + 1;
    if (set.has(d)) return { day: d, inDays: i };
  }
  return null;
}

export function cycleIndexFromDaysLived(daysLived) {
  return Math.floor(daysLived / CYCLE_DAYS) + 1;
}

export function computeCycleMeta(dobStr, mode) {
  const dob = parseDob(dobStr);
  if (!dob) return null;

  const now = new Date();
  const dobDay = dayNumber(dob, mode);
  const todayDay = dayNumber(now, mode);
  if (todayDay < dobDay) return null;
  const daysLived = todayDay - dobDay;

  const dayInCycle = (daysLived % CYCLE_DAYS) + 1;
  const cycleIndex = cycleIndexFromDaysLived(daysLived);

  const cycleStartOffset = daysLived - (daysLived % CYCLE_DAYS);
  const cycleStart = new Date(dob.getFullYear(), dob.getMonth(), dob.getDate());
  cycleStart.setDate(cycleStart.getDate() + cycleStartOffset);

  return {
    daysLived,
    dayInCycle,
    cycleIndex,
    cycleStartYMD: formatYMD(cycleStart, "local"),
    hoursLived: Math.floor((now.getTime() - dob.getTime()) / 3600000)
  };
}
