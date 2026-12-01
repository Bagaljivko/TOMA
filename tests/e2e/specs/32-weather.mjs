// VW — the weather card on the travelers' page: only within 9 days, loaded on a tap, only the rounded destination leaves the phone, kept until it expires.
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const pkgOf = (date, rd, o = {}) => ({ v: 1, k: 'trv', id: 'grp_1.pln_main', at: 2000, exp: '2099-12-31', trip: 'Zlatibor', date, rd, rt: '21:30', rp: '', ag: 'Agencija', ap: '', lic: '', grp: 'VII-2', gk: 'school', early: 0, tbd: 0,
  s: [['OŠ Vuk', 'Novi Sad', '', 45.25, 19.83, 330]], h: ['Hotel Zlatibor', 'Čajetina 1', 'Zlatibor', 43.7234, 19.6977, '14:00'], pk: ['lična karta'], nt: '', gd: null, ph: '', ...o });
// 4 six-hour points a day for 5 days from `from`: day 0 rain, day 1 clear, day 2 snow + cold, then cloudy (the trip below covers days 2-4: snow and cold advice, no umbrella)
const answer = (from) => ({ properties: { timeseries: [0, 1, 2, 3, 4].flatMap((n) => [4, 10, 16, 21].map((h, i) => { const d = new Date(from + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
  const code = n === 0 ? 'lightrain' : n === 1 ? 'clearsky_day' : n === 2 ? 'snow' : 'cloudy', temp = n === 0 ? [2, 5, 4, 1][i] : n === 1 ? [8, 18, 20, 12][i] : n === 2 ? [-3, 0, 1, -2][i] : [10, 14, 15, 11][i];
  return { time: `${d.toISOString().slice(0, 10)}T${String(h).padStart(2, '0')}:00:00Z`, data: { instant: { details: { air_temperature: temp } }, next_6_hours: { summary: { symbol_code: code }, details: { precipitation_amount: n === 0 ? 1.4 : 0 } } } }; })) } });
async function setup(page, { status = 200, from = iso(0) } = {}) {
  const log = { reqs: [] };
  await page.route('https://api.met.no/**', async (r) => {
    const q = r.request(); log.reqs.push({ url: q.url(), method: q.method(), body: q.postData(), referer: q.headers().referer || '' });
    if (status !== 200) return r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' });
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', expires: new Date(Date.now() + 3600e3).toUTCString(), 'access-control-expose-headers': 'expires' }, body: JSON.stringify(answer(from)) });
  });
  return log;
}
const open = async (page, pkg) => {
  await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma);
  const payload = await page.evaluate(async (p) => (await import('./src/share.js')).encodePkg(p), pkg);
  await page.goto(srv.base + 'v.html#d=' + payload); await page.waitForFunction(() => document.querySelector('#vw .vw-dates, #vw .vw-empty'));
};

await t('weather card: within 9 days it waits for a tap (no request before), then shows the trip days, at most two advice lines, the credit and the privacy line; only the rounded destination is sent', { ...PHONE }, async (page) => {
  const log = await setup(page); await open(page, pkgOf(iso(2), iso(4)));
  expect(log.reqs.length === 0 && await page.locator('[data-act=wx]').count() === 1, 'a button, and nothing was requested yet');
  expect(/Prognozu daje MET Norway/.test(await page.locator('.vw-wx').innerText()), 'the privacy line is next to the button');
  await page.locator('[data-act=wx]').click(); await page.locator('[data-wx]').waitFor();
  expect(log.reqs.length === 1, 'one request');
  const u = new URL(log.reqs[0].url);
  expect(u.origin + u.pathname === 'https://api.met.no/weatherapi/locationforecast/2.0/compact' && u.searchParams.get('lat') === '43.72' && u.searchParams.get('lon') === '19.70' && [...u.searchParams.keys()].join() === 'lat,lon' && !log.reqs[0].body && log.reqs[0].method === 'GET', 'only lat/lon rounded to 2 decimals: ' + log.reqs[0].url);
  expect(!/#|d=|Petar|grp_1/.test(log.reqs[0].referer + log.reqs[0].url), 'no link, no traveler data in the request: referer ' + log.reqs[0].referer);
  const card = await page.locator('[data-wx]').innerText();
  expect(/Najverovatnije vreme — Zlatibor/.test(card), 'title with the place: ' + card.split('\n')[0]);
  expect(await page.locator('.vw-wx-days li').count() === 3, 'the three days of the trip: ' + await page.locator('.vw-wx-days li').count());
  const adv = await page.locator('.wx-a').allInnerTexts();
  expect(adv.length === 3 && adv[0] === 'Obuća koja ne propušta vodu.' && adv[1] === 'Toplo se obucite.' && adv[2] === 'Prognoza se menja — proverite dan pred polazak.', 'two advice lines at most, then the "forecasts change" line: ' + JSON.stringify(adv));
  const links = await page.locator('.wx-credit a').evaluateAll((a) => a.map((x) => [x.textContent, x.href]));
  expect(links.length === 2 && links[0][0] === 'MET Norway' && /^https:\/\/api\.met\.no\//.test(links[0][1]) && links[1][0] === 'CC BY 4.0' && /creativecommons\.org\/licenses\/by\/4\.0/.test(links[1][1]) && /sažetak TOMA/.test(await page.locator('.wx-credit').innerText()), 'credit with both links: ' + JSON.stringify(links));
  expect(!/\bYr\b/.test(await page.locator('#vw').innerText()), 'never "Yr"');
  await page.reload(); await page.locator('[data-wx]').waitFor();
  expect(log.reqs.length === 1, 'reloaded: the kept answer shows without any new request (until it expires)');
});
await t('weather card: more than 9 days before departure there is one quiet line and no button; a failing source says so and keeps the button', { ...PHONE }, async (page) => {
  const log = await setup(page); await open(page, pkgOf(iso(15), iso(17)));
  expect(/Prognoza se pojavljuje 9 dana pre polaska\./.test(await page.locator('#vw').innerText()) && await page.locator('[data-act=wx]').count() === 0 && log.reqs.length === 0, 'the quiet line only');
  const log2 = await setup(page, { status: 503 }); await open(page, pkgOf(iso(3), iso(5)));
  await page.locator('[data-act=wx]').click(); await page.waitForFunction(() => /nije dostupna/.test(document.querySelector('#vw').innerText));
  expect(await page.locator('[data-act=wx]').count() === 1 && await page.locator('[data-wx]').count() === 0, 'an error, the button stays, no card');
});
await t('weather card: a trip without a pinned hotel has no card; a trip that is over has none', { ...PHONE }, async (page) => {
  const log = await setup(page); await open(page, pkgOf(iso(2), iso(4), { h: null }));
  expect(await page.locator('[data-act=wx], .vw-wx-later').count() === 0, 'no hotel pin → nothing');
  await open(page, pkgOf(iso(-6), iso(-4)));
  expect(await page.locator('[data-act=wx], .vw-wx-later').count() === 0 && log.reqs.length === 0, 'the trip is over → nothing');
});
await t('weather card layout: phone dark and desktop — rows are comfortable, nothing overflows', { ...DESK, colorScheme: 'dark' }, async (page) => {
  await setup(page); await open(page, pkgOf(iso(2), iso(4)));
  await page.locator('[data-act=wx]').click(); await page.locator('[data-wx]').waitFor();
  const m = await page.evaluate(() => ({ over: document.documentElement.scrollWidth > innerWidth, rows: [...document.querySelectorAll('.vw-wx-days li')].map((l) => Math.round(l.getBoundingClientRect().height)), clip: [...document.querySelectorAll('.vw-wx-days li > *')].some((e) => e.scrollWidth > e.clientWidth + 1) }));
  expect(!m.over && !m.clip && m.rows.every((h) => h >= 34), 'no overflow, rows >= 34 px: ' + JSON.stringify(m));
});

await t('weather card: an answer that arrives after another trip was opened never paints over it', { ...PHONE }, async (page) => {
  let release; const gate = new Promise((r) => { release = r; });
  await page.route('https://api.met.no/**', async (r) => { await gate; return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(answer(iso(0))) }); });
  await open(page, pkgOf(iso(2), iso(4), { trip: 'Putovanje A' }));
  await page.locator('[data-act=wx]').click();
  const b = await page.evaluate(async (p) => (await import('./src/share.js')).encodePkg(p), pkgOf(iso(2), iso(4), { id: 'grp_2.pln_main', trip: 'Putovanje B' }));
  await page.evaluate((x) => { location.hash = '#d=' + x; }, b); await page.waitForFunction(() => /Putovanje B/.test(document.querySelector('#vw').innerText));
  release(); await page.waitForTimeout(600);
  expect(/Putovanje B/.test(await page.locator('#vw').innerText()) && !/Putovanje A/.test(await page.locator('#vw').innerText()), 'trip B is still what is shown');
});
