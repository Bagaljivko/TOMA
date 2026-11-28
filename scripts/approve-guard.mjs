// Record a guarded region's new fingerprint — ONLY after the user approved that change (CLAUDE.md).
//   node scripts/approve-guard.mjs <name|all> --user-approved
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { GUARDS, ROOT, fingerprint } from './guards.mjs';
const [name] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!process.argv.includes('--user-approved') || !name) { console.error('usage: node scripts/approve-guard.mjs <name|all> --user-approved   (only with the user\'s OK)'); process.exit(2); }
const file = join(ROOT, 'tests/guards.json');
const saved = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
for (const n of name === 'all' ? Object.keys(GUARDS) : [name]) { if (!GUARDS[n]) throw new Error('unknown guard ' + n); saved[n] = { hash: fingerprint(n), what: GUARDS[n].what, approved: new Date().toISOString().slice(0, 10) }; console.log('approved', n, saved[n].hash); }
writeFileSync(file, JSON.stringify(saved, null, 2) + '\n');
