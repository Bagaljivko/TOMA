# TOMA — working rules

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
- Every feature ships with its own tests (unit in `tests/*.test.mjs`, browser in `tests/e2e/run.mjs`). Before every push run
  all three: `npm test`, `npm run e2e`, `node tests/e2e/run.mjs --built` — push only when all pass. Log each step in PROGRESS.md.
- **Serbian Latin only, never Cyrillic** — UI text, sample data, map labels (`name:sr-Latn` → `name:latin`, never plain `name`), docs.
