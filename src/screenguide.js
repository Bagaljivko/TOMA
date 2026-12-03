// Screen guide (K): the explanation cards of TOMA's main screens, on real agency examples. One card = one cardSheet (views/cardui.js, shared with Povezivanja).
// Texts: i18n keys guide.<id>.* (i18n-guide.*.js). Nothing here touches data; the screens themselves carry no "?" button — a card opens from a tour stop, the page "Kako agencija radi u TOMI", Podešavanja and Ctrl+K.
import { t } from './i18n.js';
import { cardSheet } from './views/cardui.js';
import { GUIDE, guideOf } from './guidelist.js';
export { GUIDE, GUIDE_IDS, GROUPS, guideOf } from './guidelist.js';

/** Open the card of one screen (the sheet is returned). */
export function openGuide(id, extra = {}) {
  const g = guideOf(id); if (!g) return null;
  return cardSheet({ title: t(`guide.${id}.n`), sub: t(`guide.${id}.s`), tier: 'on', dir: 'none', needs: g.needs || 'none', keyPrefix: `guide.${id}`, preGo: g.pre || null, samples: g.samples || undefined, open: g.open, shot: g.shot, icon: g.icon, ...extra });
}
