// assets/infoContent.js
// The ⓘ help text lives in the language packs (assets/i18n/*.js → info).
import { content } from "./i18n/index.js";

export function getPatternInfo() {
  return content("info");
}
