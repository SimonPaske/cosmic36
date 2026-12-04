import { getDayType } from "../core/cycle.js";
import { patternDayForAbs } from "../core/pattern.js";
import { formatDate, formatTime, t } from "../i18n/index.js";
import { $ } from "../ui/dom.js";
import { showToast } from "../ui/toast.js";
import { saveSettings } from "../settings/settings.js";

let reminderTimer = null;

export function initNotifications(state) {
  const notifToggle = $("notifToggle");
  const testNotifBtn = $("testNotifBtn");
  const notifStatus = $("notifStatus");
  const notifStatusPill = $("notifStatusPill");
  const notifAppStatus = $("notifAppStatus");
  const notifPermStatus = $("notifPermStatus");
  const notifHelp = $("notifHelp");
  const nextReminderText = $("nextReminderText");
  const reminderMeta = $("reminderMeta");

  function persistNotifSetting(nextEnabled) {
    state.notificationsEnabled = !!nextEnabled;
    saveSettings(state);
  }

  function setNotifToastFromState() {
    if (!("Notification" in window)) {
      showToast(t("notif.toast.unsupported"), "warn");
      return;
    }
    const permission = Notification.permission;
    if (permission === "granted") {
      showToast(state.notificationsEnabled ? t("notif.toast.enabled") : t("notif.toast.off"), state.notificationsEnabled ? "success" : "warn");
    } else if (permission === "denied") showToast(t("notif.toast.blocked"), "warn");
    else showToast(t("notif.toast.permissionNeeded"), "warn");
  }

  function updateNotifUI() {
    if (!notifStatus || !notifStatusPill || !notifToggle) return;
    if (!("Notification" in window)) {
      notifStatus.textContent = t("notif.status.unsupported");
      notifStatusPill.classList.remove("ok", "warn");
      notifStatusPill.classList.add("warn");
      if (notifToggle) {
        notifToggle.disabled = true;
        notifToggle.checked = false;
      }
      if (notifAppStatus) notifAppStatus.textContent = t("notif.appSetting", { value: t("common.off") });
      if (notifPermStatus) notifPermStatus.textContent = t("notif.permission", { value: t("notif.perm.unsupported") });
      if (notifHelp) notifHelp.hidden = true;
      if (testNotifBtn) testNotifBtn.disabled = true;
      return;
    }

    const permission = Notification.permission;
    if (permission === "denied" && state.notificationsEnabled) {
      persistNotifSetting(false);
    }
    const appEnabled = !!state.notificationsEnabled;
    if (notifAppStatus) notifAppStatus.textContent = t("notif.appSetting", { value: appEnabled ? t("common.on") : t("common.off") });
    if (notifPermStatus) {
      notifPermStatus.textContent = t("notif.permission", { value: t(`notif.perm.${permission}`) });
    }

    if (permission === "granted") {
      notifToggle.disabled = false;
      notifToggle.checked = appEnabled;
      if (appEnabled) {
        notifStatus.textContent = t("notif.toast.enabled");
        notifStatusPill.classList.remove("warn");
        notifStatusPill.classList.add("ok");
        if (testNotifBtn) testNotifBtn.disabled = false;
      } else {
        notifStatus.textContent = t("notif.status.offInApp");
        notifStatusPill.classList.remove("ok");
        notifStatusPill.classList.remove("warn");
        if (testNotifBtn) testNotifBtn.disabled = true;
      }
      if (notifHelp) notifHelp.hidden = true;
    } else if (permission === "denied") {
      notifStatus.textContent = t("notif.status.blocked");
      notifStatusPill.classList.remove("ok");
      notifStatusPill.classList.add("warn");
      notifToggle.disabled = true;
      notifToggle.checked = false;
      if (notifHelp) {
        notifHelp.hidden = false;
        notifHelp.textContent = t("notif.help");
      }
      if (testNotifBtn) testNotifBtn.disabled = true;
    } else {
      notifToggle.disabled = false;
      notifToggle.checked = appEnabled;
      notifStatus.textContent = appEnabled
        ? t("notif.status.needsPermission")
        : t("notif.status.offInApp");
      notifStatusPill.classList.remove("ok", "warn");
      if (notifHelp) notifHelp.hidden = true;
      if (testNotifBtn) testNotifBtn.disabled = true;
    }
  }

  function isReminderDay(dayInCycle) {
    const type = getDayType(dayInCycle);
    if (state.reminderKinds === "anchor_echo") return type === "anchor" || type === "echo";
    if (state.reminderKinds === "anchor") return type === "anchor";
    if (state.reminderKinds === "echo") return type === "echo";
    return false;
  }

  function parseHHMM(hhmm) {
    const [hh, mm] = String(hhmm || "09:00").split(":").map(Number);
    return { hh: Number.isFinite(hh) ? hh : 9, mm: Number.isFinite(mm) ? mm : 0 };
  }

  function formatWhen(date) {
    return `${formatDate(date, { month: "short", day: "numeric" })} ${formatTime(date, { hour: "2-digit", minute: "2-digit" })}`;
  }

  function computeNextReminder() {
    if (!state.remindersEnabled || !state.dobStr || state.todayAbs == null) return null;

    // Reminder days follow the personal pattern. Before one has started, they
    // are projected from the next start window.
    const startAbs = state.dayInCycle != null
      ? state.todayAbs - (state.dayInCycle - 1)
      : state.nextStartAbs;
    if (startAbs == null) return null;

    const { hh, mm } = parseHHMM(state.reminderTime);
    const now = new Date();

    for (let offset = 0; offset < 72; offset++) {
      const abs = state.todayAbs + offset;
      const day = patternDayForAbs(startAbs, abs);
      if (day == null || !isReminderDay(day)) continue;

      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hh, mm, 0, 0);
      if (d.getTime() > now.getTime()) {
        return { when: d, abs, dayInCycle: day, type: getDayType(day) };
      }
    }
    return null;
  }

  // Android Chrome (and installed PWAs) refuse `new Notification()` with
  // "Illegal constructor": there, only the service worker may show one.
  // So we always go through the service worker, and use the page
  // constructor only as a last resort (desktop without a service worker).
  async function serviceWorkerRegistration() {
    if (!("serviceWorker" in navigator)) return null;
    try {
      const existing = await navigator.serviceWorker.getRegistration();
      if (existing?.active) return existing;
      if (!existing) await navigator.serviceWorker.register("./service-worker.js");
      // Wait for it to activate, but never hang the button.
      return await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve) => setTimeout(() => resolve(null), 4000))
      ]);
    } catch {
      return null;
    }
  }

  async function tryShowNotification(title, body, { tag = "cosmic36" } = {}) {
    if (!("Notification" in window)) return false;
    if (!state.notificationsEnabled) return false;
    if (Notification.permission !== "granted") return false;
    const options = {
      body,
      tag,
      renotify: true,
      icon: "./icons/icon-192.png",
      badge: "./icons/icon-192.png",
      lang: document.documentElement.lang || undefined,
      data: { url: "./" }
    };
    const reg = await serviceWorkerRegistration();
    if (reg?.showNotification) {
      try {
        await reg.showNotification(title, options);
        return true;
      } catch (error) {
        console.warn("showNotification failed", error);
      }
    }
    try {
      new Notification(title, options);
      return true;
    } catch (error) {
      console.warn("Notification constructor failed", error);
      return false;
    }
  }

  function updateNextReminderUI() {
    const next = computeNextReminder();
    if (nextReminderText) {
      nextReminderText.textContent = next
        ? t("reminder.next", { type: t(`reminder.type.${next.type}`), when: formatWhen(next.when) })
        : (state.remindersEnabled ? t("reminder.nextNone") : t("reminder.off"));
    }
    if (reminderMeta) {
      if (next && state.remindersEnabled) {
        reminderMeta.hidden = false;
        reminderMeta.textContent = t("reminder.meta", { type: t(`reminder.type.${next.type}`), when: formatWhen(next.when) });
      } else {
        reminderMeta.hidden = true;
        reminderMeta.textContent = "";
      }
    }
  }

  function clearReminderTimer() {
    if (reminderTimer) {
      clearTimeout(reminderTimer);
      reminderTimer = null;
    }
  }

  function scheduleNextReminder() {
    clearReminderTimer();
    const next = computeNextReminder();
    updateNextReminderUI();
    if (!next) return;

    const ms = next.when.getTime() - Date.now();
    if (ms <= 0) return;

    reminderTimer = setTimeout(async () => {
      const done = !!state.cycle?.done?.[state.dayKey];
      const isTodayReminder = next.abs === state.todayAbs && state.dayInCycle != null;

      if (!done && isTodayReminder) {
        const title = t(`notif.push.title.${next.type}`);
        const body = t("notif.push.body");
        const pushed = await tryShowNotification(title, body);
        if (!pushed) showToast(t(`notif.toast.reminder.${next.type}`));
      }
      scheduleNextReminder();
    }, ms);
  }

  if (notifToggle) {
    notifToggle.addEventListener("change", async () => {
      if (!("Notification" in window)) {
        showToast(t("notif.toast.unsupported"), "warn");
        notifToggle.checked = false;
        return;
      }

      const wantsOn = !!notifToggle.checked;
      const permission = Notification.permission;

      if (permission === "denied") {
        persistNotifSetting(false);
        notifToggle.checked = false;
        updateNotifUI();
        setNotifToastFromState();
        return;
      }

      if (permission === "default" && wantsOn) {
        const requested = await Notification.requestPermission();
        if (requested !== "granted") {
          persistNotifSetting(false);
          notifToggle.checked = false;
          updateNotifUI();
          showToast(requested === "denied" ? t("notif.toast.blocked") : t("notif.toast.notEnabled"), "warn");
          return;
        }
      }

      persistNotifSetting(wantsOn);
      updateNotifUI();
      showToast(wantsOn ? t("notif.toast.enabled") : t("notif.toast.off"), wantsOn ? "success" : "warn");
    });
  }

  document.addEventListener("visibilitychange", () => {
    updateNotifUI();
  });

  if (testNotifBtn) {
    testNotifBtn.addEventListener("click", async () => {
      if (!("Notification" in window)) {
        showToast(t("notif.toast.unsupported"), "warn");
        return;
      }

      if (!state.notificationsEnabled) {
        showToast(t("notif.toast.disabled"), "warn");
        return;
      }

      if (Notification.permission === "default") {
        const permission = await Notification.requestPermission();
        updateNotifUI();
        if (permission !== "granted") {
          showToast(t("notif.toast.notEnabled"), "warn");
          return;
        }
      }

      if (Notification.permission !== "granted") {
        showToast(t("notif.toast.blocked"), "warn");
        return;
      }

      const ok = await tryShowNotification(
        t("notif.test.title"),
        t("notif.test.body")
      );
      showToast(ok ? t("notif.toast.testSent") : t("notif.toast.testFailed"), ok ? "success" : "warn");
    });
  }

  updateNotifUI();

  return { updateNextReminderUI, scheduleNextReminder, updateNotifUI };
}
