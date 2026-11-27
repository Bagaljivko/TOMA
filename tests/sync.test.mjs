import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeRecords } from '../src/sync.js';

test('newest rev wins per record, tombstones included', () => {
  const a = [{ id: 'x', rev: '0000001000000000:0000:aa', v: 1 }, { id: 'y', rev: '0000001000000000:0000:aa', v: 1 }];
  const b = [{ id: 'x', rev: '0000001000000000:0001:bb', v: 2 }, { id: 'y', rev: '0000000999999999:0009:bb', deleted: true }];
  const out = Object.fromEntries(mergeRecords(a, b).map((r) => [r.id, r]));
  assert.equal(out.x.v, 2);
  assert.equal(out.y.v, 1);
  const del = mergeRecords(a, [{ id: 'y', rev: '0000002000000000:0000:bb', deleted: true }]).find((r) => r.id === 'y');
  assert.equal(del.deleted, true);
});
test('order of inputs does not matter', () => {
  const a = [{ id: 'x', rev: '0000001000000000:0000:aa' }], b = [{ id: 'x', rev: '0000001000000000:0000:bb' }];
  assert.deepEqual(mergeRecords(a, b), mergeRecords(b, a));
});
