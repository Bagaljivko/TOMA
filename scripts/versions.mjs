// The three places that name a release — sw.js (cache toma-vN), src/version.js and package.json — plus the top line of src/whatsnew.js.
// `npm run verify -- 0.60.0` sets version.js and package.json to the target BEFORE the source tree is hashed (a bump made after the hash fails the run
// and costs a second ~40 minutes); without a target the versions must already agree. Pure, so it is unit-tested (tests/verify-versions.test.mjs).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const SEMVER = /^\d+\.\d+\.\d+$/;
const read = (root, f) => readFileSync(join(root, f), 'utf8');
export function readVersions(root) {
  return {
    app: (read(root, 'src/version.js').match(/APP_VERSION\s*=\s*'([^']+)'/) || [])[1] || '',
    pkg: JSON.parse(read(root, 'package.json')).version || '',
    cache: (read(root, 'sw.js').match(/const CACHE = "toma-v(\d+)"/) || [])[1] || '',
    whatsnew: (read(root, 'src/whatsnew.js').match(/\{\s*v:\s*'([^']+)'/) || [])[1] || '',
  };
}
/** What is wrong, as sentences ([] = fine). With a target, version.js and package.json are judged as they WILL be after setVersion. */
export function problems(v, target = null) {
  const out = [];
  if (target && !SEMVER.test(target)) out.push(`"${target}" is not a version like 0.60.0`);
  const app = target && SEMVER.test(target) ? target : v.app, pkg = target && SEMVER.test(target) ? target : v.pkg;
  if (!SEMVER.test(app)) out.push(`src/version.js has no valid version (${v.app || 'none'})`);
  if (app !== pkg) out.push(`the versions disagree: src/version.js ${v.app}, package.json ${v.pkg}`);
  if (!/^\d+$/.test(v.cache)) out.push('sw.js has no cache version (toma-vN)');
  const [maj, min] = String(app).split('.');
  if (SEMVER.test(app) && v.whatsnew !== `${maj}.${min}`) out.push(`src/whatsnew.js starts with ${v.whatsnew || 'nothing'}, not ${maj}.${min} — add the notes for ${maj}.${min} first`);
  return out;
}
/** Write the target into src/version.js and package.json (nothing else); returns the files that changed. */
export function setVersion(root, target) {
  const changed = [];
  const edit = (f, re, to) => { const s = read(root, f), n = s.replace(re, to); if (n !== s) { writeFileSync(join(root, f), n); changed.push(f); } };
  edit('src/version.js', /(APP_VERSION\s*=\s*')[^']+(')/, `$1${target}$2`);
  edit('package.json', /("version":\s*")[^"]+(")/, `$1${target}$2`);
  return changed;
}
