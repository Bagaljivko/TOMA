import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DICTS } from '../src/i18n.js';

const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
test('Serbian and English have the same keys', () => {
  const sr = Object.keys(DICTS.sr).sort(), en = Object.keys(DICTS.en).sort();
  assert.deepEqual(sr.filter((k) => !DICTS.en[k]), [], 'missing in en');
  assert.deepEqual(en.filter((k) => !DICTS.sr[k]), [], 'missing in sr');
  for (const k of sr) assert.equal(Array.isArray(DICTS.sr[k]), Array.isArray(DICTS.en[k]), `plural shape ${k}`);
});
test('every literal key used in src exists', () => {
  const used = new Set();
  for (const f of walk('src').filter((x) => x.endsWith('.js'))) for (const m of readFileSync(f, 'utf8').matchAll(/\btn?\('([\w.]+)'/g)) used.add(m[1]);
  const missing = [...used].filter((k) => !k.endsWith('.') && !(k in DICTS.sr) && !(k + 'Short' in DICTS.sr));
  assert.deepEqual(missing, []);
});
test('no Cyrillic in Serbian UI text (Latin script only)', () => {
  for (const [k, v] of Object.entries(DICTS.sr)) assert.ok(!/[Ѐ-ӿ]/.test(String(v)), k);
});

// The user's wording decision: ONE word for the thing — "e-mail" (never mejl / imejl / pismo / e-pošta), in Serbian too; endings attached directly, never "e-mail-a"
test('Serbian texts say "e-mail" (E-mail at the start of a label or sentence), never mejl / imejl / pismo / e-pošta / email; English says e-mail', async () => {
  const { DICTS } = await import('../src/i18n.js');
  const bad = [];
  for (const [k, v] of Object.entries(DICTS.sr)) for (const x of [].concat(v)) {
    if (/mejl|imejl|e-?pošt|\bpism[aou]?\b|(?<!\{)\bemail\b(?!\})|e-mail-/i.test(String(x))) bad.push(k + ': ' + String(x).slice(0, 70));
    if (/[a-zšđčćž,]\s+E-mail/.test(String(x))) bad.push(k + ' (capital E-mail mid-sentence): ' + String(x).slice(0, 70));
  }
  assert.deepEqual(bad, []);
  const en = Object.entries(DICTS.en).filter(([, v]) => [].concat(v).some((x) => /(?<!\{)\b[Ee]mail\b(?!\})/.test(String(x).replace(/Collect email addresses/g, '')))).map(([k]) => k);
  assert.deepEqual(en, [], 'English: e-mail, one spelling');
});

test('QA: no key is defined twice inside one language (the later one silently wins — "trv.stale" once broke the planner\'s tag)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/i18n.js', import.meta.url), 'utf8');
  const a = src.indexOf('const sr = {'), b = src.indexOf('const en = {'), c = src.indexOf('export const DICTS');
  const dups = (txt) => { const seen = new Set(), d = []; for (const m of txt.matchAll(/(?:^|[,{]\s*)'([a-z][\w.-]*)':/gm)) { if (seen.has(m[1])) d.push(m[1]); seen.add(m[1]); } return d; };
  assert.deepEqual(dups(src.slice(a, b)), [], 'sr'); assert.deepEqual(dups(src.slice(b, c)), [], 'en');
  const { t, setLang } = await import('../src/i18n.js'); setLang('sr');
  assert.equal(t('trv.stale'), 'Link je zastareo'); assert.ok(!/\{t\}/.test(t('trv.staleVer', { t: '06:00' })) && /06:00/.test(t('trv.staleVer', { t: '06:00' })));
});

test('wording rule (user, 2026-12-02): Reci Tomi is the rep\'s own recap, never a recording of the conversation with the client', () => {
  const bad = { sr: /snimi razgovor|snimak razgovora|snimci razgovora|snimljeni razgovor|snimljenim razgovorima|snimanje razgovora|snimaš razgovor|snimamo razgovor/i, en: /record the (call|conversation)|call recording|recording of (a|your|the) call|recorded call|record(ing)? the conversation/i };
  const hits = [];
  for (const lang of ['sr', 'en']) for (const [k, v] of Object.entries(DICTS[lang])) for (const s of [].concat(v)) if (typeof s === 'string' && bad[lang].test(s)) hits.push(`${lang} ${k}: ${s.slice(0, 70)}`);
  assert.deepEqual(hits, []);
});

test('Reci Tomi wording (user decision): "Snimi razgovor" / "Snimi prvi razgovor" / "Snimi poziv" never appear in the app texts', async () => {
  const fs = await import('node:fs'), path = await import('node:path');
  const dir = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'src');
  const hits = fs.readdirSync(dir).filter((f) => /^i18n.*\.js$/.test(f)).filter((f) => /Snimi (prvi )?(razgovor|poziv)/i.test(fs.readFileSync(path.join(dir, f), 'utf8')));
  assert.deepEqual(hits, []);
});
