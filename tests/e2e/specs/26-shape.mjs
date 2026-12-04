// Pill touch-up (user-approved 2026-11-30): pills are real pills, cards sit on the radius tokens, nothing is cut off inside a pill,
// the phone tab bar floats inside the safe area, and every touch target is at least 44 px. Phone, tablet, desktop; light and dark.
import { t, expect, srv, DESK, PHONE, hash } from '../lib.mjs';

const TABLET = { viewport: { width: 1024, height: 768 } };
const SIZES = [['phone', PHONE], ['tablet', TABLET], ['desktop', DESK]];
const ROUTES = ['pregled', 'grupe', 'sobe', 'reci-tomi', 'podesavanja'];
const boot = async (page, h) => { await page.goto(srv.base + '#/' + h); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(350); };

// Read once in the page: what is on screen, measured against the tokens.
const measure = () => {
  const vis = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !e.closest('[hidden]'); };
  const all = (sel) => [...document.querySelectorAll(sel)].filter(vis);
  const tok = (n) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(n));
  const rad = (e) => parseFloat(getComputedStyle(e).borderTopLeftRadius);
  const name = (e) => e.tagName.toLowerCase() + '.' + [...e.classList].join('.');
  const out = { pills: [], cards: [], rows: [], n: 0 };
  for (const e of all('.btn, .chip, .seg, .seg button, .seg a, .search, .tag, .pill, .icon-btn, .sync-pill, .dash-n')) {
    out.n++; const r = e.getBoundingClientRect();
    if (rad(e) < r.height / 2 - 0.5) out.pills.push(`${name(e)} r${rad(e)} h${Math.round(r.height)}`);
  }
  // a row inside a grouped list is not a card: the group is
  for (const e of all('.dash-card, .set-row, .set-group, .dt, .gpc, .pv-card, .drive-card, .dash-ready a, .trip-strip, .tbl-wrap').filter((x) => !x.parentElement?.classList.contains('set-group'))) { out.n++; if (Math.abs(rad(e) - tok('--r-card')) > 0.5) out.cards.push(`${name(e)} r${rad(e)}`); }
  for (const e of all('.prow, .vcard, .grow, .tix-row, .room')) { out.n++; if (Math.abs(rad(e) - tok('--r-row')) > 0.5) out.rows.push(`${name(e)} r${rad(e)}`); }
  return out;
};

for (const [sn, dev] of SIZES) for (const scheme of ['light', 'dark']) {
  await t(`shape: pills are real pills, cards and rows sit on the radius tokens (${sn}, ${scheme})`, { ...dev, colorScheme: scheme }, async (page) => {
    let seen = 0;
    for (const r of ROUTES) {
      await boot(page, r);
      const m = await page.evaluate(measure);
      seen += m.n;
      expect(!m.pills.length, `${r}: pills with too small a radius: ${m.pills.slice(0, 5).join(' | ')}`);
      expect(!m.cards.length, `${r}: cards off the --r-card token: ${m.cards.slice(0, 5).join(' | ')}`);
      expect(!m.rows.length, `${r}: rows off the --r-row token: ${m.rows.slice(0, 5).join(' | ')}`);
    }
    expect(seen > 30, `the test really looked at the screens (${seen} elements)`);
  });
}

await t('shape: tokens — radius scale, muted text 4.5:1 or better, dark surfaces (light and dark)', { ...DESK }, async (page) => {
  await boot(page, 'pregled');
  const v = await page.evaluate(() => { const g = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(); return { pill: g('--r-pill'), field: g('--r-field'), row: g('--r-row'), card: g('--r-card'), sheet: g('--r-sheet'), xs: g('--r-xs'), muted: g('--muted'), surface: g('--surface') }; });
  expect(v.pill === '999px' && v.field === '14px' && v.row === '18px' && v.card === '24px' && v.sheet === '30px' && v.xs === '8px', `scale: ${JSON.stringify(v)}`);
  const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  expect(cr(v.muted, '#F7F7F5') >= 4.5 && cr(v.muted, '#FFFFFF') >= 4.5, `muted on the page and on a card: ${cr(v.muted, '#F7F7F5').toFixed(2)}`);
});
await t('shape: dark — muted text and card surfaces keep 4.5:1', { ...DESK, colorScheme: 'dark' }, async (page) => {
  await boot(page, 'pregled');
  const v = await page.evaluate(() => { const g = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(); return { muted: g('--muted'), surface: g('--surface'), surf2: g('--surface-2'), bg: g('--bg') }; });
  const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  expect(v.surface.toUpperCase() === '#18181B' && v.surf2.toUpperCase() === '#222226', `dark surfaces: ${JSON.stringify(v)}`);
  expect(cr(v.muted, v.surface) >= 4.5 && cr(v.muted, v.surf2) >= 4.5, `muted on dark card ${cr(v.muted, v.surface).toFixed(2)} and chip ${cr(v.muted, v.surf2).toFixed(2)}`);
});

await t('shape: phone, Serbian — no text is cut off inside a pill, on screens and in a sheet', { ...PHONE }, async (page) => {
  const cut = () => page.evaluate(() => [...document.querySelectorAll('.tag, .pill, .chip, .btn, .seg button, .dash-n, .sync-pill')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest('[hidden]') && !e.closest('.scroll-x') && e.scrollWidth > e.clientWidth + 1; }).map((e) => e.className + ': ' + e.textContent.trim().slice(0, 30)));
  for (const r of ['pregled', 'grupe', 'sobe', 'podaci', 'podesavanja']) { await boot(page, r); const c = await cut(); expect(!c.length, `${r}: cut off: ${c.join(' | ')}`); }
  await boot(page, 'grupe');
  await page.locator('[data-act=new], .vh .btn.primary').first().tap(); await page.locator('.sheet').first().waitFor(); await page.waitForTimeout(350);
  const c = await cut(); expect(!c.length, `sheet: cut off: ${c.join(' | ')}`);
  const sh = await page.evaluate(() => { const s = document.querySelector('.sheet'), cs = getComputedStyle(s), g = s.querySelector('.sheet-grab').getBoundingClientRect(); return { top: parseFloat(cs.borderTopLeftRadius), bot: parseFloat(cs.borderBottomLeftRadius), tok: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--r-sheet')), gw: Math.round(g.width), foot: s.querySelector('.sheet-f') ? getComputedStyle(s.querySelector('.sheet-f')).borderTopWidth : '0px' }; });
  expect(sh.top === sh.tok && sh.bot === 0, `a phone sheet has rounded top corners only: ${JSON.stringify(sh)}`);
  expect(sh.gw === 36, `the grabber is 36 px wide: ${sh.gw}`);
  expect(sh.foot === '0px', `no footer line: ${sh.foot}`);
});

await t('shape: phone tab bar is a glass pill floating over the content — fixed, 12 px side margins, 14 px lift, the last row of every screen scrolls clear of it', { ...PHONE }, async (page) => {
  for (const r of ['pregled', 'grupe', 'sobe', 'podaci', 'podesavanja', 'rute']) {
    await boot(page, r);
    const m = await page.evaluate(() => { const nav = document.querySelector('.nav'), n = nav.getBoundingClientRect(), cs = getComputedStyle(nav); return { l: n.left, r: innerWidth - n.right, b: innerHeight - n.bottom, h: n.height, rad: parseFloat(cs.borderTopLeftRadius), pos: cs.position, z: Number(cs.zIndex), bf: cs.backdropFilter || cs.webkitBackdropFilter, tint: cs.backgroundColor }; });
    expect(m.pos === 'fixed' && m.z === 800, `fixed above the sheet (z 800): ${JSON.stringify(m)}`);
    expect(m.l >= 11.5 && m.r >= 11.5, `12 px side margins: ${JSON.stringify(m)}`);
    expect(m.b >= 13.5, `lifted 14 px off the bottom edge: ${JSON.stringify(m)}`);
    expect(m.rad >= m.h / 2 - 0.5, `a pill: ${JSON.stringify(m)}`);
    expect(/blur/.test(m.bf || '') && / \/ 0\.\d+/.test(m.tint), `glass: a thin tint over a blur: ${JSON.stringify({ bf: m.bf, tint: m.tint })}`);
    const end = await page.evaluate(() => { const sc = [...document.querySelectorAll('.pane-scroll')].filter((e) => e.getBoundingClientRect().height > 0 && e.scrollHeight > e.clientHeight).pop(); if (!sc) return null; sc.scrollTop = 1e6; const last = [...sc.children].filter((e) => e.getBoundingClientRect().height > 0).pop().getBoundingClientRect(), nav = document.querySelector('.nav').getBoundingClientRect(); return { lastBottom: Math.round(last.bottom), navTop: Math.round(nav.top) }; });
    if (end) expect(end.lastBottom <= end.navTop, `${r}: the last item scrolled to the end sits above the bar: ${JSON.stringify(end)}`);
  }
});
await t('shape: phone — the bar and its fade step aside while a text field has focus (the keyboard)', { ...PHONE }, async (page) => {
  await boot(page, 'podesavanja'); await page.locator('[data-act=myname]').tap(); await page.locator('[data-myname-in]').waitFor(); await page.locator('[data-myname-in]').focus();
  await page.waitForTimeout(400);
  const m = await page.evaluate(() => ({ nav: getComputedStyle(document.querySelector('.nav')).opacity, pe: getComputedStyle(document.querySelector('.nav')).pointerEvents, fade: getComputedStyle(document.querySelector('#shell'), '::after').opacity }));
  expect(m.nav === '0' && m.pe === 'none' && m.fade === '0', `bar and fade are gone while typing: ${JSON.stringify(m)}`);
});
await t('shape: phone — primary buttons are orange with readable text (4.5:1), a sheet confirm stays ink, the active tab icon is orange on a warm tint', { ...PHONE }, async (page) => {
  await boot(page, 'grupe');
  const o = await page.evaluate(() => { const b = document.querySelector('.vh .btn.primary'), cs = getComputedStyle(b), t = document.querySelector('.nav-it.on .ic'); return { img: cs.backgroundImage, col: cs.color, tab: getComputedStyle(t).color, tint: getComputedStyle(t).backgroundColor, o1: getComputedStyle(document.documentElement).getPropertyValue('--o-1').trim() }; });
  expect(/gradient/.test(o.img) && o.o1 === '#D6421F', `orange gradient on the primary button: ${JSON.stringify(o)}`);
  expect(o.col === 'rgb(255, 255, 255)', `white text on orange: ${o.col}`);
  expect(o.tab === 'rgb(192, 55, 26)', `the active tab icon is orange: ${o.tab}`);
  await page.locator('.vh .btn.primary').first().tap(); const f = page.locator('.sheet-f .btn.primary'); await f.waitFor(); await page.waitForTimeout(300);
  const c = await f.evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(c === 'rgb(22, 22, 22)', `a sheet confirm stays ink: ${c}`);
});

await t('shape: phone — every touch target is at least 44 px (buttons, chips, segments, pills, icon buttons, tabs, fields)', { ...PHONE }, async (page) => {
  const small = [];
  for (const r of ['pregled', 'grupe', 'sobe', 'podaci', 'podesavanja', 'rute']) {
    await boot(page, r);
    const s = await page.evaluate((route) => [...document.querySelectorAll('.btn, .icon-btn, .nav-it, .search, .chip, .seg button, .seg a, .pill, .link, select, input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=hidden])')]
      .filter((e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !e.closest('[hidden]') && !e.closest('.leaflet-container'); })
      .map((e) => { const r = e.getBoundingClientRect(); return [route + ' ' + e.tagName.toLowerCase() + '.' + [...e.classList].join('.'), Math.round(r.width), Math.round(r.height)]; }).filter(([, w, h]) => w < 44 || h < 44), r);
    small.push(...s);
  }
  expect(!small.length, `targets under 44 px: ${small.slice(0, 8).map((x) => x.join(' ')).join(' | ')}`);
});

// QA findings on the pill touch-up (each fails on the first version of it).
await t('shape (QA): phone — header action rows never overflow (Sobe, Rute, Grupe, Podaci), titles keep their demo label on the line', { ...PHONE }, async (page) => {
  for (const r of ['sobe', 'rute', 'grupe', 'podaci']) {
    await boot(page, r);
    const m = await page.evaluate(() => [...document.querySelectorAll('.vh-a')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => [e.scrollWidth, e.clientWidth]));
    expect(m.every(([s, c]) => s <= c + 1), `${r}: a header action row scrolls sideways: ${JSON.stringify(m)}`);
  }
  await boot(page, 'grupe');
  const h = await page.evaluate(() => document.querySelector('.vh').getBoundingClientRect().height);
  expect(h <= 135, `Grupe header stays compact (the demo label does not drop to its own line): ${Math.round(h)}`);
  const gid = await page.evaluate(() => window.__toma.store.all('group')[0].id);
  await page.goto(srv.base + '#/grupe/' + gid); await page.waitForTimeout(500);
  const c = await page.evaluate(() => { const e = document.querySelector('.vh h1'); return [e.scrollHeight, e.clientHeight]; });
  expect(c[0] <= c[1] + 1, `a group title is not cut with an ellipsis: ${JSON.stringify(c)}`);
});
await t('shape (QA): phone tab bar — the keyboard focus ring follows the pill (no square box past its curve)', { ...PHONE }, async (page) => {
  await boot(page, 'pregled');
  let hit = null;
  for (let i = 0; i < 60 && !hit; i++) {
    await page.keyboard.press('Tab');
    hit = await page.evaluate(() => { const a = document.activeElement; if (!a?.matches('.nav-it')) return null; const cs = getComputedStyle(a), r = a.getBoundingClientRect(); return { off: parseFloat(cs.outlineOffset), rad: parseFloat(cs.borderTopLeftRadius), h: r.height }; });
  }
  expect(hit, 'a tab bar item can be reached with the keyboard');
  expect(hit.off <= 0 && hit.rad >= hit.h / 2 - 0.5, `the ring sits inside the pill: ${JSON.stringify(hit)}`);
});
await t('shape (QA): the big status buttons on the driver / guide page are rounded rows, not ovals', { ...PHONE }, async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../../../src/styles.css', import.meta.url), 'utf8');
  expect(/\.st-b\s*\{[^}]*border-radius:\s*var\(--r-row\)/.test(css), '.st-b uses --r-row');
});

// QA findings on the glass bar / orange system (each fails on the first version)
await t('shape (QA): the Rute sheet — a short drag (30 px) up from the peek stays at the peek (the peek now includes the bar clearance)', { ...PHONE }, async (page) => {
  await boot(page, 'rute');
  const b = await page.locator('.psheet-h').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + 10); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2, b.y - 20, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(300);
  expect(await page.locator('.psheet').evaluate((e) => e.dataset.snap) === 'peek', 'a 30 px drag does not jump to half');
  const dz = await page.locator('.psheet').evaluate((e) => e.getBoundingClientRect().height);
  await page.mouse.move(b.x + b.width / 2, b.y + 10); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2, b.y - 200, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(400);
  expect(await page.locator('.psheet').evaluate((e) => e.dataset.snap) === 'half', 'a long drag opens it to half: peek was ' + Math.round(dz));
});
await t('shape (QA): a disabled primary button is neutral; the ink buttons of the driver page react to hover; an agency-coloured button carries no orange glow', { ...DESK }, async (page) => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../../../src/styles.css', import.meta.url), 'utf8');
  expect(/\.btn\.primary:disabled\s*\{[^}]*var\(--surface-2\)[^}]*opacity:\s*1/.test(css), 'disabled primary = neutral');
  expect(/\.vw:not\(\.branded\) \.btn\.primary:is\(:hover, :active\)/.test(css), 'ink hover on the driver page');
  expect(/\.vw\.branded \.btn\.primary \{ box-shadow: none; \}/.test(css), 'no orange glow under a branded button');
});

// ---- the Settings gear is on the same spot on every phone tab (user, 2026-12-01: "different in Pregled")
await t('Settings gear (phone): the same x / y (±1 px), size and inset on Pregled, Grupe, Rute, Sobe, Reci Tomi and Podaci; aligned to the title\'s first line; the title never runs under it', { ...PHONE }, async (page) => {
  await page.addInitScript(() => localStorage.setItem('toma-sample-warned', 'true'));
  const seen = {};
  for (const h of ['pregled', 'grupe', 'rute', 'sobe', 'reci-tomi', 'podaci']) {
    await page.goto(srv.base + '#/' + h); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(500);
    seen[h] = await page.evaluate((h) => {
      const v = document.querySelector('.view.v-' + h), g = [...v.querySelectorAll('.me-btn')].find((x) => x.getBoundingClientRect().width), b = g.getBoundingClientRect();
      const title = v.querySelector('.vh-t h1, .dash-top b'); let tr = null; if (title) { const rg = document.createRange(); rg.selectNodeContents(title); tr = rg.getBoundingClientRect(); } // the words, not the padded box
      return { x: Math.round(b.left * 10) / 10, y: Math.round(b.top * 10) / 10, w: Math.round(b.width), h: Math.round(b.height), right: Math.round((innerWidth - b.right) * 10) / 10, titleRight: tr ? Math.round(tr.right) : 0, gearLeft: Math.round(b.left) };
    }, h);
  }
  const ref = seen['grupe'];
  for (const [h, m] of Object.entries(seen)) expect(Math.abs(m.x - ref.x) <= 1 && Math.abs(m.y - ref.y) <= 1 && m.w === ref.w && m.h === ref.h, `the gear on ${h} is at ${m.x},${m.y} but on Grupe at ${ref.x},${ref.y}`);
  for (const [h, m] of Object.entries(seen)) expect(m.titleRight <= m.gearLeft + 1, `the title of ${h} ends at ${m.titleRight}, under the gear at ${m.gearLeft}`);
});
