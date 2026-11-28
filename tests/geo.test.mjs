// Address search (plan 4.1) and "Navigacija" (plan 5.1): Serbian Latin names, Nominatim's 1-request-per-second rule,
// cache, errors in words — and map links that open the driver's own app. No real network: every fetch is fake.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toLatin, parseResult, searchPlaces, _resetQueue } from '../src/geo.js';
import { navLinks, platform, openNav, addressText } from '../src/nav.js';

const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const RES = [{ lat: '44.8025', lon: '20.4667', name: 'Славија', namedetails: { name: 'Славија', 'name:sr-Latn': 'Slavija' }, address: { road: 'Трг Славија', city: 'Београд', suburb: 'Врачар' }, type: 'square' },
  { lat: '44.8100', lon: '20.4600', name: 'Хотел Славија', namedetails: { name: 'Хотел Славија' }, address: { road: 'Светог Саве', house_number: '2', city: 'Београд' }, type: 'hotel' }];

test('Cyrillic becomes Serbian Latin (Lj, Nj, Dž, all-caps), Latin text is left alone', () => {
  assert.equal(toLatin('Љубљана Њиве Џеп Ђурђевак Ћићевац Чачак Шабац Жабаљ'), 'Ljubljana Njive Džep Đurđevak Ćićevac Čačak Šabac Žabalj');
  assert.equal(toLatin('ЉИГ'), 'LJIG');
  assert.equal(toLatin('Slavija, Beograd'), 'Slavija, Beograd');
});

test('a result uses OSM\'s Latin name when there is one, otherwise converts — never Cyrillic on screen', () => {
  const a = parseResult(RES[0]), b = parseResult(RES[1]);
  assert.equal(a.name, 'Slavija'); assert.equal(a.street, 'Trg Slavija'); assert.equal(a.city, 'Beograd'); assert.equal(a.area, 'Vračar');
  assert.equal(b.name, 'Hotel Slavija'); assert.equal(b.street, 'Svetog Save 2');
  assert.ok(!/[Ѐ-ӿ]/.test(JSON.stringify([a, b])), 'no Cyrillic left');
  assert.equal(a.lat, 44.8025); assert.equal(a.lng, 20.4667);
});

test('search: only the typed text is sent, biased to the region, Latin first; cached so the same text is never asked twice', async () => {
  _resetQueue(); const calls = []; const cache = {};
  const fetchFn = async (url) => { calls.push(url); return ok(RES); };
  const r = await searchPlaces('Slavija, Beograd', { fetchFn, cache, sleep: async () => {} });
  assert.equal(r.length, 2); assert.equal(r[0].name, 'Slavija');
  assert.match(calls[0], /nominatim\.openstreetmap\.org\/search\?/); assert.match(calls[0], /q=Slavija%2C%20Beograd/); assert.match(calls[0], /countrycodes=rs/); assert.match(calls[0], /accept-language=sr-Latn/);
  await searchPlaces('slavija beograd', { fetchFn, cache, sleep: async () => {} });
  assert.equal(calls.length, 1, 'same text (other spelling) comes from the cache');
});

test('search: requests wait at least 1.1 s apart (OpenStreetMap rule), even when started together', async () => {
  _resetQueue(); let t = 1000; const at = [];
  const o = { cache: {}, now: () => t, sleep: async (ms) => { t += ms; }, fetchFn: async () => { at.push(t); return ok([]); } };
  await Promise.all(['A grad', 'B grad', 'C grad'].map((q) => searchPlaces(q, o)));
  assert.equal(at.length, 3);
  assert.ok(at[1] - at[0] >= 1100 && at[2] - at[1] >= 1100, 'spaced: ' + at.join(', '));
});

test('search: nothing found is an empty list; "too many requests" and network errors are named', async () => {
  _resetQueue();
  assert.deepEqual(await searchPlaces('Zvezdra', { cache: {}, sleep: async () => {}, fetchFn: async () => ok([]) }), []);
  await assert.rejects(searchPlaces('X1', { cache: {}, sleep: async () => {}, fetchFn: async () => ({ ok: false, status: 429 }) }), { code: 'rate' });
  await assert.rejects(searchPlaces('X2', { cache: {}, sleep: async () => {}, fetchFn: async () => { throw new TypeError('Failed to fetch'); } }), { code: 'network' });
});

test('map links use the pin (exact corner): Android geo:, Google Maps, Waze, Apple Maps', () => {
  const L = navLinks({ lat: 44.8025, lng: 20.4667, name: 'Slavija' });
  assert.equal(L.geo, 'geo:44.8025,20.4667?q=44.8025,20.4667(Slavija)');
  assert.equal(L.google, 'https://www.google.com/maps/dir/?api=1&destination=44.8025,20.4667');
  assert.equal(L.waze, 'https://waze.com/ul?ll=44.8025,20.4667&navigate=yes');
  assert.equal(L.apple, 'https://maps.apple.com/?daddr=44.8025,20.4667&q=Slavija');
  assert.equal(addressText({ name: 'Slavija', address: 'Trg Slavija', city: 'Beograd' }), 'Slavija, Trg Slavija, Beograd');
});

test('platform: Android, iPhone, iPad with a desktop browser string, desktop', () => {
  assert.equal(platform({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7)' }), 'android');
  assert.equal(platform({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' }), 'ios');
  assert.equal(platform({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 }), 'ios');
  assert.equal(platform({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }), 'desktop');
});

test('Navigacija: Android lets the phone choose (geo:), desktop opens Google Maps, iPhone asks once and remembers', async () => {
  const opened = []; globalThis.window = { __tomaNavSpy: (u) => opened.push(u) };
  const store = new Map(); globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  const p = { lat: 44.8, lng: 20.46, name: 'Slavija' };
  await openNav(p, { os: 'android' }); assert.match(opened.at(-1), /^geo:/);
  await openNav(p, { os: 'desktop' }); assert.match(opened.at(-1), /google\.com\/maps/);
  let asked = 0; const choose = async () => { asked++; return { app: 'waze', remember: true }; };
  await openNav(p, { os: 'ios', choose }); assert.match(opened.at(-1), /waze\.com/);
  await openNav(p, { os: 'ios', choose }); assert.equal(asked, 1, 'asked only once'); assert.match(opened.at(-1), /waze\.com/);
  localStorage.removeItem('toma-nav-app'); assert.equal(await openNav(p, { os: 'ios', choose: async () => null }), null, 'cancelled choice opens nothing');
  delete globalThis.window; delete globalThis.localStorage;
});
