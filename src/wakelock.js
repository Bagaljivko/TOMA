// Keep the screen on while the planner is dictating (Screen Wake Lock API): without it the phone's screen timeout stops speech recognition mid-sentence.
// Feature-detected — where there is no wake lock nothing happens and nothing is shown. The lock is released when dictation ends and asked for again when the
// planner comes back to the app (the browser drops it when the page is hidden). Injectable for tests.
export function createWakeLock({ nav = globalThis.navigator, doc = globalThis.document } = {}) {
  let want = false, sentinel = null, busy = false;
  const supported = () => !!nav?.wakeLock?.request;
  async function take() {
    if (!want || !supported() || busy || sentinel || doc?.hidden) return;
    busy = true;
    try {
      const s = await nav.wakeLock.request('screen');
      if (!want) { try { await s.release(); } catch { /* gone */ } } // released while the request was pending
      else { sentinel = s; s.addEventListener?.('release', () => { if (sentinel === s) sentinel = null; }); }
    } catch { /* denied (low battery, power saver): dictation still works */ }
    busy = false;
  }
  const onVisible = () => { if (!doc.hidden) take(); };
  return {
    acquire() { if (want) return take(); want = true; doc?.addEventListener?.('visibilitychange', onVisible); return take(); },
    async release() { want = false; doc?.removeEventListener?.('visibilitychange', onVisible); const s = sentinel; sentinel = null; try { await s?.release(); } catch { /* already released */ } },
    get active() { return !!sentinel; },
    get supported() { return supported(); },
  };
}
