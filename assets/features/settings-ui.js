import {
  absToYMD,
  clearPatternStart,
  cosmicDayForAbs,
  getPatternStart,
  isStartAbs,
  nextStartAbsFrom,
  setPatternStart
} from "../core/pattern.js";
import { saveStore } from "../core/store.js";
import { saveSettings } from "../settings/settings.js";
import { $ } from "../ui/dom.js";
import { openDialog, closeDialog } from "../ui/dialog.js";
import { showToast } from "../ui/toast.js";
import { showConfirm, showNotice } from "../ui/confirm.js";
import { applyLayout, applyExperience } from "./layout.js";

export function initSettingsUI(state, store, { render }) {
  const settingsDialog = $("settingsDialog");
  const openSettings = $("openSettings");
  const closeSettings = $("closeSettings");
  const dobInput = $("dob");
  const modeRadios = [...document.querySelectorAll('input[name="mode"]')];
  const densitySelect = $("density");
  const progressViewSelect = $("progressView");
  const gentleRadios = [...document.querySelectorAll('input[name="gentle"]')];
  const experienceRadios = [...document.querySelectorAll('input[name="experience"]')];
  const clearCycleBtn = $("clearCycleBtn");
  const restartPatternBtn = $("restartPatternBtn");
  const layoutBtn = $("layoutBtn");
  const reminderEnabled = $("reminderEnabled");
  const reminderKinds = $("reminderKinds");
  const reminderTime = $("reminderTime");
  const asideSettingsBtn = $("asideSettingsBtn");

  function persistSettings() {
    saveSettings(state);
  }

  function syncSettingsUI() {
    if (dobInput) dobInput.value = state.dobStr || "";
    modeRadios.forEach((r) => (r.checked = r.value === state.mode));
    if (densitySelect) densitySelect.value = state.density;
    gentleRadios.forEach((r) => (r.checked = r.value === (state.gentle ? "on" : "off")));
    experienceRadios.forEach((r) => (r.checked = r.value === state.experience));
    if (progressViewSelect) progressViewSelect.value = state.progressView || "overview";
    if (reminderEnabled) reminderEnabled.checked = !!state.remindersEnabled;
    if (reminderKinds) reminderKinds.value = state.reminderKinds || "anchor_echo";
    if (reminderTime) reminderTime.value = state.reminderTime || "09:00";
  }

  function openSettingsDialog() {
    openDialog(settingsDialog, openSettings);
  }

  if (openSettings) openSettings.addEventListener("click", openSettingsDialog);
  if (asideSettingsBtn) asideSettingsBtn.addEventListener("click", openSettingsDialog);
  if (closeSettings) closeSettings.addEventListener("click", () => closeDialog(settingsDialog, openSettings));

  if (settingsDialog) {
    settingsDialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      closeDialog(settingsDialog, openSettings);
    });
  }

  if (layoutBtn) {
    layoutBtn.addEventListener("click", () => {
      state.layout = state.layout === "desktop" ? "mobile" : "desktop";
      persistSettings();
      applyLayout(state);
      if (render) render();
      showToast(state.layout === "desktop" ? "Desktop view" : "Mobile view");
    });
  }

  if (dobInput) {
    dobInput.addEventListener("change", () => {
      state.dobStr = dobInput.value || "";
      persistSettings();
      if (render) render();
    });
  }

  modeRadios.forEach((r) =>
    r.addEventListener("change", () => {
      if (!r.checked) return;
      state.mode = r.value;
      persistSettings();
      if (render) render();
    })
  );

  if (densitySelect) {
    densitySelect.addEventListener("change", () => {
      state.density = densitySelect.value;
      persistSettings();
      if (render) render();
    });
  }

  if (progressViewSelect) {
    progressViewSelect.addEventListener("change", () => {
      const nextView = progressViewSelect.value || "overview";
      if (state.progressView === nextView) return;
      state.progressView = nextView;
      persistSettings();
      if (render) render();
      window.location.reload();
    });
  }

  gentleRadios.forEach((r) =>
    r.addEventListener("change", () => {
      if (!r.checked) return;
      state.gentle = r.value === "on";
      persistSettings();
      if (render) render();
    })
  );

  experienceRadios.forEach((r) =>
    r.addEventListener("change", () => {
      if (!r.checked) return;
      state.experience = r.value;
      persistSettings();
      applyExperience(state);
      if (render) render();
      showToast(state.experience === "complete" ? "Complete mode" : "Compact mode");
    })
  );

  if (reminderEnabled) {
    reminderEnabled.checked = !!state.remindersEnabled;
    reminderEnabled.addEventListener("change", () => {
      state.remindersEnabled = reminderEnabled.checked;
      persistSettings();
      if (render) render();
      if (state.remindersEnabled) {
        showToast(`Reminders on • ${state.reminderTime} • ${state.reminderKinds.replace("_", " + ")}`);
      } else {
        showToast("Reminders off");
      }
    });
  }

  if (reminderKinds) {
    reminderKinds.value = state.reminderKinds || "anchor_echo";
    reminderKinds.addEventListener("change", () => {
      state.reminderKinds = reminderKinds.value;
      persistSettings();
      if (render) render();
      showToast(`Reminder days: ${state.reminderKinds.replace("_", " + ")}`);
    });
  }

  if (reminderTime) {
    reminderTime.value = state.reminderTime || "09:00";
    reminderTime.addEventListener("change", () => {
      state.reminderTime = reminderTime.value || "09:00";
      persistSettings();
      if (render) render();
      showToast(`Reminder time: ${state.reminderTime}`);
    });
  }

  if (clearCycleBtn) {
    clearCycleBtn.addEventListener("click", async () => {
      if (!state.dobStr || !state.cycleKey) {
        await showNotice({ title: "Missing date of birth", message: "Set your DOB first." });
        return;
      }
      const ok = await showConfirm({
        title: "Clear pattern data",
        message: state.dayInCycle == null
          ? "Clear your before-pattern notes on this device?"
          : "Clear notes + marks for the current pattern on this device?",
        confirmText: "Clear",
        cancelText: "Cancel",
        tone: "danger"
      });
      if (!ok) return;
      delete store[state.cycleKey];
      // Clearing the user's first pattern also forgets its start, so the next
      // note on a start day is detected as a fresh Day 1.
      const start = getPatternStart(store, state.dobStr, state.mode);
      if (start && start.startAbs === state.instanceStart) clearPatternStart(store, state.dobStr, state.mode);
      saveStore(store);
      state.dobStr = "";
      persistSettings();
      if (dobInput) dobInput.value = "";
      syncSettingsUI();
      if (render) render();
      showToast("Cleared", "success");
    });
  }

  if (restartPatternBtn) {
    restartPatternBtn.addEventListener("click", async () => {
      if (!state.dobStr || state.todayAbs == null) {
        await showNotice({ title: "Missing date of birth", message: "Set your DOB first." });
        return;
      }
      const today = state.todayAbs;
      if (state.patternStatus === "active" && state.instanceStart === today) {
        await showNotice({ title: "Already started", message: "Your current pattern already starts today (Day 1)." });
        return;
      }
      const target = isStartAbs(today) ? today : nextStartAbsFrom(today);
      const inDays = target - today;
      const ok = await showConfirm({
        title: "Start a new pattern",
        message: inDays === 0
          ? "Start a new pattern today? Today becomes Day 1. Your earlier notes are kept."
          : `Your new pattern will start on cycle Day ${cosmicDayForAbs(target)} — ${absToYMD(state.dobStr, target)} (in ${inDays}d). Until then, new notes are kept as before-pattern notes. Earlier notes are kept.`,
        confirmText: "Start new pattern",
        cancelText: "Cancel"
      });
      if (!ok) return;
      setPatternStart(store, state.dobStr, state.mode, target, { auto: false });
      if (render) render();
      showToast(inDays === 0 ? "New pattern — Day 1" : `New pattern starts in ${inDays}d`, "success");
    });
  }

  syncSettingsUI();
  applyLayout(state);
  applyExperience(state);

  if (!state.dobStr) openDialog(settingsDialog, openSettings);

  return { openSettingsDialog, syncSettingsUI };
}
