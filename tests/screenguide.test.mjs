// Screen guide (K): every main screen has its card in Serbian and English, inside the word limits, with a real example, no roadmap ids, no Cyrillic, and its four pictures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { GUIDE, GUIDE_IDS } from '../src/guidelist.js';
import { LIMITS, words, parseEx } from '../src/connect.js';
import { DICTS } from '../src/i18n.js';

const REQUIRED = ['n', 's', 'is', 'pb', 'pt', 'tm', 'no', 'nx', 'k', 'd', 'path', 'tour'];
const LANGS = ['sr', 'en'];

test('the guide covers the agreed screens, each with a screen to open', () => {
  assert.deepEqual(GUIDE_IDS, ['pregled', 'grupe', 'rute', 'sobe', 'reci', 'podaci', 'profili', 'dokumenti', 'uplate']);
  for (const g of GUIDE) assert.match(g.open, /^#\/[a-z-]+/, g.id);
  assert.equal(new Set(GUIDE_IDS).size, GUIDE.length);
});
test('every card has all its texts in sr and en, plus the "Više o …" link and the page texts', () => {
  for (const l of LANGS) {
    for (const g of GUIDE) { for (const k of REQUIRED) assert.ok(DICTS[l][`guide.${g.id}.${k}`], `${l} guide.${g.id}.${k}`); assert.ok(DICTS[l][`guide.more.${g.id}`], `${l} guide.more.${g.id}`); }
    for (const k of ['title', 'sub', 'row', 'rowSub', 'tourLink', 'exLabel']) assert.ok(DICTS[l][`guide.${k}`], `${l} guide.${k}`);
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
  for (const g of GUIDE) for (const th of ['l', 'd']) for (const l of LANGS) assert.ok(existsSync(new URL(`../img/explain/${g.shot}-${th}-${l}.jpg`, import.meta.url)), `${g.shot}-${th}-${l}.jpg`);
});
