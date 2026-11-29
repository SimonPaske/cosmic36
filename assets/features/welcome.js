// First-time welcome: 3 steps — the rhythm (+ language), date of birth with
// the next start day, and an optional first sentence (declaration).

import { absToLongDate, cosmicDayForAbs } from "../core/pattern.js";
import { LANGUAGES, getLanguage, t } from "../i18n/index.js";
import { $ } from "../ui/dom.js";
import { openDialog, closeDialog, refreshFocusTrap } from "../ui/dialog.js";
import { showToast } from "../ui/toast.js";

const STEPS = 3;

/** Put text in today's note through the normal typing path (autosave + pattern start). */
function writeToNote(text) {
  const noteBox = $("noteBox");
  if (!noteBox) return false;
  noteBox.value = noteBox.value.trim() ? `${noteBox.value.trim()}\n\n${text}` : text;
  noteBox.dispatchEvent(new Event("input", { bubbles: true }));
  noteBox.dispatchEvent(new Event("blur"));
  return true;
}

export function renderPendingDeclaration(state) {
  const box = $("pendingDecl");
  if (!box) return;
  const noteEmpty = !String(state.cycle?.notes?.[state.dayKey] || "").trim();
  const show = !!state.pendingDeclaration && state.dayInCycle === 1 && noteEmpty;
  box.hidden = !show;
  if (show) $("pendingDeclText").textContent = state.pendingDeclaration;
}

export function initWelcome(state, { saveSettings, render, openSettingsDialog }) {
  const dialog = $("welcomeDialog");
  if (!dialog) return { openWelcome() {} };
  const steps = [...dialog.querySelectorAll(".welcomeStep")];
  const dots = [...dialog.querySelectorAll("#welcomeDots span")];
  const back = $("welcomeBack");
  const next = $("welcomeNext");
  const dob = $("welcomeDob");
  const info = $("welcomeStartInfo");
  const declaration = $("welcomeDeclaration");
  const languageSelect = $("welcomeLanguage");
  let step = 1;

  function startInfo() {
    if (!state.dobStr || state.todayAbs == null) return "";
    if (state.patternStatus === "provisional") return t("welcome.s2.today");
    if (state.patternStatus === "active") return t("welcome.s2.active", { day: state.dayInCycle });
    return t("welcome.s2.next", {
      day: cosmicDayForAbs(state.nextStartAbs),
      date: absToLongDate(state.dobStr, state.nextStartAbs),
      count: state.nextStartAbs - state.todayAbs
    });
  }

  function show(n) {
    step = n;
    steps.forEach((el) => (el.hidden = Number(el.dataset.step) !== n));
    dots.forEach((el, i) => el.classList.toggle("on", i === n - 1));
    back.hidden = n === 1;
    next.textContent = n === STEPS ? t("welcome.finish") : t("welcome.next");
    next.disabled = n === 2 && !state.dobStr;
    if (n === 2) {
      dob.value = state.dobStr || "";
      info.textContent = startInfo();
    }
    refreshFocusTrap(dialog);
    const focus = steps[n - 1].querySelector("input, textarea, select");
    if (focus && n > 1) focus.focus();
  }

  function finish() {
    const text = declaration.value.trim();
    if (text) {
      if (state.patternStatus === "provisional" || state.dayInCycle === 1) {
        writeToNote(text);
        showToast(t("welcome.savedToday"), "success");
      } else {
        state.pendingDeclaration = text;
        showToast(t("welcome.savedLater"), "success");
      }
    }
    state.welcomeDone = true;
    saveSettings(state);
    closeDialog(dialog);
    render();
  }

  if (languageSelect) {
    LANGUAGES.forEach(({ code, name }) => {
      const opt = document.createElement("option");
      opt.value = code;
      opt.textContent = name;
      opt.lang = code;
      languageSelect.appendChild(opt);
    });
    languageSelect.value = getLanguage();
    languageSelect.addEventListener("change", () => {
      state.language = languageSelect.value;
      saveSettings(state);
      window.location.reload(); // the welcome reopens in the new language
    });
  }

  dob.addEventListener("change", () => {
    state.dobStr = dob.value || "";
    saveSettings(state);
    render();
    const settingsDob = $("dob");
    if (settingsDob) settingsDob.value = state.dobStr;
    info.textContent = startInfo();
    next.disabled = !state.dobStr;
  });

  back.addEventListener("click", () => show(Math.max(1, step - 1)));
  next.addEventListener("click", () => (step < STEPS ? show(step + 1) : finish()));
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    state.welcomeDone = true;
    saveSettings(state);
    closeDialog(dialog);
    if (!state.dobStr && openSettingsDialog) openSettingsDialog();
  });

  const useBtn = $("pendingDeclUse");
  const dismissBtn = $("pendingDeclDismiss");
  if (useBtn) {
    useBtn.addEventListener("click", () => {
      const text = state.pendingDeclaration;
      state.pendingDeclaration = "";
      saveSettings(state);
      if (text) writeToNote(text);
      renderPendingDeclaration(state);
    });
  }
  if (dismissBtn) {
    dismissBtn.addEventListener("click", () => {
      state.pendingDeclaration = "";
      saveSettings(state);
      renderPendingDeclaration(state);
    });
  }

  function openWelcome() {
    declaration.value = "";
    show(1);
    openDialog(dialog);
    show(1);
  }

  if (!state.welcomeDone && !state.dobStr) openWelcome();

  return { openWelcome };
}
