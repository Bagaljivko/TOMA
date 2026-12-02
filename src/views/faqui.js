// "Pitanja i odgovori" — the questions people ask at a demo, answered the way the app really works. Opens from Ctrl+K and from the shortcuts sheet.
// No prices here (user decision); every answer matches src/connect.js ("Povezivanja").
import { t } from '../i18n.js';
import { esc, icon, sheet } from '../ui.js';

export const FAQ = ['data', 'offline', 'send', 'links', 'team', 'etur', 'pay', 'key'];
export function faqSheet() {
  return sheet({
    title: t('fq.title'), sub: t('fq.sub'), size: 'md', className: 'faq-sheet',
    body: `<div class="faq">${FAQ.map((k, i) => `<details class="faq-i" ${i === 0 ? 'open' : ''}><summary>${esc(t(`fq.${k}.q`))}${icon('chevD')}</summary><p>${esc(t(`fq.${k}.a`))}</p></details>`).join('')}</div>`,
    actions: [{ label: t('common.close'), kind: 'primary' }],
  });
}
