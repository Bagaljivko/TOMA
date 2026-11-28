// Text size steps (Settings + Ctrl/⌘ +/−), without a browser: tiny localStorage/document stand-ins.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const props = {};
globalThis.document = { documentElement: { style: { setProperty: (k, v) => { props[k] = v; } } }, createElement: () => { throw new Error('no DOM'); } };
const { STEPS, STEP_KEYS, textSize, textScale, setTextSize, stepTextSize, applyTextSize } = await import('../src/textsize.js');

test('four steps, each with a name', () => {
  assert.equal(STEPS.length, 4);
  assert.equal(STEP_KEYS.length, 4);
  assert.deepEqual([...STEPS].sort((a, b) => a - b), STEPS, 'small → largest');
});

test('default follows the device; without a DOM that means normal size', () => {
  mem.clear();
  assert.equal(textSize(), 'system');
  applyTextSize();
  assert.equal(props['--ts'], '1');
});

test('Ctrl + and − move one step and stop at the ends; the choice is stored with the toma prefix', () => {
  mem.clear();
  assert.equal(STEPS[stepTextSize(1)], 1.15);
  assert.equal(props['--ts'], '1.15');
  stepTextSize(1); stepTextSize(1); stepTextSize(1);
  assert.equal(textScale(), 1.3, 'stops at the largest');
  for (let i = 0; i < 6; i++) stepTextSize(-1);
  assert.equal(textScale(), 0.9, 'stops at the smallest');
  assert.equal(localStorage.getItem('toma-textSize'), '0.9');
  setTextSize('system');
  assert.equal(textScale(), 1);
});
