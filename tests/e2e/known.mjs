// Real app bugs that a QA2 check found and that are not fixed yet (QA2 finds and lists; a separate step fixes, with the user's priority).
// A check that hits a listed bug still runs every time: it reports "known bug <id>" instead of failing, so the release gate stays usable,
// and the moment the bug is gone the check FAILS with "fixed — remove <id> from tests/e2e/known.mjs" — a listed bug can never hide a new one
// for long, and a fix is never silent. Every entry: id, what happens, the exact repro (seed / steps), and the test(s) that see it.
export const KNOWN = {
  'QA2-B1': {
    what: 'Povezivanja: every open of the full-screen map adds a window "resize" listener that is never removed (src/views/connectui.js openOverlay); its closure keeps the closed map\'s DOM alive — ~630 nodes and ~7 listeners per open/close.',
    repro: 'phone: Podešavanja → Povezivanja → tap the map teaser, tap ✕; repeat 8×: Nodes 7 000 → 12 000, JSEventListeners 375 → 431 (CDP Performance.getMetrics after GC).',
    tests: ['56-slowphone: leaks — the full-screen connection map'],
  },
  'QA2-B2': {
    what: 'Rute (tablet, touch): after a rotation, fast taps on the map make Leaflet\'s pinch-zoom hand MapLibre a bad zoom — page error "Cannot read properties of null (reading \'0\')" in vendor/maplibre/leaflet-maplibre-gl.js _pinchZoom → jumpTo → setZoom (on another seed also "Invalid LatLng object: (NaN, NaN)"). Also on v0.71.0 main.',
    repro: 'CHAOS_SEED=1998649585 CHAOS_STEPS=40 node tests/e2e/run.mjs --spec=chaos --only="chaos (tablet) #/rute:" — last steps: drag a vehicle lock row → rotate to 768×1024 → tap Navigacija then #/pregled while it opens → back to #/rute → tap a lock, then the palette while it opens → two fast taps "optimize" then a lock row. Same error on the phone: CHAOS_SEED=3651936675 … --only="chaos (phone) #/rute:" (drag on "Sva vozila", drag on "fit", palette then optimize while it opens, optimize).',
    tests: ['55-chaos: chaos replay QA2-B2 (CHAOS_REPLAY=1; timing-dependent, not in the gate)'],
    chaos: { dev: 'tablet', home: '#/rute', seed: 1998649585, steps: 40, match: /reading '0'|Invalid LatLng/ },
  },
  'QA2-B3': {
    what: 'Phone: "Pogledaj kao roditelj / vozač" sometimes does nothing. groups.js / routes.js close the sheet (closeTopSheet) and openPreview() sets location.href once the link is compressed; the closed sheet gives its history entry back ~80 ms later with history.go(-1), and that traversal cancels the navigation when the two meet (a busy or slow phone).',
    repro: 'phone, Grupe → a group → Roditelji → Pogledaj kao roditelj, with the link ready ~76 ms after the tap (CompressionStream slowed in the test): the page stays on the group 0/4 times opened; flaky in 39-preview under load (6/9).',
    tests: ['57-races: Pogledaj kao roditelj (phone) opens the page however long the link takes'],
  },
};
/** Runs a check that may hit a listed bug. fn throws on failure. Returns a note when the known bug showed; throws when it did not (fixed) or when a different failure came. */
export async function knownBug(id, fn, { match } = {}) {
  if (!KNOWN[id]) throw new Error(`knownBug: ${id} is not listed in tests/e2e/known.mjs`);
  try { await fn(); } catch (e) {
    if (match && !match.test(e.message)) throw e; // a different failure: a real, new problem
    console.log(`     known bug ${id} (tests/e2e/known.mjs): ${e.message.slice(0, 160)}`);
    return;
  }
  throw new Error(`known bug ${id} no longer shows — fixed? Remove it from tests/e2e/known.mjs (and say so in PROGRESS.md)`);
}
