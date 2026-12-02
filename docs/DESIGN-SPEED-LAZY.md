# Design note: lazy-loaded views and per-language texts (speed release, session K)

Status: DRAFT 2026-12-02, nothing built. Needs a toma-tech-privacy review before code. Budgets: `tests/e2e/perf-budgets.json`.

## Baseline (source files, gzip -9)
- `src/i18n.js` 220 KB raw / 72 KB gz (Serbian + English in one module, plus 12 `i18n-*.sr/en.js` pairs, about 60 KB gz more).
- Views: `settings.js` 10 KB gz, `data.js` 11 KB, `recui.js` 11 KB, `reci.js` 8 KB, `tripsui.js` 3 KB, `analyticsui.js`; `main.js` 10 KB.
- main.js imports data, dashboard, groups, routes, rooms, settings, recui, tripsui, analyticsui, reci statically.

## 1. Per-language texts
- Load only the active language's dictionary at boot (`sr` default); `en` is fetched on first switch (and precached in the LATER set, so it also works offline).
- Expected saving: about half of the i18n bytes on first load (about 36 to 50 KB gz) and half of the parse time at boot (matters at 4x/6x CPU).
- Rules kept: both languages keep the same keys (parity test reads both files); `t()`/`tn()` signatures unchanged; fallback key shown if a key is missing (no crash).
- Risk: `t()` is called synchronously everywhere, so the dictionary for the active language must be ready before the first render. Boot awaits it (one import), never lazily per call. Language switch awaits the import, then re-renders.

## 2. Lazy views
- Candidates (not on the first screen): Settings, Podaci, Analitika, Putovanja, Reci Tomi (recui/reci).
- Each is `import()`ed on first navigation; a route shows the usual skeleton line for the import time (budget: tab switch stays inside the gate, so the module is preloaded at idle after boot and by the service worker LATER set, making the first open a cache hit).
- Not lazy: Pregled, Grupe, Rute, Sobe (the four tabs measured by the gate), sheets used from them.
- Risk: module duplication with the `?v=N` rewrite in the built copy (version-urls.mjs) — dynamic imports must use the same relative specifiers so the rewritten URL is the one the shell already loaded.

## 3. Content-hash service worker (only if worth it)
- Measure first: today a release invalidates the whole `toma-vN` cache; the LATER copy-by-hash already avoids re-downloading unchanged big files. Build the per-file cache only if a measured repeat start after an update exceeds the warm-start budget.

## Order and tests
1. Baseline from the BUILT copy (first load gzip bytes, boot time at 4x/6x) before any change.
2. Per-language texts (fail-first: first-load weight ceiling lowered; test that `en` is not requested on a Serbian boot and is requested after the switch; parity test unchanged).
3. Lazy views, one at a time, each with a tab/route test and a perf-ledger entry.
4. Ceilings in `perf-budgets.json` lowered with dated reasons only after the numbers hold.

## Conflicts
Touches `main.js` and `i18n.js`, which F and J edit constantly: build after F v0.69.1, J v0.70.0 and F's Reci Tomi fix are on main, from a fresh merge.
