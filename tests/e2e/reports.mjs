// User-report scenarios (QA2). Every bug the user reports — a screen recording or a screenshot — gets a named browser spec
// tests/e2e/specs/rep-YYYYMMDD-<slug>.mjs, written BEFORE the fix and shown failing on the old code (fail-before / pass-after in PROGRESS.md).
// A report that an existing test already reproduces with real input is listed here with `covered` (the exact test name, or a unit-test file)
// instead of a duplicate spec. tests/reports.test.mjs checks that every entry points at a real spec or test, and every rep- file is listed.
//   id        rep-YYYYMMDD-<slug> (the date the user reported it)
//   report    what the user saw, in their words where possible, and on which device
//   spec      the rep- spec file name (without .mjs) — or —
//   covered   [{ file, test }] existing tests that reproduce it (file: a spec name or a unit-test path; test: the exact test name)
export const REPORTS = [
  {
    id: 'rep-20261202-conn-stacked-cards',
    report: 'Povezivanja, phone (recording): touching or sliding over a node on the map opened its card, and several cards stacked on top of each other.',
    covered: [{ file: '48-conn2', test: 'Povezivanja (touch phone): a drag across nodes opens nothing; a pinch opens nothing; a tap opens exactly one card; two fast taps / a double-tap on nodes never leave two cards and never zoom' }],
  },
  {
    id: 'rep-20261202-conn-black-tiles',
    report: 'Povezivanja, phone (recording): black tiles / holes appeared in the full-screen map after a few taps.',
    covered: [
      { file: '48-conn2', test: 'Povezivanja (phone, landscape): nothing inside the full-screen map uses backdrop-filter, filter or will-change, and a card opened from it has a plain scrim (GPU tile dropout: black holes in the map, blurred sheets)' },
      { file: 'tests/gpu-lint.test.mjs', test: 'will-change only on the allowlisted small elements (a big promoted layer drops tiles on a phone GPU)' },
    ],
  },
  {
    id: 'rep-20261202-conn-blurred-cards',
    report: 'Povezivanja, phone (recording): a card opened from the map stayed blurred.',
    covered: [
      { file: '48-conn2', test: 'Povezivanja (phone, landscape): nothing inside the full-screen map uses backdrop-filter, filter or will-change, and a card opened from it has a plain scrim (GPU tile dropout: black holes in the map, blurred sheets)' },
      { file: 'tests/gpu-lint.test.mjs', test: 'a Povezivanja card scrim (.sheet-back:has(.cn-sh)) turns the backdrop blur off' },
    ],
  },
  {
    id: 'rep-20261202-conn-exit-fullscreen',
    report: 'Povezivanja, phone (recording): Chrome showed its "exit full screen" notice when the map opened.',
    covered: [
      { file: '48-conn2', test: 'Povezivanja (phone): the map is a full-window overlay, never the Fullscreen API; a card opens on top of it and closing the card returns to the map; upright shows "Okreni telefon", landscape does not' },
      { file: 'tests/gpu-lint.test.mjs', test: 'the full-screen map never uses the Fullscreen API or an orientation lock (already in primerlint; here for the GPU list)' },
      { file: '55-chaos', test: 'chaos (phone) #/podesavanja/povezivanja: random finger input never stacks two same sheets, never errors, never spills sideways or goes full screen; Back/Escape clears every overlay; the app still navigates' },
    ],
  },
];
