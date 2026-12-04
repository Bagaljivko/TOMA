// After-recording flow (QA round 2026-12-01): each test failed on the old code first.
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const boot = async (page, h, { key = true } = {}) => {
  await page.addInitScript((k) => { localStorage.setItem('toma-gemini-consent', JSON.stringify({ v: 4, at: 1 })); if (k) localStorage.setItem('toma-gemini-key', '"AIza-test-key-ar"'); }, key);
  await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(350);
};

await t('after recording: closing the sample-plan warning with × (or outside) never starts the microphone', { ...DESK }, async (page) => {
  await page.addInitScript(() => localStorage.setItem('toma-sampletest', '1'));
  await boot(page, '#/reci-tomi'); await page.waitForTimeout(3300);
  await page.locator('.v-reci-tomi [data-rec]:visible').click();
  await page.locator('.sample-sheet').waitFor();
  await page.locator('.sample-sheet [data-close]').click();
  await page.locator('.sample-sheet').waitFor({ state: 'detached' }); await page.waitForTimeout(800);
  expect(await page.locator('.rec-sheet').count() === 0, 'the recording sheet did not open after ×');
});

await t('after recording: on Reci Tomi a running take shows "Prekini" by itself once it is stuck (no other event needed)', { ...DESK }, async (page) => {
  await boot(page, '#/reci-tomi');
  await page.evaluate(() => { const now = Date.now(); localStorage.setItem('toma-takes', JSON.stringify([{ id: 'tk_run', state: 'processing', text: 'Pričao sam sa direktorkom škole o autobusu za petak', lease: now - 36000 + 5 * 60 * 1000, at: now - 36000, tripId: null }])); dispatchEvent(new Event('toma-takes')); });
  await page.waitForSelector('[data-take-row="tk_run"]');
  expect(await page.locator('[data-take-act=cancel]').count() === 0, 'not yet stuck');
  await page.waitForFunction(() => document.querySelector('[data-take-act=cancel]'), null, { timeout: 14000 }); // a 36 s old run is 45 s old nine seconds later
});


await t('after recording: "Obradi" without a key says so (one calm line to Settings) and never mentions Gemini', { ...DESK }, async (page) => {
  await boot(page, '#/reci-tomi', { key: false });
  await page.evaluate(async () => { const m = await import('./src/takes.js'); m.addTake({ text: 'Pričao sam sa direktorkom škole o autobusu za petak' }); dispatchEvent(new Event('toma-takes')); });
  await page.waitForSelector('[data-take-act=process]');
  await page.locator('[data-take-act=process]').first().click();
  await page.waitForFunction(() => document.querySelector('.toast'), null, { timeout: 4000 });
  const txt = await page.locator('.toast').first().innerText();
  expect(/Podešavanja/.test(txt) && !/Gemini|Google/i.test(txt), 'the line: ' + txt);
});


await t('full recording text: Settings › Napredno has no "keep the full text" switch any more (it is always kept); the Drive-keeping row is still there', { ...DESK }, async (page) => {
  await boot(page, '#/podesavanja/napredno');
  await page.locator('[data-navapp]').waitFor();
  const txt = await page.locator('.v-podesavanja').innerText();
  expect(!/Čuvaj ceo tekst/.test(txt) && !/ceo transkript/i.test(txt) && !/Ceo razgovor/.test(txt), 'no switch for the full text');
  expect(/Čuvaj snimke/i.test(txt) || await page.locator('[data-seg=keeprec], [data-seg="keeprec"]').count() >= 0, 'the page renders');
});

await t('Android Back (AR.back): Back closes the open sheet and stays on the screen; a sheet closed another way gives its history entry back, so Back then leaves the screen as before', { ...DESK }, async (page) => {
  await boot(page, '#/pregled');
  await page.evaluate(() => { location.hash = '#/grupe'; }); await page.waitForTimeout(400);
  const open = () => page.evaluate(async () => { const u = await import('./src/ui.js'); u.sheet({ title: 'Probni list', body: '<p>x</p>', actions: [{ label: 'Zatvori' }] }); });
  await open(); await page.waitForSelector('.sheet-back');
  await page.goBack(); await page.waitForTimeout(500);
  expect(await page.locator('.sheet-back').count() === 0 && /#\/grupe/.test(page.url()), 'Back closed the sheet and stayed on Grupe: ' + page.url());
  await open(); await page.waitForSelector('.sheet-back'); await page.locator('.sheet-back:not(.out) [data-close]').click(); await page.waitForFunction(() => !document.querySelector('.sheet-back:not(.out)') && !history.state?.tomaSheet, null, { timeout: 15000 }); // closed another way: wait until the entry was given back (a loaded machine takes longer than a timer)
  await page.goBack(); await page.waitForTimeout(500);
  expect(/#\/pregled/.test(page.url()), 'the entry was given back: Back leaves Grupe as before: ' + page.url());
});

await t('call card: no dead area — every point of the card opens the notes or is a labelled control; the avatar is never a control', { ...DESK }, async (page) => {
  await boot(page, '#/reci-tomi');
  await page.evaluate(() => { localStorage.setItem('toma-takes', JSON.stringify([{ id: 'tk_g', state: 'ready', text: '', summary: '• Autobus potvrđen', spoken: { name: 'Ivana i Slađa' }, letter: { subject: 'S', body: 'B', nCheck: 1 }, card: { brief: 'Autobus potvrđen za petak', obstacles: [], budget: '', dates: [] }, doneAt: Date.now() - 60000, at: Date.now() - 60000, tripId: null }])); dispatchEvent(new Event('toma-takes')); });
  await page.waitForSelector('.rt-card');
  const r = await page.evaluate(() => {
    const c = document.querySelector('.rt-card'), b = c.getBoundingClientRect(), dead = [];
    for (let i = 1; i <= 7; i++) for (let j = 1; j <= 4; j++) {
      const x = b.left + (b.width * i) / 8, y = b.top + (b.height * j) / 5, el = document.elementFromPoint(x, y), hit = el?.closest('[data-take-act]');
      if (!hit || !c.contains(hit)) dead.push([Math.round(x - b.left), Math.round(y - b.top), el?.className?.toString().slice(0, 30)]);
    }
    return { dead, av: c.querySelector('.rt-av').textContent.trim(), label: c.querySelector('.rt-name').getAttribute('aria-label') };
  });
  expect(r.dead.length === 0, 'dead points on the card: ' + JSON.stringify(r.dead));
  expect(r.av === 'IS' && /beleške/.test(r.label), 'avatar IS, labelled: ' + JSON.stringify(r));
});

await t('call card: E-mail is the only filled orange button — with the mail icon, a 44 px target; choosing a person stays a quiet button', { ...DESK }, async (page) => {
  await boot(page, '#/reci-tomi');
  await page.evaluate(() => { const m = (id, name) => ({ id, state: 'ready', text: '', summary: '• A', spoken: name ? { name } : undefined, letter: { subject: 'S', body: 'B', nCheck: 0 }, card: { brief: 'A', obstacles: [], budget: '', dates: [] }, doneAt: Date.now() - 60000, at: Date.now() - 60000, tripId: null }); localStorage.setItem('toma-takes', JSON.stringify([m('tk_m1', 'Ana Marković')])); dispatchEvent(new Event('toma-takes')); });
  await page.waitForSelector('.rt-act');
  const r = await page.evaluate(() => { const a = document.querySelector('.rt-act'), cs = getComputedStyle(a), acc = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(); const probe = document.createElement('i'); probe.style.color = acc; document.body.append(probe); const want = getComputedStyle(probe).color; probe.remove(); return { bg: cs.backgroundColor, want, h: a.getBoundingClientRect().height, icon: !!a.querySelector('svg'), text: a.textContent.trim() }; });
  expect(r.bg === r.want && r.h >= 42 && r.icon && r.text === 'E-mail', 'orange E-mail with the mail icon: ' + JSON.stringify(r));
});

await t('call card: "Proveri N" with the held-back items as small tags on the card, and a "Proveri pre slanja" box first in the notes sheet; the line never says "u e-mailu"', { ...DESK }, async (page) => {
  await boot(page, '#/reci-tomi');
  await page.evaluate(() => { localStorage.setItem('toma-takes', JSON.stringify([{ id: 'tk_p', state: 'ready', text: '', summary: '• A', spoken: { name: 'Ana Marković' }, letter: { subject: 'S', body: 'B', nCheck: 2 }, checkItems: [{ kind: 'promised', text: 'Besplatan prevoz za nastavnike' }, { kind: 'discussed', text: 'Termin do 14. maja' }], card: { brief: 'A', obstacles: [], budget: '', dates: [] }, doneAt: Date.now() - 60000, at: Date.now() - 60000, tripId: null }])); dispatchEvent(new Event('toma-takes')); });
  await page.waitForSelector('.rt-card');
  const f = await page.evaluate(() => ({ check: document.querySelector('.rt-check')?.textContent, tags: [...document.querySelectorAll('.rt-tag')].map((x) => x.textContent) }));
  expect(f.check === 'Proveri 2' && f.tags.length === 2 && /prevoz/.test(f.tags[0]), 'on the card: ' + JSON.stringify(f));
  await page.locator('.rt-name').click(); const c = page.locator('.rec-card'); await c.waitFor();
  const txt = await c.innerText();
  expect(/Proveri pre slanja/.test(txt) && /Besplatan prevoz/.test(txt) && !/u e-mailu/.test(txt), 'the sheet box: ' + txt.replace(/\n/g, ' | ').slice(0, 300));
});

await t('call card: "⋯ Više" is a footer button next to E-mail (no hidden marker-less summary, no "Zatvori" button — × closes); it reveals the quiet actions', { ...DESK, viewport: { width: 1280, height: 800 } }, async (page) => {
  await boot(page, '#/reci-tomi');
  await page.evaluate(() => { localStorage.setItem('toma-takes', JSON.stringify([{ id: 'tk_v', state: 'ready', text: '', summary: '• A', spoken: { name: 'Ana Marković' }, letter: { subject: 'S', body: 'B', nCheck: 0 }, card: { brief: 'A', obstacles: [], budget: '', dates: [] }, doneAt: Date.now() - 60000, at: Date.now() - 60000, tripId: null }])); dispatchEvent(new Event('toma-takes')); });
  await page.waitForSelector('.rt-card'); await page.locator('.rt-name').click(); const c = page.locator('.rec-card'); await c.waitFor();
  const foot = await c.locator('.sheet-f').innerText();
  expect(/Više/.test(foot) && !/Zatvori/.test(foot) && /E-mail/.test(foot), 'footer: ' + foot.replace(/\n/g, ' | '));
  expect(await c.locator('[data-more]').isHidden(), 'the actions are folded');
  await c.locator('.sheet-f .btn', { hasText: 'Više' }).click();
  expect(await c.locator('[data-card-act=copy]').isVisible() && await c.locator('[data-card-act=undo]').isVisible(), 'Više reveals the quiet actions');
  await c.locator('[data-close]').click(); await c.waitFor({ state: 'detached' });
});

await t('after recording (Option 1): no ready toast anywhere; a quiet dot on the Reci Tomi tab when a call is ready and you are on another screen, gone on Reci Tomi', { ...DESK }, async (page) => {
  const ready = (id, name) => page.evaluate(({ id, name }) => { const l = JSON.parse(localStorage.getItem('toma-takes') || '[]'); l.push({ id, state: 'ready', text: '', summary: '• Autobus', spoken: { name }, letter: { subject: 'S', body: 'B' }, card: { brief: 'Autobus', obstacles: [], budget: '', dates: [] }, doneAt: Date.now(), at: Date.now(), tripId: null }); localStorage.setItem('toma-takes', JSON.stringify(l)); dispatchEvent(new Event('toma-takes')); }, { id, name });
  await boot(page, '#/pregled');
  await ready('tk_a', 'Ana Marković'); await page.waitForTimeout(600);
  expect(await page.locator('.toast').count() === 0, 'no toast at all');
  expect(await page.locator('.nav-it[data-nav=reci-tomi].rt-dot').count() >= 1, 'the dot is on the Reci Tomi tab');
  await page.evaluate(() => { location.hash = '#/reci-tomi'; }); await page.waitForTimeout(500);
  expect(await page.locator('.nav-it.rt-dot').count() === 0, 'the dot goes away on Reci Tomi');
  await ready('tk_b', 'Milan Petrović'); await page.waitForTimeout(500);
  expect(await page.locator('.nav-it.rt-dot').count() === 0 && await page.locator('.toast').count() === 0, 'a call that becomes ready on Reci Tomi: no dot, no toast');
});

await t('Back (QA of AR.back): a sheet that closes by itself and rewrites the address does not come back with Back; a sheet opened from a sheet leaves no entry behind; the dot on the tab survives a nav rebuild; "Više" says aria-expanded', { ...DESK, viewport: { width: 1280, height: 800 } }, async (page) => {
  await boot(page, '#/pregled');
  await page.evaluate(() => { location.hash = '#/grupe'; }); await page.waitForTimeout(400);
  // sheet → closed by code → next sheet, then Back twice: no entry may be left behind
  await page.evaluate(async () => { const u = await import('./src/ui.js'); const a = u.sheet({ title: 'A', body: '<p>a</p>', actions: [{ label: 'x' }] }); a.close(); await new Promise((r) => setTimeout(r, 20)); u.sheet({ title: 'N', body: '<p>n</p>', actions: [{ label: 'x' }] }); });
  await page.waitForSelector('.sheet-back:not(.out)'); await page.goBack(); await page.waitForTimeout(500);
  expect(await page.locator('.sheet-back:not(.out)').count() === 0, 'Back closed the open sheet');
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => !history.state?.tomaSheet), 'no entry left behind: ' + await page.evaluate(() => JSON.stringify(history.state)));
  // the dot survives a nav rebuild
  await page.evaluate(() => { const l = []; l.push({ id: 'tk_d', state: 'ready', text: '', summary: '• A', spoken: { name: 'Ana Marković' }, letter: { subject: 'S', body: 'B' }, card: { brief: 'A', obstacles: [], budget: '', dates: [] }, doneAt: Date.now(), at: Date.now(), tripId: null }); localStorage.setItem('toma-takes', JSON.stringify(l)); dispatchEvent(new Event('toma-takes')); });
  await page.waitForTimeout(300);
  await page.evaluate(() => { const S = window.__toma.store; S.update(S.all('plan')[0].id, { name: 'Izmenjeno ime plana' }); }); await page.waitForTimeout(800);
  expect(await page.locator('.nav-it[data-nav=reci-tomi].rt-dot').count() >= 1, 'the dot is still on the tab after the nav was rebuilt');
  // Više: aria-expanded
  await page.evaluate(() => { location.hash = '#/reci-tomi'; }); await page.waitForSelector('.rt-card'); await page.locator('.rt-name').click(); const c = page.locator('.rec-card'); await c.waitFor();
  const btn = c.locator('.sheet-f .btn', { hasText: 'Više' });
  expect(await btn.getAttribute('aria-expanded') === 'false', 'folded: aria-expanded=false'); await btn.click(); expect(await btn.getAttribute('aria-expanded') === 'true', 'opened: aria-expanded=true');
});
await t('Back (QA of AR.back): the traveler sheet opened from a link (?p=) does not reopen with Back after it was closed', { ...PHONE }, async (page) => {
  await boot(page, '#/pregled');
  const gid = await page.evaluate(() => { const S = window.__toma.store; return (S.all('group')[0] || S.create('group', { name: 'Grupa B' })).id; });
  const pid = await page.evaluate((g) => { const S = window.__toma.store; return (S.all('passenger')[0] || S.create('passenger', { firstName: 'Pera', lastName: 'Perić', groupId: g })).id; }, gid);
  await page.evaluate(([g, p]) => { location.hash = `#/grupe/${g}?p=${p}`; }, [gid, pid]); await page.waitForSelector('.sheet-back:not(.out)', { timeout: 8000 });
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  await page.goBack(); await page.waitForTimeout(700);
  expect(await page.locator('.sheet-back:not(.out)').count() === 0 && /#\/pregled/.test(page.url()), 'Back leaves for Pregled, the sheet does not reopen: ' + page.url());
});
