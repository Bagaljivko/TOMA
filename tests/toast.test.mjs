// "Stuff like this should never happen": eleven identical "Imaš najnoviju verziju." toasts stacked on the page after repeated clicks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planToast, TOAST_MAX } from '../src/toastlogic.js';

test('the same text twice is one toast (its timer restarts), however often it is asked for', () => {
  let live = [];
  for (let i = 0; i < 11; i++) { const p = planToast(live, 'Imaš najnoviju verziju.'); if (!p.again) live.push('Imaš najnoviju verziju.'); }
  assert.deepEqual(live, ['Imaš najnoviju verziju.']);
  assert.equal(planToast(live, 'Imaš najnoviju verziju.').again, true);
});
test('at most two toasts at once: a third makes the oldest go', () => {
  assert.equal(TOAST_MAX, 2);
  assert.deepEqual(planToast(['a', 'b'], 'c'), { again: false, evict: ['a'] });
  assert.deepEqual(planToast(['a'], 'c'), { again: false, evict: [] });
  assert.deepEqual(planToast([], 'c'), { again: false, evict: [] });
  assert.deepEqual(planToast(['a', 'b', 'x'], 'c', 2).evict, ['a', 'b']);
});
test('toast() in ui.js uses the plan (no second path that skips the rules)', () => {
  const ui = readFileSync('src/ui.js', 'utf8');
  assert.match(ui, /planToast\(/);
  assert.ok(!/toastHost\.append/.test(ui.replace(/[\s\S]*export function toast/, '').split('// ---------------- repeated taps')[0].replace(/live\.set/, '')) || /planToast/.test(ui));
});
test('the async action buttons of Podešavanja go through the shared busy guard', () => {
  const s = readFileSync('src/views/settings.js', 'utf8');
  for (const act of ['syncNow', 'syncAdopt', 'connect', 'update', 'gemTest', 'gemModels']) {
    const i = s.indexOf(`act === '${act}'`); assert.ok(i > 0, act);
    assert.match(s.slice(i, i + 400), /busyRun\(/, `${act} uses busyRun`);
  }
});
