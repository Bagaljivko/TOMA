// Text size: "system" follows the device (iOS Dynamic Type / Android font scale / browser default size),
// or one of four fixed steps. Every font size in styles.css is calc(Npx * var(--ts)); layout sizes stay put.
import { local } from './store.js';

export const STEPS = [0.9, 1, 1.15, 1.3];
export const STEP_KEYS = ['set.ts.s', 'set.ts.m', 'set.ts.l', 'set.ts.xl'];

/** How much bigger the device wants text (1 = normal), from the OS/browser text-size setting. */
export function systemScale() {
  try {
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;font-size:medium';
    document.body.append(probe);
    let r = parseFloat(getComputedStyle(probe).fontSize) / 16 || 1;
    probe.style.font = '-apple-system-body'; // iOS: scales with Dynamic Type (17px at the default size)
    const ios = probe.style.font ? parseFloat(getComputedStyle(probe).fontSize) / 17 : 0;
    probe.remove();
    if (ios) r = Math.max(r, ios);
    return Math.min(1.6, Math.max(0.85, Math.round(r * 100) / 100));
  } catch { return 1; }
}

export const textSize = () => local.get('textSize', 'system'); // 'system' | step value
export const textScale = () => { const v = textSize(); return v === 'system' ? systemScale() : Number(v) || 1; };

export function applyTextSize() { document.documentElement.style.setProperty('--ts', String(textScale())); }

export function setTextSize(v) { local.set('textSize', v); applyTextSize(); }

/** Ctrl/⌘ + / −: move one step from the current size (from "system", start at the nearest step). Returns the step index. */
export function stepTextSize(dir) {
  const cur = textScale();
  let i = STEPS.reduce((best, s, k) => (Math.abs(s - cur) < Math.abs(STEPS[best] - cur) ? k : best), 0);
  i = Math.max(0, Math.min(STEPS.length - 1, i + dir));
  setTextSize(STEPS[i]);
  return i;
}
