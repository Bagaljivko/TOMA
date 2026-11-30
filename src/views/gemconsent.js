// MI.13 — the ONE consent for every Gemini feature. Shown (a) when a key is saved in Settings › Gemini (as an inline tick, see settings.js) and
// (b) once, on the first AI use, to someone who already had a key before this consent existed (or whose consent text version is old).
// It is never shown again on any other screen: no per-use checkboxes.
import { t, getLang } from '../i18n.js';
import { esc, sheet } from '../ui.js';
import { giveConsent } from '../consent.js';

/** → Promise<boolean> — true when the planner agreed (and the consent is remembered on this device). The argument (old channel name) is ignored. */
export async function geminiConsentSheet() {
  const s = sheet({
    title: t('gc.title'), size: 'sm', className: 'gc-sheet',
    body: `<ul class="gc-list">${['gc.b1', 'gc.b2', 'gc.b3', 'gc.b4'].map((k) => `<li>${esc(t(k))}</li>`).join('')}</ul><p class="hint"><a href="privacy.html?lang=${getLang()}" target="_blank" rel="noopener">${esc(t('gc.policy'))}</a></p><label class="gc-ck"><input type="checkbox" data-gc-ck><span>${esc(t('gc.ck'))}</span></label>`,
    actions: [{ label: t('common.cancel'), value: 'no' }, { label: t('gc.ok'), kind: 'primary', value: 'yes', disabled: true }],
  });
  const ok = s.el.querySelector('.sheet-f .primary'), ck = s.body.querySelector('[data-gc-ck]');
  ck.addEventListener('change', () => { ok.disabled = !ck.checked; });
  if ((await s.result) === 'yes') { giveConsent(); return true; }
  return false;
}
