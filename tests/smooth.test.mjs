// Smoother on 120 Hz screens (plan P7): nothing in the app may assume 60 frames a second, animations move only what is cheap to
// move (transform / opacity), long lists are drawn only where visible, scroll listeners never block scrolling.
// Static checks over the sources (the scrolling speed itself is measured in the browser: tests/e2e/specs/05-quality.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const css = readFileSync('src/styles.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const js = (dir) => readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => [`${dir}/${f}`, readFileSync(`${dir}/${f}`, 'utf8')]);
const SRC = [...js('src'), ...js('src/views')];
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim().replace(/\s+/g, ' '), body: m[2] }));

test('no "transition: all" — it animates whatever changes, including layout', () => {
  assert.deepEqual(rules.filter((r) => /transition:\s*all\b/.test(r.body)).map((r) => r.sel), []);
});

test('only an allowlist of rules animates a layout property (width / height / top / left / margin / padding); the rest move transform and opacity', () => {
  const LAYOUT = /\b(width|height|top|left|right|bottom|margin[a-z-]*|padding[a-z-]*)\b/;
  const ALLOWED = [/^\.tour/]; // the guided tour (rebuilt last); the phone sheet and the progress bar now slide / scale (transform)
  const bad = [];
  for (const r of rules) for (const m of r.body.matchAll(/transition(?:-property)?:\s*([^;]+);/g)) {
    const props = m[1].split(',').map((x) => x.trim().split(/\s+/)[0]);
    if (props.some((p) => LAYOUT.test(p)) && !ALLOWED.some((a) => a.test(r.sel))) bad.push(`${r.sel} → ${props.join(', ')}`);
  }
  assert.deepEqual(bad, []);
});

const top = css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, ''); // rules outside media queries only
const topRules = [...top.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim().replace(/\s+/g, ' '), body: m[2] }));
const SKIPPED = ['.prow', '.stop', '.vcard', '.gpc', '.room', '.pf-row', '.pf-card']; // the long lists: 42 travelers, every stop, every vehicle
const NOT_SKIPPED = ['.tix-row', '.nt-row', '.tell-row', '.pay-row']; // ticket notches stick out of the row; buttons touch the row's edge so a focus ring would be cut; short lists gain nothing

test('long lists are drawn only where visible: the long-list rows use content-visibility with an intrinsic size, at top level, never overridden', () => {
  const sels = (pred) => topRules.filter((r) => pred(r.body)).flatMap((r) => r.sel.split(',').map((x) => x.trim()));
  const cv = sels((b) => /content-visibility:\s*auto/.test(b) && /contain-intrinsic-size:\s*auto\b/.test(b));
  assert.deepEqual(SKIPPED.filter((c) => !cv.includes(c)), []);
  assert.deepEqual(NOT_SKIPPED.filter((c) => cv.includes(c)), [], 'rows whose parts reach outside the row box must not be clipped by paint containment');
  assert.deepEqual(sels((b) => /content-visibility:\s*visible/.test(b)).filter((c) => SKIPPED.includes(c)), [], 'a later override would silently undo it');
});

test('a row that is skipped has no decoration that sticks out of its own box (pseudo-elements with negative offsets would be clipped)', () => {
  const bad = rules.filter((r) => SKIPPED.some((c) => new RegExp('^' + c.replace('.', '\\.') + '(?![\\w-])').test(r.sel)) && /::(before|after)/.test(r.sel) && /\b(top|bottom|left|right)\s*:\s*-\d/.test(r.body)).map((r) => r.sel);
  assert.deepEqual(bad, []);
});

test('scroll and touch listeners on the whole document are passive — they must never hold up scrolling', () => {
  const bad = [];
  for (const [f, s] of SRC) for (const m of s.matchAll(/addEventListener\(\s*['"](scroll|wheel|touchmove|touchstart)['"][^\n]*/g)) {
    if (/preventDefault/.test(m[0]) || /passive:\s*false/.test(m[0])) continue; // a drag that has to cancel the browser's own scroll says so explicitly
    if (!/passive:\s*true/.test(m[0])) bad.push(`${f}: ${m[0].slice(0, 80)}`);
  }
  assert.deepEqual(bad, []);
});

test('nothing assumes 60 Hz: no frame-time constants, no timer-driven animation', () => {
  const bad = [];
  for (const [f, s] of SRC) {
    s.split('\n').forEach((line, i) => {
      if (/\b16\.6+7?\b|1000\s*\/\s*60\b|\/\s*60\s*\*\s*1000|setTimeout\([^)]*,\s*(1[0-9]|2[0-4])\)\s*;?\s*\/\/\s*frame/.test(line)) bad.push(`${f}:${i + 1}`);
    });
    for (const m of s.matchAll(/setInterval\([^;]*?,\s*(\d+)/g)) if (Number(m[1]) < 1000) bad.push(`${f}: setInterval(${m[1]} ms)`);
  }
  assert.deepEqual(bad, []);
});

test('reduced motion is respected', () => assert.match(css, /prefers-reduced-motion:\s*reduce[^}]*animation-duration/));
