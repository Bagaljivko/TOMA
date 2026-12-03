// Screen guide (K): the explanation cards of TOMA's main screens, on real agency examples. One card = one cardSheet (views/cardui.js, shared with Povezivanja).
// Texts: i18n keys guide.<id>.* (i18n-guide.*.js). Nothing here touches data; the screens themselves carry no "?" button — a card opens from a tour stop, the page "Kako agencija radi u TOMI", Podešavanja and Ctrl+K.
import { t } from './i18n.js';
import { all } from './store.js';
import { cardSheet } from './views/cardui.js';
import { GUIDE, guideOf } from './guidelist.js';
export { GUIDE, GUIDE_IDS, GROUPS, FIRST, guideOf } from './guidelist.js';

/** Open the card of one screen (the sheet is returned). */
/** Where "Otvori u TOMI" goes: a card that lives inside a group (parents' page, guide's list) opens the first group's own page with the sheet already open. */
const openAt = (g) => { if (!g.openQ) return g.open; const first = all('group')[0]; return first ? `#/grupe/${first.id}${g.openQ}` : g.open; };
export function openGuide(id, extra = {}) {
  const g = guideOf(id); if (!g) return null;
  return cardSheet({ title: t(`guide.${id}.n`), sub: t(`guide.${id}.s`), tier: g.tier || 'on', dir: 'none', needs: g.needs || 'none', keyPrefix: `guide.${id}`, preGo: g.pre || null, samples: g.samples || undefined, open: openAt(g), shot: g.shot, icon: g.icon, ...extra });
}
