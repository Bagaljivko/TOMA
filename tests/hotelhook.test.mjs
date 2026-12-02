// "Dodaj hotel": the default goes to the hotels list; the catalogue sheet registers itself with setAddHotel() and is called instead.
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.location = { hash: '' };
const { setAddHotel, addHotelHook } = await import('../src/hotelhook.js');
test('default: the hotels list in Podaci; a registered handler replaces it; a non-function is ignored', () => {
  addHotelHook(); assert.equal(location.hash, '#/podaci/profili/hoteli');
  let n = 0; setAddHotel(() => { n++; }); setAddHotel('nope'); location.hash = '';
  addHotelHook(); assert.equal(n, 1); assert.equal(location.hash, '');
});
