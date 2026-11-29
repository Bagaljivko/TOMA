// Guide share (plan 3c): the guide's list is a whitelisted package, encrypted before it leaves the device; the key lives
// only in the link. Reading checks everything (a link or a file can be forged).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sealPkg, openPkg, newKey, guideHash, parseGuideHash, cleanPkg } from '../src/share.js';
import { buildCopy } from '../src/plancopy.js';

const pkg = { v: 1, k: 'gd', id: 'g1.p1', at: 5, exp: '2099-01-01', trip: 'Zlatibor', date: '2098-12-29', rd: '2098-12-31', ag: 'Agencija', ap: '+381 11 1', grp: 'VIII razred', gn: 'Marko Ilić', gk: 'school', rt: '21:00', rp: 'ispred škole',
  s: [['p', 'Škola', 'Novi Sad', 'Bulevar 1', 45.25, 19.84, 330, ['Ana Anić', 'Lazar Popović'], 0, 'V1'], ['d', 'Hotel', '', '', 43.7, 19.7, 600, [], 2, 'V1']],
  h: ['Hotel Borova Kosa', 'Kraljeve vode 12', 'Zlatibor', 43.7, 19.7, '13:00', '+381 31 5'],
  p: [['Ana Anić', 14, '204', 'Škola', '', 'Mira Anić', '+381 64 1', ''], ['Lazar Popović', 14, '301', 'Škola', 'alergija na orašaste plodove', 'Jelena Popović', '+381 64 2', 'a']],
  d: [['Dragan Milić', '+381 63 3', 'V1']] };

test('sealed with a key, opened only with the same key; the file never shows a name in the clear', async () => {
  const key = newKey(), other = newKey();
  assert.match(key, /^[\w-]{43}$/); assert.notEqual(key, other);
  const bytes = await sealPkg(pkg, key);
  const text = Buffer.from(bytes).toString('latin1');
  assert.ok(!text.includes('Popovi') && !text.includes('Zlatibor') && !text.includes('alergij'), 'nothing readable in the file');
  assert.deepEqual(await openPkg(bytes, key), pkg, 'round trip');
  await assert.rejects(openPkg(bytes, other), (e) => e.code === 'bad', 'another key opens nothing');
  const cut = bytes.slice(); cut[cut.length - 3] ^= 1;
  await assert.rejects(openPkg(cut, key), (e) => e.code === 'bad', 'a changed file is refused');
  const two = await sealPkg(pkg, key);
  assert.notDeepEqual([...two], [...bytes], 'every save is encrypted afresh');
});

test('the link holds the file and the key after #; anything malformed is refused', () => {
  const key = newKey(), h = guideHash('1AbC_d-9', key);
  assert.equal(h, `#g=1.1AbC_d-9.${key}`);
  assert.deepEqual(parseGuideHash(h), { v: 1, id: '1AbC_d-9', key });
  assert.equal(parseGuideHash('#g=1.abc'), null); assert.equal(parseGuideHash('#d=1.abc'), null); assert.equal(parseGuideHash('#g=1.a b.c'), null);
});

test('a forged guide package is coerced field by field: wrong types become empty, lists are capped, unknown kinds are refused', () => {
  const forged = cleanPkg({ v: 1, k: 'gd', id: {}, exp: 'never', trip: 7, s: [['x', {}, [], null, '45', 'abc', '330', 'not-a-list', -4, {}], 'junk'], h: 'nope', p: [[{}, 'old', [], 5, null, 0, {}, 'zzz'], 9], d: 'x', extra: 'ignored' });
  assert.equal(forged.id, ''); assert.equal(forged.exp, ''); assert.equal(forged.trip, '7');
  assert.deepEqual(forged.s[0], ['p', '', '', '', 45, NaN, 330, [], 0, '']); assert.equal(forged.s.length, 2);
  assert.equal(forged.h, null); assert.deepEqual(forged.p[0], ['', 0, '', '5', '', '0', '', '']); assert.deepEqual(forged.d, []);
  assert.ok(!('extra' in forged));
  assert.throws(() => cleanPkg({ k: 'zz', s: [] }), (e) => e.code === 'newer');
});

test('a planner copy never carries the guide link (file id + key stay with the planner who made it)', () => {
  const recs = { plan: [{ id: 'p1', type: 'plan', name: 'T' }], group: [{ id: 'g1', type: 'group', name: 'G', guideLink: { id: 'file', k: 'secret-key', at: 1 } }] };
  const copy = buildCopy({ db: { all: (ty) => recs[ty] || [] } });
  assert.ok(!JSON.stringify(copy).includes('secret-key') && !('guideLink' in copy.records.find((r) => r.type === 'group')));
});

test('checklists (FA.3): the guide package carries the group kind and the return time + place, checked like every other field', () => {
  const ok = cleanPkg({ ...pkg, gk: 'school', rt: '21:00', rp: 'ispred škole' });
  assert.equal(ok.gk, 'school'); assert.equal(ok.rt, '21:00'); assert.equal(ok.rp, 'ispred škole');
  const forged = cleanPkg({ ...pkg, gk: { x: 1 }, rt: '25:99', rp: ['a'] });
  assert.equal(forged.gk, ''); assert.equal(forged.rt, ''); assert.equal(forged.rp, '');
});
