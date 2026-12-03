// QA2 chaos pass helpers: the seed really replays, the screen list follows the router, the known-bug list is well formed and honest.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rng, seedOf, routes } from './e2e/chaos.mjs';
import { KNOWN, knownBug } from './e2e/known.mjs';

test('the same seed gives the same sequence (a printed seed replays the same run); different seeds differ', () => {
  const a = rng(295825203), b = rng(295825203), c = rng(1);
  const sa = Array.from({ length: 50 }, () => a.int(1000)), sb = Array.from({ length: 50 }, () => b.int(1000)), sc = Array.from({ length: 50 }, () => c.int(1000));
  assert.deepEqual(sa, sb); assert.notDeepEqual(sa, sc);
  assert.equal(seedOf('phone #/rute'), seedOf('phone #/rute')); assert.notEqual(seedOf('phone #/rute'), seedOf('tablet #/rute'));
});

test('the chaos screen list holds every route of the router (main.js NAV + ROUTES) and every Settings page', () => {
  const list = routes('.');
  const main = readFileSync('src/main.js', 'utf8');
  const ids = [...main.slice(main.indexOf('const NAV = ['), main.indexOf('const DEFAULT')).matchAll(/\['([a-z-]+)',/g)].map((m) => m[1]);
  for (const id of ids) assert.ok(list.includes(`#/${id}`), `missing #/${id}`);
  for (const s of ['o-aplikaciji', 'povezivanja', 'gemini']) assert.ok(list.includes(`#/podesavanja/${s}`), `missing Settings page ${s}`);
  assert.equal(new Set(list).size, list.length, 'no duplicates');
});

test('every known bug says what happens, how to repeat it and which test sees it', () => {
  for (const [id, b] of Object.entries(KNOWN)) {
    assert.match(id, /^QA2-B\d+$/);
    assert.ok(b.what?.length > 30 && b.repro?.length > 20 && b.tests?.length, `${id} incomplete`);
  }
});

test('knownBug: a listed bug that shows passes with a note; one that no longer shows fails ("fixed — remove it"); a different failure still fails', async () => {
  const id = Object.keys(KNOWN)[0];
  await knownBug(id, () => { throw new Error('the leak'); }, { match: /leak/ });
  await assert.rejects(knownBug(id, () => {}), /no longer shows/);
  await assert.rejects(knownBug(id, () => { throw new Error('something else'); }, { match: /leak/ }), /something else/);
  await assert.rejects(knownBug('QA2-B999', () => {}), /not listed/);
});
