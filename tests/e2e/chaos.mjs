// Chaos / finger pass (QA2): seeded random real-finger input on every screen, with invariants checked after every step.
// The input goes through the browser's own touch pipeline (tests/e2e/finger.mjs), never dispatchEvent — the Povezivanja bugs of 2026-12-02
// (stacked cards, cards opening on a slide) only show up on that path.
//   CHAOS_SEED=<n>     replay one seed (printed with every failure)       CHAOS_STEPS=<n>   steps per screen (default 14)
//   CHAOS_SEED=random  a fresh seed per screen (exploration; the release gate uses the fixed seeds)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { finger } from './finger.mjs';

/** mulberry32 — small, fast, the same sequence on every machine for the same seed. */
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, int: (n) => Math.floor(next() * n), pick: (arr) => arr[Math.floor(next() * arr.length)] };
}
/** A stable seed from a text (the screen and the size), so every screen gets its own fixed sequence. */
export const seedOf = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

/** Every route the app's router knows (src/main.js NAV + ROUTES) and every Settings page (settings.js show()), read from the source —
 *  a new screen joins the chaos pass by itself. Plus the deep links that open a different screen inside a route. */
export function routes(root) {
  const main = readFileSync(join(root, 'src/main.js'), 'utf8');
  const nav = main.slice(main.indexOf('const NAV = ['), main.indexOf('const DEFAULT'));
  const top = [...nav.matchAll(/\[\s*'([a-z-]+)',\s*'[a-z]+',\s*'[a-zA-Z.]+',/g)].map((m) => m[1]);
  const set = readFileSync(join(root, 'src/views/settings.js'), 'utf8');
  const subMap = set.match(/this\.sub = \{([^}]*)\}/)?.[1] || '';
  const subs = [...subMap.matchAll(/'?([a-z-]+)'?\s*:/g)].map((m) => m[1]);
  const deep = ['grupe/grp_por', 'podaci/profili/putnici', 'podaci/profili/hoteli', 'podaci/pregled/passengers'];
  return [...new Set([...top, ...subs.map((s) => `podesavanja/${s}`), ...deep])].map((r) => `#/${r}`);
}

// Things a random finger must not touch: they leave the app (another page — privacy.html, other sites, mail, phone —, files, the Google sign-in window) — that is not a bug.
const AVOID = 'a[href]:not([href^="#"]), a[target=_blank], a[href^="mailto:"], a[href^="tel:"], a[href^="sms:"], a[download], input[type=file], label:has(input[type=file]), [data-act=signin], [data-act=signIn], [data-act=connect], [data-gauth]';
const TARGETS = 'a[href], button, [role=button], [role=tab], [data-act], [data-cn], .chip, .prow, .set-row, .tix, .gpc, .room, input[type=checkbox], input[type=radio], summary, .seg button';

/** Visible tap targets in what a person can reach now: the top sheet if one is open (else the full-screen map, else the screen and its nav). */
export const targets = (page) => page.evaluate(({ AVOID, TARGETS }) => {
  const open = [...document.querySelectorAll('.sheet-back:not(.out)')];
  const scope = open.length ? [open[open.length - 1]] : document.querySelector('.cn-ov') ? [document.querySelector('.cn-ov')] : document.querySelector('.tour') ? [document.querySelector('.tour')] : [document.querySelector('#views section:not([hidden])'), document.getElementById('nav')].filter(Boolean);
  const out = [];
  for (const root of scope) for (const el of root.querySelectorAll(TARGETS)) {
    if (el.matches(AVOID) || el.closest(AVOID) || el.disabled || el.closest('[hidden], [aria-hidden=true], .leaflet-container')) continue;
    const r = el.getBoundingClientRect(); if (r.width < 6 || r.height < 6) continue;
    const x = r.left + r.width / 2, y = r.top + r.height / 2; if (x < 1 || y < 1 || x > innerWidth - 1 || y > innerHeight - 1) continue;
    const hit = document.elementFromPoint(x, y); if (!hit || !(el === hit || el.contains(hit) || hit.contains(el))) continue; // covered by something else
    out.push({ x: Math.round(x), y: Math.round(y), what: (el.dataset.act || el.dataset.cn || el.getAttribute('href') || el.getAttribute('aria-label') || el.textContent || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40) });
  }
  return out;
}, { AVOID, TARGETS });

/** The invariants, read in the page. Returns a list of problems (empty = fine). */
export const problems = (page) => page.evaluate(() => {
  const bad = [];
  const titles = [...document.querySelectorAll('.sheet-back:not(.out) > .sheet')].map((s) => s.getAttribute('aria-label') || s.className);
  const seen = new Set(); for (const s of titles) { if (seen.has(s)) bad.push(`two sheets of the same kind open: "${s}"`); seen.add(s); }
  if (document.querySelectorAll('.cn-ov').length > 1) bad.push('two full-screen maps open');
  const sw = document.scrollingElement.scrollWidth; if (sw > innerWidth + 1) bad.push(`the page scrolls sideways (${sw} > ${innerWidth})`);
  if (document.fullscreenElement) bad.push('the app went into browser full screen (Chrome shows its "exit full screen" notice)');
  return bad;
});

/** What is still covering the screen. */
export const overlays = (page) => page.evaluate(() => [...document.querySelectorAll('.sheet-back:not(.out), .ctx, .cn-ov, .tour')].map((e) => e.className.split(' ')[0]));

/** Back (phone) / Escape (tablet, desktop), a few times: everything that covers the screen must go away. */
export async function escapeAll(page, { useBack }) {
  for (let i = 0; i < 6; i++) {
    if (!(await overlays(page)).length) return [];
    if (useBack && i % 2 === 0) await page.goBack({ waitUntil: 'commit', timeout: 2000 }).catch(() => {}); else await page.keyboard.press('Escape');
    await page.waitForTimeout(260);
  }
  return overlays(page);
}

const STEP_LIMIT_MS = 45000;
const ACTIONS = ['tap', 'tap', 'tap', 'tap', 'drag', 'doubleTap', 'twoFast', 'tapWhileOpening', 'rotate'];
/**
 * Runs `steps` seeded random finger actions on the open screen. Returns { log, bad } — log is the replayable list of what was done.
 * Each action is followed by the invariant check; the first broken invariant stops the run (the log ends with it).
 */
export async function chaos(page, { seed, steps = 14, home }) {
  const r = rng(seed), fin = finger(page), log = [], bad = []; let stop = false;
  const errs = []; const onErr = (e) => errs.push(e.message); page.on('pageerror', onErr); // checked after every step, so a page error comes with its seed and steps
  // some actions reload the page on purpose (switching the trip, an update, erasing): wait for it and carry on, noting it in the log
  const safe = async (fn) => { try { return await fn(); } catch (e) { if (!/context was destroyed|navigation|Target closed/i.test(e.message)) throw e; log.push('  (the page reloaded)'); await page.waitForLoadState('load').catch(() => {}); await page.locator('#views section:not([hidden])').first().waitFor({ timeout: 8000 }).catch(() => {}); return fn(); } };
  const vp = () => page.viewportSize();
  const appPath = new URL(page.url()).pathname;
  const backToApp = async () => { // a page of its own on purpose (the traveler / driver preview on a narrow screen): Back must bring the app back
    if (new URL(page.url()).pathname === appPath) return true;
    const away = new URL(page.url()).pathname; log.push(`  (left the app for ${away}; Back)`);
    await page.goBack({ waitUntil: 'load', timeout: 8000 }).catch(() => {});
    if (new URL(page.url()).pathname !== appPath) { bad.push(`left the app for ${away} and Back did not return`); return false; }
    await safe(() => page.locator('#views section:not([hidden])').first().waitFor({ timeout: 8000 })); return true;
  };
  try {
    for (let i = 0; i < steps; i++) {
      // a watchdog per step: a page that stops answering (an endless loop, a frozen main thread) is a real problem, and must never hang the suite
      const sp = step(i); sp.catch(() => {}); // (a step still running after the watchdog fired must not end as an unhandled error)
      let timer; const hung = await Promise.race([sp.then(() => false), new Promise((r) => { timer = setTimeout(() => r(true), STEP_LIMIT_MS); })]).finally(() => clearTimeout(timer));
      if (hung) { // the step did not finish: is the PAGE frozen, or only the test's own call? Ask the page.
        const alive = await Promise.race([page.evaluate(() => 1).then(() => true, () => true), new Promise((r2) => setTimeout(() => r2(false), 5000))]);
        if (!alive) { bad.push(`the page stopped answering for ${STEP_LIMIT_MS / 1000} s (frozen) at step ${i + 1}`); break; }
        log.push(`  (step ${i + 1} did not finish in ${STEP_LIMIT_MS / 1000} s but the page answers — a test call was lost; carrying on)`);
      }
      if (bad.length || stop) break;
    }
    if (!bad.length) await backToApp();
  } finally { page.off('pageerror', onErr); }
  return { log, bad };

  async function step(i) {
      if (!(await backToApp())) { stop = true; return; }
      if (!(await safe(() => page.evaluate((h) => location.hash.startsWith(h.split('/').slice(0, 2).join('/')), home)))) { await safe(() => page.evaluate((h) => { location.hash = h; }, home)); await page.waitForTimeout(250); log.push(`(back to ${home})`); }
      const list = await safe(() => targets(page)); const act = r.pick(ACTIONS); const { width: w, height: hgt } = vp();
      const pt = () => (list.length ? r.pick(list) : { x: r.int(w), y: r.int(hgt), what: 'empty' });
      const within = (pr) => { let tm; pr.catch(() => {}); return Promise.race([pr, new Promise((_, no) => { tm = setTimeout(() => no(new Error('the input got no answer in 10 s (sent while the page was loading)')), 10000); })]).finally(() => clearTimeout(tm)); };
      const f = { tap: (a) => within(fin.tap(a)), drag: (a, b) => within(fin.drag(a, b)), doubleTap: (a) => within(fin.doubleTap(a)), tapTwiceFast: (a, b) => within(fin.tapTwiceFast(a, b)) }; // a touch sent while the page reloads may never be answered: that is the test's input, not a frozen app
      try {
        if (act === 'tap') { const a = pt(); log.push(`tap "${a.what}" @${a.x},${a.y}`); await f.tap(a); }
        else if (act === 'drag') { const a = pt(), b = { x: Math.max(2, Math.min(w - 2, a.x + r.int(240) - 120)), y: Math.max(2, Math.min(hgt - 2, a.y + r.int(240) - 120)) }; log.push(`drag from "${a.what}" @${a.x},${a.y} to ${b.x},${b.y}`); await f.drag(a, b); }
        else if (act === 'doubleTap') { const a = pt(); log.push(`double-tap "${a.what}" @${a.x},${a.y}`); await f.doubleTap(a); }
        else if (act === 'twoFast') { const a = pt(), b = pt(); log.push(`two fast taps "${a.what}" then "${b.what}"`); await f.tapTwiceFast(a, b); }
        else if (act === 'tapWhileOpening') { const a = pt(), b = pt(); log.push(`tap "${a.what}", then "${b.what}" while it opens`); await f.tap(a); await page.waitForTimeout(25); await f.tap(b); }
        else if (act === 'rotate') { log.push(`rotate to ${hgt}×${w}`); await page.setViewportSize({ width: hgt, height: w }); }
      } catch (e) { log.push(`  (input failed: ${e.message.split('\n')[0]})`); }
      await page.waitForTimeout(220);
      if (errs.length) bad.push('page error: ' + [...new Set(errs.splice(0))].join(' | ').slice(0, 300));
      for (const p of await safe(() => problems(page))) bad.push(p);
  }
}
