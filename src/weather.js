// VW — the weather card on the passenger page. Source: MET Norway Locationforecast 2.0 (free incl. commercial use, CC BY 4.0, CORS *).
// Rules (the source's terms + the user's privacy rules): at most 4 decimals — we send the destination rounded to 2; nothing else leaves the phone
// (no traveler data, no link); the answer is kept on the phone until its `Expires`; the card is only offered within 9 days of departure and only loaded
// on a tap (a cached answer is shown without any request). Never the word "Yr" in our naming and no Yr logo. Pure functions: the guide page can reuse them.

export const API = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
export const SOURCE_URL = 'https://api.met.no/weatherapi/locationforecast/2.0/documentation';
export const LICENCE_URL = 'https://creativecommons.org/licenses/by/4.0/';
export const WINDOW_DAYS = 9;
const TZ = 'Europe/Belgrade';

export const round2 = (x) => Math.round(Number(x) * 100) / 100;
/** The request: only the destination, rounded to two decimals. */
export const forecastUrl = (lat, lng) => `${API}?lat=${round2(lat).toFixed(2)}&lon=${round2(lng).toFixed(2)}`;

const ymd = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric' }).format(d); // 2026-12-11
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const diffDays = (a, b) => Math.round((new Date(a + 'T12:00:00Z') - new Date(b + 'T12:00:00Z')) / 864e5);

/** 'later' (more than 9 days before departure: one quiet line), 'now' (the card may be offered), 'over' (the trip is over / no date). */
export function windowState(date, returnDate, today) {
  if (!date) return 'over';
  if (today > (returnDate && returnDate >= date ? returnDate : date)) return 'over'; // a return before the departure is bad data: the departure day counts
  return diffDays(date, today) > WINDOW_DAYS ? 'later' : 'now';
}

const base = (c) => String(c || '').replace(/_(day|night|polartwilight)$/, '');
/** What a symbol means for us: 'clear' | 'part' | 'cloud' | 'fog' | 'rain' | 'sleet' | 'snow'. */
export function kindOf(code) {
  const c = base(code);
  if (/snow/.test(c)) return 'snow'; if (/sleet/.test(c)) return 'sleet'; if (/rain/.test(c)) return 'rain'; if (/fog/.test(c)) return 'fog';
  if (c === 'clearsky' || c === 'fair') return 'clear'; if (c === 'partlycloudy') return 'part'; return 'cloud';
}
const KIND_RANK = { clear: 0, part: 1, cloud: 2, fog: 3, rain: 4, sleet: 5, snow: 6 };
/** How bad a symbol is: its kind first (the source spells some codes "lightssnow…"), then heavy > plain > light, thunder a little more. */
const rank = (code) => (code ? KIND_RANK[kindOf(code)] * 10 + (/heavy/.test(code) ? 2 : /^lights?[a-z]/.test(code) ? 0 : 1) + (/thunder/.test(code) ? 3 : 0) : -1);

/**
 * The compact answer → [{ date, min, max, rain (mm), kind }] per local day. Rain = the sum of the 6-hour amounts (else the 1-hour ones) of that day;
 * the symbol = the most severe one of the day's 6-hour (else 12-hour / 1-hour) summaries.
 */
export function daysOf(json) {
  const ts = json?.properties?.timeseries; if (!Array.isArray(ts)) return [];
  const days = new Map();
  for (const e of ts) {
    const day = ymd(new Date(e.time)), d = days.get(day) || { date: day, temps: [], rain6: 0, rain1: 0, has6: false, has1: false, code: '' };
    const t = e.data?.instant?.details?.air_temperature; if (Number.isFinite(t)) d.temps.push(t);
    const n6 = e.data?.next_6_hours, n1 = e.data?.next_1_hours;
    // the first days come hourly and every hourly entry also holds an OVERLAPPING 6-hour window: count the hour where there is one, the 6-hour window only where there is none
    if (n1?.details && Number.isFinite(n1.details.precipitation_amount)) { d.rain1 += n1.details.precipitation_amount; d.has1 = true; }
    else if (n6?.details && Number.isFinite(n6.details.precipitation_amount)) { d.rain6 += n6.details.precipitation_amount; d.has6 = true; }
    const code = n6?.summary?.symbol_code || e.data?.next_12_hours?.summary?.symbol_code || n1?.summary?.symbol_code;
    if (code && rank(code) >= rank(d.code)) d.code = code;
    days.set(day, d);
  }
  return [...days.values()].filter((d) => d.temps.length).map((d) => ({ date: d.date, min: Math.round(Math.min(...d.temps)), max: Math.round(Math.max(...d.temps)), rain: Math.round((d.rain1 + d.rain6) * 10) / 10, kind: kindOf(d.code), code: d.code }));
}

/** The days of the trip only (departure to return, or the departure day), from what the source gave. */
export const tripDays = (days, date, returnDate) => days.filter((d) => d.date >= date && d.date <= (returnDate && returnDate >= date ? returnDate : date));

/** At most two advice lines (keys), in this order of importance; the caller adds the "forecasts change" line. */
export function adviceKeys(days) {
  const out = [];
  const rain = days.some((d) => d.rain >= 1 || d.kind === 'rain' || d.kind === 'sleet'), snow = days.some((d) => d.kind === 'snow' || d.kind === 'sleet');
  const min = Math.min(...days.map((d) => d.min)), max = Math.max(...days.map((d) => d.max));
  if (rain) out.push('wx.a.rain');
  if (snow) out.push('wx.a.snow');
  if (days.length && min <= 5) out.push('wx.a.cold');
  if (days.length && max >= 28) out.push('wx.a.hot');
  return out.slice(0, 2);
}

// ---- keeping the answer on the phone until it expires ----
const KEY = (lat, lng) => `wx-${round2(lat).toFixed(2)},${round2(lng).toFixed(2)}`;
/** A kept answer that is still valid (before its Expires), else null. */
export function cached(store, lat, lng, now = Date.now()) {
  const c = store.get(KEY(lat, lng), null);
  return c && Array.isArray(c.days) && c.exp > now ? c : null;
}
/**
 * Get the forecast: the kept answer when valid; else one request (offline / failing: an expired kept answer still beats nothing, marked `old`).
 * Resolves { days, at, old?, error? }. Sends only the rounded destination.
 */
export async function loadForecast({ lat, lng, fetchFn = (...a) => fetch(...a), store, now = Date.now() }) {
  const hit = cached(store, lat, lng, now); if (hit) return { days: hit.days, at: hit.at };
  try {
    const r = await fetchFn(forecastUrl(lat, lng));
    if (!r.ok) throw Object.assign(new Error('weather ' + r.status), { status: r.status });
    const days = daysOf(await r.json()), exp = Date.parse(r.headers?.get?.('expires') || '') || now + 30 * 60e3;
    store.set(KEY(lat, lng), { days, at: now, exp: Math.max(exp, now + 5 * 60e3) }); // never asks again within five minutes, whatever the header says
    return { days, at: now };
  } catch (e) {
    const old = store.get(KEY(lat, lng), null);
    return old?.days ? { days: old.days, at: old.at, old: true } : { days: [], at: 0, error: e.status ? 'server' : 'network' };
  }
}

/** Kept forecasts do not outlive the trip: answers a day past their expiry go; with no kept page left, all go (no destination stays on the phone). */
export function sweepForecasts(store, now = Date.now(), pagesKept = true) {
  for (const k of store.keys('wx-')) { const c = store.get(k, null); if (!pagesKept || !c || !(c.exp > now - 864e5)) store.del(k); }
}
