// Personal 36-day patterns.
//
// The cosmic cycle runs from the date of birth (cycle Day 1 = DOB + k*36).
// A user's *pattern* may only begin on a start window (cycle Day 1 or 18).
// The first time they write on a start window, that day becomes their Day 1;
// patterns then repeat back-to-back every 36 days from that start.
//
// Days are addressed by "abs": the number of days lived since DOB (the same
// value as `daysLived`). Storage keys, all scoped by `${dob}|${mode}|`:
//   pattern@<abs>  one pattern instance, starting on that abs day; its
//                  day maps are keyed by personal day "1".."36"
//   pre            notes written before any pattern started, keyed by abs
//   meta           { startAbs, auto, updatedAt } — the user's pattern start

import { CYCLE_DAYS, START_WINDOWS } from "./constants.js";
import { computeCycleMeta } from "./cycle.js";
import { parseDob, formatYMD } from "./time.js";
import { saveStore } from "./store.js";
import { formatDate } from "../i18n/index.js";

const PATTERN_RE = /\|pattern@(\d+)$/;
const LEGACY_RE = /^(.*\|)cycle(\d+)$/;

const scope = (dobStr, mode) => `${dobStr}|${mode}|`;

export const patternKey = (dobStr, mode, startAbs) => `${scope(dobStr, mode)}pattern@${startAbs}`;
export const preKey = (dobStr, mode) => `${scope(dobStr, mode)}pre`;
export const metaKey = (dobStr, mode) => `${scope(dobStr, mode)}meta`;

export function parsePatternKey(key) {
  const m = String(key).match(PATTERN_RE);
  return m ? Number(m[1]) : null;
}

/** True for keys that hold written entries (patterns, pre-pattern notes, legacy cycles). */
export function isEntryKey(key) {
  return PATTERN_RE.test(key) || key.endsWith("|pre") || LEGACY_RE.test(key);
}

export function emptyBucket() {
  return {
    updatedAt: Date.now(),
    done: {},
    notes: {},
    intention: {},
    reflection: {},
    energy: {},
    body: {},
    voice: {},
    action: {}, // anchor days: the one clean action (one line)
    returned: {}, // echo days: "yes" | "partly" | "no"
    declaration: "", // pinned on Day 1, shown at the top of every day
    close: { lesson: "", carry: "", release: "" }
  };
}

const isFilled = (v) => typeof v === "string" && !!v.trim();
const DAY_FIELDS = ["notes", "intention", "reflection", "action", "returned"];

// Non-text entries: energy is 1..5, body is a word key, voice is a list of memos.
const isCheckIn = (field, v) =>
  field === "energy" ? Number(v) >= 1 : field === "voice" ? Array.isArray(v) && v.length > 0 : isFilled(v);
const CHECKIN_FIELDS = ["energy", "body", "voice"];

export function bucketHasContent(bucket) {
  if (!bucket) return false;
  const hasText = (map) => Object.values(map || {}).some(isFilled);
  return (
    DAY_FIELDS.some((field) => hasText(bucket[field])) ||
    hasText(bucket.close) ||
    Object.values(bucket.done || {}).some(Boolean) ||
    CHECKIN_FIELDS.some((field) => Object.values(bucket[field] || {}).some((v) => isCheckIn(field, v)))
  );
}

/** True if one day of a bucket has any text, a mark or a check-in. */
export function dayHasContent(bucket, dayKey) {
  if (!bucket) return false;
  return (
    DAY_FIELDS.some((field) => isFilled(bucket[field]?.[dayKey])) ||
    !!bucket.done?.[dayKey] ||
    CHECKIN_FIELDS.some((field) => isCheckIn(field, bucket[field]?.[dayKey]))
  );
}

function daysWithContent(bucket) {
  const keys = new Set();
  for (const field of [...DAY_FIELDS, "done", ...CHECKIN_FIELDS]) Object.keys(bucket?.[field] || {}).forEach((k) => keys.add(k));
  return [...keys].filter((k) => dayHasContent(bucket, k)).map(Number);
}

export function cosmicDayForAbs(abs) {
  return (((abs % CYCLE_DAYS) + CYCLE_DAYS) % CYCLE_DAYS) + 1;
}

export function isStartAbs(abs) {
  return START_WINDOWS.has(cosmicDayForAbs(abs));
}

/** First start window on or after `abs`. */
export function nextStartAbsFrom(abs) {
  for (let i = 0; i < CYCLE_DAYS; i++) {
    if (isStartAbs(abs + i)) return abs + i;
  }
  return null;
}

/** Personal day (1..36) of `abs` for a pattern that started at `startAbs`, or null before it. */
export function patternDayForAbs(startAbs, abs) {
  if (startAbs == null || abs < startAbs) return null;
  return ((abs - startAbs) % CYCLE_DAYS) + 1;
}

/** Local calendar date of an abs day. */
export function absToDate(dobStr, abs) {
  const dob = parseDob(dobStr);
  if (!dob || abs == null) return null;
  return new Date(dob.getFullYear(), dob.getMonth(), dob.getDate() + abs);
}

/** Calendar date (YYYY-MM-DD) of an abs day. */
export function absToYMD(dobStr, abs) {
  const date = absToDate(dobStr, abs);
  return date ? formatYMD(date, "local") : "";
}

/** Abs day of a calendar date (YYYY-MM-DD); the inverse of absToYMD. */
export function ymdToAbs(dobStr, ymd) {
  const dob = parseDob(dobStr);
  const m = String(ymd || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!dob || !m) return null;
  const utc = (y, mo, d) => Date.UTC(y, mo, d);
  return Math.round((utc(+m[1], +m[2] - 1, +m[3]) - utc(dob.getFullYear(), dob.getMonth(), dob.getDate())) / 86400000);
}

/** Readable date of an abs day, e.g. "Saturday, 5 December". */
export function absToLongDate(dobStr, abs) {
  const date = absToDate(dobStr, abs);
  return date ? formatDate(date, { weekday: "long", day: "numeric", month: "long" }) : "";
}

export function getPatternStart(store, dobStr, mode) {
  const meta = store?.[metaKey(dobStr, mode)];
  return meta && Number.isInteger(meta.startAbs) ? meta : null;
}

export function setPatternStart(store, dobStr, mode, startAbs, { auto = false } = {}) {
  store[metaKey(dobStr, mode)] = { updatedAt: Date.now(), startAbs, auto };
  saveStore(store);
}

export function clearPatternStart(store, dobStr, mode) {
  delete store[metaKey(dobStr, mode)];
  saveStore(store);
}

export function getBucket(store, key) {
  return store[key] || emptyBucket();
}

export function putBucket(store, key, bucket) {
  bucket.updatedAt = Date.now();
  store[key] = bucket;
  saveStore(store);
}

/**
 * Where "today" sits for this user.
 *   status "active"      — inside a pattern; patternDay is 1..36
 *   status "provisional" — no pattern yet, but today is a start window: it
 *                          becomes Day 1 as soon as they write or mark
 *   status "waiting"     — no pattern yet (or a restart is scheduled); notes
 *                          go to the pre-pattern bucket until nextStartAbs
 *
 * `nextStartAbs` is the next start window (cycle Day 1 or 18) after today, or,
 * while waiting, the day the pattern will begin.
 */
export function resolveToday(store, dobStr, mode) {
  const meta = computeCycleMeta(dobStr, mode);
  if (!meta) return null;

  const todayAbs = meta.daysLived;
  const base = {
    ...meta,
    todayAbs,
    cosmicDay: meta.dayInCycle,
    cosmicCycleIndex: meta.cycleIndex
  };
  const start = getPatternStart(store, dobStr, mode);

  if (start && start.startAbs <= todayAbs) {
    const elapsed = todayAbs - start.startAbs;
    const instanceStart = start.startAbs + Math.floor(elapsed / CYCLE_DAYS) * CYCLE_DAYS;
    const patternDay = (elapsed % CYCLE_DAYS) + 1;
    return {
      ...base,
      status: "active",
      patternDay,
      instanceStart,
      startedToday: start.startAbs === todayAbs,
      autoStart: !!start.auto,
      bucketKey: patternKey(dobStr, mode, instanceStart),
      dayKey: String(patternDay),
      nextStartAbs: nextStartAbsFrom(todayAbs + 1)
    };
  }

  if (!start && isStartAbs(todayAbs)) {
    return {
      ...base,
      status: "provisional",
      patternDay: 1,
      instanceStart: todayAbs,
      startedToday: true,
      autoStart: true,
      bucketKey: patternKey(dobStr, mode, todayAbs),
      dayKey: "1",
      nextStartAbs: nextStartAbsFrom(todayAbs + 1)
    };
  }

  return {
    ...base,
    status: "waiting",
    patternDay: null,
    instanceStart: null,
    startedToday: false,
    autoStart: false,
    bucketKey: preKey(dobStr, mode),
    dayKey: String(todayAbs),
    nextStartAbs: start ? start.startAbs : nextStartAbsFrom(todayAbs)
  };
}

/** Pattern instances stored for this DOB/mode, oldest first, numbered 1..n. */
export function listPatterns(store, dobStr, mode) {
  const prefix = scope(dobStr, mode);
  return Object.keys(store)
    .filter((k) => k.startsWith(prefix))
    .map((key) => ({ key, startAbs: parsePatternKey(key) }))
    .filter((p) => p.startAbs != null)
    .sort((a, b) => a.startAbs - b.startAbs)
    .map((p, i) => ({ ...p, no: i + 1 }));
}

/** Display number of the pattern starting at `instanceStart` (counts stored earlier patterns). */
export function patternNumber(store, dobStr, mode, instanceStart) {
  return listPatterns(store, dobStr, mode).filter((p) => p.startAbs < instanceStart).length + 1;
}

/**
 * Most recent abs day before `beforeAbs` with any text or mark, across all
 * patterns and pre-pattern notes for this DOB/mode. Null if there is none.
 */
export function lastActivityAbs(store, dobStr, mode, beforeAbs) {
  let last = null;
  const consider = (abs) => {
    if (abs < beforeAbs && (last == null || abs > last)) last = abs;
  };
  for (const { key, startAbs } of listPatterns(store, dobStr, mode)) {
    const bucket = store[key];
    daysWithContent(bucket).forEach((day) => consider(startAbs + day - 1));
    if (Object.values(bucket?.close || {}).some(isFilled)) consider(startAbs + CYCLE_DAYS - 1);
  }
  daysWithContent(store[preKey(dobStr, mode)]).forEach(consider);
  return last;
}

/**
 * Should a returning user be offered "make today Day 1"? Only on a start
 * window that isn't already their Day 1, before they've written anything
 * today, and after `minIdleDays` or more days with no entries.
 * `today` is a resolveToday() result; `today.bucket` may override the stored
 * bucket (unsaved in-memory edits).
 */
export function restartOfferFor(store, dobStr, mode, today, { minIdleDays = 3 } = {}) {
  if (!today || today.status !== "active" || today.patternDay === 1 || !isStartAbs(today.todayAbs)) return null;
  if (dayHasContent(today.bucket ?? store[today.bucketKey], today.dayKey)) return null;
  const last = lastActivityAbs(store, dobStr, mode, today.todayAbs);
  if (last != null && today.todayAbs - last <= minIdleDays) return null;
  return { cosmicDay: today.cosmicDay, currentDay: today.patternDay };
}

function fillMissing(target, src) {
  for (const field of ["notes", "intention", "reflection"]) {
    target[field] = target[field] || {};
    for (const [k, v] of Object.entries(src[field] || {})) {
      if (typeof v === "string" && v.trim() && !(target[field][k] || "").trim()) target[field][k] = v;
    }
  }
  target.close = target.close || { lesson: "", carry: "", release: "" };
  for (const [k, v] of Object.entries(src.close || {})) {
    if (typeof v === "string" && v.trim() && !(target.close[k] || "").trim()) target.close[k] = v;
  }
  target.done = { ...(src.done || {}), ...(target.done || {}) };
  target.updatedAt = Math.max(target.updatedAt || 0, src.updatedAt || 0);
  return target;
}

/**
 * Convert legacy `...|cycle<n>` buckets (always aligned to cycle Day 1) into
 * `...|pattern@<abs>` buckets. Personal day == cycle day for these, so day
 * maps carry over unchanged. Users with legacy notes get their pattern start
 * set to their earliest written cycle, so nothing they see changes.
 * Mutates `store`; returns true if anything changed. Idempotent.
 */
export function migrateLegacyCycles(store) {
  let changed = false;
  const firstWritten = {};

  for (const key of Object.keys(store)) {
    const m = key.match(LEGACY_RE);
    if (!m) continue;
    const prefix = m[1];
    const startAbs = (Number(m[2]) - 1) * CYCLE_DAYS;
    const bucket = store[key];
    const target = `${prefix}pattern@${startAbs}`;

    if (bucket && typeof bucket === "object") {
      store[target] = store[target] ? fillMissing(store[target], bucket) : bucket;
      if (bucketHasContent(bucket) && (firstWritten[prefix] == null || startAbs < firstWritten[prefix])) {
        firstWritten[prefix] = startAbs;
      }
    }
    delete store[key];
    changed = true;
  }

  for (const [prefix, startAbs] of Object.entries(firstWritten)) {
    const mk = `${prefix}meta`;
    if (!store[mk]) store[mk] = { updatedAt: Date.now(), startAbs, auto: false };
  }

  return changed;
}
