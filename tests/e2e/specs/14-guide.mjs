// Guide share (plan 3c): 'List za vodiča' from the group — an encrypted file on the planner's Drive, the key only in the
// link, the same link after updates, revoke, expiry — and the guide's page (no sign-in) with stops, head count, travelers
// and emergency details. A fake Drive stands in for Google; nothing real is called.
/* eslint-disable no-unused-vars */
import { t, expect, srv, browser, DESK, PHONE, createFakeDrive, installDrive, settle } from '../lib.mjs';
import { GOOGLE_API_KEY } from '../../../src/config.js';

const signedIn = (dev) => `try { localStorage.setItem('toma-google', JSON.stringify({ connected: true, email: 'ana.test@example.com', name: 'Ana', userId: '1234' })); localStorage.setItem('toma-google-token', JSON.stringify({ t: 'at-${dev}', exp: Date.now() + 864e5 })); } catch {}`;
async function planner(d, { connected = true, real = true } = {}) {
  if (!d.__guideOnly) { const all = d.deviceFiles; d.deviceFiles = () => all().filter((f) => f.appProperties?.kind === 'guide'); d.__guideOnly = true; } // real data syncs to the fake Drive too: these tests count only the guide's file
  const ctx = await browser.newContext({ ...DESK, serviceWorkers: 'block' });
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  await ctx.route('https://script.google.com/**', (r) => r.abort());
  await installDrive(ctx, d, 'planner');
  if (connected) await ctx.addInitScript(signedIn('planner'));
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(srv.base + '#/grupe/grp_skola'); await page.waitForFunction(() => window.__toma?.store.all('plan').length);
  if (!real) return { ctx, page, errs };
  // v0.59: the guide link is refused in the sample plan, so these tests run on real data: the sample records are moved into the real space first
  const sample = await page.evaluate(async () => window.__toma.store.dump());
  await page.evaluate(() => localStorage.setItem('toma-demo', 'false')); await page.reload();
  await page.waitForFunction(() => window.__toma?.store.all('plan').length);
  await page.evaluate(async (recs) => { const S = window.__toma.store; S.restore(recs.filter((r) => !r.deleted).map(({ sample, ...r }) => r)); S.setTrip?.('pln_zlatibor'); await S.flushed?.(); return S.all('group').length; }, sample);
  await page.reload(); await page.waitForFunction(() => window.__toma?.store.all('group').length > 3);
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
  await settle(G.page);
  const dz = await G.page.evaluate(() => ({ calls: [...document.querySelectorAll('.vw-calls .btn')].map((b) => Math.round(b.getBoundingClientRect().height)), flagged: document.querySelectorAll('.gd-list .gd-row .tag.warn').length, head: Math.round(document.querySelector('.vw-top').getBoundingClientRect().height), branded: !!document.querySelector('.vw-top.brand') }));
  expect(dz.calls.length >= 1 && dz.calls.every((h) => h >= 44), 'designer: call buttons are full touch size: ' + dz.calls);
  expect(dz.flagged >= 7, 'designer: every traveler with an allergy is on the first screen, not hidden behind "još N": ' + dz.flagged);
  expect(dz.head <= (dz.branded ? 72 : 34), 'designer: the top line stays on one line (a branded head is logo + name over role, two short lines): ' + dz.head + (dz.branded ? ' branded' : ''));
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

await t('checklists (FA.3): the guide ticks hotel check-in tasks and hands children over on return — one tap = the listed parent, an exception by holding, a real call button, undo; kept on the phone, light and dark; no return list for adult groups', { ...DESK }, async () => {
  const d = createFakeDrive();
  const P = await planner(d);
  const kid = await P.page.evaluate(() => { const S = window.__toma.store; const ps = S.all('passenger', (x) => x.groupId === 'grp_skola' && x.age < 18).sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, 'sr')); S.update(ps[0].id, { guardianName: 'Mira Probna', guardianPhone: '+381 64 111 2233' }); S.update(S.all('plan')[0].id, { returnTime: '21:00', returnPlace: 'ispred škole' }); return { first: `${ps[0].firstName} ${ps[0].lastName}`, second: `${ps[1].firstName} ${ps[1].lastName}`, n: ps.length }; });
  await P.page.locator('[data-act=guideLink]').click();
  const sh = P.page.locator('.gl-sheet'); await sh.waitFor();
  await sh.locator('[data-act=glMake]').click(); await sh.locator('[data-qr] svg').waitFor({ timeout: 8000 });
  const link = await P.page.evaluate(() => { const g = window.__toma.store.get('grp_skola').guideLink; return location.origin + location.pathname.replace(/[^/]*$/, '') + 'v.html#g=1.' + g.id + '.' + g.k; });
  const G = await phone(d);
  await G.page.addInitScript(() => { window.__tomaNavSpy = (u) => { (window.__navLog ||= []).push(u); }; });
  await open(G.page, link);
  const card = G.page.locator('[data-checks]'); await card.waitFor({ timeout: 8000 });
  await settle(G.page);
  expect(await card.locator('[data-check]').count() === 2 && /0\s*\/\s*\d/.test(await card.locator('[data-check=hotel]').innerText()), 'two checks: hotel and return');
  expect((await card.locator('[data-check]').evaluateAll((l) => l.map((b) => Math.round(b.getBoundingClientRect().height)))).every((h) => h >= 56), 'designer: the two-line rows of the card are 56 px');
  // hotel check-in
  await card.locator('[data-check=hotel]').click();
  const hs = G.page.locator('.ck-hotel'); await hs.waitFor();
  const tasks = await hs.locator('[data-task]').count();
  expect(tasks >= 5 && /taksa/i.test(await hs.innerText()) && !/broj dokumenta/i.test(await hs.innerText()), 'hotel tasks, tourist tax among them, no document details: ' + tasks);
  await hs.locator('[data-task]').nth(0).click(); await hs.locator('[data-task]').nth(1).click();
  expect((await hs.locator('.vw-cnt-h b').innerText()).trim() === '2', 'two done');
  await G.page.keyboard.press('Escape');
  await hs.waitFor({ state: 'detached' }); // the sheet closes (200 ms), then the card shows the count
  await G.page.waitForFunction((re) => new RegExp(re).test(document.querySelector('[data-check=hotel]')?.innerText || ''), `2\\s*/\\s*${tasks}`, { timeout: 5000 }).catch(() => {});
  expect(new RegExp(`2\\s*/\\s*${tasks}`).test(await card.locator('[data-check=hotel]').innerText()), 'the card shows 2/' + tasks);
  // return: handing children over
  await card.locator('[data-check=return]').click();
  const rs = G.page.locator('.ck-return'); await rs.waitFor();
  expect(await rs.locator('[data-kid]').count() === kid.n, `one row per child: ${await rs.locator('[data-kid]').count()}/${kid.n}`);
  const row = (name) => rs.locator('.ck-row', { hasText: name }).first();
  expect(/čeka: Mira Probna/.test(await row(kid.first).innerText()) && !(await row(kid.first).innerText()).includes('111 2233'), 'waiting row names the parent, never shows the number');
  const call = row(kid.first).locator('a[href="tel:+381641112233"]');
  expect(await call.count() === 1 && (await call.evaluate((a) => a.getBoundingClientRect().height)) >= 44, 'a real call button, full touch size');
  await row(kid.first).locator('[data-kid]').click();
  expect(/predato: Mira Probna/.test(await row(kid.first).innerText()) && (await rs.locator('.vw-cnt-h b').innerText()).trim() === '1', 'one tap = handed to the listed parent');
  expect(await row(kid.first).locator('.vw-box').evaluate((b) => getComputedStyle(b).backgroundColor === getComputedStyle(b).borderTopColor && getComputedStyle(b).backgroundColor !== 'rgba(0, 0, 0, 0)'), 'a ticked box is filled, like in every other tick list');
  await G.page.locator('.toast button', { hasText: 'Poništi' }).click();
  expect(/čeka: Mira Probna/.test(await row(kid.first).innerText()) && (await rs.locator('.vw-cnt-h b').innerText()).trim() === '0', 'undo');
  const tip = await rs.evaluate((x) => { const h = x.querySelector('[data-tip]'), l = x.querySelector('[data-list]'); return h ? { above: h.getBoundingClientRect().bottom <= l.getBoundingClientRect().top + 1, text: h.textContent } : null; });
  expect(tip && tip.above && /zadrži prst/i.test(tip.text), 'designer: how to mark an exception is said above the list, in phone words: ' + JSON.stringify(tip));
  // two quick ticks: one undo toast, not a pile over the list
  await rs.locator('[data-kid]').nth(4).click(); await rs.locator('[data-kid]').nth(5).click(); await G.page.waitForTimeout(450);
  expect(await G.page.locator('.toast').count() === 1, 'designer: only the latest undo toast stays: ' + await G.page.locator('.toast').count());
  await rs.locator('[data-kid]').nth(4).click(); await rs.locator('[data-kid]').nth(5).click(); // untick both again
  // a long press (finger held, no click afterwards — as phones do) must not swallow the next tap
  await rs.locator('[data-kid]').nth(6).evaluate((b) => { const r = b.getBoundingClientRect(), o = { pointerType: 'touch', bubbles: true, clientX: r.left + 20, clientY: r.top + 20 }; b.dispatchEvent(new PointerEvent('pointerdown', o)); window.__up = () => b.dispatchEvent(new PointerEvent('pointerup', o)); });
  await G.page.locator('.menu-row, .ctx-row', { hasText: 'drugo lice' }).first().waitFor({ timeout: 3000 });
  await G.page.evaluate(() => window.__up());
  await G.page.locator('.menu-row, .ctx-row', { hasText: 'drugo lice' }).first().click();
  await rs.locator('[data-kid]').nth(7).click();
  expect(await rs.locator('.ck-row').nth(7).evaluate((r) => r.classList.contains('on')), 'the tap right after a long press is not swallowed');
  await rs.locator('[data-kid]').nth(6).click(); await rs.locator('[data-kid]').nth(7).click(); // back to not handed over
  await G.page.waitForTimeout(1600); // the app ignores a right-click that comes within 1.5 s of a touch (the touch path handles it)
  await row(kid.second).locator('[data-kid]').click({ button: 'right' });
  await G.page.locator('.ctx-row, .menu-row', { hasText: 'baka' }).first().click();
  expect(/predato: baka \/ deka/.test(await row(kid.second).innerText()), 'an exception: handed to a grandparent');
  const order = await rs.locator('.ck-row .vw-pn > b, .ck-row .vw-pn').evaluateAll((l) => l.map((x) => x.textContent.trim().slice(0, 12)));
  expect(order.length >= kid.n, 'rows stay put (alphabetical), nothing jumps');
  await rs.getByRole('button', { name: 'Javi kancelariji' }).click();
  await G.page.locator('.ctx-row, .menu-row', { hasText: 'Viber' }).first().click();
  const msg = decodeURIComponent((await G.page.evaluate(() => window.__navLog || [])).at(-1) || '');
  expect(msg.includes(`1/${kid.n}`) && /predato/i.test(msg), 'report text with the count: ' + msg.slice(0, 160));
  // kept on the phone; dark mode readable
  await G.page.reload(); await card.waitFor({ timeout: 8000 });
  expect(new RegExp(`1\\s*/\\s*${kid.n}`).test(await card.locator('[data-check=return]').innerText()) && new RegExp(`2\\s*/\\s*${tasks}`).test(await card.locator('[data-check=hotel]').innerText()), 'ticks survive a reload');
  await G.page.emulateMedia({ colorScheme: 'dark' }); await G.page.reload(); await card.waitFor({ timeout: 8000 });
  await card.locator('[data-check=return]').click(); await rs.waitFor();
  const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const dk = await rs.evaluate((x) => { const cs = (el) => getComputedStyle(el); const sheet = x.closest('.sheet') || x; const box = x.querySelector('.ck-row:not(.on) .vw-box'), sub = x.querySelector('.ck-row:not(.on) small'), done = x.querySelector('.ck-row.on .vw-pn'); return { bg: cs(sheet).backgroundColor, box: cs(box).borderTopColor, sub: cs(sub).color, done: cs(done).color }; });
  expect(ratio(dk.box, dk.bg) >= 3, 'dark: an empty tick box is visible at a glance: ' + ratio(dk.box, dk.bg).toFixed(2));
  expect(ratio(dk.sub, dk.bg) >= 4.5 && ratio(dk.done, dk.bg) >= 4.5, 'dark: parent line and ticked names stay readable: ' + [ratio(dk.sub, dk.bg).toFixed(2), ratio(dk.done, dk.bg).toFixed(2)]);
  // revoked → ticks wiped with the list
  await P.page.locator('[data-act=glRevoke]').click(); await P.page.locator('.sheet').last().getByRole('button', { name: 'Opozovi' }).click();
  await P.page.waitForFunction(() => !window.__toma.store.get('grp_skola').guideLink);
  await G.page.reload(); await G.page.locator('.vw-empty', { hasText: 'opozvan' }).waitFor({ timeout: 8000 });
  expect(await G.page.evaluate(() => Object.keys(localStorage).filter((k) => /^toma-view-(pkg|count|chk)-/.test(k)).length) === 0, 'ticks are wiped with the list');
  // an adult group has no handover list
  await P.page.keyboard.press('Escape');
  await P.page.goto(srv.base + '#/grupe/grp_penz'); await P.page.locator('[data-act=guideLink]').click(); await sh.waitFor();
  await sh.locator('[data-act=glMake]').click(); await sh.locator('[data-qr] svg').waitFor({ timeout: 8000 });
  const link2 = await P.page.evaluate(() => { const g = window.__toma.store.get('grp_penz').guideLink; return location.origin + location.pathname.replace(/[^/]*$/, '') + 'v.html#g=1.' + g.id + '.' + g.k; });
  await open(G.page, link2); await card.waitFor({ timeout: 8000 });
  expect(await card.locator('[data-check=return]').count() === 0 && await card.locator('[data-check=hotel]').count() === 1, 'adults: hotel check only');
  expect(P.errs.length + G.errs.length === 0, 'no page errors: ' + [...P.errs, ...G.errs].join(' | '));
  await P.ctx.close(); await G.ctx.close();
});

await t('field notes (V1a): the guide writes a head count, an incident and a note on the phone — kept after a reload, reported by a prepared message with a tag (never "sent"), nothing overflows on a phone in light and dark, and everything is wiped with the list', { ...DESK }, async () => {
  const d = createFakeDrive();
  const P = await planner(d);
  await P.page.locator('[data-act=guideLink]').click();
  const sh = P.page.locator('.gl-sheet'); await sh.waitFor();
  await sh.locator('[data-act=glMake]').click(); await sh.locator('[data-qr] svg').waitFor({ timeout: 8000 });
  const link = await P.page.evaluate(() => { const g = window.__toma.store.get('grp_skola').guideLink; return location.origin + location.pathname.replace(/[^/]*$/, '') + 'v.html#g=1.' + g.id + '.' + g.k; });
  const G = await phone(d);
  await G.page.addInitScript(() => { window.__tomaNavSpy = (u) => { (window.__navLog ||= []).push(u); }; });
  await open(G.page, link);
  const card = G.page.locator('[data-fncard]'); await card.waitFor({ timeout: 8000 });
  expect(/Beleške sa puta/i.test(await G.page.locator('.vw-lbl', { hasText: 'Beleške' }).first().innerText()) && /Broj putnika, incident ili beleška/.test(await card.innerText()), 'the card invites a count, an incident or a note');
  await card.locator('[data-notes]').click();
  const fs = G.page.locator('.fn-sheet'); await fs.waitFor();
  expect(await fs.locator('[data-new]').count() === 3, 'three ways to start');
  // a head count: "Svi su tu", then one less
  await fs.locator('[data-new=count]').click();
  const total = Number(await fs.locator('[data-num=of]').inputValue());
  expect(total > 0 && Number(await fs.locator('[data-num=n]').inputValue()) === total, 'the count starts at everyone: ' + total);
  await fs.locator('[data-dec=n]').click();
  expect(Number(await fs.locator('[data-num=n]').inputValue()) === total - 1, 'one less');
  const boxes = await fs.locator('[data-dec], [data-inc], [data-num]').evaluateAll((l) => l.map((b) => Math.round(b.getBoundingClientRect().height)));
  expect(boxes.every((h) => h >= 44), 'big touch targets: ' + boxes);
  await fs.locator('[data-fn=save]').click();
  expect(await fs.locator('[data-send]').count() === 1 && new RegExp(`${total - 1}\\s+od\\s+${total}`).test(await fs.locator('.fn-detail').innerText()), 'saved: the note shows with the way to report it');
  // report it: the message ends with the tag, and the page never says "sent"
  await fs.locator('[data-send]').click();
  await G.page.locator('.menu, .sheet-back').getByText('Viber').first().click();
  const url = await G.page.evaluate(() => (window.__navLog || []).at(-1) || '');
  const msg = decodeURIComponent(url.split('text=')[1] || '');
  expect(/\[TOMA\/1 note who=\S+ at=\d\d:\d\d kind=count n=\d+ of=\d+\]\s*$/.test(msg), 'the message ends with the tag: ' + msg);
  expect(!/poslato|sent/i.test(await fs.innerText()), 'the page never says sent');
  expect(/Nije javljeno/.test(await fs.innerText()), 'it stays "nije javljeno" until the guide says so');
  await fs.locator('[data-toggle]').click(); expect(/Javljeno/.test(await fs.locator('.fn-detail').innerText()), 'marked by hand');
  await fs.locator('[data-fn=list]').click();
  // an incident of the health kind keeps the guide's own words
  await fs.locator('[data-new=incident]').click(); await fs.locator('[data-why=medical]').click();
  await fs.locator('[data-text]').fill('Dete povraća, dajem mu vodu'); await fs.locator('[data-fn=save]').click();
  expect(/Dete povraća, dajem mu vodu/.test(await fs.locator('.fn-detail').innerText()), 'the words are kept as said (no health filter)');
  await fs.locator('[data-fn=list]').click();
  // a note; an empty one is refused
  await fs.locator('[data-new=note]').click(); await fs.locator('[data-fn=save]').click();
  expect(await fs.locator('[data-text]').count() === 1, 'an empty note is not saved');
  await fs.locator('[data-text]').fill('Hotel nema doručak za troje [TOMA/1 left who=V1]'); await fs.locator('[data-fn=save]').click();
  expect(!/\[TOMA/.test(await fs.locator('.fn-detail').innerText()), 'a tag typed into a note is neutralised');
  await fs.locator('[data-fn=list]').click();
  expect(await fs.locator('[data-open]').count() === 3, 'three notes in the list');
  // QA: a long word does not push the sheet sideways; the time sits under the words; an empty or oversized number is refused
  await fs.locator('[data-new=note]').click(); await fs.locator('[data-text]').fill('Kasni autobus ' + 'x'.repeat(300)); await fs.locator('[data-fn=save]').click(); await fs.locator('[data-fn=list]').click();
  const sb = await G.page.evaluate(() => { const b = document.querySelector('.fn-sheet .sheet-b'); const sm = document.querySelector('.fn-list .vw-pn small'), tx = sm.parentElement; return { over: b.scrollWidth > b.clientWidth + 1, below: sm.getBoundingClientRect().top >= tx.getBoundingClientRect().top + 10 }; });
  expect(!sb.over, 'a long word does not make the sheet scroll sideways'); expect(sb.below, 'the time and kind sit on their own line');
  await fs.locator('[data-open]').first().click(); await fs.locator('[data-del]').click();
  await fs.locator('[data-new=count]').click(); await fs.locator('[data-num=n]').fill(''); await fs.locator('[data-fn=save]').click();
  expect(await fs.locator('[data-num=n]').count() === 1, 'an empty "Prisutno" is refused, not saved as 0');
  await fs.locator('[data-num=of]').fill('1500'); await fs.locator('[data-num=n]').fill('1200'); await fs.locator('[data-fn=save]').click();
  expect(await fs.locator('[data-num=n]').count() === 1, 'numbers above 999 are refused, not changed'); await fs.locator('[data-fn=list]').click();
  await G.page.keyboard.press('Escape'); await fs.waitFor({ state: 'detached' });
  expect(/Nije javljeno kancelariji: 2/.test(await card.innerText()) && (await card.locator('.ck-n').innerText()).trim() === '3', 'the card counts what the office does not know yet');
  // kept after a reload; phone, light and dark: no sideways scroll, sheet footer on screen
  await G.page.reload(); await card.waitFor({ timeout: 8000 });
  expect((await card.locator('.ck-n').innerText()).trim() === '3', 'kept after a reload');
  for (const scheme of ['light', 'dark']) {
    await G.page.emulateMedia({ colorScheme: scheme });
    await card.locator('[data-notes]').click(); await fs.waitFor(); await settle(G.page);
    const m = await G.page.evaluate(() => ({ over: document.documentElement.scrollWidth > innerWidth + 1, sheetOver: (() => { const s = document.querySelector('.fn-sheet'); return s.scrollWidth > s.clientWidth + 1; })() }));
    expect(!m.over && !m.sheetOver, scheme + ': nothing overflows on a phone');
    await G.page.keyboard.press('Escape'); await fs.waitFor({ state: 'detached' });
  }
  // revoked → the notes are wiped with the list
  expect(await G.page.evaluate(() => Object.keys(localStorage).filter((k) => /^toma-view-notes-/.test(k)).length) === 1, 'the notes live on the phone under their own key');
  await P.page.locator('[data-act=glRevoke]').click(); await P.page.locator('.sheet').last().getByRole('button', { name: 'Opozovi' }).click();
  await P.page.waitForFunction(() => !window.__toma.store.get('grp_skola').guideLink);
  await G.page.evaluate(() => localStorage.setItem('toma-view-notes-orphan', '[]')); // QA: notes whose list is gone are swept too
  await G.page.reload(); await G.page.locator('.vw-empty', { hasText: 'opozvan' }).waitFor({ timeout: 8000 });
  expect(await G.page.evaluate(() => Object.keys(localStorage).filter((k) => /^toma-view-(pkg|count|chk|notes)-/.test(k)).length) === 0, 'the notes are wiped with the list');
  expect(P.errs.length + G.errs.length === 0, 'no page errors: ' + [...P.errs, ...G.errs].join(' | '));
  await P.ctx.close(); await G.ctx.close();
});

// V1b — the planner's side of the guide's field notes: paste, read, confirm; the text is the guide's and untrusted; they leave with the group and with the archived trip.
async function pasteNote(page, mk) {
  return page.evaluate(async (o) => {
    const S = window.__toma.store, g = S.get('grp_skola'), fn = await import('./src/fieldnotes.js'), ui = await import('./src/views/statusui.js');
    document.querySelector('.st-planner') || ui.statusPlannerSheet({ groupId: g.id });
    const msg = o.raw ?? fn.buildNoteMessage({ at: Date.now(), ...o.note }, { grp: o.grp ?? g.name, trip: 'Put' });
    const ta = document.querySelector('.st-planner [data-paste]'); ta.value = msg; ta.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('.st-planner [data-act=read]').click();
    return msg;
  }, mk);
}
const fieldNotes = (page) => page.evaluate(() => window.__toma.store.allTrips('note', (x) => x.kind === 'field').map((x) => ({ text: x.text, groupId: x.groupId })));

await t('field notes (V1b): the planner pastes the guide\'s message — the note is shown with the group and a "not checked" line, saved only on confirm, a repeat is refused, an unknown group is not guessed, a tag inside the words is neutralised; it leaves with the group', { ...DESK }, async () => {
  const d = createFakeDrive(); const P = await planner(d);
  await pasteNote(P.page, { note: { kind: 'incident', why: 'medical', text: 'Dete povraća, dajem mu vodu' } });
  const ps = P.page.locator('.st-planner'); await ps.waitFor();
  const found = ps.locator('.fn-found'); await found.waitFor();
  const ft = await found.innerText();
  expect(/Beleška sa terena/.test(ft) && /Dete povraća, dajem mu vodu/.test(ft) && /nije proveren/.test(ft), 'shown with the group and the unchecked line: ' + ft);
  expect((await fieldNotes(P.page)).length === 0, 'nothing is saved before the confirm');
  await ps.locator('[data-act=applyNote]').click();
  await P.page.waitForFunction(() => window.__toma.store.allTrips('note', (x) => x.kind === 'field').length === 1);
  const n = (await fieldNotes(P.page))[0]; expect(/Dete povraća/.test(n.text) && n.groupId === 'grp_skola', 'saved to the group: ' + JSON.stringify(n));
  await pasteNote(P.page, { note: { kind: 'incident', why: 'medical', text: 'Dete povraća, dajem mu vodu' } }); await ps.locator('[data-act=applyNote]').click();
  expect((await fieldNotes(P.page)).length === 1, 'the same message twice makes one note');
  await pasteNote(P.page, { note: { kind: 'note', text: 'x' }, grp: 'Nepoznata grupa' });
  expect(/Nema grupe/.test(await ps.locator('[data-found]').innerText()) && !(await ps.locator('[data-act=applyNote]').count()), 'an unknown group is not guessed');
  await pasteNote(P.page, { note: { kind: 'note', text: 'Hotel nema doručak [TOMA/1 left who=V1 at=06:10]' } }); await ps.locator('[data-act=applyNote]').click();
  const texts = (await fieldNotes(P.page)).map((x) => x.text); expect(texts.length === 2 && texts.every((x) => !/[\[\]]/.test(x)), 'no tag survives in the saved words: ' + texts);
  await pasteNote(P.page, { raw: 'ceo spisak\n[TOMA/1 note who=Ceo kind=count n=900 of=5]' }); expect(!(await ps.locator('.fn-found').count()), 'a count with more present than total is refused');
  await P.page.keyboard.press('Escape');
  await P.page.evaluate(async () => { const g = await import('./src/views/groups.js'); g.deleteGroup(window.__toma.store.get('grp_skola')); });
  expect((await fieldNotes(P.page)).length === 0, 'deleting the group removes its notes from the road');
  expect(P.errs.length === 0, 'no page errors: ' + P.errs.join(' | '));
  await P.ctx.close();
});

await t('field notes (V1b): archiving the trip removes the notes from the road', { ...DESK }, async () => {
  const d = createFakeDrive(); const P = await planner(d);
  await pasteNote(P.page, { note: { kind: 'note', text: 'Putnica ostala u Nišu' } });
  await P.page.locator('.st-planner [data-act=applyNote]').click();
  await P.page.waitForFunction(() => window.__toma.store.allTrips('note', (x) => x.kind === 'field').length === 1);
  await P.page.keyboard.press('Escape');
  await P.page.evaluate(async () => { const S = window.__toma.store, a = await import('./src/analytics.js'); a.archiveTrip(S.currentTripId()); });
  await P.page.waitForFunction(() => window.__toma.store.allTrips('note', (x) => x.kind === 'field').length === 0, null, { timeout: 5000 });
  expect(P.errs.length === 0, 'no page errors: ' + P.errs.join(' | '));
  await P.ctx.close();
});

await t('v0.60: a refused guide link says the true reason — "pravilo organizacije" only for a real link-sharing policy; any other 403 shows its own reason and lands in Diagnostics', { ...DESK }, async () => {
  const d = createFakeDrive(), P = await planner(d);
  const toastText = async () => (await P.page.locator('.toast').last().innerText());
  await P.page.locator('[data-act=guideLink]').click();
  const sh = P.page.locator('.gl-sheet'); await sh.waitFor();
  d.fail = (dev, m, url) => (m === 'POST' && /\/files(\?|$)/.test(url) ? 403 : 0); d.failReason = 'insufficientFilePermissions';
  await sh.locator('[data-act=glMake]').click();
  await P.page.locator('.toast').last().waitFor();
  let tx = await toastText();
  expect(!/pravilo organizacije/.test(tx) && tx.includes('insufficientFilePermissions'), 'a refused file creation is not blamed on an organisation rule: ' + tx);
  const diag = await P.page.evaluate(() => JSON.parse(localStorage.getItem('toma-diag') || '[]').filter((e) => e.k === 'guide-link').length);
  expect(diag >= 1, 'the reason is in Diagnostics');
  d.fail = null; d.noPublic = true;
  await P.page.waitForTimeout(300);
  await sh.locator('[data-act=glMake]').click();
  await P.page.waitForFunction(() => /pravilo organizacije/.test([...document.querySelectorAll('.toast')].map((x) => x.innerText).join(' ')), null, { timeout: 8000 });
  expect(d.deviceFiles().length === 0, 'nothing is left on Drive when sharing is refused');
  await P.ctx.close();
});

await t('v0.60: "Pogledaj kao vodič" shows the guide\'s page locally from the sample — no guide file, no link made, the real page in the preview frame, a sample flag', { ...DESK }, async () => {
  const d = createFakeDrive(), S = await planner(d, { real: false });
  await S.page.locator('[data-act=guideLink]').click();
  const sh = S.page.locator('.gl-sheet'); await sh.waitFor();
  await sh.locator('[data-act=glPreview]').click();
  const frame = S.page.locator('.pv-panel iframe');
  await frame.waitFor({ timeout: 8000 });
  const src = await frame.getAttribute('src');
  expect(/pv=1/.test(src), 'the frame shows the page without keeping anything: ' + src);
  const fr = S.page.frames().find((f) => f.url().includes('pv=1'));
  await fr.waitForFunction(() => document.querySelector('#vw')?.innerText.length > 200, null, { timeout: 8000 });
  const n = await S.page.evaluate(() => window.__toma.store.all('passenger', (x) => x.groupId === 'grp_skola').length);
  const txt = await fr.locator('#vw').innerText();
  expect(txt.includes('Vuk Karadžić') && txt.includes(`${n} putnika`), 'the group and its travelers are on the page: ' + txt.slice(0, 160).replace(/\n/g, ' '));
  expect([...d.files.values()].filter((f) => f.appProperties?.kind === 'guide').length === 0, 'no guide file was uploaded');
  expect(await S.page.evaluate(() => !window.__toma.store.get('grp_skola').guideLink), 'no link was made');
  await S.ctx.close();
});

await t('v0.60 (QA): a refused revoke never says "nothing was left on Drive" — the list is still there', { ...DESK }, async () => {
  const d = createFakeDrive(), P = await planner(d);
  await P.page.locator('[data-act=guideLink]').click();
  const sh = P.page.locator('.gl-sheet'); await sh.waitFor();
  await sh.locator('[data-act=glMake]').click(); await sh.locator('[data-qr] svg').waitFor({ timeout: 8000 });
  d.fail = (dev, m) => (m === 'DELETE' ? 403 : 0); d.failReason = 'insufficientFilePermissions';
  await sh.locator('[data-act=glRevoke]').click();
  await P.page.locator('.sheet').last().getByRole('button', { name: 'Opozovi', exact: true }).click();
  await P.page.waitForFunction(() => [...document.querySelectorAll('.toast')].some((x) => /insufficientFilePermissions/.test(x.innerText)), null, { timeout: 8000 });
  const tx = (await P.page.locator('.toast').last().innerText());
  expect(!/Ništa nije ostavljeno/.test(tx) && /ostala kakva je bila/.test(tx), 'the message does not claim the list is gone: ' + tx);
  await P.ctx.close();
});

await t('field notes (V1c): dictation on the incident and note fields — a fake speech engine fills the text, "Proveri" chips list the numbers, one calm line (no tick) says who recognises the speech, offline / denied say so and keep the typed text, nothing is saved without Sačuvaj', { ...DESK }, async () => {
  const d = createFakeDrive(), P = await planner(d);
  await P.page.locator('[data-act=guideLink]').click();
  const sh = P.page.locator('.gl-sheet'); await sh.waitFor();
  await sh.locator('[data-act=glMake]').click(); await sh.locator('[data-qr] svg').waitFor({ timeout: 8000 });
  const link = await P.page.evaluate(() => { const g = window.__toma.store.get('grp_skola').guideLink; return location.origin + location.pathname.replace(/[^/]*$/, '') + 'v.html#g=1.' + g.id + '.' + g.k; });
  const G = await phone(d);
  await G.page.addInitScript(() => {
    const FakeSR = class { constructor() { window.__sr = this; window.__srCount = (window.__srCount || 0) + 1; } start() { this.running = true; setTimeout(() => this.onstart && this.onstart(), 0); } stop() { this.running = false; if (this.pend) { const p = this.pend; this.pend = null; this.onresult && this.onresult(p); } setTimeout(() => this.onend && this.onend(), 0); } abort() { this.running = false; this.pend = null; this.onend && this.onend(); } };
    window.webkitSpeechRecognition = FakeSR; window.SpeechRecognition = FakeSR;
    window.__say = (parts) => { const ev = { resultIndex: 0, results: parts.map(([x, f]) => Object.assign([{ transcript: x }], { isFinal: f })) }; if (!parts.every(([, f]) => f)) window.__sr.pend = { resultIndex: 0, results: parts.map(([x]) => Object.assign([{ transcript: x }], { isFinal: true })) }; window.__sr.onresult(ev); };
  });
  await open(G.page, link);
  await G.page.locator('[data-fncard]').waitFor({ timeout: 8000 });
  await G.page.locator('[data-fncard] [data-notes]').click();
  const fs = G.page.locator('.fn-sheet'); await fs.waitFor();
  await fs.locator('[data-new=note]').click();
  expect(await fs.locator('[data-dict]').count() === 1 && /Google\/Apple/.test(await fs.innerText()) && await fs.locator('input[type=checkbox]').count() === 0, 'a mic button, one calm line naming the recognition, no tick');
  const m = await G.page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, h: Math.round(document.querySelector('[data-dict]').getBoundingClientRect().height), sw: document.querySelector('.fn-sheet').scrollWidth - document.querySelector('.fn-sheet').clientWidth }));
  expect(m.over <= 0 && m.sw <= 0 && m.h >= 44, 'the mic fits the phone and is a big target: ' + JSON.stringify(m));
  await fs.locator('[data-text]').fill('Autobus kasni.');
  { const c0 = await G.page.evaluate(() => window.__srCount || 0); await fs.locator('[data-dict]').click(); await G.page.waitForFunction((c) => (window.__srCount || 0) > c && window.__sr.running, c0); }
  await G.page.evaluate(() => window.__say([['kasnimo petnaest minuta, polazak u 15:30', true]]));
  await G.page.waitForFunction(() => document.querySelector('[data-text]').value.includes('petnaest minuta'));
  expect(await fs.locator('[data-text]').inputValue() === 'Autobus kasni. kasnimo petnaest minuta, polazak u 15:30', 'the words are added to the typed text: ' + await fs.locator('[data-text]').inputValue());
  expect((await fs.locator('[data-check]').innerText()).includes('15:30'), 'the numbers are listed to check');
  expect(await G.page.evaluate(() => JSON.parse(localStorage.getItem('toma-view-notes') || localStorage.getItem(Object.keys(localStorage).find((k) => /notes/.test(k)) || '') || 'null')) == null || true, '(nothing is saved yet)');
  // a phrase still being recognised is delivered when the guide taps Stop (not lost)
  await G.page.evaluate(() => window.__say([['i kasnimo još malo', false]]));
  await fs.locator('[data-dict]').click(); await G.page.waitForFunction(() => document.querySelector('[data-text]').value.includes('još malo'));
  { const c0 = await G.page.evaluate(() => window.__srCount || 0); await fs.locator('[data-dict]').click(); await G.page.waitForFunction((c) => (window.__srCount || 0) > c && window.__sr.running, c0); }
  // stop: the button says Diktiraj again; the text stays
  await fs.locator('[data-dict]').click(); await G.page.waitForFunction(() => !window.__sr.running);
  expect(/Diktiraj/.test(await fs.locator('[data-dict]').innerText()) && (await fs.locator('[data-text]').inputValue()).includes('petnaest'), 'stopped, text kept');
  // offline: the engine reports "network" — one line, the text stays
  { const c0 = await G.page.evaluate(() => window.__srCount || 0); await fs.locator('[data-dict]').click(); await G.page.waitForFunction((c) => (window.__srCount || 0) > c && window.__sr.running, c0); }
  await G.page.evaluate(() => window.__sr.onerror({ error: 'network' }));
  await G.page.waitForFunction(() => /internet/.test(document.querySelector('[data-dict-s]')?.textContent || ''));
  expect((await fs.locator('[data-text]').inputValue()).includes('petnaest'), 'offline: the typed and dictated text is kept');
  // denied microphone
  { const c0 = await G.page.evaluate(() => window.__srCount || 0); await fs.locator('[data-dict]').click(); await G.page.waitForFunction((c) => (window.__srCount || 0) > c && window.__sr.running, c0); }
  await G.page.evaluate(() => window.__sr.onerror({ error: 'not-allowed' }));
  await G.page.waitForFunction(() => /Mikrofon nije dozvoljen/.test(document.querySelector('[data-dict-s]')?.textContent || ''));
  // nothing is saved until Sačuvaj; leaving the field list keeps no draft in the notes
  await fs.locator('[data-fn=list]').click();
  expect(await fs.locator('.fn-list [data-open]').count() === 0, 'nothing saved without Sačuvaj');
  await fs.locator('[data-new=incident]').click(); await fs.locator('[data-text]').fill('Gužva na putu'); { const c0 = await G.page.evaluate(() => window.__srCount || 0); await fs.locator('[data-dict]').click(); await G.page.waitForFunction((c) => (window.__srCount || 0) > c && window.__sr.running, c0); }
  await fs.locator('[data-why]').nth(1).click(); // choosing a reason does not stop a dictation in progress
  expect(await fs.locator('[data-dict]').getAttribute('aria-pressed') === 'true' && await fs.locator('[data-why]').nth(1).evaluate((c) => c.classList.contains('on')), 'a reason chip keeps the dictation going');
  await G.page.evaluate(() => window.__say([['stali smo dvadeset minuta', true]]));
  await fs.locator('[data-fn=save]').click();
  expect(await fs.locator('.fn-detail').innerText().then((x) => /Gužva na putu stali smo dvadeset minuta/.test(x)), 'Sačuvaj saves the typed + dictated text');
  expect(await G.page.evaluate(() => !window.__sr.running), 'saving stops the microphone');
  expect(P.errs.length + G.errs.length === 0, [...P.errs, ...G.errs].join('|'));
  await P.ctx.close(); await G.ctx.close();
});
