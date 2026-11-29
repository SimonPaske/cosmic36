// Tiny i18n layer: no build step, one ES module per language.
//
//   t("toast.saved")                       → "Saved ✓"
//   t("pattern.startsIn", { count: 6 })     → plural-aware ("in 6 days", "через 6 дней")
//   content("guidance")[day]                → language content (falls back to English)
//
// Static HTML is translated through attributes:
//   data-i18n="key"                         → element.textContent
//   data-i18n-attr="placeholder:key;aria-label:key"

import en from "./en.js";

export const LANGUAGES = [
  { code: "en", name: "English" },
  { code: "es", name: "Español" },
  { code: "de", name: "Deutsch" },
  { code: "fr", name: "Français" },
  { code: "ru", name: "Русский" },
  { code: "lt", name: "Lietuvių" }
];

const SUPPORTED = new Set(LANGUAGES.map((l) => l.code));

let current = "en";
let pack = en;
let pluralRules = new Intl.PluralRules("en");

/** "auto" (or nothing) → the first supported device language, else English. */
export function resolveLanguage(preference) {
  if (preference && preference !== "auto" && SUPPORTED.has(preference)) return preference;
  const device = typeof navigator !== "undefined" ? (navigator.languages?.length ? navigator.languages : [navigator.language]) : [];
  for (const tag of device) {
    const base = String(tag || "").toLowerCase().split("-")[0];
    if (SUPPORTED.has(base)) return base;
  }
  return "en";
}

/** Load a language pack and make it current. Falls back to English if loading fails. */
export async function setLanguage(preference) {
  const code = resolveLanguage(preference);
  let next = en;
  if (code !== "en") {
    try {
      next = (await import(`./${code}.js`)).default;
    } catch (error) {
      console.error(`Could not load language "${code}"`, error);
    }
  }
  pack = next;
  current = next === en ? "en" : code;
  pluralRules = new Intl.PluralRules(current);
  if (typeof document !== "undefined") document.documentElement.lang = current;
  return current;
}

export function getLanguage() {
  return current;
}

function fill(text, vars) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match));
}

/**
 * Translate a UI key. Plural entries are objects keyed by Intl.PluralRules
 * categories (one, few, many, other…) and pick a form from `vars.count`.
 */
export function t(key, vars) {
  let entry = pack.ui?.[key] ?? en.ui[key];
  if (entry == null) {
    console.warn(`Missing translation: ${key}`);
    return key;
  }
  if (typeof entry === "object") {
    const fallback = en.ui[key] && typeof en.ui[key] === "object" ? en.ui[key] : {};
    const category = pluralRules.select(Number(vars?.count ?? 0));
    entry = entry[category] ?? entry.other ?? fallback[category] ?? fallback.other ?? "";
  }
  return fill(entry, vars);
}

/** Language content block (guidance, quotes, info…), falling back to English. */
export function content(name) {
  return pack[name] ?? en[name];
}

export function formatDate(date, options) {
  return date.toLocaleDateString(current, options);
}

export function formatTime(date, options) {
  return date.toLocaleTimeString(current, options);
}

export function formatDateTime(date) {
  return date.toLocaleString(current);
}

export function formatNumber(value) {
  return Number(value).toLocaleString(current);
}

/** Fill every [data-i18n] / [data-i18n-attr] element under `root`. */
export function applyStaticTranslations(root = document) {
  root.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  root.querySelectorAll("[data-i18n-attr]").forEach((el) => {
    el.dataset.i18nAttr.split(";").forEach((pair) => {
      const [attr, key] = pair.split(":").map((s) => s.trim());
      if (attr && key) el.setAttribute(attr, t(key));
    });
  });
  const title = document.querySelector("title[data-i18n]");
  if (title) document.title = title.textContent;
}
