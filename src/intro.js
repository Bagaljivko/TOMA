// The TOMA intro (departures board, defined once in index.html) — replayed from Settings → About.
import { t, getLang } from './i18n.js';

/** "Turistički Optimizator Maršruta i Aranžmana" → words with the capital letters marked (the letters of TOMA). */
// guard:about-name {
// perLine = 2: two lines of two key words ("Turistički Optimizator" / "Maršruta i Aranžmana"); small words stay where they fall.
export const acronymHTML = (wrap = (w, i) => `<span style="--d:${i}">${w}</span>`, perLine = 0) => {
  const words = t('about.acr').split(' ').map((w, i) => wrap(/^\p{Lu}/u.test(w) ? `<b>${w[0]}</b>${w.slice(1)}` : w, i));
  if (!perLine) return words.join(' ');
  const caps = t('about.acr').split(' ').map((w) => /^\p{Lu}/u.test(w));
  const lines = [[]]; let n = 0;
  words.forEach((w, i) => { if (caps[i] && n === perLine) { lines.push([]); n = 0; } lines.at(-1).push(w); if (caps[i]) n++; });
  return lines.map((l) => `<span class="acr-line">${l.join(' ')}</span>`).join(' ');
};
// } guard:about-name

export function playIntro() { window.__tomaIntro?.(getLang()); }
