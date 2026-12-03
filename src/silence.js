// VM2 — the recording knows when the planner has stopped talking. Pure logic (no DOM, no timers): the screen feeds it sound levels and the clock.
//  • A quiet room or a noisy bus: the speech threshold is the room's own noise floor + ~10 dB (the floor follows the room down fast and up very slowly, so speaking never raises it).
//  • ~20 s without speech → ONE calm question ("Završiti belešku?") with a vibration; "Nastavi" starts the count again; speech starts it again too. Normal pauses never prompt.
//  • ~60 s of silence with the question unanswered → the recording finishes and everything is kept.
//  • A hard cap of 10 minutes: a warning at 9:00, the end at 10:00 (so one forgotten recording never eats the battery or the quota).
export const SILENCE = { promptMs: 20000, giveUpMs: 60000, warnMs: 540000, capMs: 600000, marginDb: 10, grace: 2000 };

/** → { level(db, t), heard(t), tick(t) → events[], answered(t), floor(t) }. Events: 'prompt' | 'giveup' | 'warn' | 'cap' — each at most once per quiet stretch / recording.
 *  The room's floor is the 10th percentile of the last 20 s of levels, and "the last speech" is looked up in the recent levels against THAT floor (so the seconds of talk
 *  before the floor was known still count as talk). */
export function createSilenceWatch(opts = {}, t0 = 0) {
  const C = { ...SILENCE, ...opts }, WINDOW = 20000, KEEP = C.giveUpMs + 10000;
  let hist = [], heardAt = t0, resetAt = t0, prompted = false, warned = false, capped = false, gaveUp = false;
  const floorAt = (t) => {
    const w = hist.filter((h) => h[0] >= t - WINDOW).map((h) => h[1]).sort((a, b) => a - b);
    return w.length ? w[Math.min(w.length - 1, Math.floor(w.length * 0.1))] : null;
  };
  const lastLoud = (t) => { const f = floorAt(t); if (f === null) return -Infinity; for (let k = hist.length - 1; k >= 0; k--) if (hist[k][1] > f + C.marginDb) return hist[k][0]; return -Infinity; };
  return {
    /** A sound level in dB (about −90 … 0) at time t (ms). */
    level(db, t) { if (!Number.isFinite(db)) return; hist.push([t, db]); const cut = t - KEEP; if (hist[0][0] < cut) hist = hist.filter((h) => h[0] >= cut); },
    /** Something was heard (the live dictation produced words): the quiet count starts over. */
    heard(t) { heardAt = Math.max(heardAt, t); },
    /** "Nastavi": the planner is still there — the count starts over from now. */
    answered(t) { resetAt = t; heardAt = Math.max(heardAt, t); },
    floor: (t) => floorAt(t ?? (hist.length ? hist[hist.length - 1][0] : 0)),
    hasLevels: () => hist.length > 0,
    /** The clock moved on: which events are due at t. */
    tick(t) {
      const out = [], voice = Math.max(t0, heardAt, resetAt, lastLoud(t) > resetAt ? lastLoud(t) : -Infinity), quiet = t - voice, elapsed = t - t0;
      if (quiet < C.promptMs) { prompted = false; gaveUp = false; }
      if (elapsed >= C.grace && quiet >= C.promptMs && !prompted) { prompted = true; out.push('prompt'); }
      if (prompted && quiet >= C.giveUpMs && !gaveUp) { gaveUp = true; out.push('giveup'); }
      if (!warned && elapsed >= C.warnMs) { warned = true; out.push('warn'); }
      if (!capped && elapsed >= C.capMs) { capped = true; out.push('cap'); }
      return out;
    },
  };
}

/** The sound level of one buffer of samples (−1…1) in dB; silence is about −90. */
export function levelDb(samples) {
  let s = 0; for (let i = 0; i < samples.length; i++) s += samples[i] * samples[i];
  const rms = Math.sqrt(s / Math.max(1, samples.length));
  return 20 * Math.log10(rms + 1e-5);
}
