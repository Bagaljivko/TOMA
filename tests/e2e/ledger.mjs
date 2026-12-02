// The trial of the parallel browser suite (plan "parallel e2e"): every release runs the old SEQUENTIAL suite (the release gate) AND the parallel one,
// and compares the result of each test by name. Every comparison is logged in tests/e2e/parallel-ledger.json. Pure functions — unit-tested.
// Parallel becomes the gate only after STREAK_NEEDED identical runs in a row AND a stress run (STRESS_RUNS parallel runs under CPU load, zero flakes);
// a test that ever differs is fixed or tagged serial, and the streak starts again.
export const STREAK_NEEDED = 10, STRESS_RUNS = 10;
/** A worker count from a flag or an environment variable: a whole number >= 1, else the default (a typo must not crash the runner or make zero workers). */
export const workersOf = (v, def = 3) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n >= 1 ? n : def; };
/** Does this spec source tag a test as serial? `serial: true`, `serial : true`, `'serial': true` — the same forms lib.mjs treats as serial (opts.serial === true). */
export const hasSerialTag = (src) => /['"]?\bserial['"]?\s*:\s*true\b/.test(String(src));
export const emptyLedger = () => ({ v: 1, runs: [], stress: null, specMs: {} });

/** Compare two lists of results [{ status, name }]. A test missing on one side counts as a difference; the same name twice keeps both. */
export function compare(seq, par) {
  const by = (l) => { const m = new Map(); for (const r of l) m.set(r.name, [...(m.get(r.name) || []), r.status]); return m; };
  const a = by(seq), b = by(par), differs = [];
  for (const [name, sa] of a) { const sb = b.get(name); if (!sb) differs.push({ name, seq: sa.join('+'), par: 'missing' }); else if (sa.join() !== sb.join()) differs.push({ name, seq: sa.join('+'), par: sb.join('+') }); }
  for (const [name, sb] of b) if (!a.has(name)) differs.push({ name, seq: 'missing', par: sb.join('+') });
  return { same: !differs.length, differs, tests: a.size };
}
/** Add one comparison to the ledger (kept to the last 200 runs). run = { at, built, seqMs, parMs, workers, tests, differs[], seqFailed, parFailed }. */
export function addRun(ledger, run) { return { ...ledger, runs: [...(ledger.runs || []), run].slice(-200) }; }
/** Identical runs in a row, counted back from the newest (a run counts when nothing differed AND nothing failed on either side). */
export function streak(ledger) { let n = 0; for (const r of [...(ledger.runs || [])].reverse()) { if (r.differs?.length || r.seqFailed || r.parFailed) break; n++; } return n; }
export const stressOk = (ledger) => !!ledger.stress && ledger.stress.runs >= STRESS_RUNS && ledger.stress.flakes === 0;
/** May the parallel suite be the gate? { ok, why }. */
export function gateQualified(ledger) {
  const n = streak(ledger);
  if (n < STREAK_NEEDED) return { ok: false, why: `only ${n} identical runs in a row (need ${STREAK_NEEDED})` };
  if (!stressOk(ledger)) return { ok: false, why: `no clean stress run (need ${STRESS_RUNS} parallel runs under load with zero flakes)` };
  return { ok: true, why: '' };
}
/** Greedy balance: biggest spec first onto the least loaded worker. weights = { spec: ms }; unknown specs weigh the average (or 1). → [[spec,…],…] */
export function shard(specs, weights, workers) {
  const known = specs.map((s) => weights[s]).filter((x) => x > 0), avg = known.length ? known.reduce((x, y) => x + y, 0) / known.length : 1;
  const w = (s) => weights[s] > 0 ? weights[s] : avg;
  const bins = Array.from({ length: Math.max(1, Math.min(workers, specs.length || 1)) }, () => ({ load: 0, specs: [] }));
  for (const s of [...specs].sort((x, y) => w(y) - w(x) || x.localeCompare(y))) { const b = bins.reduce((m, c) => (c.load < m.load ? c : m)); b.specs.push(s); b.load += w(s); }
  return bins.map((b) => b.specs.sort()).filter((l) => l.length);
}
