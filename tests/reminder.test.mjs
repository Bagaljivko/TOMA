// Poruka-podsetnik (plan 5.5): the text a planner sends a group, written from the plan — every fact in it, nothing invented.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReminder, shareLinks } from '../src/reminder.js';

const data = { trip: 'Tara — ekskurzija', date: '2027-01-10', returnDate: '2027-01-12', agency: 'Agencija Sunce', agencyPhone: '+381 11 123 4567', kind: 'school',
  stops: [{ place: 'Novi Sad, OŠ „Jovan Popović“', time: '05:30' }, { place: 'Novi Sad, Železnička stanica', time: '05:48' }],
  vehicles: ['V1 · Setra S 516 HD · NS 118-KL'], guide: { name: 'Marija Petrović', phone: '+381 64 123 4567' } };

test('day before: greeting for parents, date, every pickup with its time, vehicle, guide, return, what to bring, agency', () => {
  const m = buildReminder(data, 'dayBefore');
  assert.match(m, /^Poštovani roditelji,/);
  assert.match(m, /„Tara — ekskurzija“ je sutra — nedelja, 10\. januar/);
  assert.match(m, /• Novi Sad, OŠ „Jovan Popović“ — 05:30\n• Novi Sad, Železnička stanica — 05:48/);
  assert.match(m, /Vozilo: V1 · Setra S 516 HD · NS 118-KL/); assert.match(m, /Vodič: Marija Petrović, \+381 64 123 4567/);
  assert.match(m, /Povratak: utorak, 12\. januar/); assert.match(m, /đačku knjižicu/); assert.match(m, /Agencija: Agencija Sunce, \+381 11 123 4567/);
  assert.ok(!/undefined|null|NaN|\{/.test(m), 'no placeholders or empty values: ' + m);
});

test('time change: says so, lists the new times, no packing list; seniors get a plain greeting', () => {
  const m = buildReminder({ ...data, kind: 'seniors' }, 'change');
  assert.match(m, /^Poštovani,/); assert.match(m, /promenjena su vremena polaska/); assert.match(m, /05:48/);
  assert.ok(!/Ponesite/.test(m) && !/Povratak/.test(m));
});

test('missing facts are left out, not invented: no routes, no guide, no date, no agency', () => {
  const m = buildReminder({ trip: 'Moj plan', kind: 'company', stops: [], vehicles: [], guide: null }, 'dayBefore');
  assert.match(m, /Tačno vreme i mesto polaska javljamo uskoro/); assert.match(m, /datum uskoro/);
  assert.ok(!/Vodič|Vozilo|Agencija|Povratak/.test(m), m);
  assert.ok(!/undefined|null|NaN/.test(m));
});

test('share links open the planner\'s own Viber, WhatsApp or SMS with the text filled in', () => {
  const L = shareLinks('Polazak 05:30 — Slavija');
  assert.equal(L.viber, 'viber://forward?text=Polazak%2005%3A30%20%E2%80%94%20Slavija');
  assert.equal(L.whatsapp, 'https://wa.me/?text=Polazak%2005%3A30%20%E2%80%94%20Slavija');
  assert.equal(L.sms, 'sms:?&body=Polazak%2005%3A30%20%E2%80%94%20Slavija');
});
