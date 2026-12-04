// "Add to calendar" opens the calendar app and never leaks (user rule, 2026-11-30). A driver's link holds the boarding passengers' names in its #fragment.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { calLinks, driverEvent, travelerEvent, tzOffset } from '../src/calendar.js';
import { t, setLang } from '../src/i18n.js';

setLang('sr');
const NAMES = ['Petar Petrović', 'Jovana Jovanović'], GUIDE_PH = '+381 64 123 4567', AG_PH = '+381 21 555 1234';
const stops = [
  { min: 330, name: 'OŠ „Vuk Karadžić“', city: 'Novi Sad', address: 'Bulevar 102', kind: 'pickup', board: NAMES },
  { min: 347, name: 'Železnička stanica', city: 'Novi Sad', address: '', kind: 'pickup', board: ['Mika Mikić'] },
  { min: 560, name: 'Hotel Zlatibor', city: 'Zlatibor', address: '', kind: 'drop', board: [] },
];
const drv = { id: 'veh_1-2026-12-11', trip: 'Zlatibor', veh: ['V1'], date: '2026-12-11', g: [['Ana Anić', GUIDE_PH]], ap: AG_PH, ag: 'Agencija Primer' };
const everything = (L) => [L.google, decodeURIComponent(L.google), L.outlook, decodeURIComponent(L.outlook), L.ics].join('\n');

test('PRIVACY: the driver\'s calendar entry holds no boarding name, no #fragment, no link to the sheet; the Google / Outlook links also hold no phone number', () => {
  const L = calLinks(driverEvent(drv, stops, t));
  for (const n of [...NAMES, 'Mika Mikić']) assert.ok(!everything(L).includes(n), 'no passenger name: ' + n);
  assert.ok(!/#|v\.html|https?:\/\/[^\s]*TOMA/i.test(L.ics.replace(/^PRODID.*$/m, '')) && !/%23/.test(L.google + L.outlook), 'no fragment, no link to the sheet');
  assert.ok(!/381 64|381 21|381%2064/.test(L.google + L.outlook + decodeURIComponent(L.google)), 'no phone in the web links');
  assert.ok(L.ics.includes('(+2)') || decodeURIComponent(L.google).includes('(+2)'), 'only the number boarding');
  assert.ok(L.ics.replace(/\r\n /g, '').includes(GUIDE_PH), 'the .ics (kept on the person\'s own phone) may carry the guide\'s phone');
});
test('the parents\' entry: starts at the meeting time (departure minus the early minutes) at the traveler\'s own stop, no link, no fragment', () => {
  const pkg = { id: 'grp_1.pln_main', trip: 'Zlatibor', date: '2026-12-11', early: 15, rd: '2026-12-13', rt: '21:30', rp: 'OŠ „Vuk Karadžić“', s: [['OŠ „Vuk Karadžić“', 'Novi Sad', 'Bulevar 102', 0, 0, 330], ['Železnička stanica', 'Novi Sad', '', 0, 0, 347]] };
  const st = { name: 'Železnička stanica', city: 'Novi Sad', address: '', min: 347 };
  const ev = travelerEvent(pkg, st, t), L = calLinks(ev);
  assert.equal(ev.startMin, 347 - 15, 'meeting time, not departure');
  assert.match(L.google, /dates=20261211T053200\/20261211T061700&ctz=Europe%2FBelgrade/, 'local times with the zone, no Z');
  assert.ok(decodeURIComponent(L.google).includes('Železnička stanica'), 'the place is the traveler\'s own stop');
  assert.ok(!/#|v\.html/.test(everything(L)), 'no link at all');
  assert.match(L.ics, /DTSTART;TZID=Europe\/Belgrade:20261211T053200/); assert.match(L.ics, /BEGIN:VTIMEZONE[\s\S]*TZID:Europe\/Belgrade[\s\S]*END:VTIMEZONE/);
  assert.ok(/UID:grp_1\.pln_main@toma/.test(L.ics) && !/trv-trv|drv-drv/.test(L.ics), 'a stable UID, not "trv-trv-"');
  assert.deepEqual(L.ics.match(/TRIGGER:[^\r]+/g), ['TRIGGER:-PT1H', 'TRIGGER:-PT9H32M'], 'the two reminders stay in the .ics');
  assert.ok(!/vozač|List za vožnju/i.test(L.ics), 'no driver wording on the parents\' page');
  const back = travelerEvent(pkg, st, t, { part: 'return' }); assert.equal(back.date, '2026-12-13'); assert.equal(back.startMin, 21 * 60 + 30); assert.match(back.title, /Povratak/);
  assert.match(calLinks(back).outlook, /startdt=2026-12-13T21%3A30%3A00%2B01%3A00/);
});
test('Outlook link carries the zone offset of that date (summer +02:00, winter +01:00); after midnight lands on the next day', () => {
  assert.equal(tzOffset('2026-07-01'), '+02:00'); assert.equal(tzOffset('2026-12-11'), '+01:00');
  const L = calLinks({ uid: 'u', date: '2026-12-11', startMin: 1450, endMin: 1460, title: 'x', location: '', lines: [] });
  assert.match(L.google, /dates=20261212T001000\/20261212T004000/);
});
test('GUARD (user rule): no .ics is ever offered through a download attribute — it is opened by navigation (the calendar app takes it from there)', () => {
  const walk = (d) => readdirSync(d).flatMap((f) => (statSync(d + '/' + f).isDirectory() ? walk(d + '/' + f) : [d + '/' + f]));
  const bad = walk(new URL('../src', import.meta.url).pathname).filter((f) => f.endsWith('.js')).filter((f) => /download[^\n]*(\.ics|text\/calendar)|(\.ics|text\/calendar)[^\n]*download/.test(readFileSync(f, 'utf8').replace(/^\s*\/\/.*$/gm, '')));
  assert.deepEqual(bad, []);
  const cal = readFileSync(new URL('../src/calendar.js', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!/location\.(href|hash)/.test(cal), 'the calendar module never reads the page address');
});
