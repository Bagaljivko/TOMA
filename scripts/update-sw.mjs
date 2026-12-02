// Release step: refresh the file lists in sw.js and bump the cache version. SHELL = the core, downloaded at install; LATER = photos and the map library (about 2.4 MB), filled at idle
// and copied from the previous cache when their content hash is unchanged (they hold no import specifiers, so an old copy is exactly the new file).  node scripts/update-sw.mjs
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = ['./', 'index.html', 'v.html', 'privacy.html', 'manifest.webmanifest',
  ...walk('src').filter((f) => /\.(js|css)$/.test(f)),
  ...walk('vendor').filter((f) => /\.(js|css|png)$/.test(f)),
  ...walk('fonts').filter((f) => f.endsWith('.woff2')),
  ...walk('icons'),
  ...walk('img').filter((f) => /\.(jpe?g|png|webp)$/.test(f)),
].map((f) => f.split('\\').join('/')).sort((a, b) => (a === './' ? -1 : b === './' ? 1 : a.localeCompare(b)));
const sw = readFileSync('sw.js', 'utf8');
const m = sw.match(/const CACHE = "toma-v(\d+)";/);
const bump = !process.argv.includes('--no-bump');
const next = bump ? Number(m[1]) + 1 : Number(m[1]);
const isLater = (f) => /^img\/places\/[^/]+\.(jpe?g|webp)$/.test(f) || /^vendor\/maplibre\//.test(f); // photos (not the small thumbnails in img/places/t/) and the map library
const core = files.filter((f) => !isLater(f)), later = files.filter(isLater);
const hash = (f) => createHash('sha1').update(readFileSync(f)).digest('hex').slice(0, 8);
const laterBlock = `const LATER = {\n${later.map((f) => `  "${f}": "${hash(f)}"`).join(',\n')}\n};`;
let out = sw.replace(m[0], `const CACHE = "toma-v${next}";`).replace(/const SHELL = \[[\s\S]*?\];/, `const SHELL = [\n${core.map((f) => `  "${f}"`).join(',\n')}\n];`);
out = /const LATER = \{[\s\S]*?\};/.test(out) ? out.replace(/const LATER = \{[\s\S]*?\};/, laterBlock) : out.replace(/(const SHELL = \[[\s\S]*?\];)/, `$1\n${laterBlock}`);
writeFileSync('sw.js', out);
console.log(`sw.js: toma-v${next}, ${core.length} core files, ${later.length} later`);
