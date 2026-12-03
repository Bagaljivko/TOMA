// Return trip and multi-day plans (plan 6.4): the trip day by day in Rute — the outbound day as before, a day trip from
// the hotel to several places, the way home made from the outbound routes and then edited — and 'Program po danima' on Pregled.
/* eslint-disable no-unused-vars */
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const OSM = (lat, lon, name, village) => ({ lat: String(lat), lon: String(lon), name, type: 'attraction', address: { village } });
const geo = (page) => page.route('https://nominatim.openstreetmap.org/**', (r) => { const q = decodeURIComponent(new URL(r.request().url()).searchParams.get('q') || '').toLowerCase(); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(q.includes('sirog') ? [OSM(43.6858, 19.8872, 'Muzej na otvorenom Staro selo', 'Sirogojno')] : q.includes('stopi') ? [OSM(43.7029, 19.8542, 'Stopića pećina', 'Rožanstvo')] : []) }); });
const ready = async (page, hash = '#/rute') => {
  await page.context().clock.setFixedTime(new Date(2026, 11, 1, 12, 0)); // v0.59: the sample trip leaves 10 days after "today" — these tests are written for 11–13 December, so today is pinned to 1 December
  await page.goto(srv.base + hash); await page.waitForFunction(() => window.__toma?.store.all('route').length);
  // the screen is drawn a moment after the data is there — wait for it (reading the day strip too early failed one full run)
  await page.waitForFunction((rute) => (rute ? document.querySelector('.v-rute .vcard, .v-rute .stoplist') && document.querySelector('.v-rute [data-slot=sub]')?.textContent : document.querySelector('[data-health]')), hash.startsWith('#/rute'));
};
const legs = (page, kind) => page.evaluate((k) => window.__toma.store.all('leg', (l) => l.kind === k), kind);
const pickV1 = async (page) => { const c = page.locator('.v-rute [data-slot=left] .vcard[data-veh=veh_1]'); if (!(await page.locator('.v-rute [data-slot=left] .vcard[data-veh=veh_1].on').count())) await c.click(); await page.locator('.v-rute [data-slot=left] .vcard[data-veh=veh_1].on').waitFor(); };
const hhmm = /^\d\d:\d\d$/;

await t('days (6.4) on a phone: day strip → a free day gets a day trip with two places (times computed, seats chosen) → the return is made from the departure in one tap', { ...PHONE }, async (page) => {
  await geo(page); await ready(page);
  const strip = page.locator('.v-rute .dy-seg');
  expect((await strip.locator('button span').allInnerTexts()).join('|') === 'Polazak|Slobodan dan|Povratak', 'three days from the trip dates: ' + await strip.locator('button span').allInnerTexts());
  expect(await page.locator('.v-rute .stoplist, .v-rute .vcard').count() > 0 && await page.locator('[data-act=optimize]').isEnabled(), 'the departure day is the screen it always was');
  const box = await strip.evaluate((s) => ({ small: [...s.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().height < 43.5).length, out: s.getBoundingClientRect().right > innerWidth + 1, ownRow: s.getBoundingClientRect().top >= document.querySelector('.v-rute .vh-a').getBoundingClientRect().bottom - 1 }));
  expect(box.small === 0 && !box.out && box.ownRow, 'day buttons are 44 px, fit the phone, on their own row: ' + JSON.stringify(box));
  // ---- a free day
  await strip.locator('[data-day="1"]').tap();
  const free = page.locator('.psheet [data-dy=free]'); await free.waitFor();
  expect(await page.locator('[data-act=optimize]').isDisabled() && await page.locator('.v-rute [data-slot=tabs]').isHidden(), 'no optimiser and no vehicle tabs on a day without driving');
  expect((await page.locator('.v-rute [data-slot=sub]').innerText()).includes('12. decembar'), 'the header names the day');
  await page.waitForTimeout(450); // colours transition (smoothing, v0.21): read them once settled
  const off = await page.locator('[data-act=optimize]').evaluate((b) => { const probe = document.createElement('i'); probe.style.background = 'var(--surface-2)'; document.body.append(probe); const want = getComputedStyle(probe).backgroundColor; probe.remove(); return { bg: getComputedStyle(b).backgroundColor, want }; });
  expect(off.bg === off.want, 'the switched-off Optimizuj is neutral, not a faded accent (designer): ' + JSON.stringify(off));
  await free.locator('[data-act=addTrip]').tap();
  const sh = page.locator('.dy-sheet'); await sh.waitFor();
  const more = await page.evaluate(() => window.__toma.store.all('hotel', (h) => window.__toma.store.all('group', (g) => g.hotelId === h.id).length).length);
  if (more > 1) { expect((await sh.locator('[data-hotel]').boundingBox()).width > 180, 'the hotel picker has room for the name (designer)'); await sh.locator('[data-hotel]').selectOption('htl_kosa'); }
  for (const q of ['Sirogojno', 'Stopića pećina']) { await sh.locator('[data-q]').fill(q); await sh.locator('[data-act=find]').tap(); await sh.locator('[data-geo-i]').first().tap(); await page.waitForFunction((n) => document.querySelectorAll('.dy-sheet [data-pl]').length === n, q === 'Sirogojno' ? 1 : 2); }
  await sh.locator('[data-q]').fill('Vidikovac bez adrese'); await sh.locator('[data-act=find]').tap();
  await sh.locator('[data-act=addPlain]').tap();
  expect(await sh.locator('[data-pl]').count() === 3 && (await sh.locator('[data-pl="2"]').innerText()).includes('lokacija nije postavljena'), 'a place can be added without a location');
  await sh.locator('[data-rm="2"]').tap();
  const back1 = await sh.locator('[data-back]').innerText();
  await sh.locator('[data-stay="0"]').fill('2 h 30'); await sh.locator('[data-stay="0"]').blur();
  await page.waitForFunction((b) => document.querySelector('.dy-sheet [data-back]').textContent !== b, back1);
  const back2 = await sh.locator('[data-back]').innerText();
  expect(hhmm.test(back1) && hhmm.test(back2) && back2 > back1, `a longer stay moves the return: ${back1} → ${back2}`);
  const seats = await sh.evaluate((s) => { const S = window.__toma.store; const on = [...s.querySelectorAll('[data-v].on')].map((b) => S.get(b.dataset.v).seats), pax = S.all('passenger', (p) => [...s.querySelectorAll('[data-g].on')].map((b) => b.dataset.g).includes(p.groupId)).length; return { seats: on.reduce((a, b) => a + b, 0), pax, n: on.length }; });
  expect(seats.pax > 0 && seats.seats >= seats.pax && seats.n >= 1, 'vehicles are chosen so everyone has a seat: ' + JSON.stringify(seats));
  const tiny = await sh.evaluate((s) => [...s.querySelectorAll('.al-num, .dy-rm, .chip, [data-act=find], .sheet-f .btn')].map((x) => x.getBoundingClientRect()).filter((r) => r.height < 43.5).length);
  expect(tiny === 0, `touch targets in the sheet: ${tiny} under 44 px`);
  await sh.locator('[data-stay="1"]').fill('dugo');
  const chip = sh.locator('[data-v]:not(.on)').first(), vid = await chip.getAttribute('data-v');
  await chip.tap(); // QA: the tap that ends the typing must land, and the mistyped stay must stay as typed
  expect(await sh.locator(`[data-v="${vid}"].on`).count() === 1, 'the first tap after typing is not swallowed (QA)');
  expect(await sh.locator('[data-stay="1"]').inputValue() === 'dugo' && await sh.locator('[data-stay="1"].bad').count() === 1, 'a mistyped stay is kept and marked after a redraw, never quietly put back (QA)');
  await sh.locator(`[data-v="${vid}"]`).tap();
  await sh.locator('.sheet-f .btn.primary').tap();
  expect(await sh.locator('[data-stay="1"].bad').count() === 1 && (await legs(page, 'trip')).length === 0, 'a stay that is not a time is refused');
  await sh.locator('[data-f=start]').fill('930'); await sh.locator('[data-f=start]').blur();
  expect(await sh.locator('[data-f=start]').inputValue() === '09:30', 'a time typed without a colon is understood (QA): ' + await sh.locator('[data-f=start]').inputValue());
  await sh.locator('[data-stay="1"]').fill('45 min'); await sh.locator('[data-stay="1"]').blur();
  await page.waitForFunction((b) => document.querySelector('.dy-sheet [data-back]').textContent !== b, back2);
  const back3 = await sh.locator('[data-back]').innerText();
  await sh.locator('[data-f=name]').fill('Sirogojno i Stopića pećina');
  await sh.locator('.sheet-f .btn.primary').tap(); await sh.waitFor({ state: 'detached' });
  const tr = (await legs(page, 'trip'))[0];
  expect(tr && tr.date === '2026-12-12' && tr.places.length === 2 && tr.places[0].stay === 150 && tr.places[1].stay === 45 && tr.hotelId === 'htl_kosa' && tr.vehicleIds.length === seats.n, 'saved: ' + JSON.stringify(tr).slice(0, 300));
  const list = page.locator('.psheet [data-dy=trip]'); await list.waitFor();
  expect((await strip.locator('[data-day="1"] span').innerText()) === 'Izlet', 'the day is now a day trip');
  const rows = await list.locator('.stop').evaluateAll((l) => l.map((x) => [x.querySelector('.smain b').textContent, x.querySelector('.seta b').textContent]));
  expect(rows.length === 4 && rows[0][0].includes('Olimp') && rows[0][1] === '09:30' && rows[3][1] === back3 && back3 < back2 && rows[1][1] > '09:30' && rows[2][1] > rows[1][1], 'hotel → places → hotel with times: ' + JSON.stringify(rows));
  expect((await list.locator('[data-act=editTrip]').boundingBox()).height >= 43.5, 'Izmeni is a 44 px target on a phone (designer)');
  await page.waitForFunction(() => window.__tomaMap && !window.__tomaMap._animatingZoom);
  await page.waitForTimeout(700);
  const seen = await page.evaluate(() => { const top = document.querySelector('.psheet').getBoundingClientRect().top, mapTop = document.querySelector('#routeMap').getBoundingClientRect().top; const mid = [...document.querySelectorAll('#routeMap .pin.pickup')].map((p) => { const r = p.getBoundingClientRect(); return Math.round((r.top + r.bottom) / 2); }); return { n: mid.length, hidden: mid.filter((y) => y > top || y < mapTop).length, mid, top: Math.round(top), mapTop: Math.round(mapTop) }; });
  expect(seen.n === 2 && seen.hidden === 0, 'both places of the day trip are on the map above the list (designer): ' + JSON.stringify(seen));
  // ---- the return
  await strip.locator('[data-day="2"]').tap();
  const empty = page.locator('.psheet [data-dy=back]'); await empty.waitFor();
  expect((await empty.innerText()).toLowerCase().includes('nije napravljen') && await empty.locator('[data-ret-start]').inputValue() === '10:00', 'not made yet; the time starts from check-out');
  await empty.locator('[data-ret-start]').fill('deset'); await empty.locator('[data-act=makeReturn]').tap();
  expect((await legs(page, 'back')).length === 0 && await empty.locator('[data-ret-start].bad').count() === 1, 'a bad time is refused');
  await empty.locator('[data-ret-start]').fill('10:30'); await empty.locator('[data-act=makeReturn]').tap();
  await page.waitForFunction(() => window.__toma.store.all('leg', (l) => l.kind === 'back').length > 0);
  const chk = await page.evaluate(() => {
    const S = window.__toma.store, used = S.all('route').filter((r) => S.all('passenger', (p) => p.vehicleId === r.vehicleId).length), back = S.all('leg', (l) => l.kind === 'back');
    return { used: used.length, back: back.length, ok: back.every((l) => { const r = used.find((x) => x.vehicleId === l.vehicleId); return r && l.start === '10:30' && JSON.stringify(l.stops.map((s) => s.ref)) === JSON.stringify(r.stops.map((s) => s.ref).reverse()) && S.get(l.stops[0].ref).type === 'hotel'; }) };
  });
  expect(chk.back === chk.used && chk.back > 0 && chk.ok, 'one way home per vehicle in use, stops reversed, hotel first: ' + JSON.stringify(chk));
  expect((await legs(page, 'back')).every((l) => l.id === `leg_b_${l.paxOf}`), 'fixed ids: two devices making the return get the same records, not doubles (QA)');
  await page.locator('.v-rute .map-chips .chip[data-sel=veh_1]').tap();
  const bl = page.locator('.psheet .dy-backlist'); await bl.waitFor();
  const st = await bl.locator('.stop').evaluateAll((l) => l.map((x) => ({ name: x.querySelector('.smain b').textContent, at: x.querySelector('.seta b').textContent, sub: x.querySelector('.seta small').textContent, n: x.querySelector('.spin-n').textContent.trim() })));
  expect(st[0].name.includes('Hotel') && st[0].at === '10:30' && st[0].sub.startsWith('polazak') && st.at(-1).sub === 'dolazak' && st.every((s, i) => !i || s.at >= st[i - 1].at), 'boards at the hotel at the typed time, ends with the last drop-off: ' + JSON.stringify(st));
  expect(st.filter((s) => /^\d+$/.test(s.n)).map((s) => s.n).join('') === '12'.slice(0, st.filter((s) => /^\d+$/.test(s.n)).length) && st.some((s) => /^izlaz/.test(s.sub)), 'drop-offs are numbered, with how many get off');
  await page.evaluate(() => { document.querySelector('.psheet').dataset.snap = 'full'; }); await page.waitForTimeout(350);
  const under = await page.evaluate(() => document.querySelector('.psheet').getBoundingClientRect().top - document.querySelector('.v-rute .dy-seg').getBoundingClientRect().bottom);
  expect(under >= 0, 'the full list stops under the day strip: ' + under);
});

await t('days (6.4): the return is edited like the departure (order, vehicle), goes out of date when the departure changes, and is the one source of the return time; Pregled lists the days', { ...DESK }, async (page, ctx) => {
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await ready(page, '#/pregled');
  const prog = page.locator('[data-program]'); await prog.waitFor();
  expect(await prog.locator('[data-day-row]').count() === 3 && (await prog.locator('[data-day-row="2"] [data-day-tag]').innerText()) === 'nije napravljen' && await prog.locator('[data-day-row="1"] [data-day-tag]').count() === 0, 'Program po danima: three days, the return not made, the free day without a tag');
  const order = await page.evaluate(() => { const y = (s) => document.querySelector(s).getBoundingClientRect(); return { below: y('[data-program]').top >= y('[data-health]').bottom - 1, sameCol: Math.abs(y('[data-program]').left - y('[data-health]').left) < 2 }; });
  expect(order.below && order.sameCol, 'the card sits under Spremnost putovanja: ' + JSON.stringify(order));
  await prog.locator('[data-day-row="2"]').click();
  const left = page.locator('.v-rute [data-slot=left]');
  await left.locator('[data-dy=back]').waitFor();
  expect((await page.locator('.v-rute .dy-seg button.on span').innerText()) === 'Povratak' && !/\?d=/.test(page.url()), 'the row opens that day in Rute');
  expect(await page.locator('.v-rute [data-pane=right]').isHidden(), 'the empty side pane gives its room to the map');
  // before: what the trip details say
  const typed = await page.evaluate(async () => { const S = window.__toma.store, Sh = await import('./src/share.js'); S.update(S.all('plan')[0].id, { returnTime: '18:00', returnPlace: 'Sava Centar' }); const g = S.all('group')[0]; return { g: g.id, trv: Sh.travelerPackage(g.id), gd: Sh.guidePackage(g.id) }; });
  expect(typed.trv.rt === '18:00' && typed.trv.rp === 'Sava Centar' && typed.gd.rt === '18:00', 'before the return is made: the typed return time');
  await left.locator('[data-act=makeReturn]').click();
  await left.locator('.vcard[data-veh]').first().waitFor();
  const after = await page.evaluate(async (gid) => { const S = window.__toma.store, Sh = await import('./src/share.js'), D = await import('./src/days.js'); return { trv: Sh.travelerPackage(gid), gd: Sh.guidePackage(gid), home: D.returnFor(gid, S) }; }, typed.g);
  expect(after.home.made && after.trv.rt === after.home.time && after.trv.rp === after.home.place && after.gd.rt === after.home.time && after.trv.rt !== '18:00' && /^\d\d:\d\d$/.test(after.trv.rt), 'made: parents and guide get the time and place from the return: ' + JSON.stringify(after.home));
  // QA: the time the buses leave can still be changed
  await left.locator('[data-ret-restart]').fill('1115'); await left.locator('[data-ret-restart]').blur();
  await page.waitForFunction(() => window.__toma.store.all('leg', (l) => l.kind === 'back').every((l) => l.start === '11:15'));
  await page.waitForFunction(() => document.querySelector('.v-rute [data-slot=left] [data-ret-restart]')?.value === '11:15');
  await left.locator('[data-ret-restart]').fill('kasno'); await left.locator('[data-ret-restart]').blur();
  expect(await left.locator('[data-ret-restart].bad').count() === 1 && (await legs(page, 'back')).every((l) => l.start === '11:15'), 'a bad time changes nothing (QA)');
  await left.locator('[data-ret-restart]').fill('10:00'); await left.locator('[data-ret-restart]').blur();
  await page.waitForFunction(() => window.__toma.store.all('leg', (l) => l.kind === 'back').every((l) => l.start === '10:00'));
  // order: the hotel stays first; a drop-off can move down
  await left.locator('.vcard[data-veh=veh_1]').click();
  const names = () => left.locator('.dy-backlist .stop .smain b').evaluateAll((l) => l.map((b) => b.textContent)); // textContent, not innerText: innerText is '' while the list is mid-redraw (flaked in the v0.72.1 run)
  const n0 = await names();
  const outRoute = () => page.evaluate(() => JSON.stringify(window.__toma.store.all('route').find((r) => r.vehicleId === 'veh_1').stops));
  const out0 = await outRoute();
  const drops = await left.locator('.dy-backlist .stop').evaluateAll((l) => l.map((x, i) => (/^\d+$/.test(x.querySelector('.spin-n').textContent.trim()) ? i : -1)).filter((i) => i >= 0));
  expect(drops.length >= 2, 'veh_1 drops off at two places: ' + JSON.stringify(n0));
  await left.locator('.dy-backlist .stop').first().click({ button: 'right' });
  expect(await page.locator('.ctx .ctx-row', { hasText: 'Pomeri kasnije' }).isDisabled() && await page.locator('.ctx .ctx-row', { hasText: 'Pomeri ranije' }).isDisabled(), 'the hotel cannot be moved');
  await page.keyboard.press('Escape'); await pickV1(page);
  await left.locator('.dy-backlist .stop').nth(drops[0]).click({ button: 'right' });
  await page.locator('.ctx .ctx-row', { hasText: 'Pomeri kasnije' }).click();
  const want = n0.slice(); [want[drops[0]], want[drops[1]]] = [want[drops[1]], want[drops[0]]]; // wait for the SETTLED order, not the first change (the list redraws more than once)
  await page.waitForFunction((w) => [...document.querySelectorAll('.v-rute [data-slot=left] .dy-backlist .stop .smain b')].map((b) => b.textContent).join('|') === w, want.join('|'));
  const n1 = await names();
  expect(n1[drops[0]] === n0[drops[1]] && n1[drops[1]] === n0[drops[0]] && n1[0] === n0[0], 'the two drop-offs swapped: ' + JSON.stringify(n1));
  expect(await outRoute() === out0, 'the departure route is untouched by the edit');
  // vehicle: another bus drives the same travelers home
  const spare = await page.evaluate(() => { const S = window.__toma.store, busy = new Set(S.all('leg', (l) => l.kind === 'back').map((l) => l.vehicleId)); return S.all('vehicle').find((v) => !busy.has(v.id)).id; });
  const riders = await page.evaluate(() => window.__toma.store.all('passenger', (p) => p.vehicleId === 'veh_1').length);
  await left.locator('.vcard[data-veh=veh_1]').click({ button: 'right' });
  await page.locator('.ctx .ctx-row', { hasText: 'Promeni vozilo' }).click();
  await page.locator(`.dy-change [data-to="${spare}"]`).click();
  await page.waitForFunction((v) => window.__toma.store.all('leg', (l) => l.kind === 'back' && l.vehicleId === v && l.paxOf === 'veh_1').length === 1, spare);
  const card = left.locator(`.vcard[data-veh="${spare}"]:not(.idle)`); await card.waitFor();
  await page.waitForFunction(([sel, n]) => document.querySelector(sel)?.innerText.startsWith(n), [`.vcard[data-veh="${spare}"]:not(.idle) .vload b`, String(riders)]).catch(() => {}); // the load figure is drawn a moment after the card
  expect((await card.locator('.vload b').innerText()).startsWith(String(riders)), `the other bus carries the same ${riders} travelers: ` + await card.locator('.vload b').innerText());
  expect(await page.evaluate(() => window.__toma.store.all('passenger', (p) => p.vehicleId === 'veh_1').length) === riders, 'nobody was reassigned on the departure');
  // the driver's sheet for the way home
  await left.locator(`.vcard[data-veh="${spare}"]`).click();
  await left.locator('.dy-backlist [data-send]').click();
  await page.locator('.send-sheet').getByRole('button', { name: 'Kopiraj link' }).click();
  await page.waitForFunction(async () => /\/v\.html#d=1\.[\w-]+$/.test(await navigator.clipboard.readText()));
  const pkg = await page.evaluate(async () => { const S = await import('./src/share.js'); return S.decodePkg((await navigator.clipboard.readText()).split('#d=')[1]); });
  expect(pkg.k === 'drv' && pkg.date === '2026-12-13' && pkg.id.endsWith('.b') && pkg.s[0][0] === 'p' && /Hotel/.test(pkg.s[0][1]) && pkg.s[0][7].length === riders && pkg.s.at(-1)[0] === 'd', 'the return has its own driver sheet, dated the return day, boarding at the hotel: ' + JSON.stringify(pkg.s.map((s) => [s[0], s[1], s[7].length, s[8]])));
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const vp = await ctx.newPage(); await vp.goto(link); await vp.locator('.vw-stop').first().waitFor();
  const seen = await vp.evaluate(() => ({ stops: document.querySelectorAll('.vw-stop').length, first: document.querySelector('.vw-stop').textContent, all: document.body.innerText }));
  expect(seen.stops === pkg.s.length && /Hotel/.test(seen.first) && seen.all.includes('13.'), 'the driver opens the way home: ' + seen.first.slice(0, 80));
  const dropRows = await vp.locator('.vw-stop.drop').evaluateAll((l) => l.map((x) => ({ n: x.querySelector('.vw-n').textContent.trim(), text: x.querySelector('.vw-m').textContent })));
  expect(dropRows.length >= 2 && dropRows.map((d) => d.n).join('') === dropRows.map((_, i) => i + 1).join('') && dropRows.every((d, i) => pkg.s.filter((s) => s[0] === 'd')[i][2] && d.text.includes(pkg.s.filter((s) => s[0] === 'd')[i][2])), 'drop-offs are numbered and say where they are (QA): ' + JSON.stringify(dropRows));
  await vp.close();
  await page.keyboard.press('Escape');
  // out of date
  expect(await left.locator('[data-dy-stale]').count() === 0, 'not out of date yet');
  await page.evaluate(() => { const S = window.__toma.store, r = S.all('route').find((x) => x.stops.filter((s) => s.kind === 'pickup').length > 1), st = [...r.stops]; [st[0], st[1]] = [st[1], st[0]]; S.update(r.id, { stops: st }); });
  await left.locator('[data-dy-stale]').waitFor();
  await ready(page, '#/pregled');
  await page.waitForFunction(() => document.querySelector('[data-program] [data-day-row="2"] [data-day-tag]')?.innerText === 'proveri', null, { timeout: 5000 }).catch(() => {}); // (the day row is drawn a moment after the screen: one built run read it too early)
  expect((await page.locator('[data-program] [data-day-row="2"] [data-day-tag]').innerText()) === 'proveri', 'Pregled says the return needs a look');
  await page.locator('[data-program] [data-day-row="2"]').click();
  await left.locator('[data-dy-stale] [data-act=remakeReturn]').click();
  await page.locator('.sheet').getByRole('button', { name: 'Napravi ponovo' }).click();
  await page.waitForFunction(() => !document.querySelector('.v-rute [data-slot=left] [data-dy-stale]') && document.querySelector('.v-rute [data-slot=left] .vcard[data-veh=veh_1]:not(.idle)'));
  expect((await legs(page, 'back')).every((l) => l.paxOf === l.vehicleId), 'made again from the departure');
  // trip details point at Rute
  await ready(page, '#/pregled');
  await page.evaluate(async () => (await import('./src/views/trip.js')).tripSheet?.());
  if (await page.locator('.trip-sheet').count()) expect(await page.locator('.trip-sheet [data-return-from]').count() === 1 && await page.locator('.trip-sheet [data-f=returnTime]').isHidden(), 'trip details: the return time comes from Rute');
});

await t('days (6.4) layout, upright tablet 768×1024 and a ten-day trip: the strip takes its own row, the title is never squeezed, the chosen day is in view', { viewport: { width: 768, height: 1024 } }, async (page) => {
  await ready(page);
  const m = () => page.evaluate(() => { const h1 = document.querySelector('.v-rute .vh h1'), s = document.querySelector('.v-rute .dy-seg').getBoundingClientRect(), a = document.querySelector('.v-rute .vh-a').getBoundingClientRect(); return { h1: h1.scrollWidth <= h1.clientWidth + 1 && h1.getBoundingClientRect().width > 60, ownRow: s.top >= a.bottom - 1, scroll: document.documentElement.scrollWidth - innerWidth }; });
  let x = await m();
  expect(x.h1 && x.ownRow && x.scroll <= 0, 'upright tablet: ' + JSON.stringify(x));
  await page.evaluate(() => { const S = window.__toma.store; S.update(S.all('plan')[0].id, { returnDate: '2026-12-20' }); });
  await page.waitForFunction(() => document.querySelectorAll('.v-rute .dy-seg button').length === 10);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.locator('.v-rute [data-day="9"]').evaluate((b) => b.click());
  await page.waitForFunction(() => document.querySelector('.v-rute .dy-seg button.on')?.dataset.day === '9');
  const y = await page.evaluate(() => { const h1 = document.querySelector('.v-rute .vh h1').getBoundingClientRect(), seg = document.querySelector('.v-rute .dy-seg'), s = seg.getBoundingClientRect(), on = seg.querySelector('.on').getBoundingClientRect(), a = document.querySelector('.v-rute .vh-a').getBoundingClientRect(); return { h1: Math.round(h1.width), scrolls: seg.scrollWidth > seg.clientWidth, onSeen: on.left >= s.left - 1 && on.right <= s.right + 1, fits: a.right <= innerWidth + 1 && s.right <= a.left + 1, page: document.documentElement.scrollWidth - innerWidth }; });
  expect(y.h1 > 60 && y.onSeen && y.fits && y.page <= 0, 'ten days at 1024: the strip scrolls inside the header, the chosen day is in view: ' + JSON.stringify(y));
});

for (const [name, vp] of [['tablet 1024×768', { width: 1024, height: 768 }], ['desktop 1440×900', { width: 1440, height: 900 }]]) {
  await t(`days (6.4) layout, ${name}, dark: the day strip sits in the header, nothing overflows, the chosen day reads`, { viewport: vp, colorScheme: 'dark' }, async (page) => {
    await page.addInitScript(() => { localStorage.setItem('toma-theme', JSON.stringify('dark')); });
    await ready(page);
    const m = await page.evaluate(() => { const vh = document.querySelector('.v-rute .vh').getBoundingClientRect(), s = document.querySelector('.v-rute .dy-seg').getBoundingClientRect(), a = document.querySelector('.v-rute .vh-a').getBoundingClientRect(), tt = document.querySelector('.v-rute .vh-t').getBoundingClientRect(); return { inHeader: s.top >= vh.top && s.bottom <= vh.bottom + 1, between: s.left >= tt.left && s.right <= a.left + 1, fits: a.right <= innerWidth + 1, scroll: document.documentElement.scrollWidth - innerWidth }; });
    expect(m.inHeader && m.between && m.fits && m.scroll <= 0, 'strip between the title and the buttons: ' + JSON.stringify(m));
    const seg = await page.locator('.v-rute .dy-seg').evaluate((s) => { const on = getComputedStyle(s.querySelector('.on')), off = getComputedStyle(s.querySelector('button:not(.on)')); return { on: on.boxShadow, off: off.boxShadow, c: on.color !== off.color }; });
    expect(seg.on !== seg.off && seg.on !== 'none' && seg.c, 'the chosen day stands out in dark: ' + JSON.stringify(seg));
    await page.locator('.v-rute [data-day="2"]').click();
    await page.locator('.v-rute [data-slot=left] [data-act=makeReturn]').click();
    await page.locator('.v-rute [data-slot=left] .vcard[data-veh]').first().waitFor();
    const out = await page.evaluate(() => [...document.querySelectorAll('.v-rute [data-slot=left] *')].filter((x) => x.getBoundingClientRect().right > document.querySelector('.v-rute [data-pane=left]').getBoundingClientRect().right + 1).length);
    expect(out === 0, 'the return list fits its pane');
  });
}

await t('days (6.4): a trip without a return date is one day — no strip, no programme card, Rute as before', { ...DESK }, async (page) => {
  await ready(page);
  await page.evaluate(() => { const S = window.__toma.store; S.update(S.all('plan')[0].id, { returnDate: '' }); });
  await page.waitForFunction(() => !document.querySelector('.v-rute .dy-seg'));
  expect(await page.locator('.v-rute .days').isHidden() && await page.locator('[data-act=optimize]').isEnabled() && await page.locator('.v-rute .vcard').count() > 0, 'no strip; the screen is the departure');
  expect((await page.locator('.v-rute [data-slot=sub]').innerText()).includes('Zlatibor'), 'the header is the trip, as before');
  await ready(page, '#/pregled');
  expect(await page.locator('[data-program]').count() === 0, 'no programme card for a one-day trip');
});

await t('QA (6.4 review): moving a stop moves that stop even when an earlier place has no location; on the way home a rest stop cannot become the last stop', { ...DESK }, async (page) => {
  await ready(page);
  // departure day: the first pickup place of V1 loses its location, so it is not listed — the stored list still has it
  const before = await page.evaluate(() => { const S = window.__toma.store, r = S.all('route').find((x) => x.vehicleId === 'veh_1'); S.update(r.stops[0].ref, { lat: null, lng: null }); return r.stops.map((s) => s.kind); });
  expect(before.join() === 'pickup,pickup,rest,drop', 'sample route of V1: ' + before);
  const left = page.locator('.v-rute [data-slot=left]');
  await left.locator('.vcard[data-veh=veh_1]').click();
  await page.waitForFunction(() => document.querySelectorAll('.v-rute [data-slot=left] .stops .stop').length === 3);
  await left.locator('.stops .stop.rest').click({ button: 'right' });
  await page.locator('.ctx .ctx-row', { hasText: 'Pomeri ranije' }).click();
  await page.waitForFunction((was) => window.__toma.store.all('route').find((x) => x.vehicleId === 'veh_1').stops.map((s) => s.kind).join() !== was, before.join());
  const after = await page.evaluate(() => window.__toma.store.all('route').find((x) => x.vehicleId === 'veh_1').stops.map((s) => s.kind));
  expect(after.join() === 'pickup,rest,pickup,drop', 'the rest stop moved one place earlier (the old code moved the pickup above the hidden one instead): ' + after);
  // way home
  await page.evaluate(() => { const S = window.__toma.store, r = S.all('route').find((x) => x.vehicleId === 'veh_1'); S.update(r.stops[0].ref, { lat: 45.2551, lng: 19.8452 }); });
  await page.locator('.v-rute [data-day="2"]').click();
  await left.locator('[data-act=makeReturn]').click();
  await left.locator('.vcard[data-veh=veh_1]').click();
  await left.locator('.dy-backlist').waitFor();
  const kinds = await page.evaluate(() => window.__toma.store.all('leg', (l) => l.kind === 'back' && l.vehicleId === 'veh_1')[0].stops.map((s) => s.kind));
  const lastDrop = left.locator('.dy-backlist .stop').last();
  await lastDrop.click({ button: 'right' });
  const upOff = await page.locator('.ctx .ctx-row', { hasText: 'Pomeri ranije' }).isDisabled();
  await page.keyboard.press('Escape'); await pickV1(page);
  expect(kinds.at(-2) === 'rest' ? upOff : true, 'the last drop-off cannot swap with a rest stop before it: ' + kinds);
  await left.locator('.dy-backlist .stop.rest').click({ button: 'right' });
  const restDown = await page.locator('.ctx .ctx-row', { hasText: 'Pomeri kasnije' }).isDisabled();
  await page.keyboard.press('Escape');
  expect(kinds.at(-2) === 'rest' ? restDown : true, 'a rest stop cannot be moved to the end');
});

await t('QA (6.4 review): day trips follow the trip when its dates move; a day trip left outside the trip is removed with an undo', { ...DESK }, async (page) => {
  await ready(page, '#/pregled');
  await page.evaluate(() => { const S = window.__toma.store; S.create('leg', { kind: 'trip', date: '2026-12-12', name: 'Sirogojno', start: '09:30', hotelId: 'htl_kosa', places: [], groupIds: [], vehicleIds: [] }); });
  const save = async (d, r) => { await page.evaluate(async () => (await import('./src/views/trip.js')).tripSheet()); const f = page.locator('.trip-sheet'); await f.waitFor(); await f.locator('[data-f=date]').fill(d); await f.locator('[data-f=returnDate]').fill(r); await f.getByRole('button', { name: 'Sačuvaj' }).click(); await f.waitFor({ state: 'detached' }); };
  await save('2026-12-18', '2026-12-20');
  expect((await legs(page, 'trip'))[0].date === '2026-12-19', 'a week later: the day trip is still on the second day');
  await page.waitForFunction(() => /Izlet/.test(document.querySelector('[data-program] [data-day-row="1"]')?.textContent || ''));
  await save('2026-12-18', '2026-12-19');
  expect((await legs(page, 'trip')).length === 0, 'a two-day trip has no day in between: the day trip is removed');
  await page.locator('.toast', { hasText: 'van datuma' }).getByRole('button', { name: 'Poništi' }).click();
  expect((await legs(page, 'trip')).length === 1, 'undo brings it back');
});

await t('desktop: Alt+↑ / Alt+↓ move the selected stop (the menu shows these keys — the old code ignored them)', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/rute'); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(500);
  const left = page.locator('.v-rute [data-slot=left]');
  await left.locator('.vcard[data-veh=veh_1]').click();
  await page.waitForFunction(() => document.querySelectorAll('.v-rute [data-slot=left] .stops .stop').length >= 3);
  const kinds = () => page.evaluate(() => window.__toma.store.all('route').find((x) => x.vehicleId === 'veh_1').stops.map((s) => s.kind).join());
  const before = await kinds();
  await left.locator('.stops .stop.rest').click(); await page.waitForTimeout(200);
  await page.keyboard.press('Alt+ArrowUp'); await page.waitForTimeout(400);
  const after = await kinds();
  expect(before !== after && /pickup,rest,/.test(after.replace('pickup,pickup,rest', 'pickup,rest')), `the rest stop moved up: ${before} -> ${after}`);
});
