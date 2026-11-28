// Locked parts (approved by the user): any change fails here until the user OKs it and the fingerprint is re-approved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GUARDS, fingerprint } from '../scripts/guards.mjs';
import { DICTS } from '../src/i18n.js';

const saved = JSON.parse(readFileSync(new URL('./guards.json', import.meta.url), 'utf8'));
for (const name of Object.keys(GUARDS)) {
  test(`guard "${name}" unchanged — ${GUARDS[name].what}`, () => {
    assert.ok(saved[name], `${name} has an approved fingerprint`);
    assert.equal(fingerprint(name), saved[name].hash, `${name} changed without approval — ask the user, then: node scripts/approve-guard.mjs ${name} --user-approved`);
  });
}
test('guard: translations stay complete (same keys in Serbian and English, nothing empty)', () => {
  const sr = Object.keys(DICTS.sr).sort(), en = Object.keys(DICTS.en).sort();
  assert.deepEqual(sr, en);
  for (const [k, v] of Object.entries(DICTS.sr)) assert.ok(String(v).trim(), 'empty sr ' + k);
  for (const [k, v] of Object.entries(DICTS.en)) assert.ok(String(v).trim(), 'empty en ' + k);
});
