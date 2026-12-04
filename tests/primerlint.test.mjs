// Every place that copies or shares text must route it through markOut (PRIMER prefix in the sample) — or say why with "out:ok".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const PAT = /(?<!LABEL = \{ )clipboard\.writeText|navigator\.share\(|wa\.me|viber:|sms:|mailto:|mailtoUrl\(|takeMail\(|shareLinks\(|sendLinks\(|nudgeHandoff\(|routeLinks\(/;
const SKIP = new Set(['src/ui.js', 'src/links.js', 'src/reminder.js', 'src/nudge.js', 'src/followup.js', 'src/feedback.js']); // pure builders / icon paths; callers mark
function walk(d, out = []) { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p, out) : p.endsWith('.js') && out.push(p); } return out; }

test('every copy / share / chat / mail line marks its text or is flagged out:ok', () => {
  const bad = [];
  for (const f of walk('src')) {
    if (SKIP.has(f)) continue;
    readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
      if (/^\s*(\/\/|\*)/.test(l) || !PAT.test(l)) return;
      if (/const LABEL/.test(l)) return;
      if (/markOut\(|markLetter\(|markPkg\(|\bmark\(|out:ok\s+—\s+\S/.test(l)) return;
      bad.push(`${f}:${i + 1}`);
    });
  }
  // Lines whose text is marked where it is built are listed here with the reason.
  assert.deepEqual(bad, [], 'unmarked outgoing text:\n' + bad.join('\n'));
});

test('nothing reachable from the viewer page imports demomark.js (the viewer marks from its PACKAGE, never from the phone\'s own sample mode)', () => {
  const seen = new Set(), stack = ['src/viewer.js'], hits = [];
  while (stack.length) {
    const f = stack.pop(); if (seen.has(f)) continue; seen.add(f);
    let src; try { src = readFileSync(f, 'utf8'); } catch { continue; }
    for (const m of src.matchAll(/(?:import|export)[^'"\n]*?from\s+['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)/g)) {
      const to = join(f, '..', m[1] || m[2]).replace(/\\/g, '/');
      if (/(^|\/)demomark\.js$/.test(to)) hits.push(`${f} → ${to}`); else stack.push(to);
    }
  }
  assert.deepEqual(hits, [], 'the viewer reaches demomark.js:\n' + hits.join('\n'));
});

test('nothing in src uses the Fullscreen API or locks the orientation (Chrome would print its "exit full screen" notice over the map)', () => {
  const bad = [];
  for (const f of walk('src')) readFileSync(f, 'utf8').split('\n').forEach((l, i) => { if (!/^\s*(\/\/|\*)/.test(l) && /requestFullscreen|exitFullscreen|orientation\??\.lock|fullscreenElement/.test(l)) bad.push(`${f}:${i + 1}`); });
  assert.deepEqual(bad, [], bad.join('\n'));
});
