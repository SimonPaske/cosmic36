import { STORE_KEY } from "../core/constants.js";
import { getDayType, partnerDay } from "../core/cycle.js";
import { absToYMD, listPatterns, preKey } from "../core/pattern.js";
import { t } from "../i18n/index.js";
import { formatDuration, togglePlayMemo } from "./memos.js";
import { saveJSON } from "../core/store.js";
import { $ } from "../ui/dom.js";
import { openDialog, closeDialog } from "../ui/dialog.js";
import { showToast } from "../ui/toast.js";
import { showNotice } from "../ui/confirm.js";

function downloadTextFile(filename, text) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function escapePlain(text) {
  return String(text || "").replace(/\r\n/g, "\n").trim();
}

const HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
function escapeHtml(text) {
  return String(text ?? "").replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

export function initReview(state, store, { render, openSettingsDialog }) {
  const reviewDialog = $("reviewDialog");
  const reviewTitle = $("reviewTitle");
  const openReview = $("openReview");
  const closeReview = $("closeReview");
  const reviewQuery = $("reviewQuery");
  const reviewScopeRadios = [...document.querySelectorAll('input[name="reviewScope"]')];
  const reviewFilterDaily = $("reviewFilterDaily");
  const reviewFilterExtra = $("reviewFilterExtra");
  const reviewFilterCycle = $("reviewFilterCycle");
  const noteList = $("noteList");
  const reviewEditorWrap = $("reviewEditorWrap");
  const reviewEditor = $("reviewEditor");
  const reviewSaveText = $("reviewSaveText");
  const jumpToTodayBtn = $("jumpToTodayBtn");
  const exportNotesTxtBtn = $("exportNotesTxtBtn");
  const exportCloseTxtBtn = $("exportCloseTxtBtn");
  const exportBothTxtBtn = $("exportBothTxtBtn") || $("exportAllTxtBtn");
  const asideReviewBtn = $("asideReviewBtn");

  const reviewQueryField = reviewQuery?.closest(".field");
  const reviewScopeField = reviewScopeRadios[0]?.closest(".field");
  const reviewFilterField = $("reviewFilterField");
  const reviewExportsField = exportNotesTxtBtn?.closest(".field");

  let reviewMode = "list";
  let selectedDay = null;

  function setReviewMode(mode, day = null) {
    if (state.reviewSaveTimer) commitReviewEdit();
    reviewMode = mode;
    selectedDay = day;
    const isDay = reviewMode === "day";
    if (isDay) state.selectedReviewItem = null;
    if (reviewTitle) {
      reviewTitle.textContent = isDay && selectedDay ? t("review.dayTitle", { day: selectedDay }) : t("review.title");
    }
    if (reviewQueryField) reviewQueryField.hidden = isDay;
    if (reviewScopeField) reviewScopeField.hidden = isDay;
    if (reviewFilterField) reviewFilterField.hidden = isDay;
    if (reviewExportsField) reviewExportsField.hidden = isDay;
  }

  function getReviewScope() {
    const checked = reviewScopeRadios.find((r) => r.checked);
    return checked ? checked.value : "cycle";
  }

  function getReviewFilters() {
    return {
      daily: reviewFilterDaily ? reviewFilterDaily.checked : true,
      extra: reviewFilterExtra ? reviewFilterExtra.checked : true,
      cycle: reviewFilterCycle ? reviewFilterCycle.checked : true
    };
  }

  /** Stored buckets for this DOB/mode (patterns + pre-pattern), honouring the scope. */
  function listScopedBuckets(scope = getReviewScope()) {
    if (!state.dobStr) return [];
    const buckets = listPatterns(store, state.dobStr, state.mode).map((p) => ({ ...p, kind: "pattern" }));
    const pre = preKey(state.dobStr, state.mode);
    if (store[pre]) buckets.push({ key: pre, kind: "pre", startAbs: null, no: null });
    return scope === "cycle" ? buckets.filter((b) => b.key === state.cycleKey) : buckets;
  }

  const ENTRY_KINDS = [
    { kind: "note", field: "notes", filter: "daily", badge: false },
    { kind: "intention", field: "intention", filter: "extra", badge: true },
    { kind: "reflection", field: "reflection", filter: "extra", badge: true },
    { kind: "action", field: "action", filter: "daily", badge: false }
  ];

  function buildReviewItems() {
    if (!state.dobStr) return [];
    const q = (reviewQuery?.value || "").trim().toLowerCase();
    const filters = getReviewFilters();
    const items = [];

    for (const bucketInfo of listScopedBuckets()) {
      const { key, kind: bucketKind, startAbs, no } = bucketInfo;
      const cycle = store[key] || {};
      const isPre = bucketKind === "pre";

      for (const entry of ENTRY_KINDS) {
        if (!filters[entry.filter]) continue;
        for (const [dayStr, note] of Object.entries(cycle[entry.field] || {})) {
          const day = Number(dayStr);
          const text = escapePlain(note);
          if (!text) continue;
          const where = isPre ? t("review.where.pre", { date: absToYMD(state.dobStr, day) }) : t("review.where.pattern", { no, day });
          const label = `${t(`review.kind.${entry.kind}`).toUpperCase()} • ${where}`;
          const preview = text.replace(/\s+/g, " ").slice(0, 90);
          const hay = (label + " " + preview + " " + text).toLowerCase();
          if (q && !hay.includes(q)) continue;

          const type = isPre ? "light" : getDayType(day);
          items.push({
            sortAbs: isPre ? day : startAbs + day - 1,
            day,
            kind: entry.kind,
            label,
            heading: isPre
              ? t("review.heading.pre", { date: absToYMD(state.dobStr, day), kind: t(`review.kind.${entry.kind}`) })
              : t("review.heading.pattern", { no, day, kind: t(`review.kind.${entry.kind}`) }),
            badgeClass: entry.badge ? "light" : type,
            badgeLabel: entry.badge ? t(`review.kind.${entry.kind}`) : t(`badge.${type}`),
            preview,
            full: text,
            storeKey: key,
            editable: true
          });
        }
      }

      if (filters.daily) {
        for (const [dayStr, list] of Object.entries(cycle.voice || {})) {
          const day = Number(dayStr);
          for (const memo of Array.isArray(list) ? list : []) {
            const text = escapePlain(memo.transcript) || t("memo.untranscribed", { duration: formatDuration(memo.duration) });
            const where = isPre ? t("review.where.pre", { date: absToYMD(state.dobStr, day) }) : t("review.where.pattern", { no, day });
            const label = `${t("memo.kind").toUpperCase()} • ${where}`;
            const preview = `▶ ${text.replace(/\s+/g, " ").slice(0, 86)}`;
            if (q && !(label + " " + text).toLowerCase().includes(q)) continue;
            items.push({
              sortAbs: isPre ? day : startAbs + day - 1,
              day,
              kind: "voice",
              memoId: memo.id,
              label,
              heading: isPre
                ? t("review.heading.pre", { date: absToYMD(state.dobStr, day), kind: t("memo.kind") })
                : t("review.heading.pattern", { no, day, kind: t("memo.kind") }),
              badgeClass: "light",
              badgeLabel: t("memo.kind"),
              preview,
              full: text,
              storeKey: key,
              editable: false
            });
          }
        }
      }

      if (isPre || !filters.cycle) continue;
      const close = cycle.close || {};
      const closeLines = [];
      const lesson = escapePlain(close.lesson);
      const carry = escapePlain(close.carry);
      const release = escapePlain(close.release);
      if (lesson) closeLines.push(t("review.close.lesson", { text: lesson }));
      if (carry) closeLines.push(t("review.close.carry", { text: carry }));
      if (release) closeLines.push(t("review.close.release", { text: release }));
      if (!closeLines.length) continue;

      const text = closeLines.join("\n");
      const label = t("review.closeLabel", { no });
      const preview = text.replace(/\s+/g, " ").slice(0, 90);
      const hay = (label + " " + preview + " " + text).toLowerCase();
      if (q && !hay.includes(q)) continue;
      items.push({
        sortAbs: startAbs + 36,
        day: 0,
        kind: "close",
        label,
        heading: t("review.closeHeading", { no }),
        badgeClass: "light",
        badgeLabel: t("review.badge.cycle"),
        preview,
        full: text,
        storeKey: key,
        editable: false
      });
    }

    items.sort((a, b) => b.sortAbs - a.sortAbs);
    return items;
  }

  /** Pattern buckets (newest first) with close-the-cycle text, for the close exports. */
  function closeExportSections() {
    return listScopedBuckets()
      .filter((b) => b.kind === "pattern")
      .sort((a, b) => b.startAbs - a.startAbs)
      .map((b) => ({ ...b, close: store[b.key]?.close || {} }))
      .filter(({ close }) => escapePlain(close.lesson) || escapePlain(close.carry) || escapePlain(close.release));
  }

  function pushCloseSection(lines, { no, startAbs, close }) {
    lines.push(t("export.patternStarted", { no, date: absToYMD(state.dobStr, startAbs) }));
    lines.push("");
    lines.push(t("html.whatDidThisCycleTeach"));
    lines.push(escapePlain(close.lesson));
    lines.push("");
    lines.push(t("html.whatStaysWhatICarry"));
    lines.push(escapePlain(close.carry));
    lines.push("");
    lines.push(t("html.whatLeavesWhatIRelease"));
    lines.push(escapePlain(close.release));
    lines.push("");
    lines.push("------------------------------------------------------------");
    lines.push("");
  }

  function buildDayReviewItems(day) {
    if (!state.cycle) return [];
    const dayKey = String(day);
    const items = [];

    const note = escapePlain(state.cycle.notes?.[dayKey]);
    if (note) {
      items.push({
        label: t("review.kind.note"),
        badge: getDayType(day),
        text: note
      });
    }

    const action = escapePlain(state.cycle.action?.[dayKey]);
    if (action) items.push({ label: t("review.kind.action"), badge: "anchor", text: action });
    const answer = state.cycle.returned?.[dayKey];
    if (answer) items.push({ label: t("review.kind.answer"), badge: "echo", text: t(`echo.answer.${answer}`) });

    // Anchor ↔ echo: show both days side by side.
    const partner = partnerDay(day);
    if (partner) {
      const side = (d) => {
        const k = String(d);
        const bits = [
          escapePlain(state.cycle.action?.[k]),
          state.cycle.returned?.[k] ? `${t("review.kind.answer")} ${t(`echo.answer.${state.cycle.returned[k]}`)}` : "",
          escapePlain(state.cycle.notes?.[k])
        ].filter(Boolean);
        return { type: getDayType(d), title: t(getDayType(d) === "anchor" ? "review.pair.anchor" : "review.pair.echo", { day: d }), text: bits.join("\n\n") || "—" };
      };
      const [a, e] = getDayType(day) === "anchor" ? [day, partner] : [partner, day];
      items.push({ pair: [side(a), side(e)] });
    }

    const intention = escapePlain(state.cycle.intention?.[dayKey]);
    if (intention) {
      items.push({
        label: t("review.kind.intention"),
        badge: "light",
        text: intention
      });
    }

    const reflection = escapePlain(state.cycle.reflection?.[dayKey]);
    if (reflection) {
      items.push({
        label: t("review.kind.reflection"),
        badge: "light",
        text: reflection
      });
    }

    for (const memo of state.cycle.voice?.[dayKey] || []) {
      items.push({
        label: t("memo.kind"),
        badge: "light",
        memoId: memo.id,
        text: `▶ ${escapePlain(memo.transcript) || t("memo.untranscribed", { duration: formatDuration(memo.duration) })}`
      });
    }

    const close = state.cycle.close || {};
    const closeLines = [];
    const lesson = escapePlain(close.lesson);
    const carry = escapePlain(close.carry);
    const release = escapePlain(close.release);

    if (lesson) closeLines.push(t("review.close.lesson", { text: lesson }));
    if (carry) closeLines.push(t("review.close.carry", { text: carry }));
    if (release) closeLines.push(t("review.close.release", { text: release }));

    if (closeLines.length) {
      items.push({
        label: t("review.cycleNote"),
        badge: "light",
        text: closeLines.join("\n")
      });
    }

    return items;
  }

  function renderDayReview(day) {
    if (!noteList) return;
    const items = buildDayReviewItems(day);

    if (!items.length) {
      noteList.innerHTML =
        `<div class="noteItem"><div class="noteMeta"><b>${t("review.empty.title")}</b><span>${t("review.empty.day", { day })}</span></div><span class="badge light">—</span></div>`;
      if (reviewEditorWrap) reviewEditorWrap.hidden = true;
      return;
    }

    noteList.innerHTML = items
      .map((it) => {
        if (it.pair) {
          return `<div class="notePair">${it.pair
            .map((p) => `<div class="notePairSide ${escapeHtml(p.type)}"><b>${escapeHtml(p.title)}</b><span>${escapeHtml(p.text).replace(/\n/g, "<br>")}</span></div>`)
            .join("")}</div>`;
        }
        const text = escapeHtml(it.text).replace(/\n/g, "<br>");
        return `
          <div class="noteItem"${it.memoId ? ` data-memo="${escapeHtml(it.memoId)}" role="button" tabindex="0"` : ""}>
            <div class="noteMeta">
              <b>${escapeHtml(it.label)}</b>
              <span>${text}</span>
            </div>
            <span class="badge ${escapeHtml(it.badge)}">${escapeHtml(it.label)}</span>
          </div>
        `;
      })
      .join("");

    noteList.querySelectorAll("[data-memo]").forEach((el) => {
      el.addEventListener("click", () => togglePlayMemo(el.dataset.memo));
    });
    if (reviewEditorWrap) reviewEditorWrap.hidden = true;
  }

  function renderReview() {
    if (!noteList) return;
    if (reviewMode === "day" && selectedDay) {
      renderDayReview(selectedDay);
      return;
    }

    const items = buildReviewItems();

    if (!items.length) {
      noteList.innerHTML =
        `<div class="noteItem"><div class="noteMeta"><b>${t("review.empty.title")}</b><span>${t("review.empty.all")}</span></div><span class="badge light">—</span></div>`;
      if (reviewEditorWrap) reviewEditorWrap.hidden = true;
      state.selectedReviewItem = null;
      return;
    }

    noteList.innerHTML = items
      .map((it, idx) => {
        const ell = it.full.length > it.preview.length ? "…" : "";
        return `
          <div class="noteItem" data-idx="${idx}">
            <div class="noteMeta">
              <b>${escapeHtml(it.label)}</b>
              <span>${escapeHtml(it.preview)}${ell}</span>
            </div>
            <span class="badge ${escapeHtml(it.badgeClass)}">${escapeHtml(it.badgeLabel)}</span>
          </div>
        `;
      })
      .join("");

    noteList.querySelectorAll(".noteItem").forEach((el) => {
      el.addEventListener("click", () => {
        const idx = Number(el.getAttribute("data-idx"));
        const item = items[idx];
        if (item.memoId) togglePlayMemo(item.memoId);
        else if (item.editable) openReviewEditor(item);
      });
    });
  }

  function openReviewEditor(item) {
    // Save a pending edit to the previously selected item before switching.
    if (state.reviewSaveTimer) commitReviewEdit();
    state.selectedReviewItem = item;
    if (!reviewEditorWrap || !reviewEditor) return;
    reviewEditorWrap.hidden = false;
    reviewEditor.value = item.full || "";
    if (reviewSaveText) reviewSaveText.textContent = t("save.autosave");
    setTimeout(() => reviewEditor.focus(), 0);
  }

  function scheduleReviewAutosave() {
    if (!state.selectedReviewItem || !reviewEditor) return;
    if (state.reviewSaveTimer) clearTimeout(state.reviewSaveTimer);
    if (reviewSaveText) reviewSaveText.textContent = t("save.saving");

    state.reviewSaveTimer = setTimeout(commitReviewEdit, 650);
  }

  function commitReviewEdit() {
    if (state.reviewSaveTimer) clearTimeout(state.reviewSaveTimer);
    state.reviewSaveTimer = null;
    if (!state.selectedReviewItem || !reviewEditor) return;
    const { storeKey, day, kind } = state.selectedReviewItem;
    const cycle = store[storeKey];
    if (!cycle) return;

    if (kind === "note") cycle.notes[String(day)] = reviewEditor.value || "";
    if (kind === "intention") {
      if (!cycle.intention) cycle.intention = {};
      cycle.intention[String(day)] = reviewEditor.value || "";
    }
    if (kind === "reflection") {
      if (!cycle.reflection) cycle.reflection = {};
      cycle.reflection[String(day)] = reviewEditor.value || "";
    }
    if (kind === "action") {
      if (!cycle.action) cycle.action = {};
      const v = (reviewEditor.value || "").trim();
      if (v) cycle.action[String(day)] = v;
      else delete cycle.action[String(day)];
    }
    cycle.updatedAt = Date.now();
    store[storeKey] = cycle;
    saveJSON(STORE_KEY, store);

    if (reviewSaveText) reviewSaveText.textContent = t("save.saved");
    setTimeout(() => {
      if (reviewSaveText) reviewSaveText.textContent = t("save.autosave");
    }, 900);

    render();
    renderReview();
  }

  // Don't lose the last edit if the page is hidden or closed mid-debounce.
  const flushReviewEdit = () => {
    if (state.reviewSaveTimer) commitReviewEdit();
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushReviewEdit();
  });
  window.addEventListener("pagehide", flushReviewEdit);

  async function exportNotesTXT() {
    if (!state.dobStr) {
      await showNotice({ title: t("notice.noDob.title"), message: t("notice.noDob.message") });
      return;
    }
    const scope = getReviewScope();
    const items = buildReviewItems().map((i) => ({ heading: i.heading, note: i.full }));

    const lines = [];
    lines.push(t("export.title.notes"));
    lines.push(t("export.exported", { when: new Date().toISOString() }));
    lines.push(t("export.dob", { dob: state.dobStr }));
    lines.push(t("export.mode", { mode: state.mode }));
    lines.push(t("export.scope", { scope: t(`export.scope.${scope}`) }));
    lines.push("------------------------------------------------------------");
    lines.push("");

    for (const it of items) {
      lines.push(it.heading);
      lines.push("");
      lines.push(escapePlain(it.note));
      lines.push("");
      lines.push("------------------------------------------------------------");
      lines.push("");
    }

    downloadTextFile(`cosmic36-notes-${new Date().toISOString().slice(0, 10)}.txt`, lines.join("\n"));
    showToast(t("toast.exportedNotes"), "success");
  }

  async function exportCloseTXT() {
    if (!state.dobStr) {
      await showNotice({ title: t("notice.noDob.title"), message: t("notice.noDob.message") });
      return;
    }
    const scope = getReviewScope();
    const lines = [];
    lines.push(t("export.title.close"));
    lines.push(t("export.exported", { when: new Date().toISOString() }));
    lines.push(t("export.dob", { dob: state.dobStr }));
    lines.push(t("export.mode", { mode: state.mode }));
    lines.push(t("export.scope", { scope: t(`export.scope.${scope}`) }));
    lines.push("------------------------------------------------------------");
    lines.push("");

    const sections = closeExportSections();
    if (!sections.length) lines.push(t("export.noClose"));
    sections.forEach((section) => pushCloseSection(lines, section));

    downloadTextFile(`cosmic36-close-${new Date().toISOString().slice(0, 10)}.txt`, lines.join("\n"));
    showToast(t("toast.exportedClose"), "success");
  }

  async function exportBothTXT() {
    if (!state.dobStr) {
      await showNotice({ title: t("notice.noDob.title"), message: t("notice.noDob.message") });
      return;
    }
    const scope = getReviewScope();

    const lines = [];
    lines.push(t("export.title.full"));
    lines.push(t("export.exported", { when: new Date().toISOString() }));
    lines.push(t("export.dob", { dob: state.dobStr }));
    lines.push(t("export.mode", { mode: state.mode }));
    lines.push(t("export.scope", { scope: t(`export.scope.${scope}`) }));
    lines.push("============================================================");
    lines.push("");

    lines.push(t("export.section.close"));
    lines.push("");
    lines.push("------------------------------------------------------------");
    lines.push("");

    closeExportSections().forEach((section) => pushCloseSection(lines, section));

    lines.push("");
    lines.push(t("export.section.daily"));
    lines.push("");
    lines.push("------------------------------------------------------------");
    lines.push("");

    const items = buildReviewItems().map((i) => ({ heading: i.heading, note: i.full }));

    for (const it of items) {
      lines.push(it.heading);
      lines.push("");
      lines.push(escapePlain(it.note));
      lines.push("");
      lines.push("------------------------------------------------------------");
      lines.push("");
    }

    downloadTextFile(`cosmic36-full-${new Date().toISOString().slice(0, 10)}.txt`, lines.join("\n"));
    showToast(t("toast.exportedFull"), "success");
  }

  function openReviewDialog() {
    if (!state.dobStr) {
      if (openSettingsDialog) openSettingsDialog();
      return;
    }
    setReviewMode("list");
    openDialog(reviewDialog, openReview);
    renderReview();
    if (reviewQuery) reviewQuery.focus();
  }

  function openDayReview(day) {
    if (!state.dobStr) {
      if (openSettingsDialog) openSettingsDialog();
      return;
    }
    setReviewMode("day", day);
    openDialog(reviewDialog);
    renderReview();
  }

  if (openReview) openReview.addEventListener("click", openReviewDialog);
  if (asideReviewBtn) asideReviewBtn.addEventListener("click", openReviewDialog);

  if (closeReview) {
    closeReview.addEventListener("click", () => {
      setReviewMode("list");
      closeDialog(reviewDialog, openReview);
    });
  }
  if (reviewDialog) {
    reviewDialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      setReviewMode("list");
      closeDialog(reviewDialog, openReview);
    });
  }

  if (reviewQuery) reviewQuery.addEventListener("input", renderReview);
  reviewScopeRadios.forEach((r) => r.addEventListener("change", renderReview));
  if (reviewFilterDaily) reviewFilterDaily.addEventListener("change", renderReview);
  if (reviewFilterExtra) reviewFilterExtra.addEventListener("change", renderReview);
  if (reviewFilterCycle) reviewFilterCycle.addEventListener("change", renderReview);
  if (reviewEditor) reviewEditor.addEventListener("input", scheduleReviewAutosave);

  if (jumpToTodayBtn) {
    jumpToTodayBtn.addEventListener("click", () => {
      closeDialog(reviewDialog, openReview);
      const noteBox = $("noteBox");
      if (noteBox) noteBox.focus();
    });
  }

  if (exportNotesTxtBtn) exportNotesTxtBtn.addEventListener("click", exportNotesTXT);
  if (exportCloseTxtBtn) exportCloseTxtBtn.addEventListener("click", exportCloseTXT);
  if (exportBothTxtBtn) exportBothTxtBtn.addEventListener("click", exportBothTXT);

  return { renderReview, openReviewDialog, openDayReview };
}
