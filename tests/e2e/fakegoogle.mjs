// Fake Google for browser tests (TESTING.md gap T1): Google Identity Services (code + token clients), TOMA's token helper,
// and the userinfo endpoint — driven by a scenario that a test can change at any moment. Nothing reaches the real Google.
//
//   const g = await installGoogle(ctx, HELPER_URL, { gis: 'ok' });
//   g.set({ gis: 'closed' })            // the next sign-in: the user closes Google's window
//
// gis:      'ok' | 'closed' (popup_closed) | 'blocked' (popup_failed_to_open) | 'denied' (access_denied) | 'silent' (no answer at all)
// scope:    the scopes Google grants (granular consent: a user can untick Drive)
// helper:   'ok' | 'down' (network error) | 'nort' (no refresh token in the answer)
// refresh:  'ok' | 'revoked' (invalid_grant) | 'down'
// token:    token-client fallback: 'ok' | 'closed'
// user:     { sub, name, email }
export const FULL_SCOPE = 'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/drive.file';

export async function installGoogle(ctx, helperUrl, init = {}) {
  const sc = { gis: 'ok', scope: FULL_SCOPE, helper: 'ok', refresh: 'ok', token: 'ok', user: { sub: '1234', name: 'Ana Test', email: 'ana.test@example.com' }, ...init };
  const calls = [];
  const cors = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  // GIS reads the scenario from window.__gisCfg (set per page below), so a test can switch behaviour without reloading
  await ctx.addInitScript((cfg) => { window.__gisCfg = cfg; window.__gis = { code: 0, token: 0 }; }, { gis: sc.gis, scope: sc.scope, token: sc.token });
  await ctx.route('https://accounts.google.com/gsi/client', (r) => r.fulfill({ contentType: 'text/javascript', body: `window.google={accounts:{oauth2:{
    initCodeClient(c){return{requestCode(){const g=window.__gisCfg;__gis.code++;__gis.scope=c.scope;__gis.client=c.client_id;__gis.selectAccount=!!c.select_account;
      if(g.gis==='silent')return;
      setTimeout(()=>{if(g.gis==='ok')c.callback({code:'4/test-code',scope:g.scope});else if(g.gis==='denied')c.callback({error:'access_denied'});else c.error_callback({type:g.gis==='blocked'?'popup_failed_to_open':'popup_closed'});},30);}}},
    initTokenClient(c){return{requestAccessToken(o){const g=window.__gisCfg;__gis.token++;__gis.prompt=o&&o.prompt;
      setTimeout(()=>{if(g.token==='ok')c.callback({access_token:'at-tok',expires_in:3599,scope:g.scope});else c.error_callback({type:'popup_closed'});},30);}}},
    revoke(t,cb){__gis.revoked=t;cb&&cb()}}}};` }));
  await ctx.route(helperUrl, async (r) => {
    const b = JSON.parse(r.request().postData() || '{}');
    calls.push(b.a + ':' + (b.code || b.rt));
    if (b.a === 'exchange') {
      if (sc.helper === 'down') return r.abort();
      return r.fulfill({ headers: cors, body: JSON.stringify({ access_token: 'at-1', expires_in: 3599, scope: sc.scope, ...(sc.helper === 'nort' ? {} : { refresh_token: 'rt-1' }) }) });
    }
    if (sc.refresh === 'down') return r.abort();
    const body = sc.refresh === 'revoked' || b.rt !== 'rt-1' ? { error: 'invalid_grant' } : { access_token: 'at-2', expires_in: 3599, scope: sc.scope };
    return r.fulfill({ headers: cors, body: JSON.stringify(body) });
  });
  await ctx.route('https://openidconnect.googleapis.com/v1/userinfo', (r) => r.fulfill({ headers: cors, body: JSON.stringify({ picture: '', ...sc.user }) }));
  return {
    calls,
    /** Change the scenario; pages already open get the new GIS behaviour at once. */
    async set(patch, pages = ctx.pages()) {
      Object.assign(sc, patch);
      for (const p of pages) await p.evaluate((cfg) => { window.__gisCfg = cfg; }, { gis: sc.gis, scope: sc.scope, token: sc.token }).catch(() => {});
    },
    scenario: sc,
  };
}
