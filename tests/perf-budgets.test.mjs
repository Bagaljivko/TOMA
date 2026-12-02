// The speed and weight budgets (tests/e2e/perf-budgets.json) are a release gate: every budget carries a dated reason, nothing is silently unlimited, and the files the verify run writes are known to it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const B = JSON.parse(readFileSync(join(ROOT, 'tests/e2e/perf-budgets.json'), 'utf8'));
const dated = (s) => /^\d{4}-\d{2}-\d{2}|recorded/.test(String(s));

test('every speed budget is either a limit or recorded-only, and has a reason', () => {
  for (const [name, m] of Object.entries(B.metrics)) {
    assert.ok(m.why && m.why.length > 10 && dated(m.why), `${name}: a dated reason`);
    if (m.record_only) assert.equal(m.max, undefined, `${name}: a recorded-only metric has no limit`);
    else assert.ok(Number.isFinite(m.max) && m.max > 0, `${name}: a positive limit`);
    if (m.target != null) assert.ok(m.target < m.max, `${name}: the target is below today's limit`);
  }
  for (const need of ['tap_ms_4x', 'sheet_open_ms_4x', 'tab_switch_ms_4x', 'scroll_longtask_ms_4x', 'scroll_dropped_pct_4x', 'warm_start_ms_4x_fast3g']) assert.ok(B.metrics[need] && !B.metrics[need].record_only, `${need} is a gate`);
});

test("the owner's numbers are what the gate holds: tap < 100 ms, sheet < 150 ms, no long task over 50 ms, dropped frames <= 5%", () => {
  assert.ok(B.metrics.tap_ms_4x.max <= 100); assert.ok(B.metrics.sheet_open_ms_4x.max <= 150);
  assert.ok(B.metrics.scroll_longtask_ms_4x.max <= 50); assert.ok(B.metrics.scroll_dropped_pct_4x.max <= 5);
  assert.ok(B.metrics.warm_start_ms_4x_fast3g.max <= 1200);
  assert.equal(B.metrics.tab_switch_ms_4x.target, 200, 'the tab switch must reach 200 ms in the speed release');
});

test('every weight ceiling is a positive number with a dated reason; the listed big images and vendor files have sizes', () => {
  for (const k of ['first_load_gzip_bytes', 'first_load_files', 'precache_raw_bytes', 'precache_files', 'later_raw_bytes', 'later_files', 'image_max_bytes', 'image_max_side']) {
    const w = B.weight[k]; assert.ok(Number.isFinite(w.max) && w.max > 0, `${k}: a ceiling`); assert.ok(dated(w.why), `${k}: a dated reason`);
  }
  for (const [f, a] of Object.entries(B.weight.image_allow)) { assert.ok(a.max_bytes > B.weight.image_max_bytes.max, `${f}: only photos over the general limit need a listing`); assert.ok(dated(a.why), `${f}: reason`); }
  const files = Object.entries(B.weight.vendor.files); assert.ok(files.length >= 10);
  for (const [f, n] of files) { assert.ok(/^vendor\//.test(f) && n > 0, f); }
  assert.ok(dated(B.weight.vendor.about));
});

test('verify does not count the ledgers it writes itself as a change of the source tree', () => {
  const v = readFileSync(join(ROOT, 'scripts/verify.mjs'), 'utf8');
  assert.match(v, /perf-ledger\\\.json/); assert.match(v, /parallel-ledger\\\.json/);
});
