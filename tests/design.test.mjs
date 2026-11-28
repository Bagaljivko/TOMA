// Design rules that are easy to break by accident (designer review D1: colour discipline).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VEHICLE_COLORS, GROUP_COLORS } from '../src/model.js';

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const rule = (sel) => { const i = css.indexOf(sel + ' {'); return i < 0 ? '' : css.slice(i, css.indexOf('}', i)); };
const hue = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return { h: 0, s: 0 }; const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return { h: (h * 60 + 360) % 360, s: d / (1 - Math.abs(mx + mn - 1)) }; };

test('one muted category palette for vehicles and groups — no pure red (red means error)', () => {
  assert.equal(VEHICLE_COLORS.length, 8);
  for (const c of [...VEHICLE_COLORS, ...Object.values(GROUP_COLORS)]) {
    const { h, s } = hue(c);
    assert.ok(!((h < 12 || h > 350) && s > 0.6), `${c} reads as error red`);
    assert.ok(s < 0.75, `${c} is too loud (saturation ${s.toFixed(2)})`);
  }
  for (const c of Object.values(GROUP_COLORS)) assert.ok(VEHICLE_COLORS.includes(c), `${c} comes from the same palette`);
});

test('no colour coding by gender; family/child/wants tags and info banners are neutral', () => {
  assert.ok(!/#db2777|#2563eb/i.test(rule('.pchip .g') + rule('.pchip.f .g')), 'gender letter is neutral');
  assert.ok(!/#db2777|#2563eb/i.test(css.match(/\.avatar\.f[^}]*}/)?.[0] || ''), 'avatars are not pink/blue');
  assert.ok(!/#db2777|#2563eb|#7c3aed/i.test(css.match(/\.tag\.(fam|kid|want)[^}]*}/g)?.join('') || ''), 'family/child/wants tags neutral');
  assert.ok(!/--info/.test(rule('.note')), 'info banner is neutral');
});

test('plan 1.1/1.3: the trip prompt on Pregled is neutral, place rows use the warn colour only for a missing location (D1)', () => {
  assert.ok(!/--accent/.test(rule('.dtr-ic')), 'trip prompt icon is neutral (accent is for the one primary action)');
  assert.ok(!/--accent/.test(rule('.dash-trip')), 'trip prompt card is neutral');
  assert.ok(/--warn/.test(rule('.pf-av.ini.warn')) && !/--accent|--bad/.test(rule('.pf-av.ini.warn')), 'missing location = warning, not error');
});
