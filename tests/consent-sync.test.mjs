// The Gemini consent travels with the key (same switch "key on all my devices"): given → the other device takes it, withdrawn → withdrawn everywhere,
// a raised consent-text version is never taken over silently (asked once on that device, then it syncs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consentOut, consentIn, GEMINI_CONSENT_V as V } from '../src/consent.js';

const mine = { v: V, at: 111 };
test('out: giving the consent here writes { v, at } into the record; a record that already says so is left alone', () => {
  assert.deepEqual(consentOut(undefined, mine, 'give'), { v: V, at: 111 });
  assert.deepEqual(consentOut(null, mine, 'give'), { v: V, at: 111 }); // given again after a withdrawal
  assert.equal(consentOut({ v: V, at: 5 }, mine, 'give'), undefined);
});
test('out: withdrawing here writes null (withdrawn everywhere); nothing to write when the record carries no consent', () => {
  assert.equal(consentOut({ v: V, at: 5 }, null, 'withdraw'), null);
  assert.equal(consentOut(undefined, null, 'withdraw'), undefined);
  assert.equal(consentOut(null, null, 'withdraw'), undefined);
});
test('out: at start-up a device without consent never withdraws the others; a raised text version answered here replaces the old one', () => {
  assert.equal(consentOut({ v: V, at: 5 }, null, ''), undefined);
  assert.deepEqual(consentOut({ v: V - 1, at: 5 }, mine, ''), { v: V, at: 111 });
});
test('in: the same version given elsewhere is taken; withdrawn elsewhere is withdrawn here; an older or newer text version is never taken over; no field = old record, nothing', () => {
  assert.equal(consentIn({ v: V, at: 5 }, null), 'give');
  assert.equal(consentIn({ v: V, at: 5 }, mine), '');
  assert.equal(consentIn(null, mine), 'withdraw');
  assert.equal(consentIn(null, null), '');
  assert.equal(consentIn({ v: V - 1, at: 5 }, null), '');
  assert.equal(consentIn({ v: V + 1, at: 5 }, null), '');
  assert.equal(consentIn(undefined, mine), '');
});
