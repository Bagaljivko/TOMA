// "Dodaj u kalendar" — opens the person's calendar APP (user rule, 2026-11-30: never just a downloaded file), on every page that has it.
//  • Android: Google Kalendar first (a link the phone opens in its calendar app), "Drugi kalendar (.ics)" second.
//  • iPhone / iPad: Apple Kalendar first (the .ics opened as text/calendar by navigation — no download attribute), Google second.
//  • Desktop: Google / Outlook, and a quiet ".ics fajl" for Apple and the rest.
//  • In an in-app browser (Viber, Instagram…): the handoff cannot work → "Otvorite u Chrome-u / Safariju" + Kopiraj link.
// The first choice is remembered on this phone (`local`); "Ponovo" on the page asks again. Tests watch navigation through window.__tomaNavSpy.
import { local } from '../store.js';
import { t } from '../i18n.js';
import { icon, esc, menu, sheet, toast } from '../ui.js';
import { platform, go } from '../nav.js';
import { inAppBrowser, isIOS } from '../install.js';
import { calLinks } from '../calendar.js';

export const calApp = () => local.get('cal-app', '');
export const CAL_CHOICES = { android: ['google', 'ics'], ios: ['apple', 'google'], desktop: ['google', 'outlook', 'file'] };
const LABEL = { google: 'cal.google', apple: 'cal.apple', outlook: 'cal.outlook', ics: 'cal.other', file: 'cal.file' };
const ICON = { google: 'calendar', apple: 'calendar', outlook: 'calendar', ics: 'calendar', file: 'download' };

function inAppSheet() {
  const s = sheet({ title: t('cal.inappT'), size: 'sm', body: `<p class="muted">${esc(t(isIOS() ? 'cal.inappIos' : 'cal.inappAndroid'))}</p>`,
    actions: [{ label: t('common.close'), kind: 'ghost' }, { label: t('cal.copy'), kind: 'primary', onClick: async () => { try { await navigator.clipboard.writeText(location.href); toast(t('cal.copied')); } catch { toast(t('cal.copyFail'), { kind: 'bad' }); } } }] }); /* out:ok — text marked where built / not message text */
  return s;
}

/** Opens the entry in the chosen calendar. Resolves to the choice made ('' when nothing was opened). `again` forgets the remembered choice first. */
export async function addToCalendar(ev, { os = platform(), again = false, inApp = inAppBrowser } = {}) {
  if (inApp()) { inAppSheet(); return ''; }
  const L = calLinks(ev), opts = CAL_CHOICES[os] || CAL_CHOICES.desktop;
  const run = (id) => {
    if (id === 'google') go(L.google, os === 'desktop');
    else if (id === 'outlook') go(L.outlook, true);
    else if (id === 'apple') go('data:text/calendar;charset=utf-8,' + encodeURIComponent(L.ics)); // iPhone: opens "Add to Calendar", no file saved
    else { const u = URL.createObjectURL(new Blob([L.ics], { type: 'text/calendar;charset=utf-8' })); go(u); setTimeout(() => URL.revokeObjectURL(u), 60000); }
    if (id !== 'ics' && id !== 'file') local.set('cal-app', id); // a choice that only downloads a file is never remembered: the next tap asks again
    return id;
  };
  if (again) local.del('cal-app');
  const saved = calApp();
  if (saved && opts.includes(saved)) return run(saved);
  return new Promise((resolve) => menu(opts.map((id) => ({ label: t(LABEL[id]), icon: ICON[id], onClick: () => resolve(run(id)) })), { title: t('cal.title') })); // closed without a choice: nothing opens, nothing to resolve
}
