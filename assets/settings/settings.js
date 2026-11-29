import { SETTINGS_KEY } from "../core/constants.js";
import { loadJSON, saveJSON } from "../core/store.js";

export function loadSettings() {
  const fallback = {
    dobStr: "",
    mode: "utc",
    layout: "mobile",
    density: "minimal",
    gentle: true,
    experience: "compact",
    remindersEnabled: false,
    notificationsEnabled: true,
    reminderKinds: "anchor_echo",
    reminderTime: "09:00",
    progressView: "overview",
    usageMs: 0,
    autoBackupEnabled: false,
    language: "auto",
    theme: "auto",
    atmosphere: true,
    welcomeDone: false,
    pendingDeclaration: "",
    voiceLanguage: "app",
    transcriptionQuality: "auto",
    backupAudio: false,
    breathHaptics: true,
    breathSound: true
  };

  const settings = loadJSON(SETTINGS_KEY, fallback);
  return { ...fallback, ...settings };
}

export function saveSettings(state) {
  const clean = {
    dobStr: state.dobStr,
    mode: state.mode,
    layout: state.layout,
    density: state.density,
    gentle: state.gentle,
    experience: state.experience,
    remindersEnabled: state.remindersEnabled,
    notificationsEnabled: state.notificationsEnabled,
    reminderKinds: state.reminderKinds,
    reminderTime: state.reminderTime,
    progressView: state.progressView,
    usageMs: state.usageMs,
    autoBackupEnabled: state.autoBackupEnabled,
    language: state.language || "auto",
    theme: state.theme || "auto",
    atmosphere: state.atmosphere !== false,
    welcomeDone: !!state.welcomeDone,
    pendingDeclaration: state.pendingDeclaration || "",
    voiceLanguage: state.voiceLanguage || "app",
    transcriptionQuality: state.transcriptionQuality || "auto",
    backupAudio: !!state.backupAudio,
    breathHaptics: state.breathHaptics !== false,
    breathSound: state.breathSound !== false
  };

  saveJSON(SETTINGS_KEY, clean);
}
