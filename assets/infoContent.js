// assets/infoContent.js
// The ⓘ help text lives in the language packs (assets/i18n/*.js → info).
import { content, t } from "./i18n/index.js";

export function getPatternInfo() {
  // The one-page poster (guide.html, in English) is linked at the top.
  return { ...content("info"), guide: { href: "./guide.html", text: t("info.guideLink"), img: "./assets/img/guide-thumb.jpg" } };
}
