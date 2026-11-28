// Deploy step (GitHub Actions): add the cache version to every module URL (main.js?v=7) so a phone can never mix an
// old and a new file from the browser's HTTP cache (the service worker finds them without ?v= via ignoreSearch),
// and add <link rel="modulepreload"> for everything the first screen needs, so they download in parallel.
//   node scripts/version-urls.mjs _site
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname, posix } from 'node:path';
const dir = process.argv[2] || '_site';
const v = /const CACHE = "toma-v(\d+)"/.exec(readFileSync(join(dir, 'sw.js'), 'utf8'))?.[1];
if (!v) throw new Error('sw.js: CACHE version not found');
const SPEC = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[\w./-]+\.js)\2/g;
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const src = join(dir, 'src');
const deps = new Map();
let n = 0;
for (const p of walk(src).filter((f) => f.endsWith('.js'))) {
  const rel = relative(src, p).split('\\').join('/');
  const stat = [];
  const out = readFileSync(p, 'utf8').replace(SPEC, (all, kw, q, spec) => {
    n++;
    if (!/\(\s*$/.test(kw)) stat.push(posix.normalize(posix.join(posix.dirname(rel), spec)));
    return `${kw}${q}${spec}?v=${v}${q}`;
  });
  deps.set(rel, stat);
  writeFileSync(p, out);
}
const seen = new Set();
const visit = (f) => { if (seen.has(f) || !deps.has(f)) return; seen.add(f); deps.get(f).forEach(visit); };
visit('main.js'); seen.delete('main.js');
const preload = [...seen].sort().map((f) => `  <link rel="modulepreload" href="src/${f}?v=${v}">`).join('\n');
let html = readFileSync(join(dir, 'index.html'), 'utf8');
html = html.replace('src="src/main.js"', `src="src/main.js?v=${v}"`).replace('href="src/styles.css"', `href="src/styles.css?v=${v}"`).replace('</head>', `${preload}\n</head>`);
if (!html.includes(`main.js?v=${v}`)) throw new Error('index.html: main.js not found');
writeFileSync(join(dir, 'index.html'), html);
// the driver's sheet (v.html) loads its own entry module — versioned the same way
const vp = join(dir, 'v.html');
try { let vh = readFileSync(vp, 'utf8'); vh = vh.replace('src="src/viewer.js"', `src="src/viewer.js?v=${v}"`).replace('href="src/styles.css"', `href="src/styles.css?v=${v}"`); if (!vh.includes(`viewer.js?v=${v}`)) throw new Error('v.html: viewer.js not found'); writeFileSync(vp, vh); } catch (e) { if (e.code !== 'ENOENT') throw e; }
console.log(`version-urls: v${v}, ${n} imports, ${seen.size} modulepreload`);
