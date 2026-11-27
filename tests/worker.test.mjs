import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../tools/cloudflare-worker.js';

const env = { GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'secret' };
const req = (body, origin = 'https://bagaljivko.github.io', method = 'POST') => new Request('https://toma-auth.example.workers.dev/', { method, headers: origin ? { Origin: origin } : {}, body: method === 'POST' ? JSON.stringify(body) : undefined });
let sent = null;
globalThis.fetch = async (url, opts) => { sent = { url, form: Object.fromEntries(new URLSearchParams(opts.body)) }; return new Response(JSON.stringify(sent.form.grant_type === 'refresh_token' && sent.form.refresh_token === 'bad' ? { error: 'invalid_grant' } : { access_token: 'at', expires_in: 3599, scope: 'openid', refresh_token: 'rt' })); };

test('health check reports configuration', async () => {
  assert.deepEqual(await (await worker.fetch(req(null, '', 'GET'), env)).json(), { ok: true, configured: true });
  assert.deepEqual(await (await worker.fetch(req(null, '', 'GET'), {})).json(), { ok: true, configured: false });
});
test('exchange: code → tokens, secret added server-side, redirect "postmessage"', async () => {
  const r = await worker.fetch(req({ a: 'exchange', code: 'abc' }), env);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://bagaljivko.github.io');
  assert.deepEqual(await r.json(), { access_token: 'at', expires_in: 3599, scope: 'openid', refresh_token: 'rt' });
  assert.deepEqual(sent.form, { grant_type: 'authorization_code', code: 'abc', redirect_uri: 'postmessage', client_id: 'cid', client_secret: 'secret' });
});
test('refresh: passes Google errors through (revoked access)', async () => {
  assert.equal((await (await worker.fetch(req({ a: 'refresh', rt: 'ok' }), env)).json()).access_token, 'at');
  assert.deepEqual(await (await worker.fetch(req({ a: 'refresh', rt: 'bad' }), env)).json(), { error: 'invalid_grant' });
});
test('rejects other origins, bad input and missing secret', async () => {
  assert.equal((await worker.fetch(req({ a: 'exchange', code: 'x' }, 'https://evil.example'), env)).status, 403);
  assert.equal((await worker.fetch(req({ a: 'nope' }), env)).status, 400);
  assert.equal((await worker.fetch(req({ a: 'exchange', code: 'x'.repeat(5000) }), env)).status, 400);
  assert.equal((await worker.fetch(req({ a: 'exchange', code: 'x' }), { GOOGLE_CLIENT_ID: 'cid' })).status, 500);
  assert.equal((await worker.fetch(req(null, 'https://bagaljivko.github.io', 'OPTIONS'), env)).status, 204);
});
