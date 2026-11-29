import { t } from "../i18n/index.js";
import { $ } from "../ui/dom.js";

export function applyLayout(state) {
  document.documentElement.dataset.layout = state.layout;
  const layoutBtn = $("layoutBtn");
  if (layoutBtn) layoutBtn.textContent = state.layout === "desktop" ? t("layout.mobile") : t("layout.desktop");
  const lifeAside = $("lifeAside");
  if (lifeAside) lifeAside.hidden = state.layout !== "desktop";
  const swipeHint = $("swipeHint");
  if (swipeHint) swipeHint.style.display = state.layout === "desktop" ? "none" : "flex";
}

export function applyExperience(state) {
  document.documentElement.dataset.experience = state.experience;
  document.documentElement.dataset.density = state.density || "minimal";
  const extrasWrap = $("extrasWrap");
  if (extrasWrap) extrasWrap.hidden = state.experience !== "complete";
  const detailsIntention = $("detailsIntention");
  const detailsReflection = $("detailsReflection");
  const detailsClose = $("detailsClose");
  const shouldOpen = state.experience === "complete";
  [detailsIntention, detailsReflection, detailsClose].forEach((el) => {
    if (!el) return;
    if (shouldOpen) el.setAttribute("open", "");
    else el.removeAttribute("open");
  });
}

const darkQuery = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
let followingSystem = false;

/** Theme (auto/light/dark → resolved data-theme) and day atmosphere on/off. */
export function applyAppearance(state) {
  const root = document.documentElement;
  const pref = state.theme || "auto";
  const resolved = pref === "light" || pref === "dark" ? pref : (darkQuery?.matches ? "dark" : "light");
  root.dataset.theme = resolved;
  root.dataset.atmosphere = state.atmosphere === false ? "off" : "on";
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    meta.setAttribute("content", resolved === "dark" ? "#0b0b0f" : "#ffffff");
    meta.removeAttribute("media");
  });
  if (darkQuery && !followingSystem) {
    followingSystem = true;
    darkQuery.addEventListener?.("change", () => {
      if ((state.theme || "auto") === "auto") applyAppearance(state);
    });
  }
}
