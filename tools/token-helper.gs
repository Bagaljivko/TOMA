/**
 * TOMA — Google token helper (Google Apps Script in the app owner's account). Same helper as MARLI.
 * Deployed URL: TOKEN_HELPER_URL in src/config.js.
 *
 * Google's access token lasts 1 h. Renewing it silently needs the OAuth client secret, which must never be in the app
 * or this repository — it lives only in this script's Script properties (CLIENT_ID, CLIENT_SECRET of "TOMA web").
 *
 * Stores nothing, logs nothing:
 *   {a:'exchange', code}  one-time code from the popup "postmessage" code flow → access token + refresh token
 *   {a:'refresh', rt}     refresh token → new access token
 *   GET                   health check {ok, configured}
 *
 * Deploy: Deploy → New deployment → Web app → Execute as: Me → Who has access: Anyone.
 */
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

function doPost(e) {
  let p = {};
  try { p = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return out({ error: 'bad_request' }); }
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('CLIENT_ID'), secret = props.getProperty('CLIENT_SECRET');
  if (!id || !secret) return out({ error: 'not_configured' });
  let payload;
  if (p.a === 'exchange' && typeof p.code === 'string' && p.code.length < 2000) {
    payload = { code: p.code, client_id: id, client_secret: secret, redirect_uri: 'postmessage', grant_type: 'authorization_code' };
  } else if (p.a === 'refresh' && typeof p.rt === 'string' && p.rt.length < 2000) {
    payload = { refresh_token: p.rt, client_id: id, client_secret: secret, grant_type: 'refresh_token' };
  } else {
    return out({ error: 'bad_request' });
  }
  const r = UrlFetchApp.fetch(TOKEN_URL, { method: 'post', payload: payload, muteHttpExceptions: true });
  let j = {};
  try { j = JSON.parse(r.getContentText()); } catch (err) { return out({ error: 'google_error' }); }
  if (j.error) return out({ error: j.error });
  return out({ access_token: j.access_token, expires_in: j.expires_in, scope: j.scope, refresh_token: j.refresh_token });
}

// Provera u pregledaču (otvori Web app URL): samo potvrda da radi, bez ikakvih podataka.
function doGet() { return out({ ok: true, configured: !!PropertiesService.getScriptProperties().getProperty('CLIENT_SECRET') }); }

function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
