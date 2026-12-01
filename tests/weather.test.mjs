// VW — the weather card: MET Norway Locationforecast, rounded destination only, kept until Expires, advice rules, the 9-day window.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { forecastUrl, round2, windowState, kindOf, daysOf, tripDays, adviceKeys, cached, loadForecast, sweepForecasts, API } from '../src/weather.js';
import { DICTS } from '../src/i18n.js';

const mem = () => { const m = new Map(); return { get: (k, d = null) => (m.has(k) ? JSON.parse(m.get(k)) : d), set: (k, v) => m.set(k, JSON.stringify(v)), del: (k) => m.delete(k), m }; };
// a compact answer: one entry per 6 h for the given days (local times are Europe/Belgrade; UTC here is one hour earlier in winter)
const answer = (spec) => ({ properties: { timeseries: spec.flatMap(([date, temps, rain, code]) => temps.map((t, i) => ({ time: `${date}T${String([4, 10, 16, 21][i]).padStart(2, '0')}:00:00Z`, data: { instant: { details: { air_temperature: t } }, next_6_hours: { summary: { symbol_code: code }, details: { precipitation_amount: rain[i] ?? 0 } } } }))) } });
const resp = (json, headers = {}) => ({ ok: true, status: 200, json: async () => json, headers: { get: (k) => headers[k.toLowerCase()] ?? null } });

test('the request carries only the destination, rounded to two decimals, on the documented endpoint — nothing else', () => {
  assert.equal(round2(43.72349), 43.72);
  const u = new URL(forecastUrl(43.723491, 19.69774));
  assert.equal(u.origin + u.pathname, API); assert.equal(u.searchParams.get('lat'), '43.72'); assert.equal(u.searchParams.get('lon'), '19.70'); assert.deepEqual([...u.searchParams.keys()], ['lat', 'lon']);
  assert.ok(API.startsWith('https://api.met.no/weatherapi/locationforecast/2.0/compact'));
});
test('the card is offered only within 9 days of departure; before that one quiet line; after the trip nothing', () => {
  assert.equal(windowState('2026-12-20', '2026-12-22', '2026-12-10'), 'later', '10 days before');
  assert.equal(windowState('2026-12-20', '2026-12-22', '2026-12-11'), 'now', 'exactly 9 days before');
  assert.equal(windowState('2026-12-20', '2026-12-22', '2026-12-21'), 'now', 'during the trip');
  assert.equal(windowState('2026-12-20', '2026-12-22', '2026-12-23'), 'over'); assert.equal(windowState('', '', '2026-12-12'), 'over');
});
test('symbols become kinds (day/night, showers and thunder suffixes ignored)', () => {
  const k = Object.fromEntries(['clearsky_day', 'fair_night', 'partlycloudy_day', 'cloudy', 'fog', 'lightrain', 'heavyrainshowers_day', 'rainandthunder', 'lightsleet', 'heavysnowandthunder', 'snowshowers_night'].map((c) => [c, kindOf(c)]));
  assert.deepEqual(k, { clearsky_day: 'clear', fair_night: 'clear', partlycloudy_day: 'part', cloudy: 'cloud', fog: 'fog', lightrain: 'rain', heavyrainshowers_day: 'rain', rainandthunder: 'rain', lightsleet: 'sleet', heavysnowandthunder: 'snow', snowshowers_night: 'snow' });
});
test('per local day: min / max, rain summed, the most severe symbol; only the trip\'s days are shown', () => {
  const d = daysOf(answer([['2026-12-11', [-1, 4, 3, 0], [0, 1.2, 0.6, 0], 'rain'], ['2026-12-12', [2, 9, 7, 1], [0, 0, 0, 0], 'cloudy'], ['2026-12-13', [5, 12, 10, 6], [0, 0, 0, 0], 'clearsky_day']]));
  assert.equal(d.length, 3); assert.deepEqual(d[0], { date: '2026-12-11', min: -1, max: 4, rain: 1.8, kind: 'rain', code: 'rain' }); assert.equal(d[2].kind, 'clear');
  assert.deepEqual(tripDays(d, '2026-12-12', '2026-12-13').map((x) => x.date), ['2026-12-12', '2026-12-13']);
  assert.deepEqual(tripDays(d, '2026-12-12', '').map((x) => x.date), ['2026-12-12'], 'no return date: the departure day');
  assert.deepEqual(daysOf({}), []); assert.deepEqual(daysOf(null), []);
});
test('advice rules: rain ≥ 1 mm or a rain symbol → umbrella; snow → waterproof shoes; min ≤ 5 → dress warmly; max ≥ 28 → cap, water, sun cream; never more than two', () => {
  const day = (o) => ({ date: '2026-12-11', min: 10, max: 20, rain: 0, kind: 'clear', ...o });
  assert.deepEqual(adviceKeys([day({})]), []);
  assert.deepEqual(adviceKeys([day({ rain: 1 })]), ['wx.a.rain']); assert.deepEqual(adviceKeys([day({ rain: 0.9 })]), []); assert.deepEqual(adviceKeys([day({ kind: 'rain' })]), ['wx.a.rain']);
  assert.deepEqual(adviceKeys([day({ kind: 'snow', min: 8 })]), ['wx.a.snow']);
  assert.deepEqual(adviceKeys([day({ min: 5 })]), ['wx.a.cold']); assert.deepEqual(adviceKeys([day({ min: 6 })]), []);
  assert.deepEqual(adviceKeys([day({ max: 28 })]), ['wx.a.hot']);
  assert.deepEqual(adviceKeys([day({ kind: 'snow', min: -3, rain: 4 })]), ['wx.a.rain', 'wx.a.snow'], 'at most two, most important first');
  for (const k of ['wx.a.rain', 'wx.a.snow', 'wx.a.cold', 'wx.a.hot', 'wx.change']) { assert.ok(DICTS.sr[k] && DICTS.en[k], k); }
  assert.equal(DICTS.sr['wx.a.rain'], 'Ponesite kišobran.'); assert.equal(DICTS.sr['wx.a.snow'], 'Obuća koja ne propušta vodu.'); assert.equal(DICTS.sr['wx.a.cold'], 'Toplo se obucite.'); assert.equal(DICTS.sr['wx.a.hot'], 'Kapa, voda, krema za sunce.'); assert.equal(DICTS.sr['wx.change'], 'Prognoza se menja — proverite dan pred polazak.');
});
test('the answer is kept on the phone until its Expires: a valid copy means NO request; an expired one asks again; offline an old copy still beats nothing', async () => {
  const s = mem(), now = 1e12; let calls = 0, fail = false;
  const fetchFn = async (u) => { calls++; if (fail) throw new TypeError('network'); return resp(answer([['2026-12-11', [1, 3], [0, 0], 'cloudy']]), { expires: new Date(now + 3600e3).toUTCString() }); };
  let r = await loadForecast({ lat: 43.7234, lng: 19.6977, fetchFn, store: s, now }); assert.equal(calls, 1); assert.equal(r.days.length, 1);
  r = await loadForecast({ lat: 43.7234, lng: 19.6977, fetchFn, store: s, now: now + 1800e3 }); assert.equal(calls, 1, 'still valid: no request'); assert.ok(cached(s, 43.72, 19.7, now + 1800e3), 'kept under the rounded place');
  fail = true; r = await loadForecast({ lat: 43.7234, lng: 19.6977, fetchFn, store: s, now: now + 7200e3 }); assert.equal(calls, 2, 'expired: asked again'); assert.equal(r.old, true); assert.equal(r.days.length, 1);
  r = await loadForecast({ lat: 10, lng: 10, fetchFn, store: mem(), now }); assert.equal(r.error, 'network'); assert.deepEqual(r.days, []);
  const bad = await loadForecast({ lat: 1, lng: 1, fetchFn: async () => ({ ok: false, status: 503, headers: { get: () => null } }), store: mem(), now }); assert.equal(bad.error, 'server');
  const noHeader = mem(); await loadForecast({ lat: 5, lng: 5, fetchFn: async () => resp(answer([['2026-12-11', [1], [0], 'cloudy']])), store: noHeader, now }); assert.ok(cached(noHeader, 5, 5, now + 10 * 60e3), 'no Expires header: kept for half an hour');
});
test('naming and privacy: no "Yr" anywhere in what we show, the credit and licence are there, the privacy line is in both languages and in the privacy page', () => {
  const texts = Object.entries(DICTS.sr).concat(Object.entries(DICTS.en)).filter(([k]) => k.startsWith('wx.')).map(([, v]) => String(v)).join(' ');
  assert.ok(!/\bYr\b/i.test(texts), 'never "Yr"'); assert.ok(/MET Norway/.test(DICTS.sr['wx.credit']) && /CC BY 4\.0/.test(DICTS.sr['wx.credit']) && /MET Norway/.test(DICTS.en['wx.credit']));
  assert.ok(/njihov server vidi vašu IP adresu i mesto odredišta — nikad podatke o putnicima/.test(DICTS.sr['wx.priv'])); assert.ok(/IP address and the destination/.test(DICTS.en['wx.priv']));
  const html = readFileSync(new URL('../privacy.html', import.meta.url), 'utf8'); assert.ok(/MET Norway/.test(html) && (html.match(/MET Norway/g) || []).length >= 2, 'both language sections');
  const v = readFileSync(new URL('../v.html', import.meta.url), 'utf8'); assert.ok(/connect-src[^;]*https:\/\/api\.met\.no/.test(v), 'v.html may talk to api.met.no (and only the viewer: index.html does not)');
  assert.ok(!/api\.met\.no/.test(readFileSync(new URL('../index.html', import.meta.url), 'utf8')));
});

test('QA-VW-1: the first days come hourly with overlapping 6-hour windows — the same rain is never added again and again', () => {
  const hours = Array.from({ length: 23 }, (_, h) => ({ time: `2026-12-11T${String(h).padStart(2, '0')}:00:00Z`, data: { instant: { details: { air_temperature: 8 } }, next_1_hours: { summary: { symbol_code: 'cloudy' }, details: { precipitation_amount: h === 10 ? 0.2 : 0 } }, next_6_hours: { summary: { symbol_code: 'cloudy' }, details: { precipitation_amount: h >= 5 && h <= 10 ? 0.2 : 0 } } } }));
  const d = daysOf({ properties: { timeseries: hours } });
  assert.equal(d.length, 1); assert.equal(d[0].rain, 0.2); assert.deepEqual(adviceKeys(d), []);
});
test('QA-VW-2: the source spells some codes "lightssnow…" / "lightssleet…" — they still count as snow / sleet and beat "cloudy"', () => {
  assert.equal(kindOf('lightssnowshowersandthunder_day'), 'snow'); assert.equal(kindOf('lightssleetshowersandthunder_night'), 'sleet');
  const at = (h, code) => ({ time: `2026-12-11T${h}:00:00Z`, data: { instant: { details: { air_temperature: 3 } }, next_6_hours: { summary: { symbol_code: code }, details: { precipitation_amount: 0 } } } });
  const d = daysOf({ properties: { timeseries: [at('05', 'cloudy'), at('11', 'lightssnowshowersandthunder_day')] } });
  assert.equal(d[0].kind, 'snow'); assert.ok(adviceKeys(d).includes('wx.a.snow'));
});
test('QA-VW-5: a return date before the departure (bad data) never hides the card before the trip', () => {
  assert.equal(windowState('2026-12-10', '2026-12-05', '2026-12-06'), 'now'); assert.equal(windowState('2026-12-10', '2026-12-05', '2026-12-11'), 'over');
});
test('QA-VW-3: kept forecasts do not outlive the trip — answers a day past their expiry go, and all go when no page is kept', () => {
  const m = new Map(), store = { get: (k, d = null) => (m.has(k) ? JSON.parse(m.get(k)) : d), set: (k, v) => m.set(k, JSON.stringify(v)), del: (k) => m.delete(k), keys: (p) => [...m.keys()].filter((k) => k.startsWith(p)) };
  const now = 1e12; store.set('wx-43.72,19.70', { days: [], at: now - 90e6, exp: now - 87e6 }); store.set('wx-44.00,20.00', { days: [], at: now, exp: now + 3600e3 });
  sweepForecasts(store, now, true); assert.deepEqual(store.keys('wx-'), ['wx-44.00,20.00'], 'the old one went, the valid one stays while a page is kept');
  sweepForecasts(store, now, false); assert.deepEqual(store.keys('wx-'), [], 'no page kept: no destination left on the phone');
});
