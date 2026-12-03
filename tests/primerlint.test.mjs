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
      if (/markOut\(|markLetter\(|markPkg\(|out:ok\s+—\s+\S/.test(l)) return;
      bad.push(`${f}:${i + 1}`);
    });
  }
  // Lines whose text is marked where it is built are listed here with the reason.
  assert.deepEqual(bad, [], 'unmarked outgoing text:\n' + bad.join('\n'));
});
