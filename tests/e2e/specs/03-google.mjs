// Google sign-in (simulator and token helper).
/* eslint-disable no-unused-vars */
import { t, expect, only, srv, browser, devices, chromium, ROOT, require, built, APP_DIR, DESK, PHONE, hash, errCount, realSheetHits, serve, createFakeDrive, installDrive, deviceInit, installGoogle, mkdtempSync, cpSync, writeFileSync, tmpdir, join, dirname, execSync } from '../lib.mjs';

// Google sign-in, end to end in the browser with Google's popup and the token helper simulated:
// connect once → long-lived access stored on the device → after the hour runs out, renewed silently (no popup at all).
const HELPER = (await import('../../../src/config.js')).TOKEN_HELPER_URL;
async function fakeGoogle(ctx, calls) {
  const cors = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  await ctx.route('https://accounts.google.com/gsi/client', (r) => r.fulfill({ contentType: 'text/javascript', body: `window.__gis={code:0,token:0};window.google={accounts:{oauth2:{
    initCodeClient(c){return{requestCode(){__gis.code++;__gis.scope=c.scope;__gis.client=c.client_id;setTimeout(()=>c.callback({code:'4/test-code'}),30)}}},
    initTokenClient(c){return{requestAccessToken(){__gis.token++;setTimeout(()=>c.error_callback({type:'popup_closed'}),30)}}},
    revoke(t,cb){__gis.revoked=t;cb&&cb()}}}};` }));
  await ctx.route(HELPER, async (r) => {
    const b = JSON.parse(r.request().postData() || '{}');
    calls.push(b.a + ':' + (b.code || b.rt));
    const body = b.a === 'exchange' ? { access_token: 'at-1', expires_in: 3599, refresh_token: 'rt-1', scope: 'openid https://www.googleapis.com/auth/drive.file' }
      : b.rt === 'rt-1' ? { access_token: 'at-2', expires_in: 3599, scope: 'openid https://www.googleapis.com/auth/drive.file' } : { error: 'invalid_grant' };
    await r.fulfill({ headers: cors, body: JSON.stringify(body) });
  });
  await ctx.route('https://openidconnect.googleapis.com/v1/userinfo', (r) => r.fulfill({ headers: cors, body: JSON.stringify({ sub: '1234', name: 'Ana Test', email: 'ana.test@example.com', picture: '' }) }));
}
const ls = (page, k) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), k);

await t('Google sign-in simulator (T1): closed window, blocked popup, refused, Drive unticked, helper down (fallback + later), stuck window — each says what happened, nothing half-connected', { ...DESK }, async (page, ctx) => {
  const g = await installGoogle(ctx, HELPER);
  await page.clock.install();
  await page.goto(srv.base + '#/podesavanja'); await page.locator('[data-act=connect]').waitFor();
  const toast = async (re) => { await page.locator('.toast', { hasText: re }).first().waitFor({ timeout: 4000 }); await page.evaluate(() => document.querySelectorAll('.toast').forEach((x) => x.remove())); };
  const state = () => page.evaluate(() => ({ g: JSON.parse(localStorage.getItem('toma-google') || 'null'), rt: localStorage.getItem('toma-google-rt'), tok: localStorage.getItem('toma-google-token') }));
  const notConnected = async (why) => { const s = await state(); expect(!s.g?.connected && !s.rt && !s.tok, why + ': nothing half-connected ' + JSON.stringify(s)); };
  const tap = async () => { await page.locator('[data-act=connect]').click(); await page.clock.runFor(200); };
  // 1. the user closes Google's window → quiet, not connected
  await g.set({ gis: 'closed' }); await tap(); await page.clock.runFor(500);
  expect(await page.locator('.toast.bad').count() === 0, 'closing the window is not an error'); await notConnected('closed');
  // 2. popup blocked → says so
  await g.set({ gis: 'blocked' }); await tap(); await toast(/prozor|blokir|popup/i); await notConnected('blocked');
  // 3. refused → says so
  await g.set({ gis: 'denied' }); await tap(); await toast('Pristup nije odobren'); await notConnected('denied');
  // 4. Drive unticked on Google's consent screen → explain, do not connect
  await g.set({ gis: 'ok', scope: 'openid https://www.googleapis.com/auth/userinfo.email' }); await tap(); await toast('štikliran „Google Drive“'); await notConnected('Drive unticked');
  // 5. token helper down during sign-in → falls back to Google's own token (connected, but no long access)
  await g.set({ scope: undefined }); g.scenario.scope = (await import('../fakegoogle.mjs')).FULL_SCOPE; await g.set({ helper: 'down' }); await tap(); await page.clock.runFor(1000);
  await page.locator('.drive-row').filter({ hasText: 'ana.test@example.com' }).waitFor();
  expect(!(await state()).rt, 'no long access without the helper');
  // 6. later the helper is down while the short token expired → "try later", never "sign in again"
  await page.evaluate(() => { localStorage.setItem('toma-google-rt', JSON.stringify({ rt: 'rt-1' })); localStorage.setItem('toma-google-token', JSON.stringify({ t: 'x', exp: 1 })); });
  await g.set({ refresh: 'down' }); await page.reload(); await page.locator('.drive-row').first().waitFor();
  const silent = await page.evaluate(async () => { const A = await import('./src/auth.js'); try { await A.getToken({ silent: true }); return 'ok'; } catch (e) { return e.code + ':' + A.authState().needsReconnect; } });
  expect(silent === 'token:false', 'helper down → try later, no reconnect prompt: ' + silent);
  // 7. Google's window never answers (e.g. a family-managed account): back on TOMA → after 12 s "Google did not respond"
  await page.evaluate(() => { localStorage.clear(); }); await page.reload(); await page.locator('[data-act=connect]').waitFor();
  await g.set({ gis: 'silent', helper: 'ok', refresh: 'ok' }); await page.locator('[data-act=connect]').click(); await page.clock.runFor(100);
  await page.evaluate(() => { dispatchEvent(new Event('blur')); dispatchEvent(new Event('focus')); });
  await page.clock.runFor(13000); await toast('Google nije odgovorio'); await notConnected('stuck');
});

await t('Google: sign in once, then renew silently; revoked access asks again', { ...DESK }, async (page, ctx) => {
  const calls = [];
  await fakeGoogle(ctx, calls);
  await page.goto(srv.base + '#/podesavanja');
  await page.locator('[data-act=connect]').click();
  await page.locator('.drive-row').filter({ hasText: 'ana.test@example.com' }).waitFor();
  expect((await page.evaluate(() => __gis.client)).startsWith('697491932943-'), 'TOMA client id');
  expect(/drive\.file/.test(await page.evaluate(() => __gis.scope)) && !/appdata/.test(await page.evaluate(() => __gis.scope)), 'only consent-screen scopes');
  expect(calls.join() === 'exchange:4/test-code', 'code exchanged by the helper');
  expect((await ls(page, 'toma-google-rt')).rt === 'rt-1', 'long-lived access kept on the device');
  await page.goto(srv.base + '#/podesavanja/google-drive'); await page.locator('.drive-card').filter({ hasText: 'Ostaješ prijavljen' }).waitFor();
  // an hour later: the short token has expired → renewed through the helper, without loading Google's popup at all
  await page.evaluate(() => localStorage.setItem('toma-google-token', JSON.stringify({ t: 'at-1', exp: 1 })));
  await page.reload();
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem('toma-google-token') || '{}').t === 'at-2'), null, { timeout: 8000 });
  expect(await page.evaluate(() => !window.google), 'no Google window or script needed');
  expect(calls.at(-1) === 'refresh:rt-1', 'silent refresh');
  await page.locator('.drive-card.on').filter({ hasText: 'ana.test@example.com' }).waitFor();
  // access revoked in the Google account → the stored permission is dropped (the next tap on Connect asks again)
  await page.evaluate(() => { localStorage.setItem('toma-google-rt', JSON.stringify({ rt: 'rt-revoked' })); localStorage.setItem('toma-google-token', JSON.stringify({ t: 'at-2', exp: 1 })); });
  await page.reload();
  await page.waitForFunction(() => !localStorage.getItem('toma-google-rt'), null, { timeout: 8000 });
  // disconnect clears everything
  await page.goto(srv.base + '#/podesavanja/google-drive'); await page.locator('[data-act=disconnect]').click();
  await page.locator('.sheet .btn.primary').click();
  await page.locator('[data-act=connect]').waitFor();
  expect(!(await ls(page, 'toma-google-token')) && !(await ls(page, 'toma-google-rt')), 'tokens removed');
});
