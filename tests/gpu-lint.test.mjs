// Phone-GPU risks a headless browser cannot show (black map tiles, stuck-blurred cards, Chrome's "exit full screen" notice). Checked in code instead.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const walk = (d, ext, out = []) => { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p, ext, out) : ext.some((e) => p.endsWith(e)) && out.push(p); } return out; };
const css = readFileSync('src/styles.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** every rule { selector, body } of the stylesheet, nested @media / @supports flattened */
const rules = []; { const re = /([^{}]+)\{([^{}]*)\}/g; let m; while ((m = re.exec(css))) rules.push({ sel: m[1].replace(/@[^{]*$/, '').trim(), body: m[2] }); }

// 1. will-change only on a short allowlist of SMALL elements, each with a reason. A new use fails here — add it only with a reason.
const WILL_CHANGE_OK = { '.psheet': 'the map\'s bottom sheet: a phone-width panel that slides (not a page-sized layer)' };
test('will-change only on the allowlisted small elements (a big promoted layer drops tiles on a phone GPU)', () => {
  const bad = [];
  for (const r of rules) if (/will-change\s*:/.test(r.body) && !Object.keys(WILL_CHANGE_OK).some((k) => r.sel.split(',').every((s) => s.trim().startsWith(k)))) bad.push(r.sel.slice(0, 80));
  for (const f of [...walk('src', ['.js']), 'index.html', 'v.html']) { try { readFileSync(f, 'utf8').split('\n').forEach((l, i) => { if (/will-?[cC]hange/.test(l) && !/^\s*(\/\/|\*)/.test(l)) bad.push(`${f}:${i + 1}`); }); } catch { /* no such file */ } }
  assert.deepEqual(bad, [], 'will-change outside the allowlist (tests/gpu-lint.test.mjs WILL_CHANGE_OK, with a reason):\n' + bad.join('\n'));
});

// 2. No backdrop-filter / blur on the animated Povezivanja map, and none on anything that animates itself; the scrim of a Povezivanja card has none.
const BLUR = /(?:-webkit-)?backdrop-filter\s*:\s*(?!none)|(?<![-\w])filter\s*:\s*[^;]*blur/;
test('no backdrop-filter / filter blur on the animated map (.cn-*) or on an element that runs its own animation', () => {
  const bad = [];
  for (const r of rules) {
    if (!BLUR.test(r.body)) continue;
    if (/\.cn-/.test(r.sel) && !/\.sheet-back:has\(\.cn-sh\)/.test(r.sel)) bad.push('map rule: ' + r.sel.slice(0, 80));
    if (/(^|;)\s*animation\s*:/.test(r.body)) bad.push('animates and blurs: ' + r.sel.slice(0, 80));
  }
  assert.deepEqual(bad, [], bad.join('\n'));
});
test('a Povezivanja card scrim (.sheet-back:has(.cn-sh)) turns the backdrop blur off', () => {
  const r = rules.find((x) => /\.sheet-back:has\(\.cn-sh\)/.test(x.sel));
  assert.ok(r && /backdrop-filter\s*:\s*none/.test(r.body), 'missing the override');
});
test('the full-screen map never uses the Fullscreen API or an orientation lock (already in primerlint; here for the GPU list)', () => {
  const bad = [];
  for (const f of walk('src', ['.js'])) readFileSync(f, 'utf8').split('\n').forEach((l, i) => { if (!/^\s*(\/\/|\*)/.test(l) && /requestFullscreen|exitFullscreen|orientation\??\.lock|fullscreenElement/.test(l)) bad.push(`${f}:${i + 1}`); });
  assert.deepEqual(bad, [], bad.join('\n'));
});

// 3. Every element that blurs its backdrop is on a list with a reason. A NEW blur surface fails here: it must be justified (is anything animating under it or
// is it itself sliding / animating? a blurred, animating layer starves a phone GPU: stuck-blurred cards, black tiles).
const BLUR_OK = {
  '.map-busy': 'a 2 px blur over the planner map while it loads (map idle)',
  '.sheet-back': 'the scrim behind every sheet (off for Povezivanja cards, see the test above)',
  '.sheet-back:has(.opt-panel)': 'the option panel scrim: transparent, no blur',
  '.sheet-back:has(.cn-sh)': 'Povezivanja card scrim: blur off',
  '.nav': 'the bottom tab bar (static)',
  '.glass': 'white-on-photo chips (static)', '.glass-btn': 'photo overlay button (static)',
  '.pf-am i': 'small tag chip (static)', '.dt.big .dt-ic': 'small icon chip (static)',
  '.rt-chip': 'Reci Tomi chip (static, reduced-transparency off switch)', '.rt-fab': 'Reci Tomi floating button (static, reduced-transparency off switch)', '.rt-fab, .rt-chip': 'same',
  '.sheet.rec-sheet.rt-from-pill': 'WATCH: a translucent blurred sheet that also slides out of the Reci Tomi pill (the rule .sheet-back.in/.out .sheet.rec-sheet.rt-from-pill animates it) — the one blur + motion combination left; check it first if cards look blurred on a phone',
};
test('every backdrop-blur surface is on the BLUR_OK list with a reason (a new one must be justified)', () => {
  const found = new Set(); for (const r of rules) if (BLUR.test(r.body) || /backdrop-filter\s*:\s*none/.test(r.body)) found.add(r.sel.slice(0, 120));
  const unlisted = [...found].filter((s) => !(s in BLUR_OK));
  assert.deepEqual(unlisted, [], 'a new blur surface — add it to BLUR_OK with a reason (nothing animating under it, not animating itself):\n' + unlisted.join('\n'));
});

// 4. :has() rooted at body / html / :root is re-evaluated on EVERY DOM change under it (a streaming Reci Tomi feed dropped from 55 to 51 fps at 6× slowdown
// because of one `body:has(.sheet-back .cn-sh) …` rule). Allowed only for the print document (matched only when printing).
test('no screen CSS rule uses :has() on body, html or :root (use a class set by the code instead)', () => {
  // The ones that already existed (ratchet): do not add to this list — set a class from the code instead.
  const EXISTING = ['body:has(.cn-ov) .sheet-back', 'body:has(.view.v-reci-tomi:not([hidden])) .toasts', 'body:has(:is(input:not([type=checkbox]', 'html:has(body.viewer)'];
  const bad = rules.filter((r) => /(^|[\s,>+~])(body|html|:root)(\.[\w-]+)*:has\(/.test(r.sel) && !/\.print-doc/.test(r.sel) && !EXISTING.some((e) => r.sel.startsWith(e))).map((r) => r.sel.slice(0, 90));
  assert.deepEqual(bad, [], bad.join('\n'));
});
