// Real app bugs that a QA2 check found and that are not fixed yet (QA2 finds and lists; a separate step fixes, with the user's priority).
// A check that hits a listed bug still runs every time: it reports "known bug <id>" instead of failing, so the release gate stays usable,
// and the moment the bug is gone the check FAILS with "fixed — remove <id> from tests/e2e/known.mjs" — a listed bug can never hide a new one
// for long, and a fix is never silent. Every entry: id, what happens, the exact repro (seed / steps), and the test(s) that see it.
export const KNOWN = {
  'QA2-B2': {
    what: 'Rute (tablet, touch): after a rotation, fast taps on the map make Leaflet\'s pinch-zoom hand MapLibre a bad zoom — page error "Cannot read properties of null (reading \'0\')" in vendor/maplibre/leaflet-maplibre-gl.js _pinchZoom → jumpTo → setZoom (on another seed also "Invalid LatLng object: (NaN, NaN)"). Also on v0.71.0 main.',
    repro: 'CHAOS_SEED=1998649585 CHAOS_STEPS=40 node tests/e2e/run.mjs --spec=chaos --only="chaos (tablet) #/rute:" — last steps: drag a vehicle lock row → rotate to 768×1024 → tap Navigacija then #/pregled while it opens → back to #/rute → tap a lock, then the palette while it opens → two fast taps "optimize" then a lock row. Same error on the phone: CHAOS_SEED=3651936675 … --only="chaos (phone) #/rute:" (drag on "Sva vozila", drag on "fit", palette then optimize while it opens, optimize).',
    tests: ['55-chaos: chaos replay QA2-B2 (CHAOS_REPLAY=1; timing-dependent, not in the gate)'],
    chaos: { dev: 'tablet', home: '#/rute', seed: 1998649585, steps: 40, match: /reading '0'|Invalid LatLng/ },
  },
  'QA2-B4': {
    what: 'A closed sheet gives its history entry back with an asynchronous history.go(-1) (~80 ms timer, then the traversal). A screen change made while that step is in flight — a tap on a tab right after closing a sheet on a busy phone, or nav.js go() to an outside link — is undone: the step lands after it and takes the person back. (The preview had the same race, fixed as QA2-B3 with leaveTo; tabs and nav.js go() are not covered — parked by the user.)',
    repro: 'phone: Grupe → a group → Roditelji → close the sheet with ✕, and tap the Sobe tab while the sheet is stepping back (57-sheetnav holds the app\'s history.go until the tap has happened, then lets it run): the app ends on the group, not on Sobe.',
    tests: ['57-sheetnav: a tab tapped while a closed sheet steps back in history still changes the screen'],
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
