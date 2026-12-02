// `npm run verify -- <version>`: the version files are bumped together BEFORE the tree is hashed; verify refuses to start when they disagree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { readVersions, problems, setVersion } from '../scripts/versions.mjs';

const VERIFY = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'verify.mjs');
const fake = ({ app = '0.59.0', pkg = '0.59.0', cache = '161', wn = '0.59' } = {}) => {
  const d = mkdtempSync(join(tmpdir(), 'toma-ver-')); mkdirSync(join(d, 'src'));
  writeFileSync(join(d, 'src/version.js'), `export const APP_VERSION = '${app}';\n`);
  writeFileSync(join(d, 'package.json'), JSON.stringify({ name: 'toma', version: pkg }, null, 2) + '\n');
  writeFileSync(join(d, 'sw.js'), `const CACHE = "toma-v${cache}";\n`);
  writeFileSync(join(d, 'src/whatsnew.js'), `export const WHATS_NEW = [\n  { v: '${wn}', items: ['x'] },\n];\n`);
  return d;
};
const run = (root, ...args) => spawnSync('node', [VERIFY, ...args], { env: { ...process.env, TOMA_VERIFY_ROOT: root, TOMA_VERIFY_CHECK_ONLY: '1' }, encoding: 'utf8' });
const get = (d, f) => readFileSync(join(d, f), 'utf8');

test('versions that agree start; the run needs nothing else', () => {
  const d = fake(); assert.deepEqual(problems(readVersions(d)), []);
  const r = run(d); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /versions agree: 0\.59\.0/);
});

test('verify REFUSES to start when version.js and package.json disagree — nothing is changed', () => {
  const d = fake({ pkg: '0.58.0' }), before = get(d, 'package.json');
  const r = run(d); assert.equal(r.status, 1); assert.match(r.stderr, /VERIFY REFUSED.*disagree.*0\.59\.0.*0\.58\.0/);
  assert.equal(get(d, 'package.json'), before);
});

test('a target version sets version.js and package.json together, before anything is hashed', () => {
  const d = fake({ app: '0.59.0', pkg: '0.59.0', wn: '0.60' });
  const r = run(d, '0.60.0'); assert.equal(r.status, 0, r.stderr);
  assert.match(get(d, 'src/version.js'), /APP_VERSION = '0\.60\.0'/); assert.match(get(d, 'package.json'), /"version": "0\.60\.0"/);
  assert.deepEqual(problems(readVersions(d)), []);
  assert.deepEqual(setVersion(d, '0.60.0'), [], 'setting the same version again changes nothing');
});

test('a target without notes in whatsnew, or one that is not a version, is refused and changes nothing; a half-bumped tree is caught', () => {
  const d = fake(); // whatsnew still says 0.59
  const r = run(d, '0.60.0'); assert.equal(r.status, 1); assert.match(r.stderr, /whatsnew.*0\.59.*0\.60/);
  assert.match(get(d, 'src/version.js'), /0\.59\.0/); assert.match(get(d, 'package.json'), /0\.59\.0/);
  assert.match(problems(readVersions(d), '0.6')[0], /not a version/);
  const half = fake({ app: '0.60.0', pkg: '0.59.0', wn: '0.60' }); assert.equal(run(half).status, 1, 'version.js bumped, package.json forgotten');
  assert.match(problems({ app: '0.59.0', pkg: '0.59.0', cache: '', whatsnew: '0.59' })[0], /cache version/);
});
