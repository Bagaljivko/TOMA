// Which toast to show: the rules, free of the page (unit-tested). liveKeys = the texts on screen, oldest first.
export const TOAST_MAX = 2;
/** { again: true } — the same text is already on screen (restart its timer, never add one); otherwise { evict: [texts to close first] } so that at most `max` remain after adding one. */
export function planToast(liveKeys, key, max = TOAST_MAX) {
  if (liveKeys.includes(key)) return { again: true, evict: [] };
  return { again: false, evict: liveKeys.slice(0, Math.max(0, liveKeys.length - (max - 1))) };
}
