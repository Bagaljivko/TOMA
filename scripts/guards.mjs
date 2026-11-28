// Guards: parts of TOMA the user approved and wants locked (CLAUDE.md). Each guarded region sits between
// "guard:<name> {" and "} guard:<name>" markers; its fingerprint (sha256 of the text, line endings and trailing
// spaces normalised) is stored in tests/guards.json. tests/guards.test.mjs fails when a region changes.
// After the user approves a change:  node scripts/approve-guard.mjs <name> --user-approved
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const GUARDS = {
  'sync-merge': { file: 'src/sync.js', what: 'sync file name, format version, merge rule (newest rev wins, tombstones), mass-delete rule' },
  'sync-file': { file: 'src/sync.js', what: 'sync file body { app, v, dev, at, label, records } and appProperties' },
  intro: { file: 'index.html', what: 'intro: departures board markup, words, times, once-per-start logic' },
  'intro-style': { file: 'index.html', what: 'intro: look and motion' },
  about: { file: 'src/views/settings.js', what: 'About page layout' },
  'about-name': { file: 'src/intro.js', what: 'About: the name in two lines of two words' },
};
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function region(name) {
  const src = readFileSync(join(ROOT, GUARDS[name].file), 'utf8');
  const m = new RegExp(`guard:${esc(name)} \\{[^\\n]*\\n([\\s\\S]*?)\\n[^\\n]*\\} guard:${esc(name)}`).exec(src);
  if (!m) throw new Error(`guard markers for "${name}" not found in ${GUARDS[name].file}`);
  return m[1].replace(/\r/g, '').split('\n').map((l) => l.trimEnd()).join('\n');
}
export const fingerprint = (name) => createHash('sha256').update(region(name)).digest('hex').slice(0, 20);
