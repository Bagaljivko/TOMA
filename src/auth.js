// Google sign-in for Drive (same proven approach as Gitara):
//  1. On a tap: Google asks "Allow" once (Google Identity Services, popup, authorization-code flow).
//  2. The token helper (TOMA's Apps Script, tools/token-helper.gs, holds the client secret) swaps the code for a short
//     access token (1 h) + a long-lived refresh token, which stays ONLY on this device.
//  3. From then on a fresh access token is fetched silently through the helper — no popup, no "sign in again".
//  Fallback without the helper: GIS token client with prompt:'none' (Google may briefly flash its window).
// Client ID and helper URL live in config.js (one-line swap to a TOMA-specific project later).
import { GOOGLE_CLIENT_ID, TOKEN_HELPER_URL, DRIVE_SCOPES } from './config.js';
import { local } from './store.js';
import { t } from './i18n.js';

const GIS_URL = 'https://accounts.google.com/gsi/client';
const SCOPE = DRIVE_SCOPES.join(' ');
export class AuthError extends Error { constructor(msg, code) { super(msg); this.code = code; } }

const st = { connected: false, email: '', name: '', token: '', exp: 0, needsReconnect: false, busy: false };
{ const s = local.get('google'); if (s) Object.assign(st, { connected: !!s.connected, email: s.email || '', name: s.name || '', userId: s.userId || '', picture: s.picture || '' }); const tk = local.get('google-token'); if (tk && tk.exp > Date.now()) Object.assign(st, { token: tk.t, exp: tk.exp }); }
const listeners = new Set();
export const authState = () => ({ ...st, longAccess: !!local.get('google-rt') });
export const onAuth = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach((fn) => { try { fn(authState()); } catch {} });
function save() {
  local.set('google', { connected: st.connected, email: st.email, name: st.name, userId: st.userId || '', picture: st.picture || '' });
  if (st.token) local.set('google-token', { t: st.token, exp: st.exp }); else local.del('google-token');
}
/** Google's consent screen lets people untick Drive: without drive.file TOMA can't sync — say so instead of connecting. */
const needDrive = (scope) => { if (scope && !/\/auth\/drive\.file\b/.test(scope)) throw new AuthError(t('auth.e.scope'), 'scope'); };
const useToken = (tok, expiresIn) => { st.token = tok; st.exp = Date.now() + (Number(expiresIn) || 3600) * 1000 - 60000; st.needsReconnect = false; };

// ---------------- Google Identity Services ----------------
let gis = null;
function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (navigator.onLine === false) return Promise.reject(new AuthError(t('auth.e.offline'), 'offline'));
  gis = gis || new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = GIS_URL; s.async = true;
    s.onload = res; s.onerror = () => { gis = null; s.remove(); rej(new AuthError(t('auth.e.load'), 'offline')); };
    document.head.append(s);
  });
  return gis;
}
/** When the user comes back from Google's window and nothing arrives within 12 s → "stuck" (e.g. Family Link). */
function popupWatch(fail) {
  let away = false, t1 = 0;
  const leave = () => { away = true; clearTimeout(t1); };
  const back = () => { if (!away || document.hidden) return; clearTimeout(t1); t1 = setTimeout(() => fail(), 12000); };
  const vis = () => (document.hidden ? leave() : back());
  addEventListener('blur', leave); addEventListener('focus', back); document.addEventListener('visibilitychange', vis);
  const all = setTimeout(fail, 180000);
  return () => { clearTimeout(t1); clearTimeout(all); removeEventListener('blur', leave); removeEventListener('focus', back); document.removeEventListener('visibilitychange', vis); };
}

async function helper(body) {
  const ctrl = new AbortController(), tm = setTimeout(() => ctrl.abort(), 20000);
  try { return await (await fetch(TOKEN_HELPER_URL, { method: 'POST', body: JSON.stringify(body), signal: ctrl.signal, redirect: 'follow' })).json(); } // text/plain: no CORS preflight
  finally { clearTimeout(tm); }
}

/** Silent refresh through the helper. true = new access token. */
async function refreshQuiet() {
  const saved = local.get('google-rt');
  if (!TOKEN_HELPER_URL || !saved?.rt || navigator.onLine === false) return false;
  let r;
  try { r = await helper({ a: 'refresh', rt: saved.rt }); } catch { return false; }
  if (r && (r.error === 'invalid_grant' || r.error === 'unauthorized_client')) { local.del('google-rt'); return false; } // revoked / expired
  if (!r?.access_token) return false;
  useToken(r.access_token, r.expires_in); save(); emit();
  return true;
}

async function codeFlow({ hint, pick }) {
  await loadGis();
  const code = await new Promise((resolve, reject) => {
    const stop = popupWatch(() => reject(new AuthError(t('auth.e.stuck'), 'stuck')));
    const done = (fn) => (v) => { stop(); fn(v); };
    google.accounts.oauth2.initCodeClient({
      client_id: GOOGLE_CLIENT_ID, scope: SCOPE, ux_mode: 'popup', include_granted_scopes: true,
      ...(hint && !pick ? { hint } : {}), ...(pick ? { select_account: true } : {}),
      callback: done((resp) => (resp?.code ? resolve(resp.code) : reject(new AuthError(t(resp?.error === 'access_denied' ? 'auth.e.denied' : 'auth.e.failed'), resp?.error === 'access_denied' ? 'denied' : 'auth')))),
      error_callback: done((err) => reject(new AuthError(t(err?.type === 'popup_closed' ? 'auth.e.cancelled' : err?.type === 'popup_failed_to_open' ? 'auth.e.popup' : 'auth.e.failed'), err?.type === 'popup_closed' ? 'cancelled' : err?.type === 'popup_failed_to_open' ? 'popup' : 'auth'))),
    }).requestCode();
  });
  let r = null;
  try { r = await helper({ a: 'exchange', code }); } catch { r = null; }
  if (!r?.access_token) throw new AuthError(t('auth.e.failed'), 'helper');
  needDrive(r.scope);
  useToken(r.access_token, r.expires_in);
  if (r.refresh_token) local.set('google-rt', { rt: r.refresh_token, scope: r.scope || '' });
}

let pending = null, tokenClient = null;
async function tokenFlow({ interactive, hint, pick }) {
  await loadGis();
  tokenClient = tokenClient || google.accounts.oauth2.initTokenClient({
    client_id: GOOGLE_CLIENT_ID, scope: SCOPE,
    callback: (resp) => { const p = pending; pending = null; if (!p) return; if (resp.error) p.reject(new AuthError(t('auth.e.failed'), 'auth')); else p.resolve(resp); },
    error_callback: (err) => { const p = pending; pending = null; if (!p) return; p.reject(new AuthError(t(err?.type === 'popup_closed' ? 'auth.e.cancelled' : 'auth.e.failed'), err?.type === 'popup_closed' ? 'cancelled' : 'auth')); },
  });
  const resp = await new Promise((resolve, reject) => {
    pending = { resolve, reject };
    const opts = { prompt: interactive ? (hint && !pick ? '' : 'select_account') : 'none', include_granted_scopes: true };
    if (hint && !pick) opts.login_hint = hint;
    tokenClient.requestAccessToken(opts);
    if (!interactive) setTimeout(() => { if (pending?.resolve === resolve) { pending = null; reject(new AuthError(t('auth.e.failed'), 'auth')); } }, 20000);
  });
  needDrive(resp.scope);
  useToken(resp.access_token, resp.expires_in);
}

/** Who is signed in (scopes openid + userinfo.email + userinfo.profile): stable id, name, email, picture. */
async function whoAmI() {
  const r = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${st.token}` } });
  if (!r.ok) return;
  const u = await r.json();
  st.email = u.email || st.email; st.name = u.name || st.name; st.userId = u.sub || st.userId; st.picture = u.picture || st.picture;
}

// ---------------- public ----------------
/** From a tap: connect Google Drive (pick = choose another account). */
export async function connect({ pick = false } = {}) {
  st.busy = true; emit();
  globalThis.__tomaSigningIn = Date.now(); // keeps the service worker from reloading the app mid sign-in
  try {
    if (TOKEN_HELPER_URL) {
      try { await codeFlow({ hint: st.email, pick }); }
      catch (e) { if (['cancelled', 'denied', 'popup', 'offline', 'stuck', 'scope'].includes(e.code)) throw e; await tokenFlow({ interactive: true, hint: st.email, pick }); }
    } else await tokenFlow({ interactive: true, hint: st.email, pick });
    st.connected = true;
    await whoAmI().catch(() => {});
    save();
  } finally { st.busy = false; globalThis.__tomaSigningIn = 0; emit(); }
}

/** A valid access token without any window (stored, or refreshed silently). Throws code 'reconnect' if impossible. */
export async function getToken({ force = false, silent = false } = {}) {
  if (!force && st.token && Date.now() < st.exp) return st.token;
  if (await refreshQuiet()) return st.token;
  // background sync never opens a window: without a long-term grant it asks the user to reconnect (one tap)
  if (silent) {
    if (navigator.onLine === false) throw new AuthError(t('auth.e.offline'), 'offline');
    if (local.get('google-rt')?.rt && TOKEN_HELPER_URL) throw new AuthError(t('auth.e.failed'), 'token'); // helper unreachable: try later
    st.needsReconnect = st.connected; st.token = ''; save(); emit();
    throw new AuthError(t('auth.e.expired'), 'reconnect');
  }
  try { await tokenFlow({ interactive: false, hint: st.email }); save(); emit(); return st.token; }
  catch { st.needsReconnect = st.connected; st.token = ''; save(); emit(); throw new AuthError(t('auth.e.expired'), 'reconnect'); }
}

export async function disconnect() {
  const tk = st.token;
  Object.assign(st, { connected: false, email: '', name: '', token: '', exp: 0, needsReconnect: false });
  local.del('google-rt'); save(); emit();
  if (tk && window.google?.accounts?.oauth2) { try { google.accounts.oauth2.revoke(tk, () => {}); } catch {} }
}

/** At start (after first paint): renew the access token quietly so the user never has to sign in again. */
export function initAuth() {
  if (st.connected && !(st.token && Date.now() < st.exp)) refreshQuiet().catch(() => {});
}
