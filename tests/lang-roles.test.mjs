// The planner is "Planer" (no feminine role words in Serbian UI text — the user's rule, 2026-12-03).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DICTS } from '../src/i18n.js';

const FEM = /\b(planerk|organizatork|koordinatork|agentkinj|vodičic|vozačic)\w*/i;
test('no Serbian string uses a feminine role word (Planerka, organizatorka, koordinatorka, agentkinja …)', () => {
  const bad = Object.entries(DICTS.sr || {}).filter(([, v]) => typeof v === 'string' && FEM.test(v)).map(([k, v]) => `${k}: ${v.slice(0, 60)}`);
  assert.deepEqual(bad, [], bad.join('\n'));
});
