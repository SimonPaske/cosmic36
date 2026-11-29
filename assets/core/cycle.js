import { CYCLE_DAYS, ANCHORS, ECHOES } from "./constants.js";
import { dayNumber, parseDob, formatYMD } from "./time.js";

export function getDayType(day) {
  if (ANCHORS.has(day)) return "anchor";
  if (ECHOES.has(day)) return "echo";
  return "light";
}

export function getPhase(day) {
  return day <= 18
    ? { name: "Phase 1: Sending", desc: "Imprint through repetition. Pressure days carry the charge." }
    : { name: "Phase 2: Receiving", desc: "Repeat and observe what returns. Let life respond." };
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
