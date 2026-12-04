// Branding (N8): fixed colour set (contrast in light AND dark), small-logo check, and what a link / file may carry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SWATCHES, swatch, brandColors, validLogo, initials, contrast, LOGO_MAX } from '../src/brand.js';
import { cleanPkg, pkgSig, sealPkg, openPkg, newKey, SHARE_V } from '../src/share.js';
import { SCHEMA } from '../src/schema.js';

const PNG = 'data:image/png;base64,' + 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ'.repeat(4);
const trv = { v: SHARE_V, k: 'trv', id: 'g.p', at: 1, exp: '2099-01-01', trip: 'T', date: '2098-12-29', ag: 'Sunce', ap: '', s: [['Škola', 'NS', '', 45, 19, 330]], pk: [] };
const drv = { v: SHARE_V, k: 'drv', id: 'v.p', exp: '2099-01-01', trip: 'T', date: '2098-12-29', ag: 'Sunce', ap: '', veh: ['V1', '', ''], drv: '', g: [], s: [['p', 'Škola', '', '', 45, 19, 330, [], 0]] };
const gd = { v: SHARE_V, k: 'gd', id: 'g.p', at: 1, exp: '2099-01-01', trip: 'T', date: '2098-12-29', ag: 'Sunce', s: [], p: [], d: [] };

test('every colour keeps text readable on the button AND the button readable on the page, in light and dark', () => {
  assert.equal(SWATCHES.length, 8);
  for (const w of SWATCHES) {
    for (const bg of ['#ffffff', '#F7F7F5']) assert.ok(contrast(w.l, bg) >= 4.5, `${w.id} light fill on ${bg}: ${contrast(w.l, bg).toFixed(2)}`);
    assert.ok(contrast('#ffffff', w.l) >= 4.5, `${w.id} white text on the light fill`);
    for (const bg of ['#141416', '#18181B', '#0A0A0B']) assert.ok(contrast(w.d, bg) >= 4.5, `${w.id} dark fill on ${bg}: ${contrast(w.d, bg).toFixed(2)}`);
    assert.ok(contrast('#0A0A0B', w.d) >= 4.5, `${w.id} dark text on the dark fill`);
  }
  assert.deepEqual(brandColors('blue', false), { fill: '#1D6FD1', on: '#ffffff' });
  assert.deepEqual(brandColors('blue', true), { fill: '#6AAEFF', on: '#0A0A0B' });
  assert.equal(brandColors('#ff0000', false), null, 'only the fixed set, never a free colour');
  assert.equal(swatch('toma; background:url(x)'), null);
});

test('the logo is a small png/webp data URI and nothing else', () => {
  assert.ok(validLogo(PNG) && validLogo(PNG.replace('png', 'webp')));
  for (const bad of ['data:image/svg+xml;base64,' + 'A'.repeat(40), 'data:image/jpeg;base64,' + 'A'.repeat(40), 'data:image/gif;base64,' + 'A'.repeat(40), 'javascript:alert(1)', 'https://x.test/a.png',
    'data:image/png;charset=utf8;base64,' + 'A'.repeat(40), 'data:image/png;base64,' + 'A'.repeat(LOGO_MAX), 'data:image/png;base64,AAA"onerror="x', 5, null, ''])
    assert.equal(validLogo(bad), false, String(bad).slice(0, 40));
});

test('initials for the monogram tile', () => {
  assert.equal(initials('Agencija Sunce'), 'AS'); assert.equal(initials('Šumadija tours'), 'ŠT'); assert.equal(initials('Kontiki'), 'KO'); assert.equal(initials(''), '');
  assert.ok(!initials('!!! ---') && !initials('„“'), 'a name with no letters gives no initials (the page then keeps the TOMA icon, never an empty coloured square)');
});

test('plan fields exist in the schema, the colour only from the set', () => {
  assert.ok(SCHEMA.plan.agencyLogo && SCHEMA.plan.agencyColor && SCHEMA.plan.brandDriver);
  assert.deepEqual(SCHEMA.plan.agencyColor.oneOf, SWATCHES.map((w) => w.id));
});

test('a link or file is read strictly: forged colour / logo are dropped, an unbranded link stays exactly as it was', async () => {
  for (const p of [trv, drv, gd]) { const c = cleanPkg(p); assert.ok(!('ac' in c) && !('lg' in c), p.k + ': nothing added when not set'); }
  const forgedAc = ['red', '#ff0000', 'toma;background:url(//x)', 'TOMA', 7, {}];
  for (const p of [trv, drv, gd]) for (const ac of forgedAc) assert.ok(!('ac' in cleanPkg({ ...p, ac })), `${p.k} ac ${JSON.stringify(ac)}`);
  assert.equal(cleanPkg({ ...trv, ac: 'teal' }).ac, 'teal'); assert.equal(cleanPkg({ ...drv, ac: 'plum' }).ac, 'plum');
  assert.ok(!('lg' in cleanPkg({ ...trv, lg: PNG })), 'the parents\' link never carries a picture (QR size)');
  assert.ok(!('lg' in cleanPkg({ ...drv, lg: PNG })), 'nor the driver\'s');
  assert.equal(cleanPkg({ ...gd, lg: PNG, ac: 'blue' }).lg, PNG, 'the guide\'s encrypted list may');
  for (const lg of ['data:image/svg+xml;base64,' + 'A'.repeat(40), 'javascript:alert(1)', PNG + '"><script>', 'data:image/png;base64,' + 'A'.repeat(LOGO_MAX)])
    assert.ok(!('lg' in cleanPkg({ ...gd, lg })), 'forged logo dropped: ' + lg.slice(0, 30));
});

test('a changed colour or logo makes a sent link / list "out of date"; the sealed list round-trips the brand', async () => {
  assert.notEqual(pkgSig(cleanPkg(trv)), pkgSig(cleanPkg({ ...trv, ac: 'blue' })));
  assert.notEqual(pkgSig(cleanPkg({ ...gd, ac: 'blue' })), pkgSig(cleanPkg({ ...gd, ac: 'blue', lg: PNG })));
  const key = newKey(), p = cleanPkg({ ...gd, ac: 'green', lg: PNG });
  assert.deepEqual(await openPkg(await sealPkg(p, key), key), p);
});
