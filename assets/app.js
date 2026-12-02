import { applyStaticTranslations, setLanguage, t } from "./i18n/index.js";
import { loadStore, saveStore, saveJSON, requestPersistentStorage } from "./core/store.js";
import { STORE_KEY, PREMIGRATION_KEY } from "./core/constants.js";
import { migrateLegacyCycles } from "./core/pattern.js";
import { showToast } from "./ui/toast.js";
import { loadSettings, saveSettings } from "./settings/settings.js";
import { applyLayout, applyExperience, applyAppearance } from "./features/layout.js";
import { initEchoMirror, renderEchoMirror } from "./features/echo-mirror.js";
import { initPause, renderPauseButton } from "./features/pause.js";
import { initViewTabs } from "./features/progress.js";
import { initCheckin, renderCheckin } from "./features/checkin.js";
import { initFeelings, renderEnergyChip } from "./features/feelings.js";
import { initDayAction, initDeclaration, renderDayKind, renderDeclaration } from "./features/day-action.js";
import { initMemos } from "./features/memos.js";
import { initWelcome, renderPendingDeclaration } from "./features/welcome.js";
import { renderMain, setDoneUI } from "./features/render.js";
import { renderProgressBar } from "./features/progress.js";
import { renderAside } from "./features/aside.js";
import { initReview } from "./features/review.js";
import { initSettingsUI } from "./features/settings-ui.js";
import { initNotes } from "./features/notes.js";
import { initNotifications } from "./features/notifications.js";
import { initPatternInfo } from "./features/pattern-info.js";
import { initBackup } from "./features/backup.js";
import { initRestartOffer, renderRestartOffer } from "./features/restart-offer.js";
import { $ } from "./ui/dom.js";
import { showNotice } from "./ui/confirm.js";

document.addEventListener("DOMContentLoaded", async () => {
  // Language first, so the very first render is already translated.
  await setLanguage(loadSettings().language);
  applyStaticTranslations(document);

  const store = loadStore();
  // One-time move from DOB-aligned cycles to personal patterns. A copy of the
  // pre-migration store is kept on this device in case anything looks wrong.
  const rawBeforeMigration = localStorage.getItem(STORE_KEY);
  if (migrateLegacyCycles(store)) {
    if (!localStorage.getItem(PREMIGRATION_KEY) && rawBeforeMigration) {
      saveJSON(PREMIGRATION_KEY, { savedAt: new Date().toISOString(), store: JSON.parse(rawBeforeMigration) });
    }
    saveStore(store);
  }
  const settings = loadSettings();

  const state = {
    dobStr: settings.dobStr || "",
    mode: settings.mode || "utc",
    layout: settings.layout || "mobile",
    density: settings.density || "minimal",
    gentle: settings.gentle !== false,
    experience: settings.experience || "compact",
    remindersEnabled: !!settings.remindersEnabled,
    notificationsEnabled: settings.notificationsEnabled !== false,
    reminderKinds: settings.reminderKinds || "anchor_echo",
    reminderTime: settings.reminderTime || "09:00",
    progressView: settings.progressView || "overview",
    usageMs: Number.isFinite(settings.usageMs) ? settings.usageMs : 0,
    autoBackupEnabled: !!settings.autoBackupEnabled,
    language: settings.language || "auto",
    theme: settings.theme || "auto",
    atmosphere: settings.atmosphere !== false,
    welcomeDone: !!settings.welcomeDone || !!settings.dobStr,
    pendingDeclaration: settings.pendingDeclaration || "",
    voiceLanguage: settings.voiceLanguage || "app",
    transcriptionQuality: settings.transcriptionQuality || "auto",
    backupAudio: !!settings.backupAudio,
    breathHaptics: settings.breathHaptics !== false,
    breathSound: settings.breathSound !== false,
    dayInCycle: null,
    cycleIndex: null,
    cycleStartYMD: "",
    daysLived: 0,
    hoursLived: 0,
    cycle: null,
    saveTimer: null,
    extraSaveTimer: null,
    selectedReviewItem: null,
    reviewSaveTimer: null,
    autoMarked: false
  };

  let reviewApi = null;
  let notificationsApi = null;
  let memosApi = null;
  let dayActionApi = null;
  let usageStart = null;

  // Surface failed writes instead of silently showing "Saved".
  let lastStorageWarning = 0;
  document.addEventListener("cosmic36:storage-error", () => {
    if (Date.now() - lastStorageWarning < 10000) return;
    lastStorageWarning = Date.now();
    showToast(t("toast.storageFull"), "warn");
  });

  // Once the user has real data, ask the browser to keep it.
  document.addEventListener("cosmic36:localstorage-saved", (event) => {
    if (event.detail?.key === STORE_KEY) requestPersistentStorage();
  });
  if (Object.keys(store).length) requestPersistentStorage();

  function flushUsage() {
    if (usageStart == null) return;
    const delta = Date.now() - usageStart;
    if (delta > 0) {
      state.usageMs += delta;
      saveSettings(state);
    }
    usageStart = Date.now();
  }

  function handleVisibility() {
    if (document.visibilityState === "visible") {
      usageStart = Date.now();
      return;
    }
    if (usageStart != null) {
      const delta = Date.now() - usageStart;
      if (delta > 0) {
        state.usageMs += delta;
        saveSettings(state);
      }
      usageStart = null;
    }
  }

  function handleSelectDay(day) {
    if (!state.cycle) return;
    if (state.dayInCycle == null) {
      showNotice({ title: t("notice.notStarted.title"), message: t("notice.notStarted.message") });
      return;
    }
    if (day > state.dayInCycle) {
      showNotice({ title: t("notice.future.title"), message: t("notice.future.message") });
      return;
    }
    const dayKey = String(day);
    const note = (state.cycle.notes?.[dayKey] || "").trim();
    const intention = (state.cycle.intention?.[dayKey] || "").trim();
    const reflection = (state.cycle.reflection?.[dayKey] || "").trim();
    const memos = state.cycle.voice?.[dayKey]?.length || 0;
    const action = (state.cycle.action?.[dayKey] || "").trim();
    const answer = state.cycle.returned?.[dayKey] || "";
    if (!note && !intention && !reflection && !memos && !action && !answer) {
      showNotice({ title: t("notice.noNotes.title"), message: t("notice.noNotes.message") });
      return;
    }
    if (reviewApi?.openDayReview) reviewApi.openDayReview(day);
  }

  function renderProgress() {
    renderProgressBar(state, store, { onSelectDay: handleSelectDay });
    dayActionApi?.render();
    // Runs on every save too, so these update as soon as they write.
    renderRestartOffer(state, store);
    renderPendingDeclaration(state);
  }

  function renderAll() {
    applyLayout(state);
    applyExperience(state);
    applyAppearance(state);
    renderMain(state, store);
    renderDayKind(state);
    renderDeclaration(state);
    dayActionApi?.render();
    renderEchoMirror(state);
    renderCheckin(state);
    renderEnergyChip(state);
    renderPauseButton(state);
    memosApi?.render();
    renderProgress();
    renderAside(state);
    if (notificationsApi) {
      notificationsApi.updateNextReminderUI();
      notificationsApi.scheduleNextReminder();
    }
  }

  const settingsApi = initSettingsUI(state, store, { render: renderAll });
  reviewApi = initReview(state, store, { render: renderAll, openSettingsDialog: settingsApi.openSettingsDialog });
  notificationsApi = initNotifications(state);
  const notesApi = initNotes(state, store, { renderProgressBar: renderProgress, renderAside, render: renderAll });
  initEchoMirror(state);
  initPause(state, { saveSettings });
  initViewTabs(state, { saveSettings, onChange: renderProgress });
  // "⋯ More" closes after a choice, and when tapping elsewhere.
  const moreMenu = document.getElementById("moreMenu");
  if (moreMenu) {
    moreMenu.addEventListener("click", (event) => {
      if (event.target.closest(".moreList button")) moreMenu.open = false;
    });
    document.addEventListener("click", (event) => {
      if (moreMenu.open && !moreMenu.contains(event.target)) moreMenu.open = false;
    });
  }
  initCheckin(state, {
    persist: notesApi.persistCycle,
    afterChange: () => {
      renderProgress();
      renderEnergyChip(state);
    }
  });
  initFeelings(state, store);
  initDeclaration(state, { persist: notesApi.persistCycle, saveSettings });
  dayActionApi = initDayAction(state, {
    persist: notesApi.persistCycle,
    saveSettings,
    afterChange: () => {
      renderProgress();
      renderAside(state);
    }
  });
  memosApi = initMemos(state, {
    persist: notesApi.persistCycle,
    afterChange: () => {
      setDoneUI(state, !!state.cycle?.done?.[state.dayKey]);
      renderProgress();
      renderAside(state);
    }
  });
  memosApi.render();
  initRestartOffer(state, store, { render: renderAll });
  initPatternInfo();
  initBackup(state);
  handleVisibility();
  document.addEventListener("visibilitychange", handleVisibility);
  window.addEventListener("beforeunload", () => {
    if (document.visibilityState === "visible") flushUsage();
  });

  renderAll();

  const welcomeApi = initWelcome(state, {
    saveSettings,
    render: renderAll,
    openSettingsDialog: settingsApi.openSettingsDialog
  });
  settingsApi.setOpenWelcome(welcomeApi.openWelcome);
});
