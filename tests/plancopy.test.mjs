// Planner copy groundwork (plan 3d): a .toma file carries the whole trip, never the Gemini key; reading checks it;
// new ids keep every reference intact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedData } from '../src/demo.js';
import { buildCopy, packCopy, readCopy, remapIds, COPY_TYPES } from '../src/plancopy.js';

const recs = [...seedData(new Date(2026, 11, 1)), { id: 'cfg_gemini', type: 'config', key: 'AIza-secret', rev: 'x' }];
const db = { all: (type) => recs.filter((r) => r.type === type && !r.deleted) };

test('a copy carries the whole trip and survives the file unchanged; never the Gemini key or store metadata', async () => {
  const c = buildCopy({ from: 'Ana Jovanović', db, now: 1764000000000 });
  const back = await readCopy(await packCopy(c));
  assert.equal(back.trip, 'Zlatibor — zimski vikend'); assert.equal(back.from, 'Ana Jovanović');
  assert.equal(back.counts.passenger, 120); assert.equal(back.counts.plan, 1); assert.equal(back.counts.route, 5);
  const json = JSON.stringify(back.records);
  assert.ok(!json.includes('AIza-secret') && !json.includes('cfg_gemini'), 'no Gemini key');
  assert.ok(!back.records.some((r) => 'rev' in r || 'createdBy' in r), 'receiving device stamps its own metadata');
  assert.deepEqual([...new Set(back.records.map((r) => r.type))].sort(), [...COPY_TYPES].filter((t) => back.counts[t]).sort());
});

test('reading refuses anything that is not a TOMA copy, and says when a newer app made it', async () => {
  const gz = async (o) => new Uint8Array(await new Response(new Blob([JSON.stringify(o)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  await assert.rejects(readCopy(new Uint8Array([1, 2, 3])), { code: 'bad' });
  await assert.rejects(readCopy(await gz({ app: 'other', k: 'copy', v: 1, records: [] })), { code: 'bad' });
  await assert.rejects(readCopy(await gz({ app: 'toma', k: 'copy', v: 1, records: [] })), { code: 'bad' }, 'no plan');
  await assert.rejects(readCopy(await gz({ app: 'toma', k: 'copy', v: 9, records: [{ id: 'p', type: 'plan' }] })), { code: 'newer' });
  const odd = await readCopy(await gz({ app: 'toma', k: 'copy', v: 1, records: [{ id: 'p', type: 'plan' }, { id: 'x', type: 'config', key: 'k' }, null, 5] }));
  assert.equal(odd.records.length, 1, 'unknown types dropped');
});

test('new ids for everything, every reference still points to the right record, nothing collides with the original', () => {
  const copy = buildCopy({ db }).records, out = remapIds(copy);
  const ids = new Set(out.map((r) => r.id)), old = new Set(copy.map((r) => r.id));
  assert.equal(ids.size, copy.length); assert.ok(![...ids].some((i) => old.has(i)), 'no collisions');
  const byId = new Map(out.map((r) => [r.id, r]));
  for (const p of out.filter((r) => r.type === 'passenger')) {
    assert.ok(byId.get(p.groupId)?.type === 'group', 'groupId resolves');
    if (p.pickupId) assert.ok(byId.get(p.pickupId)?.type === 'place', 'pickupId resolves');
    if (p.roomId) assert.ok(byId.get(p.roomId)?.type === 'room', 'roomId resolves');
    for (const w of p.wantsWith || []) assert.ok(byId.get(w)?.type === 'passenger', 'wantsWith resolves');
  }
  for (const r of out.filter((x) => x.type === 'route')) for (const s of r.stops) assert.ok(byId.has(s.ref), 'route stop resolves');
});

test('FIX (v0.21.1): a copy without payments carries no payment record, price, installments, cancellation or currency', () => {
  const recs = [{ id: 'pl', type: 'plan', name: 'x', currency: 'EUR' }, { id: 'g', type: 'group', name: 'g', price: 100, rates: [{ date: '2026-01-01', amount: 0 }] }, { id: 'p', type: 'passenger', firstName: 'A', lastName: 'B', groupId: 'g', price: 0, cancelled: '2026-01-02', kept: 5, health: 'x' }, { id: 'y', type: 'payment', paxId: 'p', groupId: 'g', kind: 'in', amount: 5 }];
  const db = { all: (t) => recs.filter((r) => r.type === t) };
  const full = buildCopy({ db }), lean = buildCopy({ db, noPay: true });
  assert.ok(full.records.some((r) => r.type === 'payment'));
  assert.ok(!lean.records.some((r) => r.type === 'payment'));
  assert.ok(!JSON.stringify(lean.records).match(/"(price|rates|kept|currency)"/), 'no money fields (the cancellation status stays)');
  assert.ok(lean.records.some((r) => r.health === 'x'), 'the rest stays');
});

test('FIX (QA): a copy without payments keeps who cancelled (a status), drops what was kept (money), and says it has no payments', async () => {
  const recs = [{ id: 'pl', type: 'plan', name: 'x' }, { id: 'g', type: 'group', name: 'g' }, { id: 'p', type: 'passenger', firstName: 'A', lastName: 'B', groupId: 'g', cancelled: '2026-11-01', kept: 500 }];
  const db = { all: (t) => recs.filter((r) => r.type === t) };
  const lean = buildCopy({ db, noPay: true });
  const p = lean.records.find((r) => r.type === 'passenger');
  assert.equal(p.cancelled, '2026-11-01'); assert.ok(!('kept' in p));
  assert.equal(lean.noPay, true); assert.equal(buildCopy({ db }).noPay, undefined);
  const back = await readCopy(await packCopy(lean));
  assert.equal(back.noPay, true);
});

test('v0.62: neither a trip copy nor a template carries the Drive file of the parents\' page (its key would let the next trip overwrite last year\'s)', async () => {
  const withFile = recs.map((r) => (r.id === 'grp_skola' ? { ...r, parentsFile: { id: 'drive-file', k: 'key', sig: 'x' } } : r));
  const database = { all: (type) => withFile.filter((r) => r.type === type && !r.deleted) };
  const copy = buildCopy({ db: database });
  assert.ok(!JSON.stringify(copy.records).includes('drive-file'), 'a copy');
  const { buildTemplate } = await import('../src/plancopy.js');
  const tpl = buildTemplate({ db: database });
  assert.ok(!JSON.stringify(tpl.records).includes('drive-file'), 'a template');
});

test('the synced Gemini key record (type config, id cfg_gemini) is in no planner copy or template: COPY_TYPES has no config and nothing builds from it', async () => {
  const { COPY_TYPES, buildCopy, buildTemplate } = await import('../src/plancopy.js');
  assert.ok(!COPY_TYPES.includes('config') && !COPY_TYPES.includes('device'), 'config is not a copied type');
  const rec = [{ id: 'cfg_gemini', type: 'config', key: 'AIza-secret-key-xyz' }, { id: 'pln_1', type: 'plan', name: 'Maj', rev: 'a' }];
  const db = { all: (type) => rec.filter((r) => r.type === type) };
  for (const c of [buildCopy({ db }), buildTemplate({ db })]) assert.ok(!JSON.stringify(c).includes('AIza-secret') && !JSON.stringify(c).includes('cfg_gemini'), 'no key in the copy / template');
});
