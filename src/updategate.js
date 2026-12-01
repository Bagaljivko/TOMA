// N9k — update BEFORE sync. A device on an older build must never write to the shared Drive folder (stale whole-record edits, an empty plan from a fresh old
// copy): at start TOMA first asks for a newer version and, if one is there, switches to it and reloads — only then does the sync start. Anything that cannot be
// decided quickly (offline, first install, a slow network, a sheet open, a sign-in running) simply lets the sync start as before; the "new version" bar stays the
// normal way to update. One automatic switch per minute at most, so a broken release can never become a reload loop.
export const CAP_MS = 8000, LOOP_MS = 60000;

/**
 * deps: { controller (is the page controlled by a worker?), online(), getReg() → Promise<registration|null>, safe(), apply(), guard: { get(), set(ts) }, now(), capMs, setT, clearT }
 * → Promise<boolean>: true = an update is being applied (the page is about to reload: do NOT start the sync).
 */
export function updateBeforeSync(deps) {
  const { controller, online = () => true, getReg, safe = () => true, apply, guard = { get: () => 0, set: () => {} }, now = Date.now, capMs = CAP_MS, setT = setTimeout, clearT = clearTimeout } = deps;
  return new Promise((resolve) => {
    let over = false;
    const finish = (v) => { if (over) return; over = true; clearT(cap); resolve(v); };
    const cap = setT(() => finish(false), capMs); // a slow network never holds the sync back
    const go = () => { // an update is ready: switch now when that is safe, else leave it to the bar
      if (over) return;
      if (!safe() || now() - (guard.get() || 0) < LOOP_MS) return finish(false);
      guard.set(now()); finish(true); apply();
    };
    if (!controller || !online()) return finish(false); // first install (nothing older to update) / no network
    Promise.resolve(getReg()).then((reg) => {
      if (!reg) return finish(false);
      if (reg.waiting) return go();
      return Promise.resolve(reg.update()).then(() => {
        if (reg.waiting) return go();
        const w = reg.installing;
        if (!w) return finish(false);
        if (w.state === 'installed') return go();
        w.addEventListener('statechange', () => { if (w.state === 'installed') go(); else if (w.state === 'redundant') finish(false); });
      });
    }).catch(() => finish(false));
  });
}
