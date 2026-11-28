// Driver sheet (plan 3a): what goes into the link (whitelist), that it survives the trip through the link,
// the route link for Google Maps, and the calendar entry with one alarm 1 hour before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodePkg, decodePkg, routeLinks, driverIcs, SHARE_V } from '../src/share.js';

const pkg = { v: SHARE_V, k: 'drv', exp: '2026-12-16', trip: 'Zlatibor — zimski vikend', date: '2026-12-11', ag: 'Agencija Sunce', ap: '+381 11 123 4567',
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
  assert.match(ics, /DTSTART:20261211T053000\r\n/); assert.match(ics, /DTEND:20261211T094000\r\n/);
  assert.equal((ics.match(/TRIGGER:/g) || []).length, 1, 'exactly one reminder'); assert.match(ics, /TRIGGER:-PT1H\r\n/);
  assert.match(ics.replace(/\r\n /g, ''), /DESCRIPTION:05:30 OŠ „Vuk Karadžić“\\n05:47 Železnička stanica\\; peron 1\\, ulaz B/);
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, 'folded line: ' + line);
});
