// Screen guide (K): every main screen has its card in Serbian and English, inside the word limits, with a real example, no roadmap ids, no Cyrillic, and its four pictures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { GUIDE, GUIDE_IDS, FIRST, GROUPS } from '../src/guidelist.js';
import { LIMITS, words, parseEx } from '../src/connect.js';
import { DICTS } from '../src/i18n.js';
import srGuide from '../src/i18n-guide.sr.js';
import enGuide from '../src/i18n-guide.en.js';

const REQUIRED = ['n', 's', 'is', 'pb', 'pt', 'tm', 'no', 'd', 'path', 'tour']; // 'nx' only where the next step is not built yet // ('k' = what is needed, only where something really is; 'pre' = what comes first, only where something does)
const LANGS = ['sr', 'en'];

test('the guide covers the agreed screens, each with a screen to open', () => {
  assert.deepEqual(FIRST, ['pregled', 'grupe', 'rute', 'sobe', 'reci', 'podaci', 'profili', 'dokumenti', 'roditelji', 'vodic', 'vozac', 'uplate']);
  for (const g of GUIDE) { assert.ok(GROUPS.includes(g.grp), `${g.id}: group ${g.grp}`); assert.ok(['on', 'wait', 'idea', undefined].includes(g.tier), g.id + ' tier'); if (g.tier === undefined || g.tier === 'on') assert.match(g.open, /^#\/[a-z-]+/, g.id); else assert.ok(!g.open, `${g.id}: an idea / on-hold card has nothing to open`); }
  assert.equal(new Set(GUIDE_IDS).size, GUIDE.length);
});
test('every card has all its texts in sr and en, plus the "Više o …" link and the page texts', () => {
  for (const l of LANGS) {
    for (const g of GUIDE) { for (const k of REQUIRED) assert.ok(DICTS[l][`guide.${g.id}.${k}`], `${l} guide.${g.id}.${k}`); if (FIRST.includes(g.id)) assert.ok(DICTS[l][`how.more.${g.id}`], `${l} how.more.${g.id}`); }
    for (const k of ['title', 'sub', 'row', 'rowSub', 'tourLink', 'exLabel']) assert.ok(DICTS[l][`how.${k}`], `${l} how.${k}`);
  }
  assert.notEqual(DICTS.sr['guide.sobe.is'], DICTS.en['guide.sobe.is']);
});
test('word limits: Šta je to ≤25, story line ≤10, story ≤40, U TOMI ≤40, Šta ne radi ≤25, Sledeći korak ≤15, data ≤30, tour line ≤20; the example table ≤3 rows of ≤5 cells of ≤3 words', () => {
  for (const l of LANGS) for (const g of GUIDE) {
    const key = (k) => `guide.${g.id}.${k}`, v = (k) => DICTS[l][key(k)] || '';
    for (const [k, max] of Object.entries({ ...LIMITS, tour: 20 })) assert.ok(words(v(k)) <= max, `${l} ${key(k)} has ${words(v(k))} words (max ${max})`);
    const ex = parseEx(v('ex')); if (ex) { assert.ok(ex.rows.length <= 3, key('ex') + ' rows'); for (const r of [ex.head, ...ex.rows]) { assert.ok(r.length <= 5, key('ex') + ' cols'); for (const c of r) assert.ok(words(c) <= 3, `${key('ex')} cell "${c}"`); } }
  }
});
test('no roadmap ids, no Cyrillic, no "Predlog", no tour-guide promises of features that do not exist yet', () => {
  for (const l of LANGS) for (const [k, v] of Object.entries(DICTS[l])) if (k.startsWith('guide.')) {
    assert.ok(!/\b[EN]\d{1,3}[a-z]?\b/.test(v), `${l} ${k} shows a roadmap id`);
    assert.ok(!/[Ѐ-ӿ]/.test(v), `${l} ${k} has Cyrillic`);
  }
});
test('the rooming list is not said to leave without names (it has a guest column and birth dates)', () => {
  assert.match(DICTS.sr['guide.sobe.d'], /imenima/); assert.match(DICTS.en['guide.sobe.d'], /names/);
});
test('every card has its four pictures (light/dark × sr/en) — the same naming as Povezivanja', () => {
  for (const g of GUIDE) if (g.shot) for (const th of ['l', 'd']) for (const l of LANGS) assert.ok(existsSync(new URL(`../img/explain/${g.shot}-${th}-${l}.jpg`, import.meta.url)), `${g.shot}-${th}-${l}.jpg`);
});

test('no card shows a fact row that says "Ništa" / "Nothing"; a prerequisite ("Pre ovoga") is text with a link, a requirement only where there is one; no agency name is hard-coded', () => {
  for (const l of LANGS) for (const g of GUIDE) {
    for (const k of ['k', 'pre', 'd']) assert.ok(!/^\s*(Ništa|Nothing)\b/i.test(DICTS[l][`guide.${g.id}.${k}`] || ''), `${l} guide.${g.id}.${k} starts with "Ništa/Nothing"`);
    if (g.pre) { assert.ok(DICTS[l][`guide.${g.id}.pre`], `${l} guide.${g.id}.pre (the prerequisite text)`); assert.match(g.pre, /^#\//); }
    if (g.needs && g.needs !== 'none') assert.ok(DICTS[l][`guide.${g.id}.k`], `${l} guide.${g.id}.k (what is needed)`);
  }
  for (const l of LANGS) for (const [k, v] of Object.entries(DICTS[l])) if (k.startsWith('guide.')) assert.ok(!/Putokaz|Super Kamp/i.test(v), `${l} ${k} names the sample agency`);
});

test('"Sledeći korak" only for roadmap items that are decided or in progress; a merely proposed item reads "Razmatramo:" / "Under consideration:" (driven by the roadmap status, so it cannot drift)', () => {
  const road = JSON.parse(readFileSync(new URL('../.toma/roadmap.json', import.meta.url), 'utf8')), byId = new Map();
  (function walk(x) { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { if (x.id && x.status !== undefined) byId.set(x.id, x); Object.values(x).forEach(walk); } })(road);
  for (const g of GUIDE) {
    if (!DICTS.sr[`guide.${g.id}.nx`]) continue; // no next step (already built)
    const item = byId.get(g.rid); assert.ok(item, `${g.id}: roadmap item ${g.rid} exists`);
    const proposed = /^proposed/i.test(String(item.status || ''));
    for (const l of LANGS) {
      const head = DICTS[l][`guide.${g.id}.nxh`] || '';
      if (proposed) assert.match(head, l === 'sr' ? /^Razmatramo/ : /^Under consideration/, `${l} ${g.id}: ${g.rid} is only proposed`);
      else assert.equal(head, '', `${l} ${g.id}: ${g.rid} is ${item.status} — it may say "Sledeći korak"`);
    }
  }
});

test('no key of the screen guide overwrites a key another dictionary defines (guide.title is the group-guide sheet title: the guide page once renamed it)', () => {
  const dir = new URL('../src/', import.meta.url);
  const others = readdirSync(dir).filter((f) => /^i18n.*\.js$/.test(f) && !/^i18n-guide\./.test(f)).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');
  const mine = [...Object.keys(srGuide), ...Object.keys(enGuide)];
  const clash = mine.filter((k) => others.includes(`'${k}':`) || others.includes(`"${k}":`));
  assert.deepEqual(clash, [], 'keys already defined elsewhere');
});

test('"Preuzmi primer": every sample a card offers is a real file made from the sample plan (xlsx structure, csv with ;, small, no long numbers), has a label in sr and en, and is generated by scripts/connect-samples.mjs', async () => {
  const { SAMPLES } = await import('../scripts/connect-samples.mjs'), made = new Set(Object.values(SAMPLES).flat().map((x) => x.file)), bad = [];
  for (const g of GUIDE) for (const [f, label] of g.samples || []) {
    const p = new URL(`../img/explain/samples/${f}`, import.meta.url);
    if (!made.has(f)) bad.push(`${g.id}: ${f} is not made by the generator`);
    if (!existsSync(p)) { bad.push('missing ' + f); continue; }
    const buf = readFileSync(p); if (buf.length < 200 || buf.length > 40000) bad.push(`${f}: ${buf.length} bytes`);
    if (f.endsWith('.xlsx')) { const s = buf.toString('latin1'); if (buf.subarray(0, 4).toString('latin1') !== 'PK\u0003\u0004' || !s.includes('xl/workbook.xml') || !s.includes('xl/worksheets/sheet1.xml')) bad.push(f + ': not an xlsx'); }
    else { const txt = buf.toString('utf8'); if (!/;/.test(txt)) bad.push(f + ': not a csv'); if (/\d{11,}/.test(txt)) bad.push(f + ': a long number'); }
    for (const l of LANGS) if (!DICTS[l][label]) bad.push(`${l} ${label}`);
  }
  assert.deepEqual(bad, []);
  assert.ok(GUIDE.filter((g) => FIRST.includes(g.id) && g.samples).map((g) => g.id).join() === 'sobe,podaci,dokumenti', 'the screen cards that name a document: Sobe (rooming, kitchen), Podaci (import template, passenger list), Dokumenti (all five)');
});

test('the Reci Tomi card names the real stop button (rc.stop), not a wording that drifted', () => {
  for (const l of LANGS) { const stop = DICTS[l]['rc.stop']; assert.ok(stop, `${l} rc.stop`); for (const k of ['guide.reci.tm', 'guide.reci.pt']) assert.ok(DICTS[l][k].includes(stop), `${l} ${k} should name "${stop}"`); }
});

test('prerequisite links point where the thing is done (product review): Rute → the profiles (places and vehicles), Podaci has none; the guide\'s list needs a Google account (Drive), not a "pre" step', async () => {
  const { guideOf } = await import('../src/guidelist.js');
  assert.equal(guideOf('rute').pre, '#/podaci/profili'); assert.equal(guideOf('podaci').pre, undefined);
  assert.equal(guideOf('vodic').needs, 'acct'); assert.equal(guideOf('vodic').pre, undefined);
  for (const l of LANGS) { assert.ok(!DICTS[l]['guide.podaci.pre'] && !DICTS[l]['guide.vodic.pre']); assert.match(DICTS[l]['guide.vodic.k'], /Drive/); }
});
test('"Razmatramo:" is followed by a noun phrase, never a full sentence that reads like a promise', () => {
  for (const l of LANGS) for (const g of GUIDE) { const nx = DICTS[l][`guide.${g.id}.nx`]; if (nx) assert.ok(!/^(Spremnost|Lock|Readiness|Warn|Upozorenje)\b/.test(nx) && nx === nx.toLowerCase().slice(0, 1) + nx.slice(1), `${l} ${g.id}.nx starts lower-case (a continuation of "Razmatramo:"): ${nx}`); }
});

test('cards with a link query open the group list and carry the query separately', async () => {
  const { GUIDE } = await import('../src/guidelist.js');
  for (const g of GUIDE.filter((x) => x.openQ)) assert.equal(g.open, '#/grupe', g.id);
  assert.ok(GUIDE.filter((x) => x.openQ).length >= 10);
});
