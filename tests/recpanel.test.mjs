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

test('the "Pričaj slobodno" hint: right text, shown for the first 10 recordings (0–9), hidden from the 10th on', async () => {
  const { showLiveHint, HINT_RECORDINGS } = await import('../src/takes.js');
  assert.match(DICTS.sr['rc.liveHint'], /^Pričaj slobodno — i ako preskačeš sa teme na temu ili se ispravljaš\.$/);
  assert.equal(HINT_RECORDINGS, 10);
  for (const n of [0, 1, 9, undefined, null]) assert.equal(showLiveHint(n), true, 'shown at ' + n);
  for (const n of [10, 11, 50]) assert.equal(showLiveHint(n), false, 'hidden at ' + n);
  const src = readFileSync(new URL('../src/views/recui.js', import.meta.url), 'utf8');
  assert.match(src, /hintOn \? `<p class="hint">/); assert.match(src, /local\.set\('rec-count'/);
});

test('card avatar initials: joining words are skipped ("Ivana i Slađa" → IS, never "II"), two letters at most, nothing for no name', async () => {
  const { initials } = await import('../src/initials.js');
  assert.equal(initials('Ivana i Slađa'), 'IS'); assert.equal(initials('Ana Marković'), 'AM'); assert.equal(initials('Marko & Jelena Ilić'), 'MJ'); assert.equal(initials('Škola sa Zlatibora'), 'ŠZ');
  assert.equal(initials('Nada'), 'N'); assert.equal(initials(''), ''); assert.equal(initials(undefined), ''); assert.equal(initials('i'), '');
});
