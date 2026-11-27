// TOMA token helper — Cloudflare Worker ("toma-auth").
//
// Why: Google's access token lasts 1 hour. Renewing it silently needs the OAuth client secret, which must never be in
// the app or in this repository. It lives only here, as the Worker secret GOOGLE_CLIENT_SECRET.
//
// What it does (stores nothing, logs nothing):
//   POST {"a":"exchange","code":"…"}  one-time code from Google's "Allow" → access token + refresh token (to the device)
//   POST {"a":"refresh","rt":"…"}     refresh token → new access token
//   GET  /                            health check: {"ok":true,"configured":true}
//
// Settings on the Worker:
//   GOOGLE_CLIENT_ID      (Text)    the "TOMA web" client ID
//   GOOGLE_CLIENT_SECRET  (Secret)  the "TOMA web" client secret
// Only requests from TOMA's own origins are accepted.

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const ALLOWED_ORIGINS = ['https://bagaljivko.github.io', 'http://localhost:8080'];

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = ALLOWED_ORIGINS.includes(origin);
    const cors = {
      'Access-Control-Allow-Origin': allowed ? origin : ALLOWED_ORIGINS[0],
      'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    };
    const reply = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method === 'GET') return reply({ ok: true, configured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) });
    if (request.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405);
    if (!allowed) return reply({ error: 'origin_not_allowed' }, 403);
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return reply({ error: 'not_configured' }, 500);

    let p;
    try { p = JSON.parse(await request.text()); } catch { return reply({ error: 'bad_request' }, 400); }
    let form;
    if (p && p.a === 'exchange' && typeof p.code === 'string' && p.code.length < 2048) {
      // GIS popup code flow: the redirect URI is always the literal "postmessage"
      form = { grant_type: 'authorization_code', code: p.code, redirect_uri: 'postmessage' };
    } else if (p && p.a === 'refresh' && typeof p.rt === 'string' && p.rt.length < 2048) {
      form = { grant_type: 'refresh_token', refresh_token: p.rt };
    } else {
      return reply({ error: 'bad_request' }, 400);
    }
    form.client_id = env.GOOGLE_CLIENT_ID;
    form.client_secret = env.GOOGLE_CLIENT_SECRET;

    let r, j;
    try {
      r = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form) });
      j = await r.json();
    } catch {
      return reply({ error: 'google_unreachable' }, 502);
    }
    // Google's own error codes (e.g. invalid_grant = revoked/expired) go back as-is; the app handles them.
    if (j.error) return reply({ error: j.error });
    return reply({ access_token: j.access_token, expires_in: j.expires_in, scope: j.scope, refresh_token: j.refresh_token, id_token: j.id_token });
  },
};
