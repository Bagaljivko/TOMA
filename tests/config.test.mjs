import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GOOGLE_CLIENT_ID, DRIVE_SCOPES, TOKEN_HELPER_URL } from '../src/config.js';

test('TOMA uses its own Google client and only the consent-screen scopes', () => {
  assert.match(GOOGLE_CLIENT_ID, /^697491932943-/);
  assert.deepEqual(DRIVE_SCOPES.filter((s) => /drive/.test(s)), ['https://www.googleapis.com/auth/drive.file']);
  assert.match(TOKEN_HELPER_URL, /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/);
});
test('privacy policy names exactly the scopes in use', () => {
  const html = readFileSync('privacy.html', 'utf8');
  assert.ok(!html.includes('drive.appdata'));
  for (const s of ['drive.file', 'openid', 'userinfo.email', 'userinfo.profile']) assert.ok(html.includes(s), s);
});
test('no secrets in the repository', () => {
  for (const f of ['src/config.js', 'src/auth.js', 'tools/token-helper.gs']) assert.ok(!/GOCSPX-|client_secret\s*[:=]\s*['"][^'"]/.test(readFileSync(f, 'utf8')), f);
});

test('install screenshots: files exist with the declared size, phone + desktop, map included', async () => {
  const { readFileSync, existsSync } = await import('node:fs');
  const m = JSON.parse(readFileSync(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));
  assert.ok(m.screenshots.some((s) => s.form_factor === 'narrow') && m.screenshots.some((s) => s.form_factor === 'wide'));
  assert.ok(m.screenshots.some((s) => /routes/.test(s.src)), 'a screenshot with the map');
  for (const s of m.screenshots) {
    const f = new URL('../' + s.src, import.meta.url);
    assert.ok(existsSync(f), s.src);
    const b = readFileSync(f); // WebP (VP8 lossy): width/height at bytes 26..29 (14-bit, little endian)
    assert.equal(b.toString('ascii', 0, 4), 'RIFF'); assert.equal(b.toString('ascii', 12, 16), 'VP8 ');
    const w = b.readUInt16LE(26) & 0x3fff, h = b.readUInt16LE(28) & 0x3fff;
    assert.equal(`${w}x${h}`, s.sizes, s.src);
  }
});

test('installed app: system bars and splash are dark like the intro (no white strip on dark phones); one theme-color tag', () => {
  const m = JSON.parse(readFileSync(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));
  assert.equal(m.background_color, '#0A0A0B');
  assert.equal(m.theme_color, '#0A0A0B');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.equal((html.match(/name="theme-color"/g) || []).length, 1, 'a media-specific tag would override the app theme');
});
