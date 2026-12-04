// v0.62 — shared links: every message that carries a link ends with that link ALONE on the last line (the chat apps make it tappable, nothing is glued after it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DICTS } from '../src/i18n.js';

test('every message with a {url} puts the link alone on its last line (sr + en)', () => {
  const bad = [];
  for (const lang of ['sr', 'en']) for (const [k, v] of Object.entries(DICTS[lang])) {
    if (typeof v !== 'string' || !v.includes('{url}')) continue;
    if (!/^pv\.|\.msg|\.message/.test(k) && !/msg/i.test(k)) continue;
    const last = v.trim().split('\n').pop().trim();
    if (last !== '{url}') bad.push(`${lang} ${k}: …${last.slice(-40)}`);
  }
  assert.deepEqual(bad, []);
});
