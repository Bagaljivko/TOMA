// The TOMA intro (departures board, defined once in index.html) — replayed from Settings → About.
import { t, getLang } from './i18n.js';

/** "Turistički Optimizator Maršruta i Aranžmana" → words with the capital letters marked (the letters of TOMA). */
export const acronymHTML = (wrap = (w, i) => `<span style="--d:${i}">${w}</span>`) =>
  t('about.acr').split(' ').map((w, i) => wrap(/^\p{Lu}/u.test(w) ? `<b>${w[0]}</b>${w.slice(1)}` : w, i)).join(' ');

export function playIntro() { window.__tomaIntro?.(getLang()); }
