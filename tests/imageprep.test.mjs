// Document photos are prepared before they go to Gemini: crop to the paper, grey, contrast, ≤ 1600 px (the pure parts here; the canvas part runs in the browser spec).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitSize, toGray, stretch, otsu, paperBox, MAX_SIDE, MAX_BYTES } from '../src/imageprep.js';

const W = 200, H = 150;
/** A dark table with a bright "paper" rectangle and dark ink lines on it. */
function photo(paper = { x: 40, y: 30, w: 120, h: 90 }) {
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const on = x >= paper.x && x < paper.x + paper.w && y >= paper.y && y < paper.y + paper.h, ink = on && y % 10 === 0 && x > paper.x + 6 && x < paper.x + paper.w - 6;
    const v = on ? (ink ? 70 : 215) : 55, i = (y * W + x) * 4; rgba[i] = v; rgba[i + 1] = v + 5; rgba[i + 2] = v; rgba[i + 3] = 255;
  }
  return rgba;
}
test('size: the long side is at most 1600 px, never scaled up, the ratio kept', () => {
  assert.deepEqual(fitSize(4000, 3000), { w: 1600, h: 1200 });
  assert.deepEqual(fitSize(3000, 4000), { w: 1200, h: 1600 });
  assert.deepEqual(fitSize(800, 600), { w: 800, h: 600 });
  assert.equal(MAX_SIDE, 1600); assert.equal(MAX_BYTES, 500 * 1024);
});
test('grey: one byte per pixel, the luma of the colour', () => {
  const g = toGray(new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255]), 4, 1);
  assert.deepEqual([...g], [76, 150, 255, 0]);
});
test('contrast: a faint grey page is stretched to the full range; a flat image is left alone', () => {
  const g = new Uint8ClampedArray(1000); for (let i = 0; i < g.length; i++) g[i] = 100 + (i % 50); // 100…149
  stretch(g); assert.ok(Math.min(...g) <= 2 && Math.max(...g) >= 253, `range ${Math.min(...g)}–${Math.max(...g)}`);
  const flat = new Uint8ClampedArray(100).fill(120); stretch(flat); assert.equal(flat[0], 120);
});
test('paper: the box is the bright rectangle (with a small margin), not the dark table around it', () => {
  const g = stretch(toGray(photo(), W, H)), thr = otsu(g); assert.ok(thr >= 0 && thr < 200, 'the level separates the dark table from the bright paper: ' + thr);
  const b = paperBox(g, W, H);
  assert.ok(b.x >= 30 && b.x <= 40 && b.y >= 22 && b.y <= 30 && b.x + b.w >= 160 && b.x + b.w <= 172 && b.y + b.h >= 120 && b.y + b.h <= 128, JSON.stringify(b));
  assert.ok(b.w * b.h < W * H * 0.7, 'a real crop');
});
test('paper: no clear paper (a plain page, or the paper fills the whole picture) → the whole image, never a wrong crop', () => {
  const full = new Uint8ClampedArray(W * H * 4).fill(230); assert.deepEqual(paperBox(stretch(toGray(full, W, H)), W, H), { x: 0, y: 0, w: W, h: H });
  const tiny = paperBox(stretch(toGray(photo({ x: 90, y: 70, w: 12, h: 10 }), W, H)), W, H); assert.deepEqual(tiny, { x: 0, y: 0, w: W, h: H }, 'a tiny bright thing is not the paper');
  const almost = paperBox(stretch(toGray(photo({ x: 2, y: 2, w: 196, h: 146 }), W, H)), W, H); assert.deepEqual(almost, { x: 0, y: 0, w: W, h: H }, 'the paper already fills the picture');
});
