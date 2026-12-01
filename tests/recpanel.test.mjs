// The finish button of the recording panel (user's pick 2026-12-01): "Završi" / "Finish" with a small stop square before it; nothing else on the panel changed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DICTS } from '../src/i18n.js';

test('rc.stop is "Završi" / "Finish" and the panel button carries the stop square', () => {
  assert.equal(DICTS.sr['rc.stop'], 'Završi'); assert.equal(DICTS.en['rc.stop'], 'Finish');
  const src = readFileSync(new URL('../src/views/recui.js', import.meta.url), 'utf8');
  assert.match(src, /class="btn primary rec-stop" data-stop><span class="rec-sq" aria-hidden="true"><\/span>\$\{esc\(t\('rc\.stop'\)\)\}/);
  assert.match(readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8'), /\.rec-sq \{[^}]*border-radius: var\(--r-xs\)/);
});
