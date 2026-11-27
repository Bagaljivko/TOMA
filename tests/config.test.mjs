import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GOOGLE_CLIENT_ID, DRIVE_SCOPES, TOKEN_HELPER_URL } from '../src/config.js';

test('TOMA uses its own Google client and only the consent-screen scopes', () => {
  assert.match(GOOGLE_CLIENT_ID, /^697491932943-/);
  assert.deepEqual(DRIVE_SCOPES.filter((s) => /drive/.test(s)), ['https://www.googleapis.com/auth/drive.file']);
  assert.ok(TOKEN_HELPER_URL === '' || /^https:\/\/[\w.-]+\.workers\.dev\/?$/.test(TOKEN_HELPER_URL));
});
test('privacy policy names exactly the scopes in use', () => {
  const html = readFileSync('privacy.html', 'utf8');
  assert.ok(!html.includes('drive.appdata'));
  for (const s of ['drive.file', 'openid', 'userinfo.email', 'userinfo.profile']) assert.ok(html.includes(s), s);
});
test('no secrets in the repository', () => {
  for (const f of ['src/config.js', 'src/auth.js', 'tools/cloudflare-worker.js']) assert.ok(!/GOCSPX-|client_secret\s*[:=]\s*['"][^'"]/.test(readFileSync(f, 'utf8')), f);
});
