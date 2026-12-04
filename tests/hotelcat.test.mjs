import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fold, key, resolve, live, sameStay, usage, score, sections, duplicates, mergePlan, tripHotelFields, entryFromStay, townOf } from '../src/hotelcat.js';
const C = (id, name, o = {}) => ({ id, type: 'hotelcat', name, ...o });
const cat = [C('a', 'Palisad', { city: 'Zlatibor', stars: 4, favorite: 1 }), C('b', 'Palisad Zlatibor', { city: 'Zlatibor' }), C('c', 'Hotel Grand Kopaonik', { city: 'Kopaonik', stars: 4 }), C('d', 'Moravica', { city: 'Sokobanja', favorite: 1 }), C('e', 'Hotel Omorika Tara', { city: 'Tara' })];

test('matching ignores diacritics, "Hotel" and case', () => {
  assert.equal(fold('Vrnjačka Banja Đurđevdan'), 'vrnjacka banja djurdjevdan'); assert.equal(key('Hotel Grand Kopaonik'), 'grand kopaonik');
  assert.ok(sameStay({ name: 'Hotel Palisad' }, cat[0])); assert.ok(!sameStay({ name: 'Hotel Palisad', city: 'Tara' }, cat[0])); assert.ok(sameStay({ name: 'x', catalogId: 'a' }, cat[0]));
});
test('usage is derived: distinct trips, newest date; merged entries count for the keeper', () => {
  const merged = [...cat.slice(0, 1), { ...cat[1], mergedInto: 'a' }, ...cat.slice(2)];
  const hotels = [{ id: 'h1', planId: 'p1', name: 'Hotel Palisad' }, { id: 'h2', planId: 'p2', name: 'x', catalogId: 'b' }, { id: 'h3', planId: 'p2', name: 'Hotel Palisad' }, { id: 'h4', planId: 'p3', name: 'Moravica' }];
  const u = usage(merged, hotels, (p) => ({ p1: '2026-05-01', p2: '2026-11-02', p3: '2025-10-10' })[p]);
  assert.deepEqual(u.get('a'), { n: 2, last: '2026-11-02' }); assert.deepEqual(u.get('d'), { n: 1, last: '2025-10-10' }); assert.deepEqual(u.get('c'), { n: 0, last: '' }); assert.ok(!u.has('b'));
});
test('search ranks prefix, word, substring, place; sections without a query: recent then favorites, in-trip separate', () => {
  assert.ok(score('pal', 'Hotel Palisad') === 4 && score('kopa', 'Hotel Grand Kopaonik', 'Kopaonik') >= 3 && score('tara', 'Omorika', 'Tara') === 1.5 && score('xyz', 'Palisad') === 0);
  const use = new Map([['a', { n: 3, last: '2026-05-01' }], ['d', { n: 1, last: '2025-10-10' }], ['b', { n: 1, last: '2024-01-01' }], ['c', { n: 0, last: '' }], ['e', { n: 0, last: '' }]]);
  const s = sections(cat, use, [{ name: 'Hotel Palisad' }]);
  assert.deepEqual(s.inTrip.map((c) => c.id), ['a']); assert.deepEqual(s.recent.map((c) => c.id), ['a', 'd', 'b']); assert.deepEqual(s.favorites.map((c) => c.id), []); assert.ok(s.places.some((p) => p.place === 'Zlatibor' && p.n === 2));
  const q = sections(cat, use, [], { q: 'pali' }); assert.deepEqual(q.results.map((c) => c.id), ['a', 'b']); assert.equal(q.recent.length, 0);
  assert.deepEqual(sections(cat, use, [], { place: 'Tara' }).recent.map((c) => c.id), []);
});
test('duplicates: same place, one name inside the other; different towns are not', () => {
  assert.deepEqual(duplicates(cat).map(([a, b]) => [a.id, b.id]), [['a', 'b']]);
  assert.equal(duplicates([C('x', 'Palisad', { city: 'Zlatibor' }), C('y', 'Palisad', { city: 'Tara' })]).length, 0);
});
test('merge: blanks filled, favorite kept, losers point at the keeper (no tombstone), trip hotels repointed', () => {
  const p = mergePlan(cat[1], [cat[0]], [{ id: 'h1', catalogId: 'a' }, { id: 'h2', catalogId: 'zzz' }]);
  assert.deepEqual(p.keeperPatch, { stars: 4, favorite: 1 }); assert.deepEqual(p.loserPatches, [['a', { mergedInto: 'b' }]]); assert.deepEqual(p.repoint, [['h1', { catalogId: 'b' }]]);
  const byId = new Map([['a', { id: 'a', mergedInto: 'b' }], ['b', { id: 'b', mergedInto: 'c' }], ['c', { id: 'c' }]]); assert.equal(resolve('a', byId).id, 'c');
  assert.deepEqual(live([{ id: 1 }, { id: 2, mergedInto: 1 }, { id: 3, deleted: true }]).map((x) => x.id), [1]);
});
test('a trip hotel takes place data only — never notes, contact person or favorite; entries come from list rows', () => {
  const f = tripHotelFields({ id: 'a', name: 'Palisad', city: 'Zlatibor', stars: 4, notes: 'secret', contact: 'Nenad', favorite: 1, phone: '+381 31 1', lat: 43.7, lng: 19.7 });
  assert.deepEqual(Object.keys(f).sort(), ['address', 'catalogId', 'lat', 'lng', 'name', 'phone', 'stars']); assert.equal(f.address, 'Zlatibor');
  assert.deepEqual(entryFromStay({ id: 'osm:node/1', name: 'Hotel X', town: 'Tara', stars: 3, street: 'Ulica 1', lat: 1, lng: 2, phone: '+381 1' }), { name: 'Hotel X', source: 'osm', city: 'Tara', stars: 3, address: 'Ulica 1', lat: 1, lng: 2, phone: '+381 1', osmId: 'osm:node/1' });
});

test('QA: a trip hotel is another place when its address names a different known town; the town of an address; usage uses the owning trip', () => {
  const a = C('o1', 'Hotel Olimp', { city: 'Zlatibor' }), b = C('o2', 'Hotel Olimp', { city: 'Vrnjačka Banja' }), cities = ['Zlatibor', 'Vrnjačka Banja'];
  const h = { id: 'h', name: 'Hotel Olimp', address: 'Vrnjačka Banja' };
  assert.ok(!sameStay(h, a, cities) && sameStay(h, b, cities)); assert.ok(sameStay({ name: 'Hotel Olimp', address: 'Kneza Miloša 1' }, a, cities), 'a street only is not another town');
  assert.equal(townOf('Kneza Miloša 1, Zlatibor'), 'Zlatibor'); assert.equal(townOf('Zlatibor'), 'Zlatibor'); assert.equal(townOf('Kneza Miloša 12'), ''); assert.equal(townOf(''), '');
  const u = usage([a, b], [h], (p) => ({ T1: '2026-12-11' })[p], () => 'T1'); assert.deepEqual(u.get('o2'), { n: 1, last: '2026-12-11' }); assert.deepEqual(u.get('o1'), { n: 0, last: '' });
});

test('SPEED: duplicate detection is linear-ish — 1500 entries in well under 150 ms (it was 130 ms on a phone for 212), and still finds the pair', () => {
  const big = []; for (let i = 0; i < 1500; i++) big.push(C('x' + i, `Hotel ${['Alfa', 'Beta', 'Gama', 'Delta', 'Sunce', 'Mesec', 'Reka', 'Planina'][i % 8]} ${i}`, { city: ['Zlatibor', 'Tara', 'Niš'][i % 3] }));
  big.push(C('p1', 'Palisad', { city: 'Zlatibor' }), C('p2', 'Hotel Palisad Zlatibor', { city: 'Zlatibor' }));
  const t0 = performance.now(), d = duplicates(big), ms = performance.now() - t0;
  assert.ok(d.some(([a, b]) => a.id === 'p1' && b.id === 'p2'), 'the Palisad pair is found'); assert.ok(ms < 150, `took ${Math.round(ms)} ms`);
});
