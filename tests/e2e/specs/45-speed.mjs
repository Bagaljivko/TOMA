// Speed release: a screen that nothing changed for keeps its drawing, a change to a type it never read does not redraw it, the Rute map keeps unchanged pins.
import { t, expect, srv, PHONE, DESK } from '../lib.mjs';

const boot = async (page, h) => { await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(600); };
const mark = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (e) e.dataset.kept = '1'; return !!e; }, sel);
const kept = (page, sel) => page.evaluate((s) => document.querySelector(s)?.dataset.kept === '1', sel);
// A main tab redraws on return when a minute boundary passed while away (main.js keyNow: "pre 5 min" texts stay right) — on purpose. The keep-the-drawing
// tests start their clock 1 s after a minute boundary (it then runs normally — a frozen Date.now changes the app's own timing), so the next boundary is
// ~59 s away and never falls inside them (it did in ~10–15 % of runs).
const pinClock = async (page, at = Math.floor(Date.now() / 60000) * 60000 + 1000) => { await page.clock.install({ time: at }); return at; };

await t('Speed: coming back to a main tab keeps the drawing when nothing changed, and redraws it when a record changed meanwhile', { ...PHONE }, async (page) => {
  await pinClock(page);
  await boot(page, '#/pregled'); await page.waitForTimeout(2500); // start-up writes a few device preferences: they must not count as a change
  // a loaded machine delivers a late start-up write after the fixed wait: wait until the store has been still for 1.5 s (a late write is a real change, not a redraw bug)
  await page.evaluate(() => new Promise((res) => { const S = window.__toma.store, st = () => S.stampNow(); let last = st(), at = Date.now(); const iv = setInterval(() => { const n = st(); if (n !== last) { last = n; at = Date.now(); } if (Date.now() - at > 1500) { clearInterval(iv); res(); } }, 100); setTimeout(() => { clearInterval(iv); res(); }, 12000); }));
  expect(await mark(page, '.v-pregled > *'), 'Pregled is drawn');
  await page.evaluate(() => { location.hash = '#/grupe'; }); await page.waitForTimeout(400);
  await page.evaluate(() => { location.hash = '#/rute'; }); await page.waitForTimeout(1200);
  await page.evaluate(() => { location.hash = '#/pregled'; }); await page.waitForTimeout(400);
  expect(await kept(page, '.v-pregled > *'), 'Pregled → Grupe → Rute → Pregled: back on Pregled with nothing changed: the same drawing (no redraw)');
  await page.evaluate(() => { location.hash = '#/grupe'; }); await page.waitForTimeout(300);
  await page.evaluate(() => { const s = window.__toma.store, p = s.all('plan')[0]; s.update(p.id, { name: 'Brza promena' }); });
  await page.evaluate(() => { location.hash = '#/pregled'; }); await page.waitForTimeout(500);
  expect(!(await kept(page, '.v-pregled > *')) && /Brza promena/.test(await page.locator('.v-pregled').innerText()), 'a record changed while away: Pregled is drawn again and shows it');
  await page.evaluate(() => { location.hash = '#/grupe'; }); await page.waitForTimeout(300);
  await mark(page, '.v-grupe > *');
  await page.evaluate(() => { location.hash = '#/pregled'; }); await page.waitForTimeout(300);
  await page.evaluate(() => { location.hash = '#/grupe'; }); await page.waitForTimeout(300);
  expect(await kept(page, '.v-grupe > *'), 'Grupe keeps its drawing too');
});

await t('Speed: a minute passed while away → coming back to a main tab redraws it ("pre 5 min" texts stay right), even with nothing else changed', { ...PHONE }, async (page) => {
  const at = await pinClock(page);
  await boot(page, '#/pregled');
  await page.evaluate(() => { location.hash = '#/grupe'; }); await page.waitForTimeout(300);
  await page.evaluate(() => { location.hash = '#/pregled'; }); await page.waitForTimeout(1800);
  expect(await mark(page, '.v-pregled > *'), 'Pregled is drawn');
  await page.evaluate(() => { location.hash = '#/grupe'; }); await page.waitForTimeout(300);
  await page.evaluate(() => { location.hash = '#/pregled'; }); await page.waitForTimeout(400);
  expect(await kept(page, '.v-pregled > *'), 'same minute, nothing changed: the same drawing');
  await page.evaluate(() => { location.hash = '#/grupe'; }); await page.waitForTimeout(300);
  await page.clock.setSystemTime(at + 60000); // the next minute, while Pregled is away
  await page.evaluate(() => { location.hash = '#/pregled'; }); await page.waitForTimeout(400);
  expect(!(await kept(page, '.v-pregled > *')), 'a minute passed while away: Pregled is drawn again');
});

await t('Speed: a change to a record type the open screen never read does not redraw it (the agency catalogue while on Pregled)', { ...PHONE }, async (page) => {
  await boot(page, '#/pregled');
  await page.evaluate(() => { location.hash = '#/grupe'; }); await page.waitForTimeout(300);
  await page.evaluate(() => { location.hash = '#/pregled'; }); await page.waitForTimeout(1800);
  await mark(page, '.v-pregled > *');
  await page.evaluate(() => { window.__toma.store.create('hotelcat', { name: 'Hotel Probni', town: 'Zlatibor', planId: 'agency' }); }); await page.waitForTimeout(500);
  expect(await kept(page, '.v-pregled > *'), 'an unrelated type changed: no redraw');
  await page.evaluate(() => { const s = window.__toma.store, g = s.all('group')[0]; s.update(g.id, { name: 'Grupa preimenovana' }); }); await page.waitForTimeout(500);
  expect(!(await kept(page, '.v-pregled > *')), 'a group changed: Pregled is drawn again');
});

await t('Speed: the store answers all(type) from a per-type index — same records, same order, after edits, deletes and a trip switch', { ...PHONE }, async (page) => {
  await boot(page, '#/grupe');
  const r = await page.evaluate(() => {
    const s = window.__toma.store, before = s.all('group').map((g) => g.id), n = before.length;
    const g = s.create('group', { name: 'Zzz nova', order: 999 }); const afterAdd = s.all('group').map((x) => x.id);
    s.update(g.id, { order: -5 }); const first = s.all('group')[0].id;
    s.remove(g.id); const afterRm = s.all('group').map((x) => x.id);
    return { n, addLast: afterAdd.at(-1) === g.id && afterAdd.length === n + 1, movedFirst: first === g.id, same: JSON.stringify(afterRm) === JSON.stringify(before) };
  });
  expect(r.addLast && r.movedFirst && r.same, 'create/update(order)/remove keep the index right: ' + JSON.stringify(r));
});

await t('Speed: the Rute map keeps the pins that did not change when one traveler is edited', { ...PHONE }, async (page) => {
  await pinClock(page);
  await boot(page, '#/rute');
  await page.waitForSelector('.leaflet-marker-icon .pin', { timeout: 15000 });
  const n = await page.evaluate(() => { const els = [...document.querySelectorAll('.leaflet-marker-icon')]; els.forEach((e) => { e.dataset.kept = '1'; }); return els.length; });
  expect(n >= 3, 'the map has pins: ' + n);
  await page.evaluate(() => { const s = window.__toma.store, p = s.all('passenger')[0]; s.update(p.id, { note: 'Alergija na orahe' }); }); await page.waitForTimeout(800);
  const left = await page.evaluate(() => [...document.querySelectorAll('.leaflet-marker-icon')].filter((e) => e.dataset.kept === '1').length);
  expect(left === n, `an edit that does not move any stop keeps every pin (${left} of ${n})`);
});

await t('Speed: the phone sheet on Rute slides (transform) and shows the same heights as before — peek 162 px + bar, half 52 %, full 86 %; a drag follows the finger and snaps; its list still scrolls to the last row', { ...PHONE }, async (page) => {
  await boot(page, '#/rute'); await page.waitForSelector('.psheet'); await page.waitForTimeout(1200);
  const info = () => page.evaluate(() => { const s = document.querySelector('.psheet'), p = s.offsetParent, sr = s.getBoundingClientRect(), pr = p.getBoundingClientRect(); const clear = (() => { const d = document.createElement('div'); d.style.cssText = 'position:absolute;visibility:hidden;height:var(--tab-clear)'; document.body.append(d); const c = d.getBoundingClientRect().height; d.remove(); return c; })(); return { vis: Math.round(pr.bottom - sr.top), C: p.clientHeight, clear: Math.round(clear), height: Math.round(sr.height), tr: getComputedStyle(s).transitionProperty, snap: s.dataset.snap }; });
  const set = async (s) => { await page.evaluate((x) => { document.querySelector('.psheet').dataset.snap = x; }, s); await page.waitForTimeout(500); return info(); };
  const a = await set('peek'), b = await set('half'), c = await set('full');
  expect(Math.abs(a.vis - (162 + a.clear)) <= 1, `peek shows 162 + the bar: ${a.vis} vs ${162 + a.clear}`);
  expect(Math.abs(b.vis - Math.round(b.C * 0.52)) <= 1, `half shows 52 %: ${b.vis} vs ${Math.round(b.C * 0.52)}`);
  expect(Math.abs(c.vis - Math.round(c.C * 0.86)) <= 1 || Math.abs(c.vis - (c.C - 176)) <= 1, `full shows 86 % (or all but the day strip): ${c.vis}`);
  expect(/transform/.test(a.tr) && !/height/.test(a.tr), 'the sheet animates transform, not height: ' + a.tr);
  await set('peek');
  const head = page.locator('.psheet-h'); const box = await head.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + 10); await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y - 140, { steps: 6 });
  const mid = await info();
  expect(mid.vis > a.vis + 100, `the sheet follows the finger while dragging: ${mid.vis} (was ${a.vis})`);
  await page.mouse.up(); await page.waitForTimeout(500);
  const after = await info();
  expect(['half', 'full'].includes(after.snap) && after.vis > a.vis + 100, 'letting go snaps to a size: ' + after.snap);
  await set('half'); await page.locator('.psheet [data-tab=stops]').tap().catch(() => {}); await page.waitForTimeout(300);
  const reach = await page.evaluate(() => { const b = document.querySelector('.psheet-b'); b.scrollTop = b.scrollHeight; const last = [...b.querySelectorAll('.vcard, .stop, .prow')].at(-1); if (!last) return true; const r = last.getBoundingClientRect(), pr = document.querySelector('.psheet').offsetParent.getBoundingClientRect(); return r.bottom <= pr.bottom + 1; });
  expect(reach, 'scrolled to the end, the last row is inside the visible part of the sheet');
});

await t('Speed: sample photos load as thumbnails / WebP (srcset) and every size exists; the original stays as src', { ...PHONE }, async (page) => {
  const bad = []; page.on('response', (r) => { if (/img\/places\//.test(r.url()) && r.status() >= 400) bad.push(r.status() + ' ' + r.url()); });
  await boot(page, '#/grupe'); await page.waitForTimeout(800);
  const r = await page.evaluate(() => { const i = document.querySelector('img[srcset]'); return i ? { src: i.getAttribute('src'), srcset: i.getAttribute('srcset'), cur: i.currentSrc } : null; });
  expect(r && /^img\/places\/[\w-]+\.jpg$/.test(r.src) && /-240\.jpg 240w/.test(r.srcset) && /-600\.webp 600w/.test(r.srcset) && /-1200\.webp 1200w/.test(r.srcset), 'a group photo has the srcset: ' + JSON.stringify(r));
  expect(/\/img\/places\/t\/.+-240\.jpg$/.test(r.cur), 'a small card picks the 240 px thumbnail: ' + r.cur);
  const urls = await page.evaluate((s) => s.split(',').map((x) => x.trim().split(' ')[0]), r.srcset);
  const ok = []; for (const u of urls) ok.push((await page.request.get(srv.base + u)).status());
  expect(ok.every((x) => x === 200) && !bad.length, 'every size answers 200: ' + ok.join(',') + ' ' + bad.join(';'));
});

// Typing survives a background change: a record changes (sync, another tab) while a person is typing in an inline field of the screen — the focus, the caret and the unsaved text stay.
const bg = (page) => page.evaluate(() => { const s = window.__toma.store; s.update(s.all('plan')[0].id, { agency: 'Bg ' + Math.random() }); const g = s.all('group')[0]; s.update(g.id, { note: 'bg' + Math.random() }); const h = s.all('hotel')[0]; if (h) s.update(h.id, { note: 'bg' + Math.random() }); const p = s.all('passenger')[0]; if (p) s.update(p.id, { note: 'bg' + Math.random() }); const v = s.all('vehicle')[0]; if (v) s.update(v.id, { note: 'bg' + Math.random() }); });
const stays = async (page, loc, typed, why) => {
  await loc.focus(); await page.keyboard.type(typed); await page.waitForTimeout(150);
  await bg(page); await page.waitForTimeout(600);
  const r = await page.evaluate(() => ({ v: document.activeElement?.value, tag: document.activeElement?.tagName }));
  expect(r.v?.endsWith(typed) && /INPUT|TEXTAREA/.test(r.tag || ''), `${why}: still focused with the typed text (value "${r.v}")`);
  await page.keyboard.type('x'); expect((await page.evaluate(() => document.activeElement?.value || '')).endsWith(typed + 'x'), `${why}: typing carries on`);
};
await t('Typing survives a background change — Podaci (profile search)', { ...PHONE }, async (page) => {
  await boot(page, '#/podaci/profili/putnici'); await stays(page, page.locator('.view:not([hidden]) [data-prof-q]'), 'iv', 'Podaci search');
});
await t('Typing survives a background change — Sobe (desktop hotel search)', { ...DESK }, async (page) => {
  await boot(page, '#/sobe'); await page.evaluate(() => { const s = window.__toma.store; for (let i = 0; i < 6; i++) s.create('hotel', { name: 'Hotel Probni ' + i, stars: 3 }); }); await page.waitForTimeout(600);
  await stays(page, page.locator('.view:not([hidden]) [data-hs-q]'), 'pal', 'Sobe search');
});
await t('Typing survives a background change — Rute (a day\'s leave time)', { ...PHONE }, async (page) => {
  await boot(page, '#/rute?d=2'); await page.waitForTimeout(600);
  const f = page.locator('.view:not([hidden]) input.al-num').first(); await f.waitFor();
  await f.focus(); await page.keyboard.press('End'); await page.keyboard.type('5'); await page.waitForTimeout(150);
  const before = await f.inputValue(); await bg(page); await page.waitForTimeout(600);
  const r = await page.evaluate(() => ({ v: document.activeElement?.value, c: document.activeElement?.className }));
  expect(/al-num/.test(r.c || '') && r.v === before, `Rute: the time field keeps focus and what was typed ("${before}" → "${r.v}")`);
});

// QA findings of the speed release
await t('Speed (QA): a tab that kept its drawing still follows changes that arrive from sync / another tab', { ...PHONE }, async (page) => {
  await boot(page, '#/pregled'); await page.waitForTimeout(1500);
  const recs = await page.evaluate(() => JSON.stringify(window.__toma.store.dump().filter((r) => r.type === 'passenger' && !r.deleted).slice(0, 5)));
  for (let i = 0; i < 2; i++) { await page.evaluate(() => { location.hash = '#/podesavanja'; }); await page.waitForTimeout(400); await page.evaluate(() => { location.hash = '#/pregled'; }); await page.waitForTimeout(500); }
  await page.waitForTimeout(2000);
  const before = await page.locator('.v-pregled').innerText();
  await page.evaluate((j) => { const s = window.__toma.store; s.applyRemote(JSON.parse(j).map((r) => ({ ...r, deleted: true, rev: s.tick() }))); }, recs);
  await page.waitForTimeout(800);
  expect((await page.locator('.v-pregled').innerText()) !== before, 'five travelers deleted by "another device": Pregled shows the new numbers');
});

await t('Speed (QA): the Rute map never keeps a ghost pin — two unserved places with the same spot and count are both drawn and both go away', { ...PHONE }, async (page) => {
  await boot(page, '#/rute'); await page.waitForSelector('.leaflet-marker-icon .pin', { timeout: 15000 });
  const n0 = await page.locator('.pin.unserved').count();
  await page.evaluate(() => { const s = window.__toma.store, g = s.all('group')[0]; for (const nm of ['A', 'B']) { const pl = s.create('place', { name: 'Skola ' + nm, city: 'Čačak', lat: 43.89, lng: 20.35, kind: 'pickup' }); s.create('passenger', { groupId: g.id, firstName: 'Dbg' + nm, lastName: 'Test', age: 12, pickupId: pl.id }); } });
  await page.waitForTimeout(900);
  const n1 = await page.locator('.pin.unserved').count();
  await page.evaluate(() => { const s = window.__toma.store; for (let i = 0; i < 3; i++) { for (const p of s.all('passenger').filter((x) => /^Dbg/.test(x.firstName))) s.update(p.id, { note: 'x' + i + Math.random() }); } });
  await page.waitForTimeout(900);
  const n2 = await page.locator('.pin.unserved').count();
  await page.evaluate(() => { const s = window.__toma.store; s.removeMany(s.all('passenger').filter((x) => /^Dbg/.test(x.firstName)).map((x) => x.id)); }); await page.waitForTimeout(900);
  const n3 = await page.locator('.pin.unserved').count();
  expect(n1 === n0 + 2 && n2 === n1 && n3 === n0, `unserved pins: ${n0} → ${n1} → (edited) ${n2} → (deleted) ${n3}`);
});

await t('Reduced motion: a busy indicator keeps moving (slow rotation, never frozen or flickering) while other loops stop after one pass', { ...PHONE, reducedMotion: 'reduce' }, async (page) => {
  await boot(page, '#/pregled');
  await page.evaluate(() => { const d = document.createElement('div'); d.className = 'spin'; d.id = 'dbgspin'; document.body.append(d); const r = document.createElement('div'); r.className = 'room hl'; r.id = 'dbgroom'; document.body.append(r); });
  const cs = await page.evaluate(() => { const g = (id) => { const c = getComputedStyle(document.getElementById(id)); return { name: c.animationName, dur: c.animationDuration, it: c.animationIterationCount }; }; return { spin: g('dbgspin'), hl: g('dbgroom'), reduce: matchMedia('(prefers-reduced-motion: reduce)').matches }; });
  expect(cs.reduce, 'reduced motion is on');
  expect(cs.spin.name === 'spin' && cs.spin.it === 'infinite' && parseFloat(cs.spin.dur) >= 1.2, 'the spinner rotates slowly and keeps going: ' + JSON.stringify(cs.spin));
  expect(cs.hl.it === '1', 'a one-off highlight pulse still plays once, not on a loop: ' + JSON.stringify(cs.hl));
  const a = await page.evaluate(() => getComputedStyle(document.getElementById('dbgspin')).transform); await page.waitForTimeout(500);
  const b = await page.evaluate(() => getComputedStyle(document.getElementById('dbgspin')).transform);
  expect(a !== b, 'the indicator changes while busy: ' + a + ' → ' + b);
});
