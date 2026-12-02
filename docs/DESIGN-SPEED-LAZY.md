# Design note: lazy-loaded views and per-language texts (speed release, session K)

Status: DRAFT 2026-12-02, revised after the toma-tech-privacy review (section 4). Nothing built. Budgets: `tests/e2e/perf-budgets.json`.

## Baseline (source files, gzip -9)
- `src/i18n.js` 220 KB raw / 72 KB gz (Serbian + English in one module, plus 12 `i18n-*.sr/en.js` pairs, about 60 KB gz more).
- Views: `settings.js` 10 KB gz, `data.js` 11 KB, `recui.js` 11 KB, `reci.js` 8 KB, `tripsui.js` 3 KB, `analyticsui.js`; `main.js` 10 KB.
- main.js imports data, dashboard, groups, routes, rooms, settings, recui, tripsui, analyticsui, reci statically.

## 1. Per-language texts
- `sr` stays static (it is also the fallback inside `t()`/`tn()`, i18n.js:967/974). `en` becomes a separate module loaded only when needed (English UI, or a feature that reads `DICTS.en`).
- Saving applies to Serbian-first sessions only (about 36 to 50 KB gz and half the parse at boot); English-mode users load both.
- `en` and its six side files are in the SHELL precache (fetched on demand, but always in the cache offline). Never in LATER.
- `async ensureLang(l)`: awaited by `setLang` (then listeners fire), by the data header match (data.js:169, intake.js:21) and by the follow-up/takes letters (followup.js:18, takes.js:247/286/332). `DICTS.en` is never read before it resolves.
- Rules kept: both languages keep the same keys (parity test reads both files); `t()`/`tn()` signatures unchanged; fallback key shown if a key is missing (no crash).
- Tests that read `DICTS` or the i18n.js source text (guards, i18n, connect, contacts, intake, nudge, links ...) keep a both-language object (`i18n-all.js` for Node); the duplicate-key check is retargeted. The translation guard changes only with the owner's typed OK, then `approve-guard.mjs`.
- Risk: `t()` is called synchronously everywhere, so the dictionary for the active language must be ready before the first render. Boot awaits it (one import), never lazily per call. Language switch awaits the import, then re-renders.

## 2. Lazy views
- Candidates (not on the first screen): Settings, Podaci, Analitika, Putovanja, Reci Tomi (recui/reci).
- Each is `import()`ed on first navigation, with a LITERAL specifier (a computed one is not rewritten with `?v=N` and forks the module graph). The files are in SHELL, preloaded at idle after boot.
- `route()` becomes async: `loadView(name)` in try/catch; on failure keep the previous screen and hash, toast with retry, retry once with `cache:'reload'`, then the existing update bar. `mounted`/`active` are set only on success; a request token stops a slower earlier load from mounting after a newer tap. The store-change handler (main.js:173) and `onLang` remount (main.js:175) tolerate an unloaded view.
- First split the small eager parts out: `startTakes`/`reapplyRtDot` (recui.js, used by main.js:100/337) and `installFlow` (settings.js, main.js:342).
- Test on the built copy: every `import()` carries `?v=N`, one URL per module. Deploy race (old page, new SW) goes through the update gate, not a silent fallback.
- Not lazy: Pregled, Grupe, Rute, Sobe (the four tabs measured by the gate), sheets used from them.
- Risk: module duplication with the `?v=N` rewrite in the built copy (version-urls.mjs) — dynamic imports must use the same relative specifiers so the rewritten URL is the one the shell already loaded.

## 3. Content-hash service worker (only if worth it)
- Measure first: today a release invalidates the whole `toma-vN` cache; the LATER copy-by-hash already avoids re-downloading unchanged big files. Build the per-file cache only if a measured repeat start after an update exceeds the warm-start budget.

## 4. Tech-privacy review (2026-12-02)
No guarded sync/intro/about region is edited (guard:about stays if settings.js is not reformatted); the translation guard is affected. No data leaves the device. Corrections above: no LATER for JS or `en`, `sr` always loaded, `ensureLang`, async `route()`, eager-export split, literal specifiers.

## Order and tests
1. Baseline from the BUILT copy (first load gzip bytes, boot time at 4x/6x) before any change.
2. Per-language texts (fail-first: first-load weight ceiling lowered; test that `en` is not requested on a Serbian boot and is requested after the switch; parity test unchanged).
3. Lazy views, one at a time, each with a tab/route test and a perf-ledger entry.
4. Ceilings in `perf-budgets.json` lowered with dated reasons only after the numbers hold.

## Conflicts
Touches `main.js` and `i18n.js`, which F and J edit constantly: build after F v0.69.1, J v0.70.0 and F's Reci Tomi fix are on main, from a fresh merge.
