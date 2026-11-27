/**
 * TOMA — Google token helper (Google Apps Script, free, runs in the app owner's Google account).
 * Same helper as Gitara/MARLI. TOMA currently uses the MARLI deployment (see src/config.js).
 *
 * Why: Google gives a short access token (1 h). Renewing it silently needs the client secret, which must never be
 * in the app or in this repository — so it lives only here, in "Script properties".
 *
 * What it does (stores nothing, logs nothing):
 *   {a:'exchange', code}  → one-time code from "Allow" → short access token + long-lived refresh token (back to the device)
 *   {a:'refresh', rt}     → refresh token → new short access token
 *
 * Setting up TOMA's own helper (before the agency uses TOMA):
 *   1. Google Cloud → new project "TOMA" → enable Drive API → OAuth consent screen → Credentials → OAuth client ID
 *      (type "Web application"), Authorized JavaScript origins: https://bagaljivko.github.io and http://localhost:8080.
 *   2. script.google.com → New project → paste this file → Save.
 *   3. Project settings → Script properties: CLIENT_ID and CLIENT_SECRET of that web client.
 *   4. Deploy → New deployment → "Web app" → Execute as: Me → Who has access: Anyone → Deploy.
 *   5. Put the client ID and the "Web app URL" (…/exec) into src/config.js. Neither is secret.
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
