// "Povezivanja — danas i sutra": what TOMA connects to, honestly. Data only (the screen is views/connectui.js).
// Every item has a tier — on (Radi danas) / wait (Na čekanju) / idea (Ideje) — and a direction: in = into TOMA, out = out of TOMA, both.
// needs: none | key (the planner's own key) | acct (the planner's own Google account) | srv (TOMA's own server — not there yet). Texts: i18n keys cn.<id>.n / .s / .w / .k / .d.
export const TIERS = ['on', 'wait', 'idea'];
export const DIRS = ['in', 'out', 'both'];
export const CONNECTIONS = [
  // Radi danas (14)
  { id: 'drive', tier: 'on', dir: 'both', icon: 'drive', needs: 'acct' },
  { id: 'login', tier: 'on', dir: 'both', icon: 'user', needs: 'acct' },
  { id: 'xls', tier: 'on', dir: 'both', icon: 'sheet', needs: 'none' },
  { id: 'forms', tier: 'on', dir: 'both', icon: 'file', needs: 'acct' },
  { id: 'gem', tier: 'on', dir: 'both', icon: 'spark', needs: 'key' },
  { id: 'link', tier: 'on', dir: 'both', icon: 'link', needs: 'none' },
  { id: 'osm', tier: 'on', dir: 'in', icon: 'map', needs: 'none' },
  { id: 'wiki', tier: 'on', dir: 'in', icon: 'camera', needs: 'none' },
  { id: 'wx', tier: 'on', dir: 'in', icon: 'cloud', needs: 'none' },
  { id: 'etur', tier: 'on', dir: 'out', icon: 'hotel', needs: 'none' },
  { id: 'cal', tier: 'on', dir: 'out', icon: 'calendar', needs: 'none' },
  { id: 'msg', tier: 'on', dir: 'out', icon: 'chat', needs: 'none' },
  { id: 'mail', tier: 'on', dir: 'out', icon: 'mail', needs: 'none' },
  { id: 'nav', tier: 'on', dir: 'out', icon: 'route', needs: 'none' },
  // Na čekanju (4)
  { id: 'live', tier: 'wait', dir: 'both', icon: 'bus', needs: 'acct' },
  { id: 'file', tier: 'wait', dir: 'out', icon: 'upload', needs: 'none' },
  { id: 'ips', tier: 'wait', dir: 'out', icon: 'fit', needs: 'none' },
  { id: 'mup', tier: 'wait', dir: 'out', icon: 'shield', needs: 'none' },
  // Ideje (11)
  { id: 'gmail', tier: 'idea', dir: 'out', icon: 'mail', needs: 'acct' },
  { id: 'auto', tier: 'idea', dir: 'in', icon: 'refresh', needs: 'acct' },
  { id: 'bank', tier: 'idea', dir: 'in', icon: 'wallet', needs: 'none' },
  { id: 'book', tier: 'idea', dir: 'out', icon: 'rules', needs: 'acct' },
  { id: 'nar', tier: 'idea', dir: 'out', icon: 'bus', needs: 'none' },
  { id: 'prog', tier: 'idea', dir: 'out', icon: 'star', needs: 'none' },
  { id: 'osig', tier: 'idea', dir: 'out', icon: 'shield', needs: 'none' },
  { id: 'fly', tier: 'idea', dir: 'in', icon: 'globe', needs: 'none' },
  { id: 'eturista', tier: 'idea', dir: 'out', icon: 'docCheck', needs: 'srv' },
  { id: 'consent', tier: 'idea', dir: 'out', icon: 'check', needs: 'none' },
  { id: 'papers', tier: 'idea', dir: 'out', icon: 'shield', needs: 'none' },
];
export const byTier = (tier) => CONNECTIONS.filter((c) => c.tier === tier);
export const KEYS = ['n', 's', 'pb', 'pt', 'tm', 'no', 'nx', 'd']; // required for every item: name, sub, story headline, story, what TOMA does (or would), what it does not do, next step, where the data goes. Optional: is (what it is), k (needs note), ex (example table), path (working items)

/** Where a WORKING connection lives in the app: the address to open ("Otvori u TOMI") and the path words shown in the sheet header (i18n keys cn.<id>.path). Only tier 'on' items have one. */
export const WHERE = {
  drive: '#/podesavanja/google-drive', login: '#/podesavanja/google-drive', xls: '#/podaci', forms: '#/podaci', gem: '#/podesavanja/gemini', link: '#/grupe', osm: '#/rute',
  wiki: '#/sobe', wx: '#/grupe', etur: '#/podaci', cal: '#/grupe', msg: '#/grupe', mail: '#/sobe', nav: '#/rute',
};
/** Features used by the driver / guide / parent on their phone get a phone frame in the explanation picture; the rest get a plain crop of the planner's card. */
export const PHONE_FRAME = new Set(['link', 'nav', 'live']);
/** The little example table of an item: "Head|Head\nCell|Cell" → { head: [...], rows: [[...]] } (or null). */
export function parseEx(s) {
  const rows = String(s || '').split('\n').map((r) => r.split('|').map((x) => x.trim())).filter((r) => r.some(Boolean));
  return rows.length > 1 ? { head: rows[0], rows: rows.slice(1) } : null;
}
/** Words in a text (the unit test's measure). */
export const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;
/** Word limits of the explanation blocks (sr and en). `is`, `pb`, `pt`, `tm`, `no`, `nx`, `d`. */
export const LIMITS = { is: 25, pb: 10, pt: 40, tm: 40, no: 25, nx: 15, d: 30 };

/** Cards that name a document offer "Preuzmi primer": a real file made by TOMA's own exporter on the SAMPLE plan (scripts/connect-samples.mjs), under img/explain/samples/ — fetched on demand, not precached.
 *  [file, i18n key of the button label] */
export const SAMPLE_FILES = {
  etur: [['rooming-lista-primer.xlsx', 'cn.sampleXls'], ['rooming-lista-primer.pdf', 'cn.samplePdf']],
  xls: [['spisak-putnika-primer.xlsx', 'cn.sampleXls'], ['sablon-uvoza-primer.csv', 'cn.sampleTpl']],
  mail: [['lista-za-kuhinju-primer.xlsx', 'cn.sampleXls'], ['lista-za-kuhinju-primer.pdf', 'cn.samplePdf']],
};
/** Working cards whose text names a document: each needs a sample (tests/connect.test.mjs). On-hold / idea documents only show their little example table ("Ovako bi izgledao"). */
export const DOC_CARDS = ['etur', 'xls', 'mail'];

/** The step needed first in TOMA ("Pre ovoga" row, a link) for built-in features that have one. */
export const PRE_GO = { etur: '#/sobe', mup: '#/rute', nar: '#/rute', osig: '#/grupe', link: '#/podesavanja/google-drive' };

/** Which fact rows a card shows. "Šta treba" only for a real requirement (a key, an account, a server) — never a row that says "Ništa"/"Nothing"; a built-in feature shows "Pre ovoga" instead
 *  (the step needed first in TOMA: its own text `.pre`, or the old `.k` note), as a link when `preGo` is given. "Kuda idu podaci" shows when there is a text. A single row takes the full width. */
export function factRows({ needs = 'none', k = '', pre = '', d = '' }) {
  const need = needs !== 'none', before = (pre || (!need ? k : '')).trim();
  return { need, beforeText: before, where: !!d.trim(), needNote: need ? k.trim() : '' };
}
