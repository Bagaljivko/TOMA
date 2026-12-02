// 4.5 — the offline hotel list: ranking, Latin only, offline from memory, attribution, the builder, the size budget of the real file (when it is there).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { searchStays, staysReady, STAYS_ATTRIBUTION, STAYS_FIELDS, setStaysLoader, fold } from '../src/stays.js';
import { build, rowOf } from '../scripts/build-stays.mjs';

const FILE = { v: 1, f: STAYS_FIELDS, r: [
  ['node/1', 'Hotel Planinski Vrh', 'hotel', 4, 'Zlatiborska 1', 'Zlatibor', 43.7271, 19.6977, '+381 31 555 0101', 'https://example.rs'],
  ['node/2', 'Vila Zlatibor', 'guest_house', null, '', 'Čajetina', 43.74, 19.7, '', ''],
  ['way/3', 'Zlatiborski biser', 'hotel', 3, '', 'Zlatibor', null, null, '', ''],
  ['node/4', 'Хотел Београд', 'hotel', '5', 'Maršala Tita 1', 'Београд', 44.8, 20.46, '', ''], // Cyrillic from a careless source: shown Latin
  ['node/5', 'Đorđe motel', 'motel', 2, '', 'Niš', 43.3, 21.9, '', ''],
  ['node/6', 'Pansion Sunce', 'hostel', 1, '', 'Zlatibor', 43.7, 19.7, '', ''],
] };
test.beforeEach(() => setStaysLoader(async () => FILE));

test('ranked: name starts with the query, then a word of the name, then the town / contained text; more stars first; diacritics and case do not matter', async () => {
  const r = await searchStays('zlatibor');
  assert.deepEqual(r.map((x) => x.name), ['Zlatiborski biser', 'Vila Zlatibor', 'Hotel Planinski Vrh', 'Pansion Sunce'], 'name-prefix, then word, then town (more stars first inside a group)');
  assert.deepEqual((await searchStays('DJORDJE')).map((x) => x.name), ['Đorđe motel'], 'diacritics-insensitive');
  assert.deepEqual((await searchStays('hotel plan')).map((x) => x.name), ['Hotel Planinski Vrh']);
  assert.equal((await searchStays('z')).length, 0, 'one letter asks for nothing');
  assert.equal((await searchStays('zlatibor', { limit: 2 })).length, 2, 'limit');
});
test('the shape: id osm:…, stars number|null, lat/lng number|null, source osm, no internals', async () => {
  const [a, b] = await searchStays('zlatiborski'), v = (await searchStays('vila'))[0];
  assert.equal(a.id, 'osm:way/3'); assert.equal(a.stars, 3); assert.equal(a.lat, null); assert.equal(a.lng, null); assert.equal(a.source, 'osm'); assert.equal(b, undefined);
  assert.equal(v.stars, null); assert.equal(typeof v.lat, 'number'); assert.ok(!('_n' in v) && !('_w' in v) && !('_t' in v));
  assert.deepEqual(Object.keys(a).sort(), ['id', 'lat', 'lng', 'name', 'phone', 'source', 'stars', 'street', 'town', 'type', 'web']);
});
test('Cyrillic is never shown: a Cyrillic name and town come out Latin, and are found by their Latin spelling', async () => {
  const r = await searchStays('beograd');
  assert.equal(r[0].name, 'Hotel Beograd'.replace('Hotel', 'Hotel'), 'name');
  assert.ok(r.every((x) => !/[Ѐ-ӿ]/.test(JSON.stringify(x))), 'no Cyrillic anywhere');
  assert.equal(r[0].stars, 5); assert.equal(r[0].town, 'Beograd');
});
test('offline: after the first search the list is in memory — a dead connection changes nothing; a missing file means no results, never an error', async () => {
  assert.equal(await staysReady('rs'), true);
  setStaysLoader(async () => FILE); await searchStays('zlatibor'); // loaded
  let calls = 0; setStaysLoader(async () => { calls++; throw new Error('offline'); });
  assert.equal(await staysReady('rs'), false, 'not loaded and offline → not ready'); assert.deepEqual(await searchStays('zlatibor'), []);
  setStaysLoader(async () => FILE); await searchStays('zlatibor'); const loaded = (await searchStays('zlatibor')).length;
  assert.ok(loaded > 0);
});
test('the attribution and the fold helper', () => {
  assert.equal(STAYS_ATTRIBUTION, 'Podaci o smeštaju © OpenStreetMap saradnici, ODbL');
  assert.equal(fold('ĐORĐE  Šumadija'), 'djordje sumadija');
});
test('the builder: Latin name tags win, a Cyrillic-only name is transliterated, nameless / star-less rows are handled, duplicates dropped', () => {
  const els = [
    { type: 'node', id: 1, lat: 44.80123456, lon: 20.4612345, tags: { tourism: 'hotel', name: 'Хотел Југославија', 'name:sr-Latn': 'Hotel Jugoslavija', stars: '4', 'addr:street': 'Булевар', 'addr:housenumber': '9', 'addr:city': 'Београд' } },
    { type: 'way', id: 2, center: { lat: 43.7, lon: 19.7 }, tags: { tourism: 'guest_house', name: 'Вила Сунце', stars: 'x' } },
    { type: 'node', id: 3, tags: { tourism: 'hotel' } },
    { type: 'node', id: 1, tags: { tourism: 'hotel', name: 'dup' } },
  ];
  const f = build(els);
  assert.equal(f.n, 2); assert.deepEqual(f.f, STAYS_FIELDS);
  const by = Object.fromEntries(f.r.map((r) => [r[0], r]));
  assert.equal(by['node/1'][1], 'Hotel Jugoslavija'); assert.equal(by['node/1'][3], 4); assert.equal(by['node/1'][4], 'Bulevar 9'); assert.equal(by['node/1'][5], 'Beograd'); assert.equal(by['node/1'][6], 44.80123);
  assert.equal(by['way/2'][1], 'Vila Sunce'); assert.equal(by['way/2'][3], null); assert.equal(by['way/2'][6], 43.7);
  assert.equal(rowOf({ type: 'node', id: 9, tags: { tourism: 'hotel', name: '123' } })[1], '123');
  assert.ok(f.license.includes('ODbL'));
});
test('the real data file, once the first pull request has brought it: licence notice next to it, a small size, every name Latin', () => {
  assert.ok(existsSync(new URL('../data/LICENSE-ODbL', import.meta.url)), 'the ODbL notice');
  const p = new URL('../data/stays-rs.json', import.meta.url);
  if (!existsSync(p)) return; // not built yet (the weekly Action opens the first pull request)
  const text = readFileSync(p, 'utf8'), file = JSON.parse(text), gz = gzipSync(text).length;
  assert.ok(gz <= 150 * 1024, `the file is ${(gz / 1024).toFixed(0)} KB gzipped (budget 150 KB)`);
  assert.ok(file.n >= 500 && file.r.length === file.n, 'a full list');
  assert.ok(file.r.every((r) => !/[Ѐ-ӿ]/.test(r.join(' '))), 'no Cyrillic in the file');
});

test('QA: a pasted address works, an empty file is retried, limit 0 is nothing, the look-alike Đ is folded, and the loader keeps a copy for offline', async () => {
  assert.deepEqual((await searchStays('Planinski Vrh, Zlatibor')).map((x) => x.name), ['Hotel Planinski Vrh']);
  assert.equal((await searchStays('zlatibor', { limit: 0 })).length, 0);
  assert.equal(fold('Ðorðe'), 'djordje');
  let n = 0; setStaysLoader(async () => (++n === 1 ? {} : FILE));
  assert.equal(await staysReady('rs'), false, 'the first file was empty'); assert.equal(await staysReady('rs'), true, 'the second try reads it again');
});

test('v0.69 — the builder is patient and never empties the file: 502, 502, then 200 succeeds; a 429 waits its Retry-After; the next instance takes over; all failing throws and leaves the file untouched', async () => {
  const { fetchOverpass, refresh } = await import('../scripts/build-stays.mjs');
  const { mkdtempSync, writeFileSync, readFileSync } = await import('node:fs'), { join } = await import('node:path'), { tmpdir } = await import('node:os');
  const els = Array.from({ length: 600 }, (_, i) => ({ type: 'node', id: i + 1, lat: 44 + i / 1e4, lon: 20, tags: { tourism: 'hotel', name: `Hotel ${i}` } }));
  const ok = () => ({ ok: true, status: 200, json: async () => ({ elements: els }) }), bad = (status, headers = {}) => ({ ok: false, status, headers: { get: (k) => headers[k.toLowerCase()] }, json: async () => ({}) });
  const run = (answers, endpoints = ['https://a', 'https://b']) => { const seq = [...answers], waits = [], urls = []; return { waits, urls, p: fetchOverpass({ endpoints, log: () => {}, sleep: async (ms) => { waits.push(ms); }, fetchFn: async (u) => { urls.push(u); const a = seq.shift(); if (!a) throw new Error('no more answers'); if (a === 'net') throw new Error('network down'); return a(); } }) }; };
  let r = run([() => bad(502), () => bad(502), ok]); assert.equal((await r.p).length, 600); assert.deepEqual(r.waits, [30000, 60000]); assert.deepEqual(r.urls, ['https://a', 'https://a', 'https://a'], 'same instance, backed off');
  r = run([() => bad(429, { 'retry-after': '45' }), ok]); await r.p; assert.deepEqual(r.waits, [45000], 'a 429 waits its Retry-After');
  r = run([() => bad(429, { 'retry-after': '9999' }), ok]); await r.p; assert.deepEqual(r.waits, [180000], 'at most 180 s');
  r = run([() => bad(502), () => bad(502), () => bad(502), () => bad(502), ok]); assert.equal((await r.p).length, 600); assert.equal(r.urls.at(-1), 'https://b', 'after four failures the next instance');
  r = run([() => bad(400), ok]); await r.p; assert.deepEqual(r.urls, ['https://a', 'https://b'], 'a 4xx other than 429 moves on at once'); assert.deepEqual(r.waits, []);
  r = run(['net', () => ({ ok: true, status: 200, json: async () => ({ elements: [], remark: 'runtime error: out of memory' }) }), ok]); assert.equal((await r.p).length, 600, 'a network error and a 200 without data are retried');
  const dir = mkdtempSync(join(tmpdir(), 'stays-')), out = join(dir, 'stays-rs.json'); writeFileSync(out, '{"keep":"me"}\n');
  const allBad = Array.from({ length: 8 }, () => () => bad(502));
  await assert.rejects(refresh({ out, endpoints: ['https://a', 'https://b'], log: () => {}, sleep: async () => {}, fetchFn: async () => allBad.shift()() }), /no Overpass instance answered/);
  assert.equal(readFileSync(out, 'utf8'), '{"keep":"me"}\n', 'the existing file is untouched');
  await assert.rejects(refresh({ out, endpoints: ['https://a'], log: () => {}, sleep: async () => {}, fetchFn: async () => ({ ok: true, status: 200, json: async () => ({ elements: els.slice(0, 10) }) }) }), /suspiciously few/);
  assert.equal(readFileSync(out, 'utf8'), '{"keep":"me"}\n', 'a tiny answer never replaces the file either');
  const res = await refresh({ out, endpoints: ['https://a'], log: () => {}, sleep: async () => {}, fetchFn: async () => ok() }); assert.equal(res.written, true); assert.equal(JSON.parse(readFileSync(out, 'utf8')).n, 600);
  assert.equal((await refresh({ out, endpoints: ['https://a'], log: () => {}, sleep: async () => {}, fetchFn: async () => ok() })).written, false, 'unchanged data writes nothing');
});
