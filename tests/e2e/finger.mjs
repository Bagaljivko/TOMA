// Real finger input for browser tests: the browser's own touch pipeline (CDP Input.dispatchTouchEvent), so pointer events, pointer capture,
// the click the browser sends after a touch, and touch-action all behave as on a phone. Use this instead of dispatchEvent('click') on touch surfaces
// (map, sheet handles, lists): a synthetic click skips the whole gesture path and hid the "every node I touch opens a card" bug.
// Needs a context with hasTouch: true. A target is a Playwright Locator or { x, y }.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export function finger(page) {
  let cdp = null;
  const send = async (type, pts) => { cdp ||= await page.context().newCDPSession(page); await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? i + 1 })) }); };
  const at = async (t) => { if (typeof t.x === 'number') return t; await t.first().scrollIntoViewIfNeeded().catch(() => {}); const b = await t.first().boundingBox(); if (!b) throw new Error('finger: target has no box'); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const f = {
    /** one real tap */
    async tap(t) { const p = await at(t); await send('touchStart', [p]); await wait(40); await send('touchEnd', []); },
    /** two taps on the same target, `gap` ms apart (a double-tap) */
    async doubleTap(t, gap = 90) { await f.tap(t); await wait(gap); await f.tap(t); },
    /** a tap on a, then straight away on b (two fast taps on different targets) */
    async tapTwiceFast(a, b, gap = 60) { await f.tap(a); await wait(gap); await f.tap(b); },
    /** a one-finger drag from one target / point to another (the finger lifts on `to`) */
    async drag(from, to, { steps = 8, ms = 16 } = {}) {
      const a = await at(from), b = await at(to); await send('touchStart', [a]);
      for (let i = 1; i <= steps; i++) { await wait(ms); await send('touchMove', [{ x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps }]); }
      await send('touchEnd', []);
    },
    /** a two-finger pinch around a point: `from` px apart to `to` px apart */
    async pinch(center, from = 60, to = 160, { steps = 8, ms = 16 } = {}) {
      const c = await at(center), pts = (d) => [{ x: c.x - d / 2, y: c.y, id: 1 }, { x: c.x + d / 2, y: c.y, id: 2 }];
      await send('touchStart', pts(from));
      for (let i = 1; i <= steps; i++) { await wait(ms); await send('touchMove', pts(from + ((to - from) * i) / steps)); }
      await send('touchEnd', []);
    },
    /** a long press, then release */
    async longPress(t, ms = 650) { const p = await at(t); await send('touchStart', [p]); await wait(ms); await send('touchEnd', []); },
  };
  return f;
}
