// Povezivanja v2 — the drawing's numbers and the pulse maths, free of the page (unit-tested). Used by views/connectui.js.
import { CONNECTIONS, byTier } from './connect.js';

export const W = 1120, CW = 330, CH = 45, CX = 560, R = 62, TOPY = 52, PITCH_L = 51, GAP = 14, SIDE = 14, BEND = 56, PITCH_MAX = 62;
export const LOOP_MS = 4000, TRAVEL = 0.36, STAGGER = 0.383;
export const PULSE = { r: 3, halo: 9 };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Positions of every node, the curves from the hub, and the numbers of the frame. Everything in the 1120-wide drawing's own pixels. */
export function geom(conns = CONNECTIONS) {
  const left = conns.filter((c) => c.tier === 'on'), wait = conns.filter((c) => c.tier === 'wait'), idea = conns.filter((c) => c.tier === 'idea');
  const nR = wait.length + idea.length, spanL = left.length * PITCH_L;
  const pitchR = clamp((spanL - GAP) / nR, PITCH_L, PITCH_MAX), spanR = nR * pitchR + GAP;
  const span = Math.max(spanL, spanR), H = TOPY + span + 46, CY = TOPY + span / 2;
  const RX = W - CW - SIDE; // left edge of the right column
  const off = (y) => { const d = clamp((y - CY) / (span / 2), -1, 1); return BEND * d * d; };
  const pos = {};
  const padL = (span - spanL) / 2, padR = (span - spanR) / 2;
  left.forEach((c, i) => { const y = TOPY + padL + (i + 0.5) * PITCH_L; pos[c.id] = { x: SIDE + off(y), y, side: 'l' }; });
  wait.forEach((c, i) => { const y = TOPY + padR + (i + 0.5) * pitchR; pos[c.id] = { x: RX - off(y), y, side: 'r' }; });
  idea.forEach((c, j) => { const y = TOPY + padR + wait.length * pitchR + GAP + (j + 0.5) * pitchR; pos[c.id] = { x: RX - off(y), y, side: 'r' }; });
  const wires = {};
  for (const c of conns) {
    const P = pos[c.id], ex = P.side === 'r' ? P.x - 4 : P.x + CW + 4, ey = P.y;
    const a = Math.atan2(ey - CY, ex - CX), sx = CX + (R + 6) * Math.cos(a), sy = CY + (R + 6) * Math.sin(a), mx = sx + (ex - sx) * 0.55;
    const c1 = [mx, sy + (ey - sy) * 0.1], c2 = [mx, ey];
    const f = (v) => v.toFixed(1);
    const d = `M${f(sx)} ${f(sy)} C${f(c1[0])} ${f(c1[1])}, ${f(c2[0])} ${f(c2[1])}, ${f(ex)} ${f(ey)}`;
    const pts = []; for (let i = 0; i <= 40; i++) { const u = i / 40, v = 1 - u; pts.push([v ** 3 * sx + 3 * v * v * u * c1[0] + 3 * v * u * u * c2[0] + u ** 3 * ex, v ** 3 * sy + 3 * v * v * u * c1[1] + 3 * v * u * u * c2[1] + u ** 3 * ey]); }
    wires[c.id] = { d, pts };
  }
  return { W, H, CY, CX, CW, CH, RX, span, pitchR, pos, wires, tint: { top: TOPY - 8, h: span + 16 }, nL: left.length, nR };
}

/** Where is the pulse of line #i (in the "on" list) going in direction dir ('out' hub→node, 'in' node→hub) at time `now` (ms)?
 *  { visible, u: 0..1 along the line in ITS direction of travel (eased), arrive: 0..1 how close it is to arriving } */
export function pulseAt(i, dir, now) {
  const phase = ((now / LOOP_MS + i * STAGGER + (dir === 'in' ? 0.5 : 0)) % 1 + 1) % 1; // each line fires once per loop, staggered; a two-way line sends one each way, half a loop apart
  if (phase >= TRAVEL) return { visible: false, u: 0, arrive: 0 };
  const x = phase / TRAVEL, u = x < 0.5 ? 2 * x * x : 1 - ((-2 * x + 2) ** 2) / 2; // ease in-out
  return { visible: true, u, arrive: u > 0.88 ? (u - 0.88) / 0.12 : 0 };
}
/** The point along a sampled curve for u (0..1), in the direction of travel. */
export function pointOn(pts, u, dir) {
  const v = dir === 'in' ? 1 - u : u, f = v * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), r = f - i;
  return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * r, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * r];
}

const cache = new WeakMap();
/** One frame for one map element: move the pulses (SVG attributes of a few small elements), show the arrival rings; on a `slow` frame also crawl the dashes and twinkle the dots. */
export function stepPulses(map, now, slow) {
  let C = cache.get(map);
  if (!C) {
    const G = geom(), on = byTier('on'), idx = Object.fromEntries(on.map((c, i) => [c.id, i]));
    C = { G, idx, pulses: [...map.querySelectorAll('.cn-pulse')].map((g) => { const [id, dir] = g.dataset.p.split(':'); return { g, id, dir, i: idx[id], node: dir === 'out' ? map.querySelector(`.cn-n[data-cn="${id}"] .cn-ring`) : null, ring: 0 }; }),
      dashed: [...map.querySelectorAll('.w.wait')], dotted: [...map.querySelectorAll('.w.idea')] };
    cache.set(map, C);
  }
  for (const P of C.pulses) {
    const s = pulseAt(P.i, P.dir, now), pts = C.G.wires[P.id].pts;
    if (!s.visible) { if (P.shown) { P.g.setAttribute('opacity', '0'); P.shown = false; } }
    else { const [x, y] = pointOn(pts, s.u, P.dir); P.g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`); if (!P.shown) { P.g.setAttribute('opacity', '1'); P.shown = true; } }
    if (P.node) { const a = s.visible ? s.arrive : 0, o = a ? (1 - Math.abs(2 * a - 1)) * 0.55 : 0; if (Math.abs(o - P.ring) > 0.04 || (!o && P.ring)) { P.node.style.opacity = o.toFixed(2); P.ring = o; } }
  }
  if (slow) {
    const off = -((now / 90) % 12); C.dashed.forEach((p) => p.setAttribute('stroke-dashoffset', off.toFixed(1)));
    C.dotted.forEach((p, i) => p.setAttribute('opacity', (0.55 + 0.45 * (0.5 + 0.5 * Math.sin(now / 520 + i * 1.3))).toFixed(2)));
  }
}
