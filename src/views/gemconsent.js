// N6 — the notice shown before a list goes to Gemini (once per device and channel; again when the text version changes).
import { t } from '../i18n.js';
import { esc } from '../ui.js';
import { sheet } from '../ui.js';
import { giveConsent } from '../consent.js';

/** → Promise<boolean> — true when the planner confirmed (and the consent is remembered on this device). */
export async function geminiConsentSheet(channel) {
  const s = sheet({
    title: t('gc.title'), size: 'sm', className: 'gc-sheet',
    body: `<ul class="gc-list">${['gc.b1', 'gc.b2', 'gc.b3', 'gc.b4'].map((k) => `<li>${esc(t(k))}</li>`).join('')}</ul><p class="hint" data-gc-hint>${esc(t('gc.hint'))}</p><label class="gc-ck"><input type="checkbox" data-gc-ck><span>${esc(t('gc.ck'))}</span></label>`,
    actions: [{ label: t('common.cancel'), value: 'no' }, { label: t('gc.ok'), kind: 'primary', value: 'yes', disabled: true }],
  });
  const ok = s.el.querySelector('.sheet-f .primary'), ck = s.body.querySelector('[data-gc-ck]');
  ck.addEventListener('change', () => { ok.disabled = !ck.checked; s.body.querySelector('[data-gc-hint]').hidden = ck.checked; });
  const v = await s.result;
  if (v === 'yes') { giveConsent(channel); return true; }
  return false;
}
