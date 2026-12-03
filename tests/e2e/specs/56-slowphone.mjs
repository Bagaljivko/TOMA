// Slow phone (QA2): start-up and screen changes on a 6× slower CPU (CDP Emulation.setCPUThrottlingRate), and a leak check — DOM nodes and
// event listeners do not keep growing over rounds through EVERY screen the router knows, nor over opening / closing the full-screen
// connection map and the command palette. Budgets come from measured baselines (docs/TESTING.md, "Slow phone") with headroom;
// the measured numbers are printed in every failure.
import { t, expect, PHONE, ROOT, srv } from '../lib.mjs';
import { routes } from '../chaos.mjs';
import { finger } from '../finger.mjs';
import { knownBug } from '../known.mjs';

const RATE = 6;
const PH = { ...PHONE, viewport: { width: 390, height: 844 } }; // QA2 phone size
export const BUDGET = { startMs: 3500, firstMs: 900, screenMs: 800, screenMedianMs: 300 }; // baselines 2026-12-03 at 6×: start 0.9–1.3 s; first visit slowest ~320 ms (Sobe); coming back slowest ~290 ms (Rute), median ~60 ms. A planted ~100 ms (1×) render in Sobe → 970 ms first visit: caught
const ALL = routes(ROOT);
const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
/** In the page: change the address and time until the new screen is shown, has content, and two frames have been painted. */
const timeTo = (page, h) => page.evaluate(async (h) => {
  const name = h.slice(2).split('/')[0], t0 = performance.now();
  location.hash = h;
  const ready = () => { const s = document.querySelector(`#views .v-${name}`); return s && !s.hidden && s.textContent.trim().length > 20; };
  while (!ready()) { await new Promise((r) => requestAnimationFrame(r)); if (performance.now() - t0 > 15000) return -1; }
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return Math.round(performance.now() - t0);
}, h);

await t(`slow phone (${RATE}× CPU): the app starts (first screen drawn) within budget — median of three cold starts`, { ...PH, serial: true }, async (page, ctx) => {
  const runs = [];
  for (let i = 0; i < 3; i++) {
    const p = i ? await ctx.newPage() : page;
    if (i) { await p.evaluate(() => indexedDB.databases?.().then((l) => Promise.all(l.map((d) => new Promise((r) => { const q = indexedDB.deleteDatabase(d.name); q.onsuccess = q.onerror = q.onblocked = r; }))))).catch(() => {}); }
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
    const t0 = Date.now();
    await p.goto(srv.base + '#/pregled'); await p.locator('.dash-hero').waitFor({ timeout: 20000 });
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    runs.push(Date.now() - t0);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    if (i) await p.close();
  }
  expect(med(runs) <= BUDGET.startMs, `start-up at ${RATE}× takes ${med(runs)} ms (runs ${runs.join(', ')}), budget ${BUDGET.startMs} ms`);
});

await t(`slow phone (${RATE}× CPU): every screen the router knows opens within budget the first time (mount + full drawing) and when you come back`, { ...PH, serial: true }, async (page) => {
  const cdp = await page.context().newCDPSession(page);
  await page.goto(srv.base + '#/pregled'); await page.locator('.dash-hero').waitFor(); await page.waitForTimeout(300);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
  const first = {}, again = {};
  for (const h of ALL) { await timeTo(page, '#/pregled'); await page.waitForTimeout(150); first[h] = await timeTo(page, h); } // first visit: the screen is built and drawn
  for (const h of ALL) { await timeTo(page, '#/pregled'); await page.waitForTimeout(150); again[h] = await timeTo(page, h); } // coming back (main tabs may keep their drawing)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const over = (o, ms) => Object.entries(o).filter(([, v]) => v < 0 || v > ms);
  expect(!over(first, BUDGET.firstMs).length, `slow first visit at ${RATE}× (budget ${BUDGET.firstMs} ms): ${JSON.stringify(over(first, BUDGET.firstMs))} — all: ${JSON.stringify(first)}`);
  expect(!over(again, BUDGET.screenMs).length, `slow screen change at ${RATE}× (budget ${BUDGET.screenMs} ms): ${JSON.stringify(over(again, BUDGET.screenMs))} — all: ${JSON.stringify(again)}`);
  const m = med(Object.values(again));
  expect(m <= BUDGET.screenMedianMs, `median screen change at ${RATE}× is ${m} ms, budget ${BUDGET.screenMedianMs} ms — all: ${JSON.stringify(again)}`);
});

const metricsOf = async (page) => {
  const cdp = await page.context().newCDPSession(page); await cdp.send('Performance.enable');
  return async () => { await page.waitForTimeout(400); await cdp.send('HeapProfiler.collectGarbage'); const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value])); return { nodes: m.Nodes, listeners: m.JSEventListeners }; };
};
const grew = (x, y, n) => y.nodes - x.nodes > Math.max(60, x.nodes * 0.03) || y.listeners - x.listeners > n;

await t('leaks — every screen: six rounds through every screen the router knows, and the command palette opened and closed ten times, do not keep adding DOM nodes or event listeners', { ...PH, serial: true }, async (page) => {
  const metrics = await metricsOf(page);
  await page.goto(srv.base + '#/pregled'); await page.locator('.dash-hero').waitFor();
  const screens = async (n) => { for (let i = 0; i < n; i++) for (const h of [...ALL, '#/pregled']) await timeTo(page, h); };
  await screens(2); const a = await metrics(); await screens(4); const b = await metrics();
  expect(!grew(a, b, 20), `screen rounds keep growing: after 2 rounds ${JSON.stringify(a)}, after 6 ${JSON.stringify(b)}`);
  const pal = async (n) => { for (let i = 0; i < n; i++) { await page.keyboard.press('Control+K'); await page.locator('.palette').waitFor(); await page.keyboard.press('Escape'); await page.locator('.sheet-back').waitFor({ state: 'detached' }); } };
  await pal(2); const e = await metrics(); await pal(8); const g = await metrics();
  expect(!grew(e, g, 6), `opening and closing the palette 8 times keeps growing: ${JSON.stringify(e)} → ${JSON.stringify(g)}`);
});

await t('leaks — the full-screen connection map: opening and closing it (real taps) eight times does not keep adding DOM nodes or event listeners', { ...PH, serial: true }, async (page) => {
  const metrics = await metricsOf(page), f = finger(page);
  await page.goto(srv.base + '#/podesavanja/povezivanja'); await page.locator('.v-podesavanja [data-cn-open]').waitFor();
  const map = async (n) => {
    for (let i = 0; i < n; i++) {
      await f.tap(page.locator('.v-podesavanja [data-cn-open]')); await page.locator('.cn-ov').waitFor();
      await f.tap(page.locator('.cn-ov [data-cn-close]')); await page.locator('.cn-ov').waitFor({ state: 'detached' });
    }
  };
  await map(2); const c = await metrics(); await map(8); const d = await metrics();
  await knownBug('QA2-B1', () => expect(!grew(c, d, 6), `opening and closing the connection map 8 times keeps growing: ${JSON.stringify(c)} → ${JSON.stringify(d)}`), { match: /connection map 8 times keeps growing/ });
});
