// Povezivanja v2 — the drawing's numbers and the pulse maths (src/connectgeom.js), free of the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { geom, pulseAt, pointOn, W, CW, CH, LOOP_MS, TRAVEL, STAGGER } from '../src/connectgeom.js';
import { CONNECTIONS, byTier } from '../src/connect.js';

test('the frame: span = the longer column, H = 52 + span + 46, the hub sits in the middle of the span', () => {
  const G = geom();
  assert.equal(G.nL, 14); assert.equal(G.nR, 15);
  assert.equal(G.span, Math.max(14 * 46, 15 * G.pitchR + 14));
  assert.equal(G.H, 52 + G.span + 46); assert.equal(G.CY, 52 + G.span / 2);
  assert.ok(G.pitchR >= 46 && G.pitchR <= 62, 'pitchR is clamped to 46–62');
  assert.equal(G.H, 802); // 15 × 46 + 14 = 704 (the right column is the longer one)
});
test('every node has a place; the hub is centred between the column extents (±10 px); no two nodes in a column overlap; the columns do not meet the hub', () => {
  const G = geom(), ys = Object.values(G.pos).map((p) => p.y);
  assert.equal(Object.keys(G.pos).length, 29);
  assert.ok(Math.abs((Math.min(...ys) - CH / 2 + Math.max(...ys) + CH / 2) / 2 - G.CY) <= 10, 'hub centred');
  for (const side of ['l', 'r']) {
    const col = CONNECTIONS.filter((c) => G.pos[c.id].side === side).map((c) => G.pos[c.id]).sort((a, b) => a.y - b.y);
    for (let i = 1; i < col.length; i++) assert.ok(col[i].y - col[i - 1].y >= CH + 4, `${side} column: ${i} clears ${i - 1}`);
    for (const p of col) { assert.ok(p.x >= 14 - 1 && p.x + CW <= W - 14 + 1, 'inside the frame'); }
  }
  const L = CONNECTIONS.filter((c) => G.pos[c.id].side === 'l').map((c) => G.pos[c.id].x + CW), R = CONNECTIONS.filter((c) => G.pos[c.id].side === 'r').map((c) => G.pos[c.id].x);
  assert.ok(Math.max(...L) < 560 - 62 - 20 && Math.min(...R) > 560 + 62 + 20, 'the hub (r = 62) has room');
});
test('the curves bend by 56·d² on both sides (the outer nodes sit up to 56 px further in than the middle one)', () => {
  const G = geom(), left = byTier('on').map((c) => G.pos[c.id].x), mid = Math.min(...left);
  const d = (G.pos[Object.keys(G.pos)[0]].y - G.CY) / (G.span / 2); assert.ok(Math.abs(left[0] - 14 - 56 * d * d) < 1 && Math.abs(Math.max(...left) - mid - 56 * d * d) < 2, 'left bend = 56·d² (' + left[0] + ')');
  const right = [...byTier('wait'), ...byTier('idea')].map((c) => G.pos[c.id].x), edge = Math.max(...right);
  assert.ok(edge - Math.min(...right) <= 56.5 && edge - Math.min(...right) >= 40, 'right bend');
});
test('a pulse fires once per 4 s loop, travels 36 % of it (ease in-out), lines are staggered by 0.383, a two-way line sends one each way half a loop apart', () => {
  assert.equal(LOOP_MS, 4000); assert.equal(TRAVEL, 0.36); assert.equal(STAGGER, 0.383);
  let vis = 0, N = 4000; for (let i = 0; i < N; i++) if (pulseAt(0, 'out', (i / N) * LOOP_MS).visible) vis++;
  assert.ok(Math.abs(vis / N - 0.36) < 0.01, 'visible 36 % of the loop: ' + vis / N);
  const starts = [0, 1, 2].map((i) => { for (let t = 0; t < LOOP_MS; t += 5) { const a = pulseAt(i, 'out', t), b = pulseAt(i, 'out', t - 5 < 0 ? t - 5 + LOOP_MS : t - 5); if (a.visible && !b.visible) return t; } return -1; });
  assert.ok(Math.abs(((starts[0] - starts[1] + LOOP_MS) % LOOP_MS) - 0.383 * LOOP_MS) < 12, 'stagger: ' + starts);
  const o = pulseAt(0, 'out', 0), i = pulseAt(0, 'in', 0.5 * LOOP_MS);
  assert.equal(o.visible, i.visible); assert.ok(Math.abs(o.u - i.u) < 1e-9, 'the way back starts half a loop later');
  const mid = pulseAt(0, 'out', 0.18 * LOOP_MS); assert.ok(mid.visible && Math.abs(mid.u - 0.5) < 0.05, 'half-way at half the travel time');
  assert.ok(pulseAt(0, 'out', 0.0).u === 0 && pulseAt(0, 'out', 0.3599 * LOOP_MS).u > 0.99, 'starts at 0, arrives at 1');
});
test('a pulse follows the wire in its data direction: out = hub → node, in = node → hub', () => {
  const G = geom(), pts = G.wires.drive.pts;
  const a = pointOn(pts, 0, 'out'), b = pointOn(pts, 1, 'out'), c = pointOn(pts, 0, 'in'), d = pointOn(pts, 1, 'in');
  assert.deepEqual(a.map(Math.round), pts[0].map(Math.round)); assert.deepEqual(b.map(Math.round), pts.at(-1).map(Math.round));
  assert.deepEqual(c.map(Math.round), pts.at(-1).map(Math.round)); assert.deepEqual(d.map(Math.round), pts[0].map(Math.round));
});
