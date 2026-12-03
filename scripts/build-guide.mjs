// Release 2 of the screen guide: turns the card sources (docs/guide-cards/*.json, written from the code by the agency-expert agents and checked here)
// into src/i18n-guide2.<lang>.js (texts) and src/guidelist2.js (data). Run:  node scripts/build-guide.mjs [dir-with-cards-*.json]   — and commit what it writes.
// Fails loudly on anything the unit tests would refuse (word limits, missing texts, Cyrillic, roadmap ids, a "Ništa" requirement, an agency name, a sample file that does not exist).
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = process.argv[2] || join(ROOT, 'docs', 'guide-cards');
const LIMITS = { is: 25, pb: 10, pt: 40, tm: 40, no: 25, nx: 15, d: 30, s: 8, line: 20 };
const REQ = ['n', 's', 'is', 'pb', 'pt', 'tm', 'no', 'd', 'path', 'line'];
const ICON = { pregled: 'home', grupe: 'users', rute: 'route', sobe: 'bed', reci: 'rt', podaci: 'data', podesavanja: 'settings', stranice: 'link' };
const GROUP_ORDER = ['pregled', 'grupe', 'rute', 'sobe', 'reci', 'podaci', 'podesavanja', 'stranice'];
const SAMPLE_LABEL = { 'rooming-lista-primer.xlsx': 'how.s.rooming', 'lista-za-kuhinju-primer.xlsx': 'how.s.kitchen', 'putnicka-lista-po-vozilu-primer.xlsx': 'how.s.manifest', 'lista-stanica-primer.xlsx': 'how.s.stops', 'spisak-putnika-primer.xlsx': 'how.s.all', 'sablon-uvoza-primer.csv': 'cn.sampleTpl' };
const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;
const road = JSON.parse(readFileSync(join(ROOT, '.toma', 'roadmap.json'), 'utf8')), status = new Map();
(function walk(x) { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { if (x.id && x.status !== undefined) status.set(x.id, String(x.status)); Object.values(x).forEach(walk); } })(road);

const files = readdirSync(SRC).filter((f) => /^cards-.*\.json$/.test(f)).sort();
if (!files.length) throw new Error('no cards-*.json in ' + SRC);
const errs = [], cards = [];
for (const f of files) { const grp = f.replace(/^cards-|\.json$/g, ''); for (const c of JSON.parse(readFileSync(join(SRC, f), 'utf8'))) cards.push({ ...c, grp }); }
const seen = new Set(), existing = new Set(['pregled', 'grupe', 'rute', 'sobe', 'reci', 'podaci', 'profili', 'dokumenti', 'roditelji', 'vodic', 'vozac', 'uplate']);
for (const c of cards) {
  const at = `${c.grp}/${c.id}`;
  if (!/^[a-z0-9-]+$/.test(c.id || '')) errs.push(at + ': bad id'); if (seen.has(c.id) || existing.has(c.id)) errs.push(at + ': duplicate id'); seen.add(c.id);
  if (!GROUP_ORDER.includes(c.grp)) errs.push(at + ': unknown group file');
  if (!['on', 'wait', 'idea'].includes(c.tier)) errs.push(at + ': tier'); if (!['none', 'key', 'acct', 'srv'].includes(c.needs || 'none')) errs.push(at + ': needs');
  if (c.tier === 'on' && !c.open) errs.push(at + ': a working card needs `open`'); if (c.tier !== 'on' && c.open) errs.push(at + ': an idea / on-hold card has no `open`');
  for (const f of c.doc || []) if (!existsSync(join(ROOT, 'img', 'explain', 'samples', f)) || !SAMPLE_LABEL[f]) errs.push(at + ': sample file ' + f);
  for (const l of ['sr', 'en']) {
    const t = c[l]; if (!t) { errs.push(at + ': no ' + l); continue; }
    for (const k of REQ) if (!String(t[k] || '').trim()) errs.push(`${at} ${l}.${k}: missing`);
    for (const [k, max] of Object.entries(LIMITS)) if (t[k] && words(t[k]) > max) errs.push(`${at} ${l}.${k}: ${words(t[k])} words (max ${max})`);
    if (c.tier !== 'on' && !t.ex) errs.push(`${at} ${l}.ex: an idea / on-hold card shows an example table`);
    if (t.ex) { const rows = String(t.ex).split('\n').map((r) => r.split('|').map((x) => x.trim())); if (rows.length < 2 || rows.length > 4 || rows.some((r) => r.length > 5 || r.some((x) => words(x) > 3))) errs.push(`${at} ${l}.ex: shape`); }
    if ((c.needs || 'none') !== 'none' && !t.k) errs.push(`${at} ${l}.k: needed`);
    for (const [k, v] of Object.entries(t)) { if (/[Ѐ-ӿ]/.test(v)) errs.push(`${at} ${l}.${k}: Cyrillic`); if (/\b[EN]\d{1,3}[a-z]?\b/.test(v) && k !== 'path') errs.push(`${at} ${l}.${k}: roadmap id`); if (/Putokaz|Super Kamp/i.test(v)) errs.push(`${at} ${l}.${k}: agency name`); if (['k', 'd', 'pre'].includes(k) && /^\s*(Ništa|Nothing)\b/i.test(v)) errs.push(`${at} ${l}.${k}: starts with Ništa`); }
  }
  for (const l of ['sr', 'en']) if (c[l]?.nx && !c.rid) errs.push(`${at} ${l}.nx: a next step needs a roadmap item (rid) — otherwise it is a promise`);
  if (c.rid && !status.has(c.rid)) errs.push(at + ': roadmap item ' + c.rid + ' not found');
  if (c.rid && status.has(c.rid) && !/^(proposed|planned|in progress|approved|decided)/i.test(status.get(c.rid))) errs.push(at + ': roadmap item ' + c.rid + ' is ' + status.get(c.rid) + ' — a next step needs a live item');
}
if (errs.length) { console.error(errs.join('\n')); console.error(`\n${errs.length} problem(s) — nothing written`); process.exit(1); }

const q = (s) => JSON.stringify(s);
for (const l of ['sr', 'en']) {
  let out = `// Screen guide, release 2 — the cards of the features (generated by scripts/build-guide.mjs from docs/guide-cards/*.json; edit the JSON, not this file)\nexport default {\n`;
  for (const c of cards) {
    const t = c[l], P = `guide.${c.id}.`; const add = (k, v) => { if (v) out += ` ${q(P + k)}: ${q(v)},\n`; };
    add('n', t.n); add('s', t.s); add('is', t.is); add('ex', t.ex); add('pb', t.pb); add('pt', t.pt); add('tm', t.tm); add('no', t.no); add('nx', t.nx);
    if (t.nx && c.rid && /^proposed/i.test(status.get(c.rid) || '')) add('nxh', l === 'sr' ? 'Razmatramo:' : 'Under consideration:');
    add('d', t.d); add('k', t.k); add('path', t.path); add('tour', t.line);
    if (c.kw?.[l]) out += ` ${q('how.kw.' + c.id)}: ${q(c.kw[l])},\n`;
  }
  writeFileSync(join(ROOT, 'src', `i18n-guide2.${l}.js`), out + '};\n');
}
let list = `// Screen guide, release 2 — data of the feature cards (generated by scripts/build-guide.mjs; pure data, no DOM). tier: on | wait | idea.\nexport const GUIDE2 = [\n`;
for (const c of cards) {
  const o = { id: c.id, grp: c.grp, tier: c.tier, ...((c.needs || 'none') !== 'none' ? { needs: c.needs } : {}), ...(c.open ? { open: c.open } : {}), ...(c.openQ ? { openQ: c.openQ } : {}), ...(c.doc?.length ? { samples: c.doc.map((f) => [f, SAMPLE_LABEL[f]]) } : {}), ...(c.rid ? { rid: c.rid } : {}), icon: c.icon || ICON[c.grp], shot: c.shot || null };
  list += `  ${JSON.stringify(o).replace(/"([a-z]+)":/g, '$1:').replace(/,/g, ', ').replace(/\{/g, '{ ').replace(/\}/g, ' }')},\n`;
}
writeFileSync(join(ROOT, 'src', 'guidelist2.js'), list + '];\n');
mkdirSync(join(ROOT, 'docs', 'guide-cards'), { recursive: true });
if (SRC !== join(ROOT, 'docs', 'guide-cards')) for (const f of files) copyFileSync(join(SRC, f), join(ROOT, 'docs', 'guide-cards', f));
console.log(`${cards.length} cards in ${files.length} groups → src/i18n-guide2.{sr,en}.js, src/guidelist2.js`);
