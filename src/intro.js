// The TOMA intro (same look as the loading screen in index.html) — replayed from Settings → About.
import { t } from './i18n.js';

const ICON = '<svg viewBox="0 0 512 512"><rect width="512" height="512" rx="120" fill="#161616"/><circle class="bf" cx="184" cy="212" r="64" fill="#6E6E69" stroke="#161616" stroke-width="16"/><circle class="bf bf2" cx="256" cy="212" r="64" fill="#BDBDB8" stroke="#161616" stroke-width="16"/><circle class="bf bf3" cx="328" cy="212" r="64" fill="#E54D2E" stroke="#161616" stroke-width="16"/><g class="br"><rect x="104" y="312" width="304" height="76" rx="22" fill="#fff"/><rect class="bs" x="128" y="334" width="12" height="32" rx="6" fill="#E54D2E"/><rect x="160" y="342" width="150" height="16" rx="8" fill="#161616"/></g></svg>';

/** "Turistički Optimizator Maršruta i Aranžmana" → words with the capital letters marked (the letters of TOMA). */
export const acronymHTML = (wrap = (w, i) => `<span style="--d:${i}">${w}</span>`) =>
  t('about.acr').split(' ').map((w, i) => wrap(/^\p{Lu}/u.test(w) ? `<b>${w[0]}</b>${w.slice(1)}` : w, i)).join(' ');

export function playIntro() {
  document.querySelector('.boot')?.remove();
  const el = document.createElement('div');
  el.className = 'boot play';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `${ICON}<div class="boot-name">TOMA</div><div class="boot-words">${acronymHTML()}</div>`;
  document.body.append(el);
  let gone = false;
  const out = () => { if (gone) return; gone = true; el.classList.add('out'); setTimeout(() => el.remove(), 300); };
  el.addEventListener('pointerdown', out);
  setTimeout(out, 1700);
}
