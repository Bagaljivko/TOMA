// No i18n key may be defined twice across the sr / en dictionary files: Object.assign lets a later file silently override an earlier one
// (tr.title: "Izlet" on the day-trip sheet became "Putovanja"; guide.title once renamed the group-guide sheet). A key that is meant to be shared is defined once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const dir = new URL('../src/', import.meta.url);
const keysOf = (src) => { const out = []; const re = /(?:^|[\s,{])(['"])([A-Za-z][\w.\-]*\.[\w.\-]+)\1\s*:/g; let m; while ((m = re.exec(src))) out.push(m[2]); return out; };
function dupes(lang) {
  const files = readdirSync(dir).filter((f) => new RegExp(`^i18n.*\\.js$`).test(f) && (f === 'i18n.js' || f.includes(`.${lang}.`)));
  const seen = new Map(), dup = [];
  for (const f of files) {
    let src = readFileSync(new URL(f, dir), 'utf8');
    if (f === 'i18n.js') { // i18n.js holds both languages: take the `sr` / `en` object bodies only
      const a = src.indexOf(lang === 'sr' ? 'const sr = {' : 'const en = {'); if (a < 0) continue;
      const b = src.indexOf('\n};', a); src = src.slice(a, b < 0 ? undefined : b);
    }
    const own = new Set();
    for (const k of keysOf(src)) { if (own.has(k)) dup.push(`${lang} ${k} twice in ${f}`); own.add(k); if (seen.has(k) && seen.get(k) !== f) dup.push(`${lang} ${k}: ${seen.get(k)} and ${f}`); seen.set(k, f); }
  }
  return dup;
}
test('no i18n key is defined twice (in one file or across files) — sr', () => assert.deepEqual(dupes('sr'), []));
test('no i18n key is defined twice (in one file or across files) — en', () => assert.deepEqual(dupes('en'), []));

import { DICTS } from '../src/i18n.js';
test('the day-trip sheet keeps its own words (Izlet / Day trip); the trips page has its own keys', () => {
  assert.equal(DICTS.sr['tr.title'], 'Izlet'); assert.equal(DICTS.en['tr.title'], 'Day trip');
  assert.equal(DICTS.sr['tr.deleted'], 'Izlet je obrisan.'); assert.match(DICTS.sr['tr.delete'], /izlet/i);
  assert.equal(DICTS.sr['trips.title'], 'Putovanja'); assert.equal(DICTS.sr['trips.delete'], 'Obriši putovanje');
});

test('the key field keeps its privacy note (set.gemFree: Google may use content on the free tier) and the quota line has its own key (set.gemFreeLimit, facts only — no billing nudge)', () => {
  assert.match(DICTS.sr['set.gemFree'], /^Besplatni nivo: Google može da koristi/); assert.match(DICTS.en['set.gemFree'], /^Free tier: Google may use/);
  assert.match(DICTS.sr['set.gemFreeLimit'], /ograničava/); assert.match(DICTS.en['set.gemFreeLimit'], /limits/); assert.ok(!/plaćanj|billing/i.test(DICTS.sr['set.gemFreeLimit'] + DICTS.en['set.gemFreeLimit']), 'no billing nudge'); assert.equal(DICTS.sr['set.gemBilling'], undefined, 'the billing line is gone');
  const settings = readFileSync(new URL('../src/views/settings.js', import.meta.url), 'utf8');
  assert.ok(settings.includes("t('set.gemFreeLimit')") && settings.includes("t('set.gemFree')"), 'both lines are used, each with its own key');
});
