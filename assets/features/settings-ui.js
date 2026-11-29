import { LANGUAGES, getLanguage, t } from "../i18n/index.js";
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
import { deleteMemo } from "../core/audio-store.js";
import { saveSettings } from "../settings/settings.js";
import { $ } from "../ui/dom.js";
import { openDialog, closeDialog } from "../ui/dialog.js";
import { showToast } from "../ui/toast.js";
import { showConfirm, showNotice } from "../ui/confirm.js";
import { applyLayout, applyExperience, applyAppearance } from "./layout.js";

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
  const languageSelect = $("languageSelect");
  const themeSelect = $("themeSelect");
  const atmosphereToggle = $("atmosphereToggle");
  const showWelcomeBtn = $("showWelcomeBtn");
  const voiceLanguageSelect = $("voiceLanguageSelect");
  const backupAudioToggle = $("backupAudioToggle");
  const qualitySelect = $("transcriptionQualitySelect");
  let openWelcome = null;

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
      showToast(state.layout === "desktop" ? t("layout.desktop") : t("layout.mobile"));
    });
  }

  if (themeSelect) {
    themeSelect.value = state.theme || "auto";
    themeSelect.addEventListener("change", () => {
      state.theme = themeSelect.value || "auto";
      persistSettings();
      applyAppearance(state);
    });
  }

  if (atmosphereToggle) {
    atmosphereToggle.checked = state.atmosphere !== false;
    atmosphereToggle.addEventListener("change", () => {
      state.atmosphere = atmosphereToggle.checked;
      persistSettings();
      applyAppearance(state);
    });
  }

  if (voiceLanguageSelect) {
    [{ code: "app", name: t("memo.langSameAsApp") }, ...LANGUAGES].forEach(({ code, name }) => {
      const opt = document.createElement("option");
      opt.value = code;
      opt.textContent = name;
      voiceLanguageSelect.appendChild(opt);
    });
    voiceLanguageSelect.value = state.voiceLanguage || "app";
    voiceLanguageSelect.addEventListener("change", () => {
      state.voiceLanguage = voiceLanguageSelect.value || "app";
      persistSettings();
    });
  }

  if (qualitySelect) {
    qualitySelect.value = state.transcriptionQuality || "auto";
    qualitySelect.addEventListener("change", () => {
      state.transcriptionQuality = qualitySelect.value || "auto";
      persistSettings();
    });
  }

  if (backupAudioToggle) {
    backupAudioToggle.checked = !!state.backupAudio;
    backupAudioToggle.addEventListener("change", () => {
      state.backupAudio = backupAudioToggle.checked;
      persistSettings();
      showToast(state.backupAudio ? t("memo.backupOn") : t("memo.backupOff"));
    });
  }

  if (showWelcomeBtn) {
    showWelcomeBtn.addEventListener("click", () => {
      closeDialog(settingsDialog, openSettings);
      if (openWelcome) openWelcome();
    });
  }

  if (languageSelect) {
    const options = [{ code: "auto", name: t("language.auto") }, ...LANGUAGES];
    languageSelect.innerHTML = "";
    options.forEach(({ code, name }) => {
      const opt = document.createElement("option");
      opt.value = code;
      opt.textContent = name;
      if (code !== "auto") opt.lang = code;
      languageSelect.appendChild(opt);
    });
    languageSelect.value = state.language || "auto";
    languageSelect.addEventListener("change", () => {
      const next = languageSelect.value || "auto";
      if (next === (state.language || "auto")) return;
      state.language = next;
      persistSettings();
      // Reload so every panel (backup status, reminders, dialogs) re-renders in the new language.
      sessionStorage.setItem("cosmic36_reopen_settings", "1");
      window.location.reload();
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
      showToast(state.experience === "complete" ? t("toast.completeMode") : t("toast.compactMode"));
    })
  );

  if (reminderEnabled) {
    reminderEnabled.checked = !!state.remindersEnabled;
    reminderEnabled.addEventListener("change", () => {
      state.remindersEnabled = reminderEnabled.checked;
      persistSettings();
      if (render) render();
      if (state.remindersEnabled) {
        showToast(t("toast.remindersOn", { time: state.reminderTime, kinds: t(`reminderKinds.${state.reminderKinds}`) }));
      } else {
        showToast(t("toast.remindersOff"));
      }
    });
  }

  if (reminderKinds) {
    reminderKinds.value = state.reminderKinds || "anchor_echo";
    reminderKinds.addEventListener("change", () => {
      state.reminderKinds = reminderKinds.value;
      persistSettings();
      if (render) render();
      showToast(t("toast.reminderDays", { kinds: t(`reminderKinds.${state.reminderKinds}`) }));
    });
  }

  if (reminderTime) {
    reminderTime.value = state.reminderTime || "09:00";
    reminderTime.addEventListener("change", () => {
      state.reminderTime = reminderTime.value || "09:00";
      persistSettings();
      if (render) render();
      showToast(t("toast.reminderTime", { time: state.reminderTime }));
    });
  }

  if (clearCycleBtn) {
    clearCycleBtn.addEventListener("click", async () => {
      if (!state.dobStr || !state.cycleKey) {
        await showNotice({ title: t("notice.noDob.title"), message: t("notice.noDob.message") });
        return;
      }
      const ok = await showConfirm({
        title: t("confirm.clearPattern.title"),
        message: state.dayInCycle == null
          ? t("confirm.clearPattern.messagePre")
          : t("confirm.clearPattern.message"),
        confirmText: t("confirm.clearPattern.ok"),
        cancelText: t("common.cancel"),
        tone: "danger"
      });
      if (!ok) return;
      // Recordings of this pattern go too (they live outside the store).
      const voice = store[state.cycleKey]?.voice || {};
      Object.values(voice).flat().forEach((m) => m?.id && deleteMemo(m.id).catch(() => {}));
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
      showToast(t("toast.cleared"), "success");
    });
  }

  if (restartPatternBtn) {
    restartPatternBtn.addEventListener("click", async () => {
      if (!state.dobStr || state.todayAbs == null) {
        await showNotice({ title: t("notice.noDob.title"), message: t("notice.noDob.message") });
        return;
      }
      const today = state.todayAbs;
      if (state.patternStatus === "active" && state.instanceStart === today) {
        await showNotice({ title: t("notice.alreadyStarted.title"), message: t("notice.alreadyStarted.message") });
        return;
      }
      const target = isStartAbs(today) ? today : nextStartAbsFrom(today);
      const inDays = target - today;
      const ok = await showConfirm({
        title: t("confirm.restart.title"),
        message: inDays === 0
          ? t("confirm.restart.messageToday")
          : t("confirm.restart.messageLater", { day: cosmicDayForAbs(target), date: absToYMD(state.dobStr, target), count: inDays }),
        confirmText: t("confirm.restart.ok"),
        cancelText: t("common.cancel")
      });
      if (!ok) return;
      setPatternStart(store, state.dobStr, state.mode, target, { auto: false });
      if (render) render();
      showToast(inDays === 0 ? t("toast.newPatternDay1") : t("toast.newPatternIn", { count: inDays }), "success");
    });
  }

  syncSettingsUI();
  applyLayout(state);
  applyExperience(state);

  const reopenSettings = sessionStorage.getItem("cosmic36_reopen_settings");
  if (reopenSettings) sessionStorage.removeItem("cosmic36_reopen_settings");
  // First run shows the welcome instead (see welcome.js); Settings opens if it was skipped.
  if ((!state.dobStr && state.welcomeDone) || reopenSettings) openDialog(settingsDialog, openSettings);
  if (reopenSettings) {
    const current = LANGUAGES.find((l) => l.code === getLanguage());
    if (current) showToast(t("toast.languageChanged", { name: current.name }));
  }

  return {
    openSettingsDialog,
    syncSettingsUI,
    setOpenWelcome(fn) {
      openWelcome = fn;
    }
  };
}
