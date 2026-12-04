import { BACKUP_META_KEY, PRE_RESTORE_KEY, SETTINGS_KEY, STORE_KEY } from "../core/constants.js";
import { loadJSON, saveJSON } from "../core/store.js";
import { saveSettings } from "../settings/settings.js";
import { showToast } from "../ui/toast.js";
import { showConfirm } from "../ui/confirm.js";
import { $ } from "../ui/dom.js";
import { openDialog, closeDialog } from "../ui/dialog.js";
import { formatDateTime, t } from "../i18n/index.js";
import { exportAudio, importAudio, mergeAudioLists } from "../core/audio-store.js";

const GIS_SRC = "https://accounts.google.com/gsi/client";
const DRIVE_API = "https://www.googleapis.com/drive/v3";
const DRIVE_UPLOAD = "https://www.googleapis.com/upload/drive/v3";
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const BACKUP_FILENAME = "cosmic36-backup.json";
const SNAPSHOT_RE = /^cosmic36-backup-(\d{4}-\d{2}-\d{2})\.json$/;
const SNAPSHOT_KEEP = 14;
const GOOGLE_CONNECTED_KEY = "cosmic36_google_connected_v1";
const GOOGLE_HINT_KEY = "cosmic36_google_hint_v1";
// The Drive access token (scope: this app's own Drive folder only) lives about
// an hour. Keeping it here means closing or reloading the app no longer drops
// the connection; it is removed on sign-out or when Google rejects it.
const GOOGLE_TOKEN_KEY = "cosmic36_google_token_v1";
const AUTO_BACKUP_DELAY = 2000;
const AUTO_BACKUP_MIN_INTERVAL = 30000;
// Auto-backup refuses to overwrite Drive if the entry count drops below this
// fraction of the last backup (e.g. after "Clear current cycle data").
const SHRINK_RATIO = 0.5;
const SHRINK_MIN_ENTRIES = 5;

// ---------------------------------------------------------------------------
// Errors

class BackupError extends Error {
  /** kind: offline | network | auth | reauth | http | invalid | config */
  constructor(kind, message, status = 0) {
    super(message || kind);
    this.kind = kind;
    this.status = status;
  }
}

function describeError(error) {
  switch (error?.kind) {
    case "offline":
      return t("backup.err.offline");
    case "network":
      return t("backup.err.network");
    case "auth":
    case "reauth":
      return t("backup.err.auth");
    case "config":
      return error.message;
    case "invalid":
      return t("backup.err.invalid");
    default:
      return error?.status ? t("backup.err.status", { status: error.status }) : t("backup.err.unknown");
  }
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------
// Local data helpers (no Google needed)

function getClientId() {
  const meta = document.querySelector('meta[name="google-client-id"]');
  const id = meta?.content?.trim() || "";
  return id.includes("YOUR_GOOGLE_CLIENT_ID") ? "" : id;
}

function getBackupMeta() {
  return loadJSON(BACKUP_META_KEY, {});
}

function setBackupMeta(next) {
  saveJSON(BACKUP_META_KEY, { ...getBackupMeta(), ...next });
}

async function buildBackupPayload() {
  const settings = loadJSON(SETTINGS_KEY, {});
  const payload = {
    version: 1,
    app: "Cosmic 36",
    createdAt: new Date().toISOString(),
    settings,
    store: loadJSON(STORE_KEY, {})
  };
  // Voice memo audio only when the user chose to back it up (it can be large).
  if (settings.backupAudio) payload.audio = await exportAudio();
  return payload;
}

const isPlainObject = (value) => !!value && typeof value === "object" && !Array.isArray(value);

export function isValidBackup(payload) {
  if (!isPlainObject(payload) || !isPlainObject(payload.store) || !isPlainObject(payload.settings)) return false;
  if (payload.app && payload.app !== "Cosmic 36") return false;
  if (Number(payload.version) > 1) return false;
  return Object.values(payload.store).every(isPlainObject);
}

/** Number of non-empty written entries (notes, intention, reflection, close). */
export function countEntries(store) {
  let count = 0;
  const countMap = (map) => {
    if (!isPlainObject(map)) return;
    Object.values(map).forEach((v) => {
      if (typeof v === "string" && v.trim()) count += 1;
    });
  };
  Object.values(store || {}).forEach((cycle) => {
    if (!isPlainObject(cycle)) return;
    countMap(cycle.notes);
    countMap(cycle.intention);
    countMap(cycle.reflection);
    countMap(cycle.close);
    countMap(cycle.action);
    countMap(cycle.returned);
    if (isPlainObject(cycle.voice)) Object.values(cycle.voice).forEach((list) => (count += Array.isArray(list) ? list.length : 0));
  });
  return count;
}

/** Merge two cycles: newer wins per field, but never drop text the other side has. */
function mergeCycle(a, b) {
  const [newer, older] = (a.updatedAt || 0) >= (b.updatedAt || 0) ? [a, b] : [b, a];
  const out = { ...older, ...newer };
  for (const field of ["notes", "intention", "reflection", "close", "energy", "body", "action", "returned"]) {
    const merged = { ...(older[field] || {}) };
    for (const [k, v] of Object.entries(newer[field] || {})) {
      if (typeof v !== "string" || v.trim() || !merged[k]) merged[k] = v;
    }
    out[field] = merged;
  }
  out.done = { ...(older.done || {}), ...(newer.done || {}) };
  out.declaration = String(newer.declaration || "").trim() ? newer.declaration : older.declaration || "";
  // Voice memo lists: union by id per day (newer metadata wins, e.g. transcripts).
  const voice = {};
  for (const src of [older.voice || {}, newer.voice || {}]) {
    for (const [day, list] of Object.entries(src)) {
      const byId = new Map((voice[day] || []).map((m) => [m.id, m]));
      (Array.isArray(list) ? list : []).forEach((m) => m?.id && byId.set(m.id, { ...byId.get(m.id), ...m }));
      voice[day] = [...byId.values()].sort((a, b) => (a.at || 0) - (b.at || 0));
    }
  }
  out.voice = voice;
  out.updatedAt = Math.max(a.updatedAt || 0, b.updatedAt || 0);
  return out;
}

export function mergeStores(local, remote) {
  const out = { ...remote };
  for (const [key, cycle] of Object.entries(local)) {
    out[key] = remote[key] ? mergeCycle(cycle, remote[key]) : cycle;
  }
  return out;
}

function savePreRestoreSnapshot() {
  saveJSON(PRE_RESTORE_KEY, {
    savedAt: new Date().toISOString(),
    settings: loadJSON(SETTINGS_KEY, {}),
    store: loadJSON(STORE_KEY, {})
  });
}

/**
 * Replace local data with a backup (after saving an undo snapshot) and reload,
 * so no module keeps writing its stale in-memory copy.
 */
function applyBackupAndReload(payload, { message = t("backup.restoredReloading"), meta = {} } = {}) {
  const localSettings = loadJSON(SETTINGS_KEY, {});
  savePreRestoreSnapshot();
  saveJSON(SETTINGS_KEY, {
    ...payload.settings,
    // Device-specific choices stay as they are on this device.
    autoBackupEnabled: localSettings.autoBackupEnabled ?? payload.settings.autoBackupEnabled,
    usageMs: Math.max(Number(localSettings.usageMs) || 0, Number(payload.settings.usageMs) || 0)
  });
  saveJSON(STORE_KEY, payload.store);
  setBackupMeta({ lastRestoreAt: new Date().toISOString(), lastEntryCount: countEntries(payload.store), ...meta });
  showToast(message, "success");
  // Recordings in the backup are added (never replacing or deleting local ones).
  const audioDone = Array.isArray(payload.audio) ? importAudio(payload.audio).catch((e) => console.error(e)) : Promise.resolve();
  audioDone.then(() => window.setTimeout(() => window.location.reload(), 600));
}

function formatTimestamp(value) {
  if (!value) return t("backup.never");
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return t("backup.unknown");
  return formatDateTime(date);
}

function localDateKey(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function downloadTextFile(filename, text) {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------------------------------------------------------------------------
// Google Identity Services loader (lazy, keeps it off the critical path)

let gisPromise = null;

function isGisReady() {
  return !!window.google?.accounts?.oauth2;
}

function loadGis() {
  if (isGisReady()) return Promise.resolve();
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = GIS_SRC;
    script.async = true;
    script.onload = () => (isGisReady() ? resolve() : reject(new BackupError("network", "gis_unavailable")));
    script.onerror = () => {
      gisPromise = null; // allow a retry later
      script.remove();
      reject(new BackupError(navigator.onLine === false ? "offline" : "network", "gis_load_failed"));
    };
    document.head.appendChild(script);
  });
  return gisPromise;
}

// ---------------------------------------------------------------------------

export function initBackup(state) {
  const signInBtn = $("googleSignInBtn");
  const signOutBtn = $("googleSignOutBtn");
  const backupBtn = $("backupNowBtn");
  const restoreBtn = $("restoreNowBtn");
  const deleteBtn = $("deleteBackupBtn");
  const deleteDialog = $("deleteBackupDialog");
  const deleteConfirmBtn = $("deleteBackupConfirm");
  const deleteCancelBtn = $("deleteBackupCancel");
  const restoreDialog = $("restoreDialog");
  const restoreSelect = $("restoreVersionSelect");
  const restoreConfirmBtn = $("restoreConfirm");
  const restoreCancelBtn = $("restoreCancel");
  const undoRestoreBtn = $("undoRestoreBtn");
  const downloadFileBtn = $("downloadBackupFileBtn");
  const importFileBtn = $("importBackupFileBtn");
  const importFileInput = $("importBackupFileInput");
  const statusLine = $("googleStatus");
  const backupMetaLine = $("backupMeta");
  const autoBackupToggle = $("autoBackupEnabled");

  initFileBackup();
  initUndoRestore();

  if (!signInBtn || !signOutBtn || !backupBtn || !restoreBtn || !deleteBtn || !statusLine || !backupMetaLine || !autoBackupToggle) {
    return;
  }

  const clientId = getClientId();
  let linked = loadJSON(GOOGLE_CONNECTED_KEY, false) === true;
  const savedToken = loadJSON(GOOGLE_TOKEN_KEY, null);
  let accessToken = linked && savedToken?.token ? String(savedToken.token) : "";
  let tokenExpiry = accessToken ? Number(savedToken.expiry) || 0 : 0;
  const syncNowBtn = $("syncNowBtn");
  let tokenClient = null;
  let tokenRequest = null;
  let isBusy = false;
  let statusOverride = "";
  let statusIsOffline = false;
  let autoBackupTimer = null;
  let autoBackupPending = false;
  let lastAutoBackupAt = 0;
  let remoteFiles = [];
  let lastSettingsSig = settingsSignature(loadJSON(SETTINGS_KEY, {}));
  const actionButtons = [backupBtn, restoreBtn, deleteBtn];
  const originalLabels = new Map(actionButtons.map((btn) => [btn, btn.textContent]));
  // Translated label for a button at rest (falls back to its initial text).
  const restingLabel = (btn) => (btn.dataset.i18n ? t(btn.dataset.i18n) : originalLabels.get(btn));

  // ---- UI state -----------------------------------------------------------

  function isTokenValid() {
    return !!accessToken && Date.now() < tokenExpiry;
  }

  function renderStatus() {
    const hint = loadJSON(GOOGLE_HINT_KEY, "");
    const who = hint ? t("backup.asWho", { email: hint }) : "";
    const needsReconnect = linked && !isTokenValid();

    signInBtn.hidden = linked && !needsReconnect;
    signInBtn.textContent = linked ? t("backup.reconnect") : t("backup.connect");
    signInBtn.disabled = !clientId || isBusy;
    signOutBtn.hidden = !linked;
    actionButtons.forEach((btn) => {
      btn.disabled = !linked || isBusy;
    });

    let text;
    if (!clientId) text = t("backup.err.config");
    else if (statusOverride) text = statusOverride;
    else if (!linked) text = t("backup.status.notConnected");
    else if (!needsReconnect) text = t("backup.status.connected", { who });
    else if (state.autoBackupEnabled && autoBackupPending)
      text = t("backup.status.linkedWaiting", { who });
    else text = t("backup.status.linked", { who });
    statusLine.textContent = text;
    // Google needs a tap to hand out a new token (browsers block sign-in
    // windows that open by themselves): offer one quiet button by the note.
    if (syncNowBtn) {
      syncNowBtn.hidden = !(clientId && linked && state.autoBackupEnabled && autoBackupPending && !isTokenValid());
      syncNowBtn.disabled = isBusy;
    }
  }

  function setStatus(text, { offline = false } = {}) {
    statusOverride = text || "";
    statusIsOffline = !!text && offline;
    renderStatus();
  }

  function updateBackupMetaLine() {
    const meta = getBackupMeta();
    const parts = [t("backup.meta.last", { when: formatTimestamp(meta.lastBackupAt) })];
    if (meta.lastFileBackupAt) parts.push(t("backup.meta.lastFile", { when: formatTimestamp(meta.lastFileBackupAt) }));
    parts.push(t("backup.meta.lastRestore", { when: formatTimestamp(meta.lastRestoreAt) }));
    backupMetaLine.textContent = parts.join(" ");
  }

  function setLinked(next) {
    linked = !!next;
    if (linked) saveJSON(GOOGLE_CONNECTED_KEY, true);
    else localStorage.removeItem(GOOGLE_CONNECTED_KEY);
    renderStatus();
  }

  function setBusy(activeBtn, label) {
    isBusy = !!activeBtn;
    actionButtons.forEach((btn) => {
      if (!isBusy) {
        btn.textContent = restingLabel(btn);
        btn.classList.remove("isBusy");
      }
    });
    if (activeBtn) {
      activeBtn.textContent = label;
      activeBtn.classList.add("isBusy");
    }
    renderStatus();
  }

  // ---- Tokens ---------------------------------------------------------------

  function ensureTokenClient() {
    if (tokenClient) return tokenClient;
    if (!clientId) throw new BackupError("config", t("backup.err.config"));
    if (!isGisReady()) return null;
    tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      callback: (response) => {
        const pending = tokenRequest;
        tokenRequest = null;
        if (!pending) return;
        if (response?.error) {
          pending.reject(new BackupError("auth", response.error));
          return;
        }
        if (!window.google.accounts.oauth2.hasGrantedAllScopes(response, DRIVE_SCOPE)) {
          const denied = new BackupError("auth", t("backup.err.scopeDenied"));
          denied.scopeDenied = true;
          pending.reject(denied);
          return;
        }
        accessToken = response.access_token;
        tokenExpiry = Date.now() + (Number(response.expires_in) || 3600) * 1000 - 60000;
        saveJSON(GOOGLE_TOKEN_KEY, { token: accessToken, expiry: tokenExpiry });
        statusOverride = "";
        setLinked(true);
        pending.resolve(accessToken);
        rememberAccountHint();
        if (autoBackupPending) scheduleAutoBackup();
      },
      error_callback: (error) => {
        // Popup blocked, closed by the user, or other non-OAuth failure.
        const pending = tokenRequest;
        tokenRequest = null;
        pending?.reject(new BackupError("auth", error?.type || "token_request_failed"));
      }
    });
    return tokenClient;
  }

  /**
   * Get an access token. Must be called synchronously inside a click handler
   * (before any await) when a popup may be needed, or browsers block it.
   * Non-interactive callers never open a popup: they get a "reauth" error.
   */
  function ensureAccessToken({ interactive }) {
    if (isTokenValid()) return Promise.resolve(accessToken);
    if (!interactive) return Promise.reject(new BackupError("reauth", "Google session expired"));
    if (tokenRequest) return tokenRequest.promise;

    let client;
    try {
      client = ensureTokenClient();
    } catch (error) {
      return Promise.reject(error);
    }

    const pending = {};
    pending.promise = new Promise((resolve, reject) => {
      pending.resolve = resolve;
      pending.reject = reject;
    });
    tokenRequest = pending;

    const request = (c) => {
      const hint = loadJSON(GOOGLE_HINT_KEY, "");
      c.requestAccessToken({ prompt: "", ...(hint ? { login_hint: hint } : {}) });
    };

    try {
      if (client) {
        request(client);
      } else {
        // GIS not loaded yet (slow network): load, then try. The popup may be
        // blocked if this takes long; the error path offers a retry button.
        loadGis()
          .then(() => request(ensureTokenClient()))
          .catch((error) => {
            tokenRequest = null;
            pending.reject(error);
          });
      }
    } catch (error) {
      tokenRequest = null;
      pending.reject(error);
    }
    return pending.promise;
  }

  function clearToken() {
    accessToken = "";
    tokenExpiry = 0;
    localStorage.removeItem(GOOGLE_TOKEN_KEY);
  }

  async function rememberAccountHint() {
    try {
      const about = await driveFetch(`${DRIVE_API}/about?fields=user(emailAddress)`, {}, { interactive: false });
      const email = about?.user?.emailAddress;
      if (email) {
        saveJSON(GOOGLE_HINT_KEY, email);
        renderStatus();
      }
    } catch {
      // Optional nicety only.
    }
  }

  // ---- Drive requests -------------------------------------------------------

  async function driveFetch(url, options = {}, { interactive = false, as = "json", retried = false } = {}) {
    const token = await ensureAccessToken({ interactive });
    let response;
    try {
      response = await fetch(url, {
        ...options,
        headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) }
      });
    } catch (error) {
      throw new BackupError(navigator.onLine === false ? "offline" : "network", error?.message);
    }

    if (!retried) {
      if (response.status === 401) {
        // Token expired early or was revoked: drop it and try once more.
        clearToken();
        return driveFetch(url, options, { interactive, as, retried: true });
      }
      if (response.status === 429 || response.status >= 500) {
        await delay(1500);
        return driveFetch(url, options, { interactive, as, retried: true });
      }
    }

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      if (response.status === 401) {
        clearToken();
        throw new BackupError("auth", text, 401);
      }
      throw new BackupError("http", text, response.status);
    }
    if (as === "json") return response.json();
    if (as === "text") return response.text();
    return null;
  }

  /** All Cosmic 36 files in the app data folder: { latest, snapshots[] }. */
  async function listRemote(opts) {
    const params = new URLSearchParams({
      spaces: "appDataFolder",
      pageSize: "200",
      q: "trashed=false",
      fields: "files(id,name,modifiedTime)"
    });
    const data = await driveFetch(`${DRIVE_API}/files?${params}`, {}, opts);
    const files = data.files || [];
    const latest = files.find((f) => f.name === BACKUP_FILENAME) || null;
    const snapshots = files
      .map((f) => ({ ...f, day: SNAPSHOT_RE.exec(f.name)?.[1] }))
      .filter((f) => f.day)
      .sort((a, b) => b.day.localeCompare(a.day));
    remoteFiles = files;
    return { latest, snapshots };
  }

  function multipart(metadata, data) {
    const boundary = `cosmic36-${crypto.randomUUID()}`;
    const body = [
      `--${boundary}`,
      "Content-Type: application/json; charset=UTF-8",
      "",
      JSON.stringify(metadata),
      `--${boundary}`,
      "Content-Type: application/json",
      "",
      JSON.stringify(data),
      `--${boundary}--`
    ].join("\r\n");
    return { body, headers: { "Content-Type": `multipart/related; boundary=${boundary}` } };
  }

  function uploadFile(name, fileId, payload, opts) {
    const metadata = fileId ? { name } : { name, parents: ["appDataFolder"] };
    const { body, headers } = multipart(metadata, payload);
    const url = fileId
      ? `${DRIVE_UPLOAD}/files/${fileId}?uploadType=multipart&fields=id,modifiedTime`
      : `${DRIVE_UPLOAD}/files?uploadType=multipart&fields=id,modifiedTime`;
    return driveFetch(url, { method: fileId ? "PATCH" : "POST", headers, body }, opts);
  }

  async function downloadFile(fileId, opts) {
    const raw = await driveFetch(`${DRIVE_API}/files/${fileId}?alt=media`, {}, { ...opts, as: "text" });
    try {
      return JSON.parse(raw);
    } catch {
      throw new BackupError("invalid", "Backup is not valid JSON");
    }
  }

  function deleteFile(fileId, opts) {
    return driveFetch(`${DRIVE_API}/files/${fileId}`, { method: "DELETE" }, { ...opts, as: "none" });
  }

  /** Keep one snapshot per day (the first backup of that day), at most SNAPSHOT_KEEP. */
  async function rotateSnapshots(snapshots, payload, opts) {
    try {
      const today = localDateKey();
      let list = snapshots;
      if (!snapshots.some((s) => s.day === today)) {
        await uploadFile(`cosmic36-backup-${today}.json`, "", payload, opts);
        list = [{ day: today }, ...snapshots];
      }
      const stale = list.slice(SNAPSHOT_KEEP).filter((s) => s.id);
      for (const s of stale) await deleteFile(s.id, opts);
    } catch (error) {
      console.warn("Snapshot rotation failed", error);
    }
  }

  // ---- Backup ---------------------------------------------------------------

  /**
   * Upload this device's data. Returns { ok, reason }.
   * auto=true never prompts; it pauses with a status message instead.
   */
  async function runBackup({ auto }) {
    const opts = { interactive: !auto };
    const meta = getBackupMeta();
    const payload = await buildBackupPayload();
    const entries = countEntries(payload.store);
    const { latest, snapshots } = await listRemote(opts);

    // Another device (or a fresh install) would be overwritten: merge instead.
    const remoteChanged = latest && latest.modifiedTime !== meta.remoteModifiedTime;
    if (remoteChanged) {
      if (auto) return { ok: false, reason: "conflict" };
      const when = formatTimestamp(latest.modifiedTime);
      const merge = await showConfirm({
        title: t("backup.merge.title"),
        message: t("backup.merge.message", { when }),
        confirmText: t("backup.merge.ok"),
        cancelText: t("common.cancel")
      });
      if (!merge) return { ok: false, reason: "cancelled" };
      const remote = await downloadFile(latest.id, opts);
      if (!isValidBackup(remote)) throw new BackupError("invalid");
      const merged = { ...payload, store: mergeStores(payload.store, remote.store) };
      if (payload.audio || remote.audio) merged.audio = mergeAudioLists(payload.audio, remote.audio);
      const saved = await uploadFile(BACKUP_FILENAME, latest.id, merged, opts);
      await rotateSnapshots(snapshots, merged, opts);
      const now = new Date().toISOString();
      applyBackupAndReload(
        { ...merged, settings: loadJSON(SETTINGS_KEY, {}) },
        {
          message: t("backup.mergedReloading"),
          meta: { lastBackupAt: now, remoteModifiedTime: saved.modifiedTime, lastRestoreAt: meta.lastRestoreAt || "" }
        }
      );
      return { ok: true, reason: "merged" };
    }

    // Large drop in written entries (e.g. cleared cycle): don't silently overwrite.
    const lastCount = Number(meta.lastEntryCount) || 0;
    if (lastCount >= SHRINK_MIN_ENTRIES && entries < lastCount * SHRINK_RATIO) {
      if (auto) return { ok: false, reason: "shrink", entries, lastCount };
      const ok = await showConfirm({
        title: t("backup.fewer.title"),
        message: t("backup.fewer.message", { entries, lastCount }),
        confirmText: t("backup.fewer.ok"),
        cancelText: t("common.cancel"),
        tone: "danger"
      });
      if (!ok) return { ok: false, reason: "cancelled" };
    }

    const saved = await uploadFile(BACKUP_FILENAME, latest?.id || "", payload, opts);
    await rotateSnapshots(snapshots, payload, opts);
    setBackupMeta({
      lastBackupAt: new Date().toISOString(),
      remoteModifiedTime: saved.modifiedTime,
      lastEntryCount: entries
    });
    updateBackupMetaLine();
    return { ok: true };
  }

  async function offerSignInAgain(title, error) {
    if (error?.kind !== "auth") return;
    const retry = await showConfirm({
      title,
      message: error.scopeDenied ? error.message : t("backup.signInAgain.message"),
      confirmText: t("backup.signInAgain.ok"),
      cancelText: t("common.dismiss")
    });
    if (!retry) return;
    try {
      clearToken();
      await ensureAccessToken({ interactive: true });
      showToast(t("backup.toast.signedInAgain"), "success");
    } catch (err) {
      console.error(err);
      showToast(t("backup.toast.signInFailed"), "warn");
    }
  }

  async function handleBackupClick() {
    if (isBusy) return;
    // Start the token request synchronously so the popup counts as user-initiated.
    const tokenPromise = ensureAccessToken({ interactive: true });
    setBusy(backupBtn, t("backup.busy.backingUp"));
    try {
      await tokenPromise;
      const result = await runBackup({ auto: false });
      if (result.ok && result.reason !== "merged") {
        autoBackupPending = false;
        statusOverride = "";
        showToast(t("backup.toast.saved"), "success");
      }
    } catch (error) {
      console.error(error);
      showToast(t("backup.toast.failed", { reason: describeError(error) }), "warn");
      if (error.kind === "offline") autoBackupPending = true;
      await offerSignInAgain(t("backup.title.backupFailed"), error);
    } finally {
      setBusy(null);
    }
  }

  // ---- Auto-backup ----------------------------------------------------------

  function scheduleAutoBackup() {
    if (!state.autoBackupEnabled || !linked) return;
    autoBackupPending = true;
    if (autoBackupTimer) return;
    // Throttle, but never drop a change: wait until the window ends instead.
    const wait = Math.max(AUTO_BACKUP_DELAY, lastAutoBackupAt + AUTO_BACKUP_MIN_INTERVAL - Date.now());
    autoBackupTimer = window.setTimeout(runAutoBackup, wait);
  }

  async function runAutoBackup() {
    autoBackupTimer = null;
    if (!autoBackupPending || !state.autoBackupEnabled || !linked) return;
    if (isBusy) {
      scheduleAutoBackup();
      return;
    }
    if (navigator.onLine === false) {
      setStatus(t("backup.status.offline"), { offline: true });
      return;
    }
    if (!isTokenValid()) {
      // Never open a popup without a click (browsers block it): the changes
      // wait, and renderStatus shows the "Back up" button by the note.
      renderStatus();
      return;
    }

    autoBackupPending = false;
    isBusy = true;
    try {
      const result = await runBackup({ auto: true });
      if (result.ok) {
        lastAutoBackupAt = Date.now();
        setStatus("");
      } else if (result.reason === "conflict") {
        setStatus(t("backup.status.autoPausedMerge"));
      } else if (result.reason === "shrink") {
        setStatus(
          t("backup.status.autoPausedFewer", { entries: result.entries, lastCount: result.lastCount })
        );
      }
    } catch (error) {
      console.error(error);
      autoBackupPending = true;
      if (error.kind === "offline" || error.kind === "network") {
        setStatus(t("backup.status.offline"), { offline: true });
      } else {
        setStatus(t("backup.status.autoFailed", { reason: describeError(error) }));
      }
    } finally {
      isBusy = false;
      renderStatus();
    }
  }

  function settingsSignature(settings) {
    // usageMs changes on every tab switch; it isn't worth a backup on its own.
    const { usageMs, ...rest } = settings || {};
    return JSON.stringify(rest);
  }

  function handleStorageEvent(event) {
    const key = event?.detail?.key;
    if (key === SETTINGS_KEY) {
      const sig = settingsSignature(loadJSON(SETTINGS_KEY, {}));
      if (sig === lastSettingsSig) return;
      lastSettingsSig = sig;
    } else if (key !== STORE_KEY) {
      return;
    }
    scheduleAutoBackup();
  }

  // ---- Restore --------------------------------------------------------------

  async function handleRestoreClick() {
    if (isBusy) return;
    const tokenPromise = ensureAccessToken({ interactive: true });
    setBusy(restoreBtn, t("backup.busy.loading"));
    let listing;
    try {
      await tokenPromise;
      listing = await listRemote({ interactive: true });
    } catch (error) {
      console.error(error);
      showToast(t("backup.toast.loadFailed", { reason: describeError(error) }), "warn");
      setBusy(null);
      await offerSignInAgain(t("backup.title.restoreFailed"), error);
      return;
    }
    setBusy(null);

    const { latest, snapshots } = listing;
    if (!latest && !snapshots.length) {
      showToast(t("backup.toast.noneInDrive"), "warn");
      return;
    }

    if (!restoreDialog || !restoreSelect || !restoreConfirmBtn) {
      const ok = await showConfirm({
        title: t("backup.restore.title"),
        message: t("backup.restore.message", { when: formatTimestamp(latest?.modifiedTime) }),
        confirmText: t("html.restoreConfirm"),
        cancelText: t("common.cancel")
      });
      if (ok) await restoreFrom(latest || snapshots[0], latest);
      return;
    }

    restoreSelect.innerHTML = "";
    const addOption = (file, label) => {
      const opt = document.createElement("option");
      opt.value = file.id;
      opt.textContent = label;
      restoreSelect.appendChild(opt);
    };
    if (latest) addOption(latest, t("backup.option.latest", { when: formatTimestamp(latest.modifiedTime) }));
    snapshots.forEach((s) => addOption(s, t("backup.option.snapshot", { day: s.day })));
    restoreDialog._latest = latest;
    openDialog(restoreDialog, restoreBtn);
  }

  async function restoreFrom(file, latest) {
    if (!file || isBusy) return;
    setBusy(restoreBtn, t("backup.busy.restoring"));
    try {
      const payload = await downloadFile(file.id, { interactive: true });
      if (!isValidBackup(payload)) throw new BackupError("invalid");
      // Treat the current Drive state as "seen" so the next backup doesn't flag a conflict.
      applyBackupAndReload(payload, { meta: { remoteModifiedTime: latest?.modifiedTime || "" } });
    } catch (error) {
      console.error(error);
      showToast(t("backup.toast.restoreFailed", { reason: describeError(error) }), "warn");
      await offerSignInAgain(t("backup.title.restoreFailed"), error);
    } finally {
      setBusy(null);
    }
  }

  // ---- Delete ---------------------------------------------------------------

  async function handleDeleteConfirmed() {
    if (isBusy) return;
    const tokenPromise = ensureAccessToken({ interactive: true });
    setBusy(deleteBtn, t("backup.busy.deleting"));
    try {
      await tokenPromise;
      const { latest, snapshots } = await listRemote({ interactive: true });
      const files = [latest, ...snapshots].filter(Boolean);
      if (!files.length) {
        showToast(t("backup.toast.noneYet"), "warn");
        return;
      }
      for (const f of files) await deleteFile(f.id, { interactive: true });
      setBackupMeta({ lastBackupAt: "", remoteModifiedTime: "", lastEntryCount: 0 });
      updateBackupMetaLine();
      showToast(t("backup.toast.deleted"), "success");
    } catch (error) {
      console.error(error);
      showToast(t("backup.toast.deleteFailed", { reason: describeError(error) }), "warn");
      await offerSignInAgain(t("backup.title.deleteFailed"), error);
    } finally {
      setBusy(null);
    }
  }

  // ---- Sign in / out --------------------------------------------------------

  async function handleSignInClick() {
    const tokenPromise = ensureAccessToken({ interactive: true });
    try {
      await tokenPromise;
      showToast(t("backup.toast.connected"), "success");
    } catch (error) {
      console.error(error);
      const blocked = /popup/.test(error?.message || "");
      showToast(blocked ? t("backup.toast.popupBlocked") : t("backup.toast.signInFailedReason", { reason: describeError(error) }), "warn");
      return;
    }

    // New device / new link: if Drive already has a backup, offer it first.
    if (getBackupMeta().remoteModifiedTime) return;
    try {
      const { latest } = await listRemote({ interactive: false });
      if (!latest) return;
      const restore = await showConfirm({
        title: t("backup.found.title"),
        message: t("backup.found.message", { when: formatTimestamp(latest.modifiedTime) }),
        confirmText: t("backup.found.ok"),
        cancelText: t("common.notNow")
      });
      if (restore) handleRestoreClick();
    } catch (error) {
      console.warn(error);
    }
  }

  function handleSignOut() {
    if (accessToken && window.google?.accounts?.oauth2?.revoke) {
      window.google.accounts.oauth2.revoke(accessToken, () => {});
    }
    clearToken();
    autoBackupPending = false;
    if (autoBackupTimer) window.clearTimeout(autoBackupTimer);
    autoBackupTimer = null;
    statusOverride = "";
    localStorage.removeItem(GOOGLE_HINT_KEY);
    setBackupMeta({ remoteModifiedTime: "", lastEntryCount: 0 });
    setLinked(false);
  }

  // ---- Wiring ---------------------------------------------------------------

  signInBtn.addEventListener("click", handleSignInClick);
  signOutBtn.addEventListener("click", () => {
    handleSignOut();
    showToast(t("backup.toast.signedOut"));
  });
  backupBtn.addEventListener("click", handleBackupClick);
  syncNowBtn?.addEventListener("click", async () => {
    if (isBusy) return;
    // Token request starts inside the tap, so the Google window is allowed.
    const tokenPromise = ensureAccessToken({ interactive: true });
    syncNowBtn.disabled = true;
    try {
      await tokenPromise;
    } catch (error) {
      console.error(error);
      const blocked = /popup/.test(error?.message || "");
      showToast(blocked ? t("backup.toast.popupBlocked") : t("backup.toast.signInFailedReason", { reason: describeError(error) }), "warn");
      renderStatus();
      return;
    }
    autoBackupPending = true;
    if (autoBackupTimer) window.clearTimeout(autoBackupTimer);
    autoBackupTimer = null;
    await runAutoBackup();
    if (!autoBackupPending && !statusOverride) showToast(t("backup.toast.saved"), "success");
    else if (statusOverride) showToast(statusOverride, "warn");
  });
  restoreBtn.addEventListener("click", handleRestoreClick);

  deleteBtn.addEventListener("click", () => {
    if (deleteDialog && deleteConfirmBtn && deleteCancelBtn) openDialog(deleteDialog, deleteBtn);
    else handleDeleteConfirmed();
  });
  deleteConfirmBtn?.addEventListener("click", () => {
    // Token request must start inside this click; closing the dialog first is fine.
    if (deleteDialog) closeDialog(deleteDialog, deleteBtn);
    handleDeleteConfirmed();
  });
  deleteCancelBtn?.addEventListener("click", () => deleteDialog && closeDialog(deleteDialog, deleteBtn));
  deleteDialog?.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeDialog(deleteDialog, deleteBtn);
  });

  restoreConfirmBtn?.addEventListener("click", () => {
    const fileId = restoreSelect?.value;
    const file = remoteFiles.find((f) => f.id === fileId);
    const latest = restoreDialog._latest;
    closeDialog(restoreDialog, restoreBtn);
    restoreFrom(file, latest);
  });
  restoreCancelBtn?.addEventListener("click", () => closeDialog(restoreDialog, restoreBtn));
  restoreDialog?.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeDialog(restoreDialog, restoreBtn);
  });

  autoBackupToggle.checked = !!state.autoBackupEnabled;
  autoBackupToggle.addEventListener("change", () => {
    state.autoBackupEnabled = autoBackupToggle.checked;
    saveSettings(state);
    showToast(state.autoBackupEnabled ? t("backup.toast.autoOn") : t("backup.toast.autoOff"));
    renderStatus();
  });

  document.addEventListener("cosmic36:localstorage-saved", handleStorageEvent);
  window.addEventListener("online", () => {
    if (statusIsOffline) setStatus("");
    if (autoBackupPending) scheduleAutoBackup();
  });
  // Best effort: push pending changes before the tab goes to the background.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden" || !autoBackupPending || !isTokenValid()) return;
    if (autoBackupTimer) window.clearTimeout(autoBackupTimer);
    runAutoBackup();
  });

  // Preload GIS when idle so the sign-in popup opens instantly on click.
  if (clientId) {
    const preload = () => loadGis().then(renderStatus).catch(() => {});
    if ("requestIdleCallback" in window) window.requestIdleCallback(preload, { timeout: 4000 });
    else window.setTimeout(preload, 1500);
  }

  renderStatus();
  updateBackupMetaLine();

  // ---- File backup & undo (work without Google) ----------------------------

  function initFileBackup() {
    downloadFileBtn?.addEventListener("click", async () => {
      const payload = await buildBackupPayload();
      downloadTextFile(`cosmic36-backup-${localDateKey()}.json`, JSON.stringify(payload, null, 2));
      setBackupMeta({ lastFileBackupAt: payload.createdAt });
      if (backupMetaLine) updateBackupMetaLine();
      showToast(t("backup.toast.fileDownloaded"), "success");
    });

    importFileBtn?.addEventListener("click", () => importFileInput?.click());
    importFileInput?.addEventListener("change", async () => {
      const file = importFileInput.files?.[0];
      importFileInput.value = "";
      if (!file) return;
      let payload;
      try {
        payload = JSON.parse(await file.text());
      } catch {
        payload = null;
      }
      if (!isValidBackup(payload)) {
        showToast(t("backup.toast.notABackup"), "warn");
        return;
      }
      const ok = await showConfirm({
        title: t("backup.import.title"),
        message: t("backup.import.message", { when: formatTimestamp(payload.createdAt), entries: countEntries(payload.store) }),
        confirmText: t("backup.import.ok"),
        cancelText: t("common.cancel")
      });
      if (ok) applyBackupAndReload(payload, { message: t("backup.importedReloading") });
    });
  }

  function initUndoRestore() {
    if (!undoRestoreBtn) return;
    const snapshot = loadJSON(PRE_RESTORE_KEY, null);
    if (!snapshot?.store || !snapshot?.settings) return;
    undoRestoreBtn.hidden = false;
    undoRestoreBtn.textContent = t("backup.undo.button", { when: formatTimestamp(snapshot.savedAt) });
    undoRestoreBtn.addEventListener("click", async () => {
      const ok = await showConfirm({
        title: t("backup.undo.title"),
        message: t("backup.undo.message"),
        confirmText: t("backup.undo.ok"),
        cancelText: t("common.cancel")
      });
      if (!ok) return;
      saveJSON(SETTINGS_KEY, snapshot.settings);
      saveJSON(STORE_KEY, snapshot.store);
      localStorage.removeItem(PRE_RESTORE_KEY);
      showToast(t("backup.toast.undone"), "success");
      window.setTimeout(() => window.location.reload(), 600);
    });
  }
}
