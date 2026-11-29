// Guide share (plan 3c): 'List za vodiča' from the group — an encrypted file on the planner's Drive, the key only in the
// link, the same link after updates, revoke, expiry — and the guide's page (no sign-in) with stops, head count, travelers
// and emergency details. A fake Drive stands in for Google; nothing real is called.
/* eslint-disable no-unused-vars */
import { t, expect, srv, browser, DESK, PHONE, createFakeDrive, installDrive } from '../lib.mjs';
import { GOOGLE_API_KEY } from '../../../src/config.js';

const signedIn = (dev) => `localStorage.setItem('toma-google', JSON.stringify({ connected: true, email: 'ana.test@example.com', name: 'Ana', userId: '1234' })); localStorage.setItem('toma-google-token', JSON.stringify({ t: 'at-${dev}', exp: Date.now() + 864e5 }));`;
async function planner(d, { connected = true } = {}) {
  const ctx = await browser.newContext({ ...DESK, serviceWorkers: 'block' });
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  await ctx.route('https://script.google.com/**', (r) => r.abort());
  await installDrive(ctx, d, 'planner');
  if (connected) await ctx.addInitScript(signedIn('planner'));
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(srv.base + '#/grupe/grp_skola'); await page.waitForFunction(() => window.__toma?.store.all('plan').length);
  return { ctx, page, errs };
}
async function phone(d) {
  const ctx = await browser.newContext({ ...PHONE, serviceWorkers: 'block' });
  await installDrive(ctx, d, 'guide-phone');
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs };
}
const open = async (page, url) => { await page.goto('about:blank'); await page.goto(url); };

await t('guide share (3c): the planner makes the list — an encrypted file on Drive, key only in the link; the guide opens it without signing in: stops, head count, travelers, emergency details with the parent as a call button', { ...DESK }, async () => {
  const d = createFakeDrive();
  const P = await planner(d);
  const health = await P.page.evaluate(() => { const S = window.__toma.store; const p = S.all('passenger', (x) => x.groupId === 'grp_skola' && x.roomId && x.vehicleId)[0]; S.update(p.id, { health: 'alergija na orašaste plodove · nosi EpiPen', guardianName: 'Jelena Probna', guardianPhone: '+381 64 555 1234', phone: '+381 63 000 1111', docNo: 'DOK-778899' }); return { name: `${p.firstName} ${p.lastName}`, room: String(S.get(p.roomId).number) }; });
  const inside = await P.page.evaluate(async () => { const S = await import('./src/share.js'); const o = S.guidePackage('grp_skola'); const others = window.__toma.store.all('passenger', (x) => x.groupId !== 'grp_skola').map((x) => x.lastName); return { json: JSON.stringify(o), n: o.p.length, mine: window.__toma.store.all('passenger', (x) => x.groupId === 'grp_skola').length, foreign: o.p.filter((r) => !window.__toma.store.all('passenger', (x) => x.groupId === 'grp_skola').some((x) => `${x.firstName} ${x.lastName}` === r[0])).length }; });
  expect(inside.n === inside.mine && inside.foreign === 0, 'only this group\'s travelers: ' + inside.n + '/' + inside.mine);
  expect(!inside.json.includes('000 1111') && !inside.json.includes('DOK-778899') && inside.json.includes('555 1234'), 'the list holds the parent\'s phone, never the traveler\'s own phone or document number');
  await P.page.evaluate(() => { const S = window.__toma.store; S.all('passenger', (x) => x.groupId === 'grp_skola' && !x.health && !(x.tags || []).length).slice(0, 6).forEach((p) => S.update(p.id, { health: 'alergija na gluten' })); }); // more allergies than the short list has rows
  await P.page.locator('[data-act=guideLink]').click();
  const sh = P.page.locator('.gl-sheet'); await sh.waitFor();
  await sh.locator('[data-act=glMake]').click();
  await sh.locator('[data-qr] svg').waitFor({ timeout: 8000 });
  const files = d.deviceFiles();
  expect(await sh.locator('[data-act=glRevoke]').evaluate((b) => !b.classList.contains('btn')), 'designer: "Opozovi link" is a quiet text button, not a second big button');
  expect(files.length === 1 && files[0].public === true, 'one file on Drive, shared by link');
  const raw = files[0].body.toString('latin1');
  expect(!raw.includes('Probna') && !raw.includes('EpiPen') && !raw.includes('555 1234') && !raw.includes('Zlatibor'), 'the file is unreadable without the key');
  await sh.getByRole('button', { name: 'Kopiraj link' }).click();
  const link = await P.page.evaluate(() => navigator.clipboard.readText());
  expect(new RegExp(`/v\\.html#g=1\\.${files[0].id}\\.[\\w-]{43}$`).test(link), 'link = file + key after #: ' + link.replace(/\.[\w-]{43}$/, '.<key>'));
  const stored = await P.page.evaluate(() => window.__toma.store.get('grp_skola').guideLink);
  expect(stored?.id === files[0].id && link.endsWith(stored.k), 'the planner keeps the file + key with the group (to update the same link)');

  // the guide's phone: no Google sign-in at all
  const G = await phone(d);
  await open(G.page, link);
  await G.page.locator('.vw-stop').first().waitFor({ timeout: 8000 });
  const read = d.reads.at(-1);
  expect(read.key === GOOGLE_API_KEY && read.found && /\/v\.html$/.test(read.referer) && !read.referer.includes('#'), 'read with the browser key, page address sent without the part after #: ' + JSON.stringify(read));
  const dz = await G.page.evaluate(() => ({ calls: [...document.querySelectorAll('.vw-calls .btn')].map((b) => Math.round(b.getBoundingClientRect().height)), flagged: document.querySelectorAll('.gd-list .gd-row .tag.warn').length, head: Math.round(document.querySelector('.vw-top').getBoundingClientRect().height) }));
  expect(dz.calls.length >= 1 && dz.calls.every((h) => h >= 44), 'designer: call buttons are full touch size: ' + dz.calls);
  expect(dz.flagged >= 7, 'designer: every traveler with an allergy is on the first screen, not hidden behind "još N": ' + dz.flagged);
  expect(dz.head <= 34, 'designer: the top line stays on one line: ' + dz.head);
  const body = await G.page.locator('#vw').innerText();
  expect(body.includes('Zlatibor') && /vodič/i.test(body) && body.includes('OŠ „Vuk Karadžić“'), 'trip, group, guide');
  expect(await G.page.locator('.vw-stop [data-count]').count() >= 1, 'head count on the pickup stop');
  await G.page.locator('[data-act=allPax]').click();
  const list = G.page.locator('.gd-all'); await list.waitFor();
  await list.locator('[data-q]').fill(health.name.split(' ')[1]);
  await list.locator('.vw-pax', { hasText: health.name }).first().click();
  const det = G.page.locator('.gd-pax'); await det.waitFor();
  const hz = await det.evaluate((x) => { const n = x.querySelector('.note.warn'), c = x.querySelector('.gd-call a'); return { size: parseFloat(getComputedStyle(n).fontSize), same: getComputedStyle(n).color === getComputedStyle(x.querySelector('.gd-call b')).color, call: Math.round(c.getBoundingClientRect().height) }; });
  expect(hz.size >= 16 && hz.same, 'designer: the health note is large and in the text colour (readable in bad light): ' + JSON.stringify(hz));
  expect(hz.call >= 44, 'designer: "Pozovi" is full touch size: ' + hz.call);
  const dt = await det.innerText();
  expect(dt.includes('EpiPen') && dt.includes('Jelena Probna') && dt.includes(health.room), 'health note, parent, room: ' + dt.slice(0, 200));
  expect(!dt.includes('555 1234') && await det.locator('a[href="tel:+381645551234"]').count() === 1, 'the parent is a call button — the number itself is not shown');
  const all = await G.page.evaluate(() => JSON.stringify(Object.entries(localStorage)));
  expect(!all.includes('000 1111') && !all.includes('DOK-778899'), 'the traveler\'s own phone and document number never reach the guide');
  expect(P.errs.length + G.errs.length === 0, 'no page errors: ' + [...P.errs, ...G.errs].join(' | '));
  await P.ctx.close(); await G.ctx.close();
});

await t('guide share: the same link after a change (Ažuriraj), still readable when Drive is unreachable, gone everywhere after Opozovi', { ...DESK }, async () => {
  const d = createFakeDrive();
  const P = await planner(d);
  await P.page.locator('[data-act=guideLink]').click();
  const sh = P.page.locator('.gl-sheet'); await sh.waitFor();
  await sh.locator('[data-act=glMake]').click(); await sh.locator('[data-qr] svg').waitFor({ timeout: 8000 });
  const link1 = await P.page.evaluate(() => { const g = window.__toma.store.get('grp_skola').guideLink; return location.origin + location.pathname.replace(/[^/]*$/, '') + 'v.html#g=1.' + g.id + '.' + g.k; });
  const G = await phone(d);
  await open(G.page, link1); await G.page.locator('.vw-stop').first().waitFor({ timeout: 8000 });
  // the plan changes → the sheet says so → Ažuriraj keeps the link
  await P.page.keyboard.press('Escape');
  await P.page.evaluate(() => { const S = window.__toma.store; S.update(S.all('plan')[0].id, { name: 'Zlatibor — novi naziv' }); });
  await P.page.locator('[data-act=guideLink]').click(); await sh.waitFor();
  await sh.locator('[data-stale]').waitFor();
  const before = d.deviceFiles()[0].body.length ? d.deviceFiles()[0].body.toString('base64') : '';
  await sh.locator('[data-act=glUpdate]').click();
  await sh.locator('[data-stale]').waitFor({ state: 'detached', timeout: 8000 });
  expect(d.deviceFiles().length === 1 && d.deviceFiles()[0].body.toString('base64') !== before, 'the same file, new content');
  const link2 = await P.page.evaluate(() => { const g = window.__toma.store.get('grp_skola').guideLink; return 'v.html#g=1.' + g.id + '.' + g.k; });
  expect(link1.endsWith(link2), 'the link did not change');
  await G.page.reload(); await G.page.locator('h1', { hasText: 'novi naziv' }).waitFor({ timeout: 8000 });
  // Drive unreachable: the stored copy still opens
  d.fail = (dev) => (dev === 'guide-phone' ? 503 : 0);
  await G.page.reload(); await G.page.locator('h1', { hasText: 'novi naziv' }).waitFor({ timeout: 8000 });
  d.fail = null;
  // revoke
  await sh.locator('[data-act=glRevoke]').click();
  await P.page.locator('.sheet').last().getByRole('button', { name: 'Opozovi' }).click();
  await P.page.waitForFunction(() => !window.__toma.store.get('grp_skola').guideLink);
  expect(d.deviceFiles().length === 0, 'the file is gone from Drive');
  await G.page.reload();
  await G.page.locator('.vw-empty', { hasText: 'opozvan' }).waitFor({ timeout: 8000 });
  expect(await G.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('toma-view-pkg-') || k.startsWith('toma-view-count-')).length) === 0, 'nothing left on the guide\'s phone');
  await P.ctx.close(); await G.ctx.close();
});

await t('guide share: without Google the sheet explains and offers to connect; a wrong key or a forged file shows a clear message and runs no code', { ...DESK }, async () => {
  const d = createFakeDrive();
  const N = await planner(d, { connected: false });
  await N.page.locator('[data-act=guideLink]').click();
  const sh = N.page.locator('.gl-sheet'); await sh.waitFor();
  expect(await sh.locator('[data-act=glConnect]').count() === 1 && await sh.locator('[data-act=glMake]').count() === 0, 'asks to connect Google Drive first');
  // a forged file: valid encryption, hostile content
  const forged = await N.page.evaluate(async () => {
    const S = await import('./src/share.js'), key = S.newKey(), x = '<img src=x onerror="window.__pwned=1">';
    const bytes = await S.sealPkg({ v: 1, k: 'gd', id: 'evil', at: 1, exp: '2099-01-01', trip: x, date: '2099-01-01', grp: x, gn: x, s: [['p', x, x, x, 44, 20, 330, [x], 0, x]], h: [x, x, x, 43, 19, '13:00', x], p: [[x, 14, x, x, x, x, '+381 64 1', 'a']], d: [[x, x, x]] }, key);
    return { key, b64: btoa(String.fromCharCode(...bytes)) };
  });
  d.files.set('forgedfile', { id: 'forgedfile', name: 'x', public: true, body: Buffer.from(forged.b64, 'base64'), modifiedTime: d.tick() });
  const G = await phone(d);
  await open(G.page, srv.base + 'v.html#g=1.forgedfile.' + forged.key);
  await G.page.locator('.vw-stop').first().waitFor({ timeout: 8000 });
  await G.page.locator('[data-act=allPax]').click(); await G.page.locator('.gd-all .vw-pax').first().click(); await G.page.locator('.gd-pax').waitFor(); await G.page.waitForTimeout(300);
  expect(await G.page.evaluate(() => !window.__pwned && !document.querySelector('img[onerror]')), 'a forged list runs no code');
  await open(G.page, srv.base + 'v.html#g=1.forgedfile.' + 'A'.repeat(43));
  await G.page.locator('.vw-empty').waitFor({ timeout: 8000 });
  expect(/nije ispravan/.test(await G.page.locator('.vw-empty').innerText()), 'wrong key: a clear message');
  await N.ctx.close(); await G.ctx.close();
});
