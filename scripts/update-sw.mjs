// Release step: refresh the file list in sw.js and bump the cache version.  node scripts/update-sw.mjs
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = ['./', 'index.html', 'v.html', 'privacy.html', 'manifest.webmanifest',
  ...walk('src').filter((f) => /\.(js|css)$/.test(f)),
  ...walk('vendor').filter((f) => /\.(js|css|png)$/.test(f)),
  ...walk('fonts').filter((f) => f.endsWith('.woff2')),
  ...walk('icons'),
  ...walk('img').filter((f) => /\.(jpe?g|png|webp)$/.test(f) && !f.split('\\').join('/').startsWith('img/explain/')), // img/explain: fetched on first view, not precached
].map((f) => f.split('\\').join('/')).sort((a, b) => (a === './' ? -1 : b === './' ? 1 : a.localeCompare(b)));
const sw = readFileSync('sw.js', 'utf8');
const m = sw.match(/const CACHE = "toma-v(\d+)";/);
const bump = !process.argv.includes('--no-bump');
const next = bump ? Number(m[1]) + 1 : Number(m[1]);
writeFileSync('sw.js', sw.replace(m[0], `const CACHE = "toma-v${next}";`).replace(/const SHELL = \[[\s\S]*?\];/, `const SHELL = [\n${files.map((f) => `  "${f}"`).join(',\n')}\n];`));
console.log(`sw.js: toma-v${next}, ${files.length} files`);
