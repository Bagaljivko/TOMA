// Screen guide (K): which screens have a card, where each lives and its picture name. Pure data (no DOM), so unit tests can read it.
/** id → where (rid = the roadmap item behind the card's "next step": its status decides the heading — only decided or in-progress items say "Sledeći korak", the rest say "Razmatramo")
 *   the screen lives, its icon and picture name (img/explain/<shot>-<l|d>-<sr|en>.jpg, see scripts/connect-shots.mjs). */
import { GUIDE2 } from './guidelist2.js';
const GUIDE1 = [
  { id: 'pregled', grp: 'pregled', rid: 'E12', open: '#/pregled', icon: 'home', shot: 'g-pregled' },
  { id: 'grupe', grp: 'grupe', rid: 'E33', open: '#/grupe', icon: 'users', shot: 'g-grupe' },
  { id: 'rute', grp: 'rute', rid: 'E14', pre: '#/podaci/profili', open: '#/rute', icon: 'route', shot: 'g-rute' },
  { id: 'sobe', grp: 'sobe', samples: [["rooming-lista-primer.xlsx", "how.s.rooming"], ["lista-za-kuhinju-primer.xlsx", "how.s.kitchen"]], rid: 'E5', pre: '#/podaci', open: '#/sobe', icon: 'bed', shot: 'g-sobe' },
  { id: 'reci', grp: 'reci', rid: 'E50', open: '#/reci-tomi', icon: 'rt', shot: 'g-reci' },
  { id: 'podaci', grp: 'podaci', samples: [["sablon-uvoza-primer.csv", "cn.sampleTpl"], ["spisak-putnika-primer.xlsx", "how.s.all"]], rid: 'E34', needs: 'key', open: '#/podaci', icon: 'data', shot: 'g-podaci' },
  { id: 'profili', grp: 'podaci', rid: 'N9b', open: '#/podaci/profili', icon: 'user', shot: 'g-profili' },
  { id: 'dokumenti', grp: 'podaci', samples: [["putnicka-lista-po-vozilu-primer.xlsx", "how.s.manifest"], ["lista-stanica-primer.xlsx", "how.s.stops"], ["rooming-lista-primer.xlsx", "how.s.rooming"], ["lista-za-kuhinju-primer.xlsx", "how.s.kitchen"], ["spisak-putnika-primer.xlsx", "how.s.all"]], rid: 'E34', pre: '#/grupe', open: '#/podaci', icon: 'file', shot: 'g-dokumenti' },
  { id: 'roditelji', grp: 'stranice', open: '#/grupe', openQ: '?parents=1', icon: 'link', shot: 'g-roditelji' },
  { id: 'vodic', grp: 'stranice', needs: 'acct', open: '#/grupe', openQ: '?glink=1', icon: 'user', shot: 'g-vodic' },
  { id: 'vozac', grp: 'stranice', open: '#/rute?send=1', icon: 'bus', shot: 'g-vozac' },
  { id: 'uplate', grp: 'grupe', rid: 'E18', pre: '#/grupe', open: '#/grupe', icon: 'wallet', shot: 'g-uplate' },
];
/** All cards: the 12 of the first release (screens and outside pages), then the features of release 2. */
export const GUIDE = [...GUIDE1, ...GUIDE2];
export const guideOf = (id) => GUIDE.find((g) => g.id === id) || null;
export const GUIDE_IDS = GUIDE.map((g) => g.id);
/** The page's groups, in order: a screen's card first, then its feature cards (release 2 adds the rest). `go` = a group that is only a link (Povezivanja has its own page). */
export const GROUPS = ['pregled', 'grupe', 'rute', 'sobe', 'reci', 'podaci', 'podesavanja', 'stranice'];
export const FIRST = GUIDE1.map((g) => g.id); // the cards of the first release (they have a tour line and a "Više o …" link)
