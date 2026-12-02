// Screen guide (K): which screens have a card, where each lives and its picture name. Pure data (no DOM), so unit tests can read it.
/** id → where the screen lives, its icon and picture name (img/explain/<shot>-<l|d>-<sr|en>.jpg, see scripts/connect-shots.mjs). */
export const GUIDE = [
  { id: 'pregled', open: '#/pregled', icon: 'home', shot: 'g-pregled' },
  { id: 'grupe', open: '#/grupe', icon: 'users', shot: 'g-grupe' },
  { id: 'rute', open: '#/rute', icon: 'route', shot: 'g-rute' },
  { id: 'sobe', open: '#/sobe', icon: 'bed', shot: 'g-sobe' },
  { id: 'reci', open: '#/reci-tomi', icon: 'rt', shot: 'g-reci' },
  { id: 'podaci', open: '#/podaci', icon: 'data', shot: 'g-podaci' },
  { id: 'profili', open: '#/podaci/profili', icon: 'user', shot: 'g-profili' },
  { id: 'dokumenti', open: '#/podaci', icon: 'file', shot: 'g-dokumenti' },
  { id: 'uplate', open: '#/grupe', icon: 'wallet', shot: 'g-uplate' },
];
export const guideOf = (id) => GUIDE.find((g) => g.id === id) || null;
export const GUIDE_IDS = GUIDE.map((g) => g.id);
