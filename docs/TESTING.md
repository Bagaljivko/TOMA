# TOMA — testing

Release: `npm run verify` (release bump → unit → browser → browser on the built copy, one at a time; fails if any file
changes during the run). Nothing is pushed unless it prints `VERIFY OK`. After every push the GitHub Pages deploy is
checked. Every fix gets its own test that failed on the old code first.

## What is covered

| Area | Where | What |
|---|---|---|
| Guards (locked parts) | `tests/guards.test.mjs` | sync merge rules + file format, intro (markup, motion), About layout + name, translation completeness — change only with the user's OK (`scripts/approve-guard.mjs`) |
| Sync engine | `tests/sync.test.mjs` | own file per device, newest rev wins, tombstones, outbox kept for edits during upload, schema guard, corrupt / half-written / vanished files, missing folder, own file deleted in Drive, mass-delete prompt, wrong account, 60-day tombstones, outages, stale device (2 weeks of failed uploads), format rewrite after update |
| Sync simulation | `tests/syncsim.test.mjs` | 6 seeds × 1000 steps, 5 devices (late, wiped iPhone, wrong account, offline, simultaneous syncs); format upgrade v1→v2 in all 24 update orders |
| Drive layer | `tests/drive.test.mjs` | 429 / 403 rateLimitExceeded = pause with Retry-After; real 403 stays "no access" |
| Gemini | `tests/gemini.test.mjs` + browser | model choice, fallbacks, daily limit reset, one deadline, cut-off answers; browser: silent, cut-off, daily limit, model removed, wrong key on the real import |
| Data logic | `solver`, `rooming`, `importer`, `schema`, `seedupgrade`, `photos`, `design`, `i18n` tests | routes, rooms, imports, validation, sample upgrade, photo credits, colour rules |
| Screens | browser | 15 screens × phone (portrait + landscape), tablet (portrait + landscape), desktop × light/dark × sr/en: no sideways spill, no cut-off buttons, no overlapping header controls, no squeezed titles, no raw keys, no console errors |
| Speed + memory | browser | each screen < 1.5 s on a 4× slower phone; no layout jump while loading (CLS ≤ 0.1); scrolling ≥ 55 fps on a 6× slower phone (Pregled, 42-traveler group, traveler list, Sobe); nodes/listeners flat over screen rounds and 25 sheet open/close |
| Updating from older versions | browser | real older builds from git history (v0.3 before sync, v0.4.0 first sync) used with real data, then updated at the same address through the update bar: data, links, settings, Gemini key survive; database upgrades; sync carries on with the same file, no duplicates, no prompts |
| Sync in the browser | browser | two devices, offline merge, two tabs (Web Lock + fallback), every status, rate-limit pause surviving reopen, mass delete, 5-seed simulation (3 devices opening at once, second tab, late device, wiped iPhone) |
| Own data (not the sample) | browser | the real plan on every screen, new groups join it, every traveler without transport says why, delete group with undo, no placeholder actions, trip details, pickup places with map pin, imports creating unpinned places |
| Outside services | browser + unit | OpenStreetMap search always faked (a real call is impossible in tests); only the typed place text is sent, never travelers' names; 1 request per second; offline in words |
| Sharing (driver sheet, parents' page) | browser + unit | whitelist (no traveler phones/notes/ages), link size, round trip, damaged/newer links, route link split, calendar alarm 1 h, head count kept, offline reopen, expiry wipe |
| Features | browser | every screen's flows: groups, guide picker, routes + Optimizuj panel, rooms, import/review, profiles, settings, feedback, intro, tour, update flow, offline, install |
| Chaos / finger pass (QA2) | `tests/e2e/chaos.mjs`, `specs/55-chaos.mjs` | every route the router knows (read from `src/main.js` + every Settings page — a new screen joins by itself) × phone 390×844 / tablet 1024×768: seeded random real-finger input (taps, drags, double-taps, two fast taps on different targets, a tap while a sheet opens, rotation). After every step: no page error, never two sheets of the same kind, no sideways page scroll, never browser full screen; at the end Back / Escape clears every overlay and the app still navigates. Fixed seeds in the gate; `CHAOS_SEED=<n>` replays, `CHAOS_SEED=random CHAOS_STEPS=40` explores. Every failure prints its seed and a replay command |
| Slow phone (QA2) | `specs/56-slowphone.mjs` | 6× CPU: cold start ≤ 3.5 s (baseline 0.9–1.3 s), first visit of every route ≤ 900 ms (slowest ~320 ms, Sobe), coming back ≤ 800 ms (slowest ~290 ms) and median ≤ 300 ms (~60 ms); leaks: six rounds through every route, the palette ×10 and the full-screen connection map ×10 (real taps) don't keep adding DOM nodes / listeners. A planted ~100 ms render in Sobe (970 ms first visit) and a planted slow start (5.1 s) were caught |
| User reports (QA2) | `tests/e2e/reports.mjs`, `specs/rep-YYYYMMDD-<slug>.mjs`, `tests/reports.test.mjs` | every bug the user reports gets a named spec written before the fix and shown failing on the old code — or an entry pointing at the existing tests that reproduce it (by exact name; renaming one breaks the unit test) |
| Known bugs (QA2) | `tests/e2e/known.mjs` | real bugs a QA2 check found and not yet fixed: the check reports "known bug <id>" instead of failing, and fails as soon as the bug is gone until the entry is removed (a listed bug never hides a new failure: the error must match) |
| Races (QA2) | `specs/57-races.mjs` | a closed sheet gives its history entry back ~80 ms later (`history.go`); a page change in that window is undone or cancelled. Tests put the next step exactly into that window by events (no guessed delays) |
| Fast parallel mode (QA2) | `npm run e2e:fast` (`tests/e2e/parallel.mjs`), `tests/e2e-isolation.test.mjs`, `tests/e2e/proof.mjs` | day-to-day and pre-approval checks only, once proven (5× parallel + 3× sequential on one tree, identical, zero flakes — `node tests/e2e/proof.mjs`); every worker is its own process with its own server port, Chromium and a fresh context per test. Releases always use the sequential `npm run verify` |
| Flake hunt (QA2) | `tests/e2e/flakehunt.mjs` | repeats named tests in parallel copies under CPU load; a test that fails only there fails on timing — fix the wait (`sheetsSettled`, `reloadBy` in lib.mjs: wait for the settled state, not the first change), never add a retry |

## TOMA next to MARLI (Gitara), 2026-11-28

| | TOMA | MARLI |
|---|---|---|
| Unit test files / tests | 30 / 177 | 46 / 237 |
| Browser tests | 113 tests (several loop over many screens, sizes, seeds) | 60 spec files / 507 checks |
| Full run | ~13 min for all three runs (unit 1 s, browser ~6 min, built ~6 min) | ~10 min browser (README) |
| Run protocol | `npm run verify`: one at a time, tree hash, lock | one at a time, never in parallel (README) |
| Screen sizes | phone ×2, tablet ×2, desktop × light/dark × sr/en | phone ×2, tablet ×2, desktop |
| Spill / raw keys / errors | yes (+ overlapping controls, squeezed titles) | yes |
| Slow device | 4× CPU: screen times + layout shift; 6× CPU: scroll fps | 6× CPU: start, transitions, scroll fps |
| Memory | nodes/listeners over 5 rounds + 25 sheets | nodes/listeners over 3 rounds |
| Locked parts | 6 guarded regions + translations | tuner fingerprint |
| Drive rate limits | unit + browser (pause survives reopen) | browser (shared pause) |
| Multi-device simulation | unit: 6 seeds × 1000 steps + 24 upgrade orders; browser: 5 seeds | browser: Drive simulator, 24 orders, simultaneous, tabs, late, offline, wrong, wiped |
| Format / version upgrade | real old builds (v0.3, v0.4.0) → new build through the update bar; next format simulated in 24 orders | real old build (git worktree) → new build |

## Still missing (compared with MARLI)

1. ~~Google sign-in simulator~~ — closed 2026-11-28: tests/e2e/fakegoogle.mjs (GIS code/token clients, token helper,
   userinfo, switchable scenarios) + 7 real-world sign-in cases.
2. ~~Browser tests split per area~~ — closed 2026-11-28: `tests/e2e/specs/` (01-plan, 02-core, 03-google, 04-app, 05-quality,
   06-updates-sync; later 07–20: …, 18-branding, 18-intake, 19-tell, 20-payments, 22-designer-fixes — the payments spec was renumbered 20 in v0.19.1 because three specs shared 18), shared harness `tests/e2e/lib.mjs`, runner flags `--list`, `--spec=<area>`, `--only=<name>`.
3. **Real-account smoke checks** (real Google Drive, real Gemini) — manual for both; not automated.

Closed on 2026-11-28: updating from a real older build (two releases), scroll smoothness on a slow phone.
