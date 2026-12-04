// The browser must never offer to save a password / address / name from TOMA (user bug report, 2026-12-01). Static guard over the source:
// no password field anywhere (Chrome ignores autocomplete="off" there), autocomplete only ever "off" except for the planner's OWN data (name, feedback e-mail),
// and the runtime observer exists and is started. (The real Chrome prompt can only be confirmed on a device.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : e.name.endsWith('.js') ? [join(d, e.name)] : []));
const src = files('src').map((f) => [f, readFileSync(f, 'utf8')]);

test('no password field anywhere in src', () => {
  const bad = src.filter(([f, s]) => /type\s*=\s*["']password["']/i.test(s) && !f.endsWith('noautofill.js')).map(([f]) => f);
  assert.deepEqual(bad, [], 'password fields: ' + bad.join(', '));
});
test('autocomplete is "off" everywhere except the planner\'s own data', () => {
  const bad = [];
  for (const [f, s] of src) for (const m of s.matchAll(/autocomplete\s*=\s*["']([^"']+)["']/g)) {
    if (m[1] === 'off') continue;
    const line = s.slice(0, m.index).split('\n').length, ctx = s.slice(Math.max(0, m.index - 400), m.index);
    if (!/data-own|data-myname|name="email"/.test(ctx + s.slice(m.index, m.index + 60))) bad.push(`${f}:${line} autocomplete="${m[1]}"`);
  }
  assert.deepEqual(bad, [], bad.join('\n'));
});
test('the observer that opts every field and form out is started with the app', () => {
  assert.match(readFileSync('src/main.js', 'utf8'), /startNoAutofill\(\)/);
  assert.match(readFileSync('src/viewer.js', 'utf8'), /startNoAutofill\(\)/, 'v.html (traveler, driver, guide pages) starts it too');
  for (const h of ['index.html', 'v.html', 'privacy.html']) assert.ok(!/type\s*=\s*["']password/i.test(readFileSync(h, 'utf8')), h + ' has a password field');
  const s = readFileSync('src/noautofill.js', 'utf8');
  for (const k of ['data-lpignore', 'data-1p-ignore', 'data-bwignore', "'autocomplete', 'off'", 'MutationObserver']) assert.ok(s.includes(k), 'missing ' + k);
});

test('no tel / email input types (plain text + inputmode) except the planner\'s own feedback e-mail; the Gemini key field has no name', () => {
  const bad = src.filter(([f, s]) => /type\s*=\s*["'](tel|email)["']/i.test(s) && !f.endsWith('settings.js')).map(([f]) => f);
  assert.deepEqual(bad, [], 'tel / email types: ' + bad.join(', '));
  const st = readFileSync('src/views/settings.js', 'utf8');
  assert.ok(!/name\s*=\s*["']key["']/.test(st), 'the Gemini key field must not carry name="key"');
  assert.match(readFileSync('src/noautofill.js', 'utf8'), /enterIsNotASubmit/, 'Enter is not a native submit');
});

test('record-entry fields carry no identity-like name attribute (name / phone / mail / address / city / contact / user / login / pass / key): they use data-f and fields.js', () => {
  const ID = /name|phone|tel|mail|address|city|contact|user|login|pass|key/i, OWN = /name="(email|note|text|tech|consent|model|rcw)"/;
  const bad = [];
  for (const [f, s] of src) for (const m of s.matchAll(/<(?:input|select|textarea)\b[^>]*?\sname\s*=\s*["']([^"']*)["']/g)) {
    const n = m[1];
    if (ID.test(n) && !/^(email)$/.test(n) && !n.startsWith('g${')) bad.push(`${f}:${s.slice(0, m.index).split('\n').length} name="${n}"`);
  }
  // dynamic names (name="${k}") on record forms would hide the same thing
  for (const [f, s] of src) for (const m of s.matchAll(/<(?:input|select|textarea)\b[^>]*?\sname\s*=\s*["']\$\{(?!\[\.\.\.fields)/g)) bad.push(`${f}:${s.slice(0, m.index).split('\n').length} dynamic name=`);
  assert.deepEqual(bad, [], 'identity-like name attributes:\n' + bad.join('\n'));
  assert.ok(readFileSync('src/fields.js', 'utf8').includes('data-f'), 'fields.js reads data-f');
});
