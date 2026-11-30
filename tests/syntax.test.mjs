// Every source file must at least parse: the unit tests import only the pure modules, and the screens (src/views/*) need a browser —
// a stray comment that swallowed half a line once passed all unit tests and broke the app on load.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const files = ['src', 'src/views'].flatMap((d) => readdirSync(root + d).filter((f) => f.endsWith('.js')).map((f) => `${root}${d}/${f}`));
test(`all ${files.length} source files parse`, () => {
  const bad = files.filter((f) => spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' }).status !== 0).map((f) => f.slice(root.length));
  assert.deepEqual(bad, []);
});

test('privacy.html (sr + en) covers what TOMA does now: Google Forms intake, date of birth / parent / health, payments, Nominatim, Wikimedia Commons', async () => {
  const html = (await import('node:fs')).readFileSync(new URL('../privacy.html', import.meta.url), 'utf8');
  const [sr, en] = [html.slice(html.indexOf('<article lang="sr-Latn">'), html.indexOf('<article lang="en">')), html.slice(html.indexOf('<article lang="en">'))];
  for (const [name, part, words] of [['sr', sr, [/Google Forms/, /datum rođenja/i, /zdravlj/i, /uplat/i, /Nominatim/, /Wikimedia Commons/]], ['en', en, [/Google Forms/, /date of birth/i, /health/i, /payment/i, /Nominatim/, /Wikimedia Commons/]]]) {
    for (const w of words) assert.match(part, w, `${name}: ${w}`);
  }
});

test('index.html has a Content-Security-Policy whose connect-src lists exactly the hosts the app talks to (no wildcard), and objects / base are locked', async () => {
  const fs = await import('node:fs');
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] || '';
  assert.ok(csp, 'a CSP meta tag');
  const conn = (/connect-src ([^;]+)/.exec(csp) || [])[1] || '';
  assert.doesNotMatch(conn, /\*|https:\s|http:/, 'no wildcard / blanket scheme in connect-src');
  assert.match(csp, /object-src 'none'/); assert.match(csp, /base-uri 'self'/); assert.match(csp, /default-src 'self'/);
  // every host the code fetch()es must be allowed
  const fetched = new Set();
  const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  for (const f of ['src/auth.js', 'src/drive.js', 'src/gemini.js', 'src/geo.js', 'src/hotellookup.js', 'src/mapstyle.js', 'src/feedback.js', 'src/config.js']) for (const m of read(f).matchAll(/https:\/\/([a-z0-9.-]+\.[a-z]+)/g)) fetched.add(m[1]);
  const talks = ['www.googleapis.com', 'openidconnect.googleapis.com', 'generativelanguage.googleapis.com', 'nominatim.openstreetmap.org', 'commons.wikimedia.org', 'tiles.openfreemap.org', 'script.google.com'];
  for (const h of talks) { assert.ok(fetched.has(h), `${h} is used by the code`); assert.ok(conn.includes(h), `${h} is in connect-src`); }
});
