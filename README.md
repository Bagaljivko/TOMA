# TOMA — Tour Optimization and Management Assistant

Planning tool for a tourist agency: groups and passengers, vehicle routes and hotel rooms.
**Stage 1 (this version): clickable screens with a realistic sample plan** — the screens are the real app; the
planning logic (route optimizer, automatic room assignment, sync) comes next.

**Live:** https://bagaljivko.github.io/TOMA/

## Screens
| | |
|---|---|
| **Podaci** (Data) | Upload fleet lists, passenger lists and rooming lists (CSV / XLSX / photo) → review screen to check and fix rows before import. CSV is really read; XLSX and photos show sample extracted rows for now. CSV templates to download. |
| **Grupe i putnici** | Groups (type, hotel, contact, pickups) and passengers with tags: family, child/age, gender, "wants to be with", free tags. Edits are saved and show who changed them and when. |
| **Rute** | Leaflet + OpenStreetMap map, one colour per vehicle, numbered stops, stop list with ETAs and load after each stop, summary (km, driving time, vehicles used, unserved passengers). |
| **Sobe** | Hotels and room types, room board, drag & drop between rooms (touch: press and hold), undo, live warnings, editable **Pravila** (rules) panel. |
| **Podešavanja** | Language (Srpski / English), theme (system / light / dark), Google Drive connection, team (placeholder), install, updates. |

Sample plan: *Super Kamp (Super Tours d.o.o.)*, "Zlatibor — zimski vikend", 6 vehicles, 120 passengers in 5 groups, 2 hotels
(`src/demo.js`, deterministic). Settings → "Vrati primer plana" restores it.

## Phone, tablet, desktop
- **Phone:** standalone full screen, bottom tab bar, bottom sheets, 44 px targets, no pinch-zoom or bounce (only the map zooms), no accidental text selection, safe-area padding.
- **Tablet:** icon rail + two panes; details open in sheets.
- **Desktop:** sidebar, three resizable panes (drag the divider, double-click to reset), right-click menus, drag & drop, keyboard: `1–5` screens, `Ctrl/⌘+K` search & commands, `?` shortcuts, `[ ]` vehicles, `F` fit map, `H` hotel, `M` move, `Del` remove from room, `Ctrl/⌘+Z` undo, `N` new group, `/` search.

## Structure
```
index.html            shell, early error guard + "Repair the app", no-zoom guard (map excluded)
manifest.webmanifest  install (iPhone, Android, desktop Chrome/Edge as its own window)
sw.js                 offline cache "toma-vN" (only TOMA's files; shares the origin with other apps)
src/config.js         Google client ID + token helper URL (one place to swap)
src/store.js          the ONLY storage layer: IndexedDB "toma", records with id/createdBy/updatedBy/updatedAt/rev, outbox
src/sync.js           sync seam (design + merge rule; Drive transfer in stage 2)
src/auth.js           Google sign-in with silent token refresh (same as Gitara)
src/model.js          derived data: route ETAs/loads, plan summary, room rule checks
src/i18n.js           sr (default, Latin script) + en
src/ui.js, shell.js   sheets, menus, toasts, resizable panes, palette, shortcuts, theme
src/views/*.js        one module per screen: mount / show / render / keys
vendor/leaflet        Leaflet 1.9.4 (offline);  fonts/ Inter (self-hosted)
```
Every record: `{ id, type, createdAt, createdBy, updatedAt, updatedBy, rev, deleted?, … }` — `rev` is a hybrid
logical clock so devices and team members can be merged safely later (newest rev wins per record; each device writes
only its own file in the "TOMA" folder in the user's Drive, scope drive.file).

## Google sign-in
TOMA's own Google Cloud project and web client ("TOMA web"); scopes: sign-in identity + `drive.file` (TOMA sees only
the files it creates, in a "TOMA" folder in the user's Drive). Silent token refresh goes through TOMA's own Google Apps
Script helper (`tools/token-helper.gs`, same as MARLI); the client secret lives only in its Script properties.
Client ID and helper URL live only in `src/config.js`. No secrets are ever in this repository.

## Develop, test, release
```bash
npm start            # http://localhost:8080
npm test             # unit tests (data, translations, sync merge)
npm run e2e          # browser tests (Playwright/Chromium)
node tests/e2e/run.mjs --built   # same, on the copy exactly as deployed
npm run release      # bump cache version in sw.js + refresh its file list — do this for every release
```
Deploy: push to `main` → GitHub Actions (`.github/workflows/deploy.yml`) runs the tests, versions module URLs,
minifies and publishes to GitHub Pages (Settings → Pages → Source: **GitHub Actions**).
