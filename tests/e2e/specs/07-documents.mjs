// Documents & export (plans 5.2 / 5.3 / 6.2): Podaci › Dokumenti i izvoz — print (A4) and Excel for every list.
/* eslint-disable no-unused-vars */
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';
import { readFileSync } from 'node:fs';

await t('documents (5.2/5.3): Podaci lists five documents; passenger list prints one page per vehicle, or just the chosen one, with totals and signatures', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  const card = page.locator('[data-docs]');
  await card.waitFor();
  expect(await card.locator('.dx-row').count() === 5, 'five documents');
  const want = await page.evaluate(() => {
    const S = window.__toma.store; // the app's own store (a fresh import would be a second, empty copy in the built app)
    const vs = S.all('vehicle').filter((v) => S.all('passenger', (p) => p.vehicleId === v.id).length).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    return { vehicles: vs.length, first: S.all('passenger', (p) => p.vehicleId === vs[0].id).length, firstName: vs[0].name };
  });
  await page.evaluate(() => { window.print = () => { window.__printed = (window.__printed || 0) + 1; }; });
  await card.locator('[data-dx-print=manifest]').click();
  await page.locator('.print-doc .dx-page').first().waitFor({ state: 'attached' });
  expect(await page.locator('.print-doc .dx-page').count() === want.vehicles, `one page per vehicle: ${await page.locator('.print-doc .dx-page').count()}/${want.vehicles}`);
  await page.evaluate(() => document.querySelector('.print-doc')?.remove());
  // choose one vehicle
  await card.locator('[data-dx-scope=manifest]').click();
  await page.locator('.ctx .ctx-row', { hasText: want.firstName }).click();
  expect((await card.locator('[data-dx-scope=manifest]').innerText()).includes(want.firstName), 'chip shows the chosen vehicle');
  await card.locator('[data-dx-print=manifest]').click();
  await page.locator('.print-doc .dx-page').first().waitFor({ state: 'attached' });
  await page.emulateMedia({ media: 'print' });
  const doc = page.locator('.print-doc');
  expect(await page.locator('.print-doc .dx-page').count() === 1, 'only the chosen vehicle');
  expect(await doc.isVisible() && !(await page.locator('.nav').first().isVisible()), 'printed: only the document');
  expect(await doc.locator('tbody tr').count() === want.first, `every traveler of the vehicle: ${await doc.locator('tbody tr').count()}/${want.first}`);
  const text = await doc.innerText();
  expect(/Putnička lista — V1/.test(text) && /Ukupno: \d+/.test(text) && /odgovorno lice agencije/.test(text), 'title, totals and signature lines: ' + text.slice(0, 200));
  expect(/— nedostaje/.test(text), 'missing birth date / document number shown, never invented');
  await page.emulateMedia({ media: 'screen' }); await page.evaluate(() => document.querySelector('.print-doc')?.remove());
  // rooming: tax bands + eTurista note
  await card.locator('[data-dx-print=rooming]').click();
  await page.locator('.print-doc .dx-page').first().waitFor({ state: 'attached' });
  const rt = await page.locator('.print-doc').innerText();
  expect(/15\+ \(pun iznos\)/.test(rt) && /noćenja/.test(rt) && /JMBG i mesto prebivališta/.test(rt) && /strance putnu ispravu/.test(rt), 'rooming list: tax bands, guest-nights, eTurista line (JMBG + residence for domestic guests, travel document for foreigners)');
  expect(!/proveri/i.test(rt), 'no "proveri" left on the confirmed tax bands');
  await page.evaluate(() => document.querySelector('.print-doc')?.remove());
});

await t('documents (5.3): Excel is a real .xlsx — one sheet per hotel, read back by TOMA\'s own Excel reader with the same rows', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-dx-xlsx=rooming]').click()]);
  expect(/^PRIMER - Rooming lista za hotel - Zlatibor .+\.xlsx$/.test(dl.suggestedFilename()), 'file name (the sample says PRIMER): ' + dl.suggestedFilename());
  const bytes = readFileSync(await dl.path());
  expect(bytes[0] === 0x50 && bytes[1] === 0x4b, 'a zip (xlsx) file');
  const back = await page.evaluate(async (b64) => {
    const R = await import('./src/xlsx.js'), D = await import('./src/docs.js'), S = window.__toma.store;
    const buf = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
    const first = await R.readXlsx(buf);
    const hs = S.all('hotel', (h) => S.all('group', (g) => g.hotelId === h.id).length).sort((a, b) => a.name.localeCompare(b.name, 'sr'));
    const r = D.rooming(hs[0].id, { db: S });
    return { n: first.length, want: r.rows.length + 3, /* title + grey line (the reader drops the empty gap row) + head + rows; the sample note is in the grey line */ head: first[2], guest: first[3]?.[2], wantGuest: r.rows[0]?.[2], title: first[0]?.[0], sub: first[1]?.[0] };
  }, bytes.toString('base64'));
  expect(back.n >= back.want && back.head[0] === 'Soba' && back.guest === back.wantGuest, 'same rows read back: ' + JSON.stringify(back));
  expect(/^Rooming lista/.test(back.title) && /Napravljeno: /.test(back.sub) && /Super Tours/.test(back.sub) && /PRIMER/.test(back.sub), 'the new look: a title line and a grey line above the table: ' + JSON.stringify([back.title, back.sub]));
  const xml = await page.evaluate(async (b64) => { const R = await import('./src/xlsx.js'); void R; const u = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); const td = new TextDecoder(); const dv = new DataView(u.buffer); let out = ''; for (let p = 0; p + 30 < u.length && dv.getUint32(p, true) === 0x04034b50;) { const csz = dv.getUint32(p + 18, true), nl = dv.getUint16(p + 26, true), xl = dv.getUint16(p + 28, true), name = td.decode(u.subarray(p + 30, p + 30 + nl)), st = p + 30 + nl + xl; if (/sheet1\.xml|workbook\.xml|styles\.xml/.test(name)) { const ds = new DecompressionStream('deflate-raw'); const w = ds.writable.getWriter(); w.write(u.subarray(st, st + csz)); w.close(); out += name + '\n' + td.decode(await new Response(ds.readable).arrayBuffer()) + '\n'; } p = st + csz; } return out; }, bytes.toString('base64'));
  expect(/<autoFilter ref="A4:/.test(xml) && /ySplit="4"/.test(xml) && /Print_Titles/.test(xml) && /paperSize="9"/.test(xml) && /fgColor rgb="FFEFEEE8"/.test(xml), 'frozen header, autofilter, print titles, A4, filled header');
});

await t('documents on a phone: the card fits the screen, every list keeps its Štampaj and Excel buttons', { ...PHONE }, async (page) => {
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  await page.locator('[data-docs]').waitFor();
  const fit = await page.evaluate(() => {
    const c = document.querySelector('[data-docs]'), r = c.getBoundingClientRect();
    const btns = [...c.querySelectorAll('[data-dx-print],[data-dx-xlsx]')].map((b) => b.getBoundingClientRect());
    return { right: r.right, w: innerWidth, out: btns.filter((b) => b.right > innerWidth || b.width < 40).length, n: btns.length, scroll: document.querySelector('.v-podaci .pane-scroll')?.scrollWidth > document.querySelector('.v-podaci .pane-scroll')?.clientWidth };
  });
  expect(fit.n === 10 && fit.out === 0 && fit.right <= fit.w && !fit.scroll, 'fits the phone: ' + JSON.stringify(fit));
});

await t('documents look: the printed page has the agency band (logo or initials, colour line, date), a calm table (filled header that repeats, zebra rows, rows never split, numbers right-aligned, bold totals) and a footer with the page count', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  await page.evaluate(() => { window.print = () => {}; });
  await page.locator('[data-dx-print=manifest]').first().click(); await page.locator('.print-doc .dx-page').first().waitFor({ state: 'attached' });
  await page.emulateMedia({ media: 'print' });
  const r = await page.evaluate(() => {
    const d = document.querySelector('.print-doc'), cs = (e, p) => getComputedStyle(e)[p], th = d.querySelector('.pd-tbl th'), rows = [...d.querySelectorAll('.pd-tbl tbody tr')];
    return { band: !!d.querySelector('.dx-h .dx-brand b') && !!(d.querySelector('.dx-h .dx-tile') || d.querySelector('.dx-h .dx-logo')), line: cs(d.querySelector('.dx-h'), 'borderBottomWidth'), made: !!d.querySelector('.dx-made'), headFill: cs(th, 'backgroundColor'), thead: cs(d.querySelector('.pd-tbl thead'), 'display'),
      zebra: rows.length > 1 ? cs(rows[1].querySelector('td'), 'backgroundColor') : '', plain: cs(rows[0].querySelector('td'), 'backgroundColor'), avoid: cs(rows[0], 'breakInside'), numCols: d.querySelectorAll('.pd-tbl th.n').length, style: d.querySelector('style')?.textContent || '' };
  });
  expect(r.band && r.made, 'agency band with logo/initials and the date');
  expect(parseFloat(r.line) >= 2, 'a thick colour line under the band: ' + r.line);
  expect(r.headFill === 'rgb(239, 238, 232)' && r.thead === 'table-header-group', `filled header that repeats: ${r.headFill} ${r.thead}`);
  expect(r.zebra === 'rgb(248, 248, 245)' && r.plain !== r.zebra && r.avoid === 'avoid', `zebra rows, never split: ${r.zebra} ${r.avoid}`);
  expect(r.numCols >= 1, 'numeric columns are right-aligned: ' + r.numCols);
  expect(/@bottom-left/.test(r.style) && /Napravljeno u TOMI/.test(r.style) && /PRIMER/.test(r.style), 'footer text in the page margin (made in TOMA, and the sample note)');
  await page.emulateMedia({ media: 'screen' }); await page.evaluate(() => document.querySelector('.print-doc')?.remove());
});

await t('documents look: a renamed agency prints none of the sample agency\'s brand (logo, blue line, contact); a column that is empty in every row is not printed', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  await page.evaluate(() => { window.print = () => {}; });
  await page.locator('[data-dx-print=rooming]').first().click(); await page.locator('.print-doc .dx-page').first().waitFor({ state: 'attached' });
  const before = await page.evaluate(() => ({ head: document.querySelector('.print-doc .dx-h').innerHTML, th: [...document.querySelectorAll('.print-doc .pd-tbl th')].map((x) => x.textContent) }));
  expect(/superkamp|img\/brand\//i.test(before.head), 'the sample agency prints its brand');
  expect(before.th.includes('Datum rođenja') && before.th.includes('Gost'), 'the sample has birth dates: the column is printed: ' + before.th.join(','));
  await page.evaluate(() => document.querySelector('.print-doc')?.remove());
  await page.evaluate(() => { const S = window.__toma.store; for (const p of S.all('passenger')) S.update(p.id, { birthDate: '' }); });
  await page.locator('[data-dx-print=rooming]').first().click(); await page.locator('.print-doc .dx-page').first().waitFor({ state: 'attached' });
  const bare = await page.evaluate(() => [...document.querySelectorAll('.print-doc .pd-tbl th')].map((x) => x.textContent));
  expect(!bare.includes('Datum rođenja') && bare.includes('Gost'), 'a column that is empty in every row is not printed: ' + bare.join(','));
  await page.evaluate(() => document.querySelector('.print-doc')?.remove());
  await page.evaluate(() => { const S = window.__toma.store, p = S.all('plan')[0]; S.update(p.id, { agency: 'Moja Agencija d.o.o.', agencyLogo: '', agencyColor: '' }); });
  await page.locator('[data-dx-print=rooming]').first().click(); await page.locator('.print-doc .dx-page').first().waitFor({ state: 'attached' });
  const after = await page.evaluate(() => document.querySelector('.print-doc .dx-h').innerHTML);
  expect(!/superkamp|img\/brand\/|Micka|info@/i.test(after) && /Moja Agencija/.test(after), 'a renamed agency: its own name, none of Super Kamp\'s logo, colour or contact: ' + after.slice(0, 200));
  await page.evaluate(() => document.querySelector('.print-doc')?.remove());
});

await t('documents look (designer): white page in print (light and dark theme), a room never splits (one tbody per room), a totals row, the title for "Save as PDF"', { ...DESK }, async (page) => {
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
    await page.evaluate(() => { window.print = () => {}; });
    await page.locator('[data-dx-print=rooming]').first().click(); await page.locator('.print-doc .dx-page').first().waitFor({ state: 'attached' });
    await page.waitForFunction(() => /Rooming lista/.test(document.title), null, { timeout: 5000 }).catch(() => {}); const title = await page.title();
    await page.emulateMedia({ colorScheme: scheme, media: 'print' });
    const r = await page.evaluate(() => { const cs = (e, p) => getComputedStyle(e)[p], rooms = [...document.querySelectorAll('.print-doc .dx-room')]; return { html: cs(document.documentElement, 'backgroundColor'), body: cs(document.body, 'backgroundColor'), rooms: rooms.length, avoid: rooms.every((x) => cs(x, 'breakInside') === 'avoid'), cont: rooms.some((x) => x.querySelectorAll('tr').length > 1) }; });
    expect(r.html === 'rgb(255, 255, 255)' && r.body === 'rgb(255, 255, 255)', `${scheme}: the printed page is white (html ${r.html}, body ${r.body})`);
    expect(r.rooms > 5 && r.avoid && r.cont, `${scheme}: one tbody per room, never split: ${JSON.stringify(r)}`);
    expect(/Rooming lista/.test(title) && /Zlatibor/.test(title), 'document title while printing: ' + title);
    await page.emulateMedia({ media: 'screen' }); await page.evaluate(() => document.querySelector('.print-doc')?.remove());
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await page.locator('[data-dx-print=kitchen]').first().click(); await page.locator('.print-doc .dx-page').first().waitFor({ state: 'attached' });
  const k = await page.evaluate(() => { const last = document.querySelector('.print-doc .pd-tbl tbody tr:last-child'); return { cls: last.className, cells: [...last.children].map((c) => c.textContent.trim()) }; });
  expect(k.cls === 'dx-tot' && /^(Ukupno)$/.test(k.cells[0]) && Number(k.cells[1]) > 0, 'the kitchen list ends with a totals row: ' + JSON.stringify(k));
  await page.evaluate(() => document.querySelector('.print-doc')?.remove());
});

await t('documents look (QA): the Excel files carry the foot lines — tax counts and guest-nights in the rooming list, the allergy names in the kitchen list', { ...DESK }, async (page) => {
  const { inflateRawSync } = await import('node:zlib');
  const unzip = (buf) => { const f = {}, eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06])); let p = buf.readUInt32LE(eocd + 16); for (let k = 0; k < buf.readUInt16LE(eocd + 10); k++) { const cs = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), off = buf.readUInt32LE(p + 42), name = buf.subarray(p + 46, p + 46 + nl).toString('utf8'), st = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28); f[name] = inflateRawSync(buf.subarray(st, st + cs)).toString('utf8'); p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32); } return f; };
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  for (const [k, re] of [['kitchen', /Alergij[^<]*: [^<]+ — [^<]+/], ['rooming', /noćenja: \d+/]]) {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator(`[data-dx-xlsx=${k}]`).click()]);
    const f = unzip(readFileSync(await dl.path())), sheets = Object.keys(f).filter((n) => /worksheets\/sheet\d+\.xml/.test(n)).map((n) => f[n]).join('\n');
    expect(re.test(sheets), `${k}: the foot lines are in the Excel file`);
  }
});

await t('print in dark mode: the PDF page margin is white, not the app\'s dark background', {}, async (page) => {
  const { execFileSync } = await import('node:child_process'); const { writeFileSync, mkdtempSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path');
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(400);
  await page.evaluate(() => { window.print = () => {}; });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.locator('[data-dx-print=manifest]').first().click(); await page.locator('.print-doc .dx-page').first().waitFor({ state: 'attached' });
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  const pdf = await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
  const d = mkdtempSync(join(tmpdir(), 'toma-pdf-')); writeFileSync(join(d, 'a.pdf'), pdf);
  execFileSync('pdftoppm', ['-r', '20', '-f', '1', '-l', '1', '-png', join(d, 'a.pdf'), join(d, 'p')]);
  const { readdirSync, readFileSync } = await import('node:fs'); const png = readFileSync(join(d, readdirSync(d).find((f) => f.endsWith('.png'))));
  const { inflateSync } = await import('node:zlib'); // top-left pixel: decode the first scanline
  let o = 8, idat = [], w = 0, h = 0, ct = 0; while (o < png.length) { const n = png.readUInt32BE(o), ty = png.toString('ascii', o + 4, o + 8); if (ty === 'IHDR') { w = png.readUInt32BE(o + 8); h = png.readUInt32BE(o + 12); ct = png[o + 17]; } if (ty === 'IDAT') idat.push(png.subarray(o + 8, o + 8 + n)); o += 12 + n; }
  const raw = inflateSync(Buffer.concat(idat)), bpp = ct === 2 ? 3 : ct === 6 ? 4 : 1; const px = raw.subarray(1, 1 + bpp); // filter byte, then pixel (0,0): unfiltered for the first row
  expect(raw[0] <= 1 && px[0] > 240 && px[1] > 240 && px[2] > 240 || raw[0] === 0 && px[0] > 240, `page margin is white: filter ${raw[0]}, rgb ${[...px].join(',')} (${w}×${h})`);
  await page.emulateMedia({ media: 'screen', colorScheme: 'light' }); await page.evaluate(() => document.querySelector('.print-doc')?.remove());
});

await t('documents look: the sample agency\'s print header is the sharp mark plus "SUPER KAMP" as live text on the brand band', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  await page.evaluate(() => { window.print = () => {}; });
  await page.locator('[data-dx-print=rooming]').first().click(); await page.locator('.print-doc .dx-lockup').first().waitFor({ state: 'attached' });
  await page.waitForFunction(() => { const i = document.querySelector('.print-doc .dx-lockup img'); return i && i.complete && i.naturalWidth > 0; });
  const r = await page.evaluate(() => { const l = document.querySelector('.print-doc .dx-lockup'), i = l.querySelector('img'), w = l.querySelector('.dx-wm'); return { src: i.getAttribute('src'), nw: i.naturalWidth, text: w.textContent, i: w.querySelector('i').textContent, b: w.querySelector('b').textContent, live: !w.querySelector('img') }; });
  expect(/img\/brand\/superkamp-mark\.png$/.test(r.src) && r.nw >= 192, 'the HD mark is used (at least 2× print size): ' + r.src + ' ' + r.nw + 'px');
  expect(r.i === 'SUPER' && r.b === 'KAMP' && r.live, 'the name is live text: ' + r.text);
  await page.emulateMedia({ media: 'print' });
  const lines = await page.evaluate(() => { const wm = document.querySelector('.print-doc .dx-lockup .dx-wm'); return { fw: getComputedStyle(wm.querySelector('b')).fontWeight, c: getComputedStyle(wm.querySelector('b')).color + getComputedStyle(wm.querySelector('i')).color, ls: getComputedStyle(wm.querySelector('i')).letterSpacing }; });
  expect(+lines.fw >= 800 && lines.ls !== 'normal' && lines.c === 'rgb(255, 255, 255)rgb(255, 255, 255)', 'KAMP is heavy, SUPER is letter-spaced: ' + JSON.stringify(lines));
  await page.emulateMedia({ media: 'screen' }); await page.evaluate(() => document.querySelector('.print-doc')?.remove());
});
