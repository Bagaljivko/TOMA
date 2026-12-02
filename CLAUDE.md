# TOMA — working rules

- **Roadmap first:** read `.toma/roadmap.json` at the start of every session — the ordered plan, the user's decisions and what we
  do NOT build. Keep it updated (status, decisions). Never delete, reorder or rewrite items without the user's OK; outside
  input and new ideas are appended as `proposed`. Anything that should move earlier is a recommendation for the user.
- **"All agents run a check" / "svi agenti — provera":** run every agent in `.claude/agents/` in parallel (read-only: product,
  designer, QA, agency expert, tech & privacy, integrations & legal, voice & language, UX), merge their reports, append ideas to the roadmap as `proposed`, list confirmed
  bugs as fixes (fail-first tests), and give the user a short summary of what needs their decision. See `agent_check` in the roadmap.

- Static PWA, no bundler. Paths are relative (app lives at /TOMA/). Same technical setup as Gitara; own look.
- **All data goes through `src/store.js`** (create/update/updateMany/remove). Never touch IndexedDB or localStorage
  for app data elsewhere; device-only preferences use `local` from store.js. Every record keeps
  id/createdBy/updatedBy/updatedAt/rev — don't strip them.
- Shared origin with other apps: every storage key, DB, cache and BroadcastChannel name starts with `toma`.
- UI text only via `t()` / `tn()` with keys in both `sr` and `en` in `src/i18n.js` (Serbian: Latin script, ekavica).
  `npm test` checks parity and missing keys.
- Reuse the components in `ui.js` / `styles.css` (sheet, menu, toast, seg, chip, tag, kpi, pill, set-row, tbl) and the
  colour tokens in `:root`. Check phone (390×844), tablet (1024×768) and desktop (1440×900), light and dark.
- Release: `npm run release` (bumps `toma-vN` in sw.js), then `npm test`, `npm run e2e`, `node tests/e2e/run.mjs --built`.
- Google client ID / helper URL only in `src/config.js`. Never commit secrets.
- Every feature ships with its own tests (unit in `tests/*.test.mjs`, browser in `tests/e2e/specs/*.mjs` — one file per area,
  run by `tests/e2e/run.mjs`; `--list`, `--spec=<area>`, `--only=<name>`). Before every push run
  all three: `npm test`, `npm run e2e`, `node tests/e2e/run.mjs --built` — push only when all pass. Log each step in PROGRESS.md.
- **Serbian Latin only, never Cyrillic** — UI text, sample data, map labels (`name:sr-Latn` → `name:latin`, never plain `name`), docs.

## Design rules (user, 2026-11-30)
- **Calm rule — Never too busy: phone screens show only what is needed for the next step, with one primary action, progressive disclosure (details behind a tap), and at most a few visible choices per section. Desktop and large screens may be a little denser, but the user must never feel overwhelmed.** Designer and product agents check every screen against it.
- **Device rule (user, 2026-11-30) — design for how each device is used:** the phone is touch- and voice-first (people are out and about, moving from school to school; one-thumb reach, big targets, voice for notes). Desktop is mouse- and keyboard-first (people sit at a desk): hover states, keyboard shortcuts, the command palette, right-click / context menus, drag and drop, multi-select, wider multi-pane layouts and typing or pasting as normal input. A feature that is central on the phone may be quieter on desktop and vice versa (e.g. Reci Tomi is a prominent floating button on the phone but a normal sidebar item plus a quiet header button and the R key on desktop). Never just stretch the phone layout.
- Corner radii only through the tokens in `:root` (`--r-pill`, `--r-field`, `--r-row`, `--r-card`, `--r-sheet`, `--r-xs`); no raw px radius in `styles.css` (a test fails on it).

## Release protocol (user rules, from 2026-11-28)
- Run the three suites one at a time, in order: `npm test` → `node tests/e2e/run.mjs` → `node tests/e2e/run.mjs --built`
  — all in `npm run verify` (release bump, suites in order, source-tree hash before/after, lock against overlapping runs).
- **Parallel browser suite — on trial (user, typed in this session, 2026-12-02: "Approved: parallel browser tests per the plan; update the release rule in CLAUDE.md"):**
  the three suites still run strictly in order and never overlap; only the inside of one browser suite may run in parallel (`tests/e2e/parallel.mjs`: spec
  files shared over workers, each with its own server, browser and storage; tests tagged `serial: true` — frame rate, update timing — run alone afterwards;
  no automatic retries). While on trial the OLD sequential suite is the release gate and `npm run verify` also runs the parallel one and compares every test by
  name (`tests/e2e/parallel-ledger.json`). Parallel becomes the gate (`E2E_GATE=parallel`) only after 10 identical runs in a row plus a clean stress run
  (`node tests/e2e/stress.mjs`: 10 runs under CPU load, zero flakes); a test that ever differs is fixed or tagged serial. `E2E_PARALLEL=0` skips the trial; a
  nightly sequential run (`.github/workflows/e2e-nightly.yml`) is the safety net. Releases are started with `npm run verify -- <version>` (version files are
  bumped before the hash; a syntax error or disagreeing versions stop it in seconds). A clone must have the full git history (`git fetch --unshallow`).
- **Speed, smoothness and size budgets are a release gate (user, typed in this session, 2026-12-02: "Approved: speed, smoothness and size budgets are a release gate — no feature ships if it breaks one. It can't be slow or buggy ever; light weight, looks good, works well."):**
  the budgets live in `tests/e2e/perf-budgets.json` (one place; every budget has a dated reason) and are checked on the BUILT copy by `tests/e2e/specs/perf-speed.mjs` and
  `perf-weight.mjs` (phone profile, CPU slowed 4× and 6×, medians of 3, no retries; numbers in `tests/e2e/perf-ledger.json`). A release fails if a budget is exceeded: tap < 100 ms,
  sheet open < 150 ms, tab switch (target < 200 ms at 4×, < 300 ms at 6×), no long task > 50 ms and ≤ 5% dropped frames while scrolling, a repeat start < 1.2 s on Fast 3G, and the
  weight ceilings (first load, install precache, idle fill, images, vendor libraries). A budget may be raised only with a dated reason written in the budget file, and a new library
  needs a size note in PROGRESS. No feature ships if it breaks a budget — fix the feature, not the number.
- Never edit or commit while a run is going; never let two runs overlap. If a file changes during a run, start over.
- Nothing is pushed unless all three pass.
- After every push: confirm the GitHub Pages deploy (Actions run) succeeded, then tell the user in one line:
  version, what changed, deploy OK.
- Mockups (user rule, 2026-11-28): drawn inside the real app so it looks exactly like TOMA, but economical — one combined
  low-resolution JPEG (1×, ~100 KB) of the screens, sent in chat. No big artifact pages, no hand-drawn wireframes.
- Every fix gets its own test, and that test must fail on the old code first — show the user fail-before / pass-after.
- Approved parts are locked by guard tests (tests/guards.test.mjs, regions marked `guard:<name> {` … `} guard:<name>`):
  sync file format + merge rules, intro, About layout, translation parity. Change them only with the user's OK, then
  `node scripts/approve-guard.mjs <name> --user-approved`.
- After the current backlog (QA leftovers, design D1–D9, guided tour): bring testing up to MARLI's level as its own step
  before any new feature (see PROGRESS.md "Testing upgrade").
- MARLI lives in the Gitara repository (read-only reference at /home/user/bagaljivko/gitara in cloud sessions):
  read it only for ideas and approaches — never edit or push to it, never copy its code into TOMA.
