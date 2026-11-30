// The packing list says nothing about medicines (user, 2026-11-30), and a default is never saved on the planner's behalf.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPacking, migratePacking, packingToSave } from '../src/packing.js';
import { DICTS } from '../src/i18n.js';

test('the default lists carry no medicine line, in Serbian and English; the page says where to tell the agency instead', () => {
  for (const l of ['sr', 'en']) for (const k of ['trv.pk.school', 'trv.pk.default']) assert.ok(!/lek|medic|pill/i.test(DICTS[l][k]), l + ' ' + k + ': ' + DICTS[l][k]);
  assert.ok(/Lekove, alergije i posebnu ishranu javite agenciji pre puta, ne u Viber grupu\./.test(DICTS.sr['trv.medNote']));
  assert.ok(/medicines, allergies and special diets/.test(DICTS.en['trv.medNote']));
});
test('a saved list loses exactly the old default medicine line; the agency\'s own lines (even about medicine) stay; an untouched old default is dropped', () => {
  assert.equal(cleanPacking('lična karta\nlekovi koje redovno pijete\nkišobran'), 'lična karta\nkišobran');
  assert.equal(cleanPacking('• regular medicines (tell the guide)\n• umbrella'), '• umbrella');
  assert.equal(cleanPacking('lična karta\nponeti lekove protiv mučnine\nkišobran'), null, 'the agency\'s own wording is not touched');
  assert.equal(cleanPacking('lična karta\nudobna obuća'), null);
  assert.equal(cleanPacking(''), null); assert.equal(cleanPacking(undefined), null);
  assert.equal(cleanPacking('lična karta\nzdravstvena knjižica\nudobna obuća\npunjač za telefon\nlekovi koje redovno pijete'), undefined, 'the untouched old default → no own list');
  assert.equal(cleanPacking('đačka knjižica ili lična karta\nzdravstvena knjižica\nužina i voda za put\ntopla jakna, kapa i rukavice\npunjač za telefon\nlekovi koje dete redovno pije (uz napomenu vodiču)'), undefined);
});
test('migration: only changed, non-archived plans are written, once', () => {
  const calls = []; const plans = [{ id: 'a', packing: 'x\nlekovi koje redovno pijete' }, { id: 'b', packing: 'moja lista' }, { id: 'c', packing: 'y\nlekovi koje redovno pijete', archived: true }, { id: 'd' }];
  assert.equal(migratePacking(plans, (f) => calls.push(f)), 1); assert.deepEqual(calls[0], [{ id: 'a', packing: 'x' }]);
  plans[0].packing = 'x'; assert.equal(migratePacking(plans, () => assert.fail('nothing left to do')), 0, 'idempotent');
});
test('the form never saves the shown default (a school default must not end up on a pensioners\' page)', () => {
  assert.equal(packingToSave('a\nb', undefined, 'a\nb'), undefined, 'untouched default, nothing saved before');
  assert.equal(packingToSave('a\nb\nc', undefined, 'a\nb'), 'a\nb\nc', 'edited → saved');
  assert.equal(packingToSave('a\nb', 'a\nb', 'a\nb'), 'a\nb', 'already an own list: kept as it is');
});
