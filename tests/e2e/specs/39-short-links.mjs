// v0.62 — the parents' page as a SHORT link: a sealed file in the planner's Drive (the sample's folder for sample data), key only after #, updated in place,
// neutral file name, fallback to the self-contained link (#d=) when Drive is missing or sharing is blocked. A fake Drive stands in for Google.
/* eslint-disable no-unused-vars */
import { t, expect, srv, browser, DESK, PHONE, createFakeDrive, installDrive, deviceInit } from '../lib.mjs';

const device = async (d, dev, opts = {}) => {
  const ctx = await browser.newContext({ ...DESK, serviceWorkers: 'block' });
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  await ctx.route('https://script.google.com/**', (r) => r.abort());
  await installDrive(ctx, d, dev); await ctx.addInitScript(deviceInit(dev, opts));
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(dev + ': ' + e.message));
  await page.goto(srv.base + '#/grupe/grp_skola'); await page.waitForFunction(() => window.__toma?.store.all('group').length > 3, null, { timeout: 10000 });
  return { ctx, page, errs };
};
const phone = async (d) => {
  const ctx = await browser.newContext({ ...PHONE, serviceWorkers: 'block' }); await installDrive(ctx, d, 'parent-phone');
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message)); return { ctx, page, errs };
};
const copyLink = async (P, id) => { // opens the parents' sheet of a group and presses "Kopiraj link"
  await P.page.goto(srv.base + `#/grupe/${id}`); await P.page.waitForTimeout(200);
  await P.page.goto(srv.base + `#/grupe/${id}?parents=1`);
  const sh = P.page.locator('.trv-sheet'); await sh.waitFor({ timeout: 10000 });
  await P.page.waitForTimeout(500);
  await sh.locator('.sheet-f .btn.primary').click();
  await P.page.waitForFunction(() => document.querySelector('.toast'), null, { timeout: 4000 }).catch(() => {});
  const url = await P.page.evaluate(() => navigator.clipboard.readText());
  await P.page.keyboard.press('Escape');
  return url;
};
const filesOf = (d) => [...d.files.values()].filter((f) => !f.folder && !f.trashed && f.appProperties?.kind === 'pkg');

await t('short links: the parents\' page is a ~100-character link to a sealed file in the planner\'s Drive — neutral name, nothing readable inside, the phone opens it without signing in; a change updates the SAME link', { ...DESK }, async () => {
  const d = createFakeDrive(), P = await device(d, 'plan6', { demo: true });
  const url = await copyLink(P, 'grp_skola');
  expect(/\/v\.html#t=1\.[\w-]+\.[\w-]{43}$/.test(url) && url.length < 130, 'a short hosted link: ' + url.length + ' ' + url.slice(0, 80));
  const files = filesOf(d);
  expect(files.length === 1 && files[0].public === true, 'one public file on Drive');
  expect(/^toma-[a-z0-9]+\.bin$/.test(files[0].name) && !files[0].description && Object.keys(files[0].appProperties).join() === 'kind', 'a neutral file name and nothing else in its metadata: ' + files[0].name);
  const raw = files[0].body.toString('latin1');
  expect(!/Vuk|Karad|Zlatibor|Super Tours|Putokaz|\+381/.test(raw), 'the file is unreadable without the key');
  const folder = [...d.files.values()].find((f) => f.id === files[0].parent);
  expect(folder?.name === 'TOMA – Primer', 'it lives in the sample\'s folder: ' + folder?.name);
  // the parent's phone opens the short link
  const G = await phone(d);
  await G.page.goto(url); await G.page.waitForFunction(() => document.querySelector('#vw')?.innerText.length > 100, null, { timeout: 10000 });
  expect((await G.page.locator('#vw').innerText()).includes('Zlatibor'), 'the phone shows the trip');
  // a change in the plan: the same link shows the new text after the planner opens the sheet again
  await P.page.evaluate(() => { const s = window.__toma.store; s.update(s.all('plan')[0].id, { destination: 'Kopaonik', name: 'Kopaonik — izmenjeno' }); });
  const url2 = await copyLink(P, 'grp_skola');
  expect(url2 === url && filesOf(d).length === 1, 'the same link, the same single file: ' + (url2 === url));
  await G.page.reload(); await G.page.waitForFunction(() => document.querySelector('#vw')?.innerText.includes('Kopaonik'), null, { timeout: 10000 });
  // a parents' file is not a guide list
  const swapped = url.replace('#t=', '#g=');
  await G.page.goto('about:blank'); await G.page.goto(swapped);
  await G.page.waitForFunction(() => document.querySelector('.vw-empty'), null, { timeout: 10000 });
  expect(P.errs.length + G.errs.length === 0, [...P.errs, ...G.errs].join('|'));
  await P.ctx.close(); await G.ctx.close();
});

await t('short links: without Google, or when link sharing is refused, the link stays self-contained (#d=) and nothing is left on Drive', { ...DESK }, async () => {
  const d = createFakeDrive(), P = await device(d, 'plan7', { demo: true });
  d.noPublic = true;
  const url = await copyLink(P, 'grp_skola');
  expect(/#d=/.test(url) && !/#t=/.test(url), 'the long link when sharing is refused: ' + url.slice(0, 60));
  expect(url.length < 900, 'size budget of the self-contained parents link on the sample: ' + url.length); // fails if the package grows
  expect(filesOf(d).length === 0, 'no file left behind');
  await P.ctx.close();
  const d2 = createFakeDrive(), N = await device(d2, 'plan8', { demo: true, connected: false });
  const url2 = await copyLink(N, 'grp_skola');
  expect(/#d=/.test(url2) && d2.files.size === 0, 'no Drive: the long link, no Drive call');
  await N.ctx.close();
});

await t('short links (QA): a short link made from the sample keeps nothing on the phone', { ...DESK }, async () => {
  const d = createFakeDrive(), P = await device(d, 'plan9', { demo: true });
  const url = await copyLink(P, 'grp_skola');
  const N = await device(createFakeDrive(), 'plan10', { demo: true, connected: false });
  const long = await copyLink(N, 'grp_skola');
  expect(/#t=/.test(url) && /#d=/.test(long), 'a short and a long link for the same group');
  const G = await phone(d);
  await G.page.goto(url); await G.page.waitForFunction(() => document.querySelector('#vw')?.innerText.length > 100, null, { timeout: 10000 });
  expect(await G.page.evaluate(() => Object.keys(localStorage).filter((k) => /^toma-view-pkg-/.test(k)).length) === 0, 'a link made from the sample keeps nothing on the phone');
  expect(P.errs.length + G.errs.length === 0, [...P.errs, ...G.errs].join('|'));
  await P.ctx.close(); await N.ctx.close(); await G.ctx.close();
});

// a real (not sample) planner: the sample records are moved into the real space first (the same way 14-guide does)
const realDevice = async (d, dev, opts = {}) => {
  const P = await device(d, dev, { demo: true, ...opts });
  const sample = await P.page.evaluate(() => window.__toma.store.dump());
  await P.page.evaluate(() => localStorage.setItem('toma-demo', 'false')); await P.page.reload();
  await P.page.waitForFunction(() => window.__toma?.store.all('plan').length);
  await P.page.evaluate(async (recs) => { const S = window.__toma.store; S.restore(recs.filter((r) => !r.deleted)); S.setTrip?.('pln_zlatibor'); await S.flushed?.(); }, sample);
  await P.page.reload(); await P.page.waitForFunction(() => window.__toma?.store.all('group').length > 3, null, { timeout: 10000 });
  return P;
};
await t('short links (QA): on a real phone an older long link from the chat never replaces the live short one', { ...DESK }, async () => {
  const d = createFakeDrive(), P = await realDevice(d, 'plan12');
  const url = await copyLink(P, 'grp_skola');
  const N = await realDevice(createFakeDrive(), 'plan13', { connected: false });
  const long = await copyLink(N, 'grp_skola');
  expect(/#t=/.test(url) && /#d=/.test(long), 'a short and a long link: ' + url.slice(-20) + ' / ' + long.slice(-20));
  const G = await phone(d);
  await G.page.goto(url); await G.page.waitForFunction(() => document.querySelector('#vw')?.innerText.length > 100, null, { timeout: 10000 });
  const kept = () => G.page.evaluate(() => Object.keys(localStorage).filter((k) => /^toma-view-pkg-trv/.test(k)).map((k) => JSON.parse(localStorage.getItem(k))).map((r) => !!r.g));
  expect((await kept()).join() === 'true', 'the phone kept the live copy: ' + await kept());
  await G.page.goto(long); await G.page.reload(); await G.page.waitForFunction(() => document.querySelector('#vw')?.innerText.length > 100, null, { timeout: 10000 });
  expect((await kept()).join() === 'true', 'the old long link did not replace it: ' + await kept());
  await P.ctx.close(); await N.ctx.close(); await G.ctx.close();
});
