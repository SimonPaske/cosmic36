// assets/infoContent.js
// The ⓘ help: the one-page guide link, four small infographics, then the
// help text from the language packs (assets/i18n/*.js → info).
import { content, t } from "./i18n/index.js";

const ANCHORS = [3, 6, 9, 12, 15, 18];
const ECHOES = [21, 24, 27, 30, 33, 36];
const MILESTONES = [1, 18, 19, 36];
const type = (d) => (ANCHORS.includes(d) ? "an" : ECHOES.includes(d) ? "ec" : "st");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** 1. The 36 days in a row: two halves, day types, milestones. */
function rhythmGraphic() {
  const cells = Array.from({ length: 36 }, (_, i) => {
    const d = i + 1;
    return `<span class="igCell ${type(d)}${MILESTONES.includes(d) ? " ms" : ""}"></span>`;
  }).join("");
  return `<figure class="ig">
    <figcaption>${esc(t("info.g.rhythm"))}</figcaption>
    <div class="igStrip">${cells}</div>
    <div class="igHalves"><span>${esc(t("info.g.send"))}</span><span>${esc(t("info.g.receive"))}</span></div>
    <div class="igKey"><span><i class="an"></i>${esc(t("html.anchor"))}</span><span><i class="ec"></i>${esc(t("html.echo"))}</span><span><i class="st"></i>${esc(t("html.light"))}</span><span><i class="ms"></i>${esc(t("legend.milestone"))}</span></div>
  </figure>`;
}

/** 2. Anchor ↔ echo: on the wheel each echo sits exactly opposite its anchor. */
function pairsGraphic() {
  const C = 60, R = 46;
  const pt = (d) => {
    const a = ((d - 1) * 10 - 90) * (Math.PI / 180);
    return [C + R * Math.cos(a), C + R * Math.sin(a)];
  };
  const lines = ANCHORS.map((a) => {
    const [x1, y1] = pt(a), [x2, y2] = pt(a + 18);
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" class="${a === 3 ? "on" : ""}"/>`;
  }).join("");
  const dots = Array.from({ length: 36 }, (_, i) => {
    const d = i + 1; const [x, y] = pt(d);
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${d === 3 || d === 21 ? 4.2 : 3}" class="${type(d)}${MILESTONES.includes(d) ? " ms" : ""}"/>`;
  }).join("");
  const [ax, ay] = pt(3), [ex, ey] = pt(21);
  return `<figure class="ig igRow">
    <svg viewBox="0 0 120 120" class="igWheel" aria-hidden="true">${lines}${dots}
      <text x="${(ax + 6).toFixed(1)}" y="${(ay - 4).toFixed(1)}">3</text><text x="${(ex - 14).toFixed(1)}" y="${(ey + 10).toFixed(1)}">21</text></svg>
    <div><figcaption>${esc(t("info.g.pairs"))}</figcaption><p>${esc(t("info.g.pairsText"))}</p></div>
  </figure>`;
}

/** 3. Your day in four steps. */
function dayGraphic() {
  const steps = [["≡", "info.g.read"], ["◆", "info.g.do"], ["✎", "info.g.write"], ["✓", "info.g.mark"]];
  return `<figure class="ig">
    <figcaption>${esc(t("info.g.day"))}</figcaption>
    <ol class="igSteps">${steps.map(([icon, key], i) => `<li><span class="igIcon">${icon}</span><span>${esc(t(key))}</span>${i < steps.length - 1 ? '<i aria-hidden="true">→</i>' : ""}</li>`).join("")}</ol>
  </figure>`;
}

/** 4. The screen, top to bottom. */
function screenGraphic() {
  const parts = ["info.g.s1", "info.g.s2", "info.g.s3", "info.g.s4"];
  return `<figure class="ig igRow">
    <div class="igPhone" aria-hidden="true"><i class="bar"></i><i class="strip"></i>${parts.map((_, i) => `<i class="p${i + 1}"></i>`).join("")}</div>
    <div><figcaption>${esc(t("info.g.screen"))}</figcaption>
    <ol class="igList">${parts.map((k, i) => `<li><b class="p${i + 1}">${i + 1}</b>${esc(t(k))}</li>`).join("")}</ol></div>
  </figure>`;
}

export function getPatternInfo() {
  return {
    ...content("info"),
    guide: { href: "./guide.html", text: t("info.guideLink"), img: "./assets/img/guide-thumb.jpg" },
    graphics: `<div class="igWrap">${rhythmGraphic()}${pairsGraphic()}${dayGraphic()}${screenGraphic()}</div>`
  };
}
