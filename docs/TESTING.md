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
| Speed + memory | browser | each screen < 1.5 s on a 4× slower phone; no layout jump while loading (CLS ≤ 0.1); nodes/listeners flat over screen rounds and 25 sheet open/close |
| Sync in the browser | browser | two devices, offline merge, two tabs (Web Lock + fallback), every status, rate-limit pause surviving reopen, mass delete, 5-seed simulation (3 devices opening at once, second tab, late device, wiped iPhone) |
| Features | browser | every screen's flows: groups, guide picker, routes + Optimizuj panel, rooms, import/review, profiles, settings, feedback, intro, tour, update flow, offline, install |

## TOMA next to MARLI (Gitara), 2026-11-28

| | TOMA | MARLI |
|---|---|---|
| Unit test files / tests | 18 / 93 | 46 / 237 |
| Browser tests / checks | 49 tests / 184 checks (several tests loop over many screens, sizes, seeds) | 60 spec files / 507 checks |
| Full run | ~13 min for all three runs (unit 1 s, browser ~6 min, built ~6 min) | ~10 min browser (README) |
| Run protocol | `npm run verify`: one at a time, tree hash, lock | one at a time, never in parallel (README) |
| Screen sizes | phone ×2, tablet ×2, desktop × light/dark × sr/en | phone ×2, tablet ×2, desktop |
| Spill / raw keys / errors | yes (+ overlapping controls, squeezed titles) | yes |
| Slow device | 4× CPU: screen times + layout shift | 6× CPU: start, transitions, scroll fps |
| Memory | nodes/listeners over 5 rounds + 25 sheets | nodes/listeners over 3 rounds |
| Locked parts | 6 guarded regions + translations | tuner fingerprint |
| Drive rate limits | unit + browser (pause survives reopen) | browser (shared pause) |
| Multi-device simulation | unit: 6 seeds × 1000 steps + 24 upgrade orders; browser: 5 seeds | browser: Drive simulator, 24 orders, simultaneous, tabs, late, offline, wrong, wiped |
| Format / version upgrade | simulated v2 around today's engine | real old build (git worktree) → new build |

## Still missing (compared with MARLI)

1. **Upgrade from a real older build** — MARLI opens the previous release in the same browser data and then the new one. TOMA's
   upgrade test simulates the next format; it does not yet run an old TOMA build against a new one.
2. **Scroll smoothness (frames per second)** on a slow device — TOMA measures screen times and layout shift, not scrolling fps.
3. **Google sign-in/project simulator** — MARLI simulates OAuth clients, projects and the token helper in depth; TOMA fakes
   Google sign-in and Drive more simply.
4. **Browser tests split per area** (`specs/`, `--list`) — TOMA keeps them in one file (works, harder to navigate).
5. **Real-account smoke checks** (real Google Drive, real Gemini) — manual for both; not automated.
