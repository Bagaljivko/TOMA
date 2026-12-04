// Chaos / finger pass (QA2): every screen the router knows, on a phone (390×844) and a tablet (1024×768), gets seeded random real-finger input —
// taps, drags, double-taps, two fast taps on different targets, a tap while a sheet is still opening, rotation. After every step:
// no page error, never two sheets of the same kind, no sideways page scroll, never browser full screen; at the end Back / Escape clears every
// overlay and the app still moves between screens. A failure prints the seed, the steps and the command that replays it.
import { t, expect, PHONE, ROOT, srv } from '../lib.mjs';
import { routes, seedOf, chaos, escapeAll, overlays } from '../chaos.mjs';
import { KNOWN, knownBug } from '../known.mjs';

const SIZES = [
  ['phone', { ...PHONE, viewport: { width: 390, height: 844 } }, true],
  ['tablet', { viewport: { width: 1024, height: 768 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }, false],
];
/** A random finger may hit a button that leaves the app on purpose (WhatsApp / Viber share, a map app): no page load may leave the test server —
 *  the navigation is refused (never a real outside site from a test), the app stays where it was. */
const stayInApp = (ctx) => ctx.route((u) => !u.href.startsWith(new URL(srv.base).origin), (r) => (r.request().isNavigationRequest() ? r.fulfill({ status: 204 }) : r.fallback())); // 204: the browser stays where it was (an abort would show an error page); any frame, a popup too
const STEPS = Number(process.env.CHAOS_STEPS) || 14;
const fixed = process.env.CHAOS_SEED && process.env.CHAOS_SEED !== 'random' ? Number(process.env.CHAOS_SEED) : null;

await t('chaos: the screen list is read from the router (main.js NAV/ROUTES + every Settings page) and each one really opens its own screen, not the fallback', { ...PHONE }, async (page) => {
  const list = routes(ROOT);
  expect(list.length >= 15 && list.includes('#/pregled') && list.includes('#/podesavanja/povezivanja'), 'route list: ' + list.join(' '));
  await page.goto(srv.base + '#/pregled'); await page.locator('.dash-hero').waitFor();
  const wrong = [], seen = new Map();
  for (const h of list) {
    await page.evaluate((x) => { location.hash = x; }, h);
    const name = h.slice(2).split('/')[0];
    if (!(await page.locator(`#views .v-${name}:not([hidden])`).waitFor({ timeout: 4000 }).then(() => true, () => false))) wrong.push(h);
    await page.waitForTimeout(80); const text = await page.locator(`#views .v-${name}`).innerText().catch(() => '');
    if (seen.has(text)) wrong.push(`${h} (same screen as ${seen.get(text)})`); else seen.set(text, h); // a sub-page that fell back to its parent shows the same text
  }
  expect(!wrong.length, 'these did not open their own screen: ' + wrong.join(', '));
});

for (const [dev, opts, useBack] of SIZES) for (const home of routes(ROOT)) {
  await t(`chaos (${dev}) ${home}: random finger input never stacks two same sheets, never errors, never spills sideways or goes full screen; Back/Escape clears every overlay; the app still navigates`, opts, async (page, ctx) => {
    const seed = fixed ?? (process.env.CHAOS_SEED === 'random' ? (Math.random() * 2 ** 32) >>> 0 : seedOf(`${dev} ${home}`));
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    ctx.on('page', (p) => { if (p !== page) p.close().catch(() => {}); }); // a window.open (a share / print page) is not the app
    await stayInApp(ctx);
    await page.goto(srv.base + home);
    await page.locator('#views section:not([hidden])').first().waitFor();
    await page.waitForTimeout(400);
    const vp0 = page.viewportSize();
    const where = `seed ${seed} · ${dev} · ${home} — replay: CHAOS_SEED=${seed} node tests/e2e/run.mjs --spec=chaos --only="chaos (${dev}) ${home}:"`;
    const { log, bad } = await chaos(page, { seed, steps: STEPS, home });
    expect(!bad.length, `${bad.join(' · ')} [${where}] after: ${log.slice(-6).join(' → ')}`);
    await page.setViewportSize(vp0); await page.waitForTimeout(200);
    const left = await escapeAll(page, { useBack });
    expect(!left.length, `stuck overlay after Back/Escape: ${left.join(', ')} [${where}] after: ${log.slice(-6).join(' → ')}`);
    const target = home.startsWith('#/sobe') ? '#/grupe' : '#/sobe', view = target.slice(2);
    await page.evaluate((h) => { location.hash = h; }, target);
    const moved = await page.locator(`.v-${view}:not([hidden])`).waitFor({ timeout: 5000 }).then(() => true, () => false);
    expect(moved, `the app no longer navigates (${target} did not show) [${where}] after: ${log.slice(-6).join(' → ')}`);
    expect(!(await overlays(page)).length, `an overlay came back after navigating [${where}]`);
  });
}

// Known bugs a random seed found (tests/e2e/known.mjs): CHAOS_REPLAY=1 replays the exact seed — still there = "known bug", gone = fails until the entry is
// removed. Not in the release gate: a seed replay depends on timing (B2 shows alone 3/3, not always after 40 other tests), and the gate must never flake.
if (process.env.CHAOS_REPLAY === '1') for (const [id, k] of Object.entries(KNOWN).filter(([, x]) => x.chaos)) {
  const { dev, home, seed, steps, match } = k.chaos, opts = SIZES.find(([d]) => d === dev)[1];
  await t(`chaos replay ${id} (${dev}) ${home}, seed ${seed}: ${k.what.slice(0, 90)}`, opts, async (page, ctx) => {
    page.on('dialog', (d) => d.dismiss().catch(() => {})); await stayInApp(ctx);
    await page.goto(srv.base + home); await page.locator('#views section:not([hidden])').first().waitFor(); await page.waitForTimeout(400);
    page.removeAllListeners('pageerror'); // chaos() watches page errors itself and knownBug() lets only the known one through — any other still fails
    await knownBug(id, async () => { const { bad, log } = await chaos(page, { seed, steps, home }); expect(!bad.length, `${bad.join(' · ')} after: ${log.slice(-4).join(' → ')}`); }, { match });
  });
}
