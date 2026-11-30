// Driver sheet (plan 3a): what goes into the link (whitelist), that it survives the trip through the link,
// the route link for Google Maps, and the calendar entry with one alarm 1 hour before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodePkg, decodePkg, routeLinks, driverIcs, SHARE_V } from '../src/share.js';

const pkg = { v: SHARE_V, k: 'drv', id: 'veh_1.pln_main', at: 1764500000000, exp: '2026-12-16', trip: 'Zlatibor — zimski vikend', date: '2026-12-11', ag: 'Agencija Sunce', ap: '+381 11 123 4567',
  veh: ['V1', 'Setra S 516 HD', 'BG 2147-PT'], drv: 'Dragan Milić', g: [['Marko Ilić', '+381 60 301 7920']],
  s: [['p', 'OŠ „Vuk Karadžić“', 'Novi Sad', 'Bulevar 1', 45.25, 19.83, 330, Array.from({ length: 40 }, (_, i) => `Putnik${i} Prezimenović${i}`), 0],
    ['p', 'Železnička stanica', 'Novi Sad', '', 45.265, 19.83, 347, ['Ana Ilić', 'Đorđe Šćekić'], 0], ['r', 'Odmorište Ljig', 'Ljig', '', 44.22, 20.24, 469, [], 0], ['d', 'Hotel Borova Kosa', 'Zlatibor', '', 43.72, 19.7, 580, [], 42]] };

test('the package survives the link unchanged (Serbian letters included), compact enough for Viber/SMS', async () => {
  const s = await encodePkg(pkg);
  assert.match(s, /^1\.[\w-]+$/, 'version + base64url only (safe in any message)');
  assert.deepEqual(await decodePkg(s), pkg);
  assert.ok(s.length < 2000, `42 full names fit in a short link: ${s.length} chars`);
});

test('a damaged or newer link is refused with a reason, never half-read', async () => {
  const s = await encodePkg(pkg);
  await assert.rejects(decodePkg(s.slice(0, 40)), { code: 'bad' });
  await assert.rejects(decodePkg('garbage'), { code: 'bad' });
  await assert.rejects(decodePkg('2.' + s.slice(2)), { code: 'newer' });
});

test('"Pokreni celu rutu": Google Maps through every stop in order; long routes split into parts that join up', () => {
  const pts = (n) => Array.from({ length: n }, (_, i) => ({ lat: 44 + i / 100, lng: 20 }));
  const [one] = routeLinks(pts(4));
  assert.equal(one, 'https://www.google.com/maps/dir/?api=1&destination=44.03,20&waypoints=44,20%7C44.01,20%7C44.02,20&travelmode=driving');
  const parts = routeLinks(pts(12));
  assert.equal(parts.length, 2);
  assert.match(parts[0], /destination=44\.08,20/); assert.ok(!/origin=/.test(parts[0]), 'part 1 starts where the driver is');
  assert.match(parts[1], /origin=44\.08,20&destination=44\.11,20/, 'part 2 starts where part 1 ended');
  assert.deepEqual(routeLinks([{ name: 'bez pina' }]), []);
});

test('calendar entry: starts at the first stop, one alarm 1 hour before, all stops in the text, valid lines', () => {
  const ics = driverIcs({ uid: 'drv-veh_1-2026-12-11', date: '2026-12-11', title: 'Polazak V1 — Zlatibor', location: 'OŠ „Vuk Karadžić“, Novi Sad', description: '05:30 OŠ „Vuk Karadžić“\n05:47 Železnička stanica; peron 1, ulaz B', startMin: 330, endMin: 580, alarmText: 'Polazak za 1 sat', url: 'https://bagaljivko.github.io/TOMA/v.html#d=1.abc', now: new Date('2026-12-01T10:00:00Z') });
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/); assert.match(ics, /END:VCALENDAR\r\n$/);
  assert.match(ics, /DTSTART;TZID=Europe\/Belgrade:20261211T053000\r\n/); assert.match(ics, /DTEND;TZID=Europe\/Belgrade:20261211T094000\r\n/);
  assert.equal((ics.match(/TRIGGER:/g) || []).length, 1, 'exactly one reminder'); assert.match(ics, /TRIGGER:-PT1H\r\n/);
  assert.match(ics.replace(/\r\n /g, ''), /DESCRIPTION:05:30 OŠ „Vuk Karadžić“\\n05:47 Železnička stanica\\; peron 1\\, ulaz B/);
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, 'folded line: ' + line);
});

test('F1: a forged link cannot smuggle code — every field is checked and coerced when the link is read', async () => {
  const evil = { ...pkg, trip: '<b>x</b>', s: [['p', 'A', 'B', '', 45, 19, 330, ['<img src=x onerror=alert(1)>'], '<img src=x onerror=alert(1)>'], ['x', 1, {}, null, 'NaN', 'a', 'b', 'notalist', 3]] };
  const d = await decodePkg(await encodePkg(evil));
  assert.equal(d.s[0][8], 0, 'drop count forced to a number');
  assert.equal(typeof d.s[0][7][0], 'string', 'names stay plain strings (rendered escaped)');
  assert.deepEqual(d.s[1].slice(0, 4), ['p', '1', '', ''], 'unknown kind/odd types become safe defaults');
  assert.ok(Number.isNaN(d.s[1][4]) || d.s[1][4] === null || typeof d.s[1][4] === 'number');
  assert.deepEqual(d.s[1][7], [], 'non-list boarding becomes empty');
  await assert.rejects(decodePkg(await encodePkg({ ...pkg, veh: 'V1' })), { code: 'bad' }, 'wrong shape refused');
  await assert.rejects(decodePkg(await encodePkg({ ...pkg, k: 'xyz' })), { code: 'newer' }, 'unknown kind = newer app, not "damaged"');
});

test('F1: a pickup after midnight lands on the next day in the calendar', () => {
  const ics = driverIcs({ uid: 'u', date: '2026-12-11', title: 't', location: 'l', description: 'd', startMin: 24 * 60 + 10, endMin: 26 * 60, alarmText: 'a', now: new Date('2026-12-01T10:00:00Z') });
  assert.match(ics, /DTSTART;TZID=Europe\/Belgrade:20261212T001000\r\n/); assert.match(ics, /DTEND;TZID=Europe\/Belgrade:20261212T020000\r\n/);
});

// ---- 3b: parents' / travelers' page ----
import { pkgSig } from '../src/share.js';
const trv = { v: 1, k: 'trv', id: 'grp_skola.pln_main', at: 1764000000000, exp: '2026-12-16', trip: 'Zlatibor', date: '2026-12-11', rd: '2026-12-13', rt: '21:00', rp: 'ispred škole',
  ag: 'Agencija Sunce', ap: '+381 11 123 4567', lic: 'OTP 123/2024', grp: 'OŠ „Vuk Karadžić“ — VIII', gk: 'school', early: 15, tbd: 0,
  s: [['OŠ „Vuk Karadžić“', 'Novi Sad', 'Bulevar 102', 45.25, 19.83, 330], ['Železnička stanica', 'Novi Sad', '', 45.26, 19.83, 347]],
  h: ['Hotel Borova Kosa', 'Kraljeve vode 12', 'Zlatibor', 43.72, 19.7, '14:00'], pk: ['đačka knjižica', 'zdravstvena knjižica'], nt: 'Džeparac do 3000 din.', gd: ['Marko', '+381 60 301 7920'], ph: 'img/places/zlatibor-tornik.jpg' };

test('3b: the parents\' page survives the link unchanged and stays short enough for a printed QR', async () => {
  const s = await encodePkg(trv);
  assert.deepEqual(await decodePkg(s), trv);
  assert.ok(s.length < 700, `short link for a 4 cm QR: ${s.length}`);
});

test('3b: a forged parents\' link is cleaned — wrong times, foreign photo URLs, odd shapes never reach the page', async () => {
  const d = await decodePkg(await encodePkg({ ...trv, rt: '25:99"><script>', ph: 'https://evil.example/x.jpg', early: 9999, h: 'nope', gd: 'x', pk: 'nope', s: [['a', 'b', 'c', 'x', 'y', 'z']] }));
  assert.equal(d.rt, ''); assert.equal(d.ph, ''); assert.equal(d.early, 120); assert.equal(d.h, null); assert.equal(d.gd, null); assert.deepEqual(d.pk, []);
  assert.ok(Number.isNaN(d.s[0][3]) && d.s[0][5] === 0);
});

test('3b: the change fingerprint ignores when the link was made, but notices any changed time or place', () => {
  assert.equal(pkgSig(trv), pkgSig({ ...trv, at: trv.at + 99999 }), 'same content, later link → same');
  assert.notEqual(pkgSig(trv), pkgSig({ ...trv, s: [['OŠ „Vuk Karadžić“', 'Novi Sad', 'Bulevar 102', 45.25, 19.83, 335], trv.s[1]] }), '5 minutes later → changed');
});

test('3b: parents\' calendar entry has two reminders — the evening before at 20:00 and 1 hour before', () => {
  const ics = driverIcs({ uid: 'u', date: '2026-12-11', title: 't', location: 'l', description: 'd', startMin: 330, endMin: 360, alarmText: 'a', alarms: [60, 330 + 240], now: new Date('2026-12-01T10:00:00Z') });
  assert.deepEqual(ics.match(/TRIGGER:[^\r]+/g), ['TRIGGER:-PT1H', 'TRIGGER:-PT9H30M']);
});

test('QA: the driver package carries its own time, so an older driver link can be told from the newer one', async () => {
  const back = await decodePkg(await encodePkg({ ...pkg, at: 1764500000123 }));
  assert.equal(back.at, 1764500000123);
  assert.equal((await decodePkg(await encodePkg({ ...pkg, at: undefined }))).at, 0, 'a link from before this change has no time: 0');
});
