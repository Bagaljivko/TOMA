# TOMA — progress log

Work is done in small steps; each step is tested, committed and pushed before the next one starts.
If work stops, the last line under "Where I stopped" says exactly what to pick up next.

## Order

Cosmetic
1. [x] Loading screen — animated icon, "TOMA" + what each letter means (SR/EN), tap to skip, setting to turn off
2. [x] New look — Mastilo palette light/dark, Geist fonts, softer radii, text size (4 steps + Ctrl/⌘ +/−)
3. [x] Grupe and Sobe — photo cards, hotel selector, realistic sample data with pictures
4. [x] Map — Latin street names
5. [x] New install screenshots (with the map)

Functionality
6. [x] Data model — profiles for travelers, staff, hotels, vehicles
7. [x] Route solver
8. [x] Automatic room assignment
9. [x] Imports drive the plan
10. [x] Gemini import (own key, free tier, review screen)
11. [ ] Drive sync (TOMA folder)
12. [ ] Share — QR code and link
13. [ ] "Use my own data" switch (keep "Vrati primer plana")

## Done log

- Stage 1 screens, PWA, deploy, Google sign-in (confirmed on a real phone), privacy page.
- Design direction Itinerer + palette Mastilo chosen; app icon "Grupa + red" (ca66aa0).
- Loading screen (ea3f08e); shortened, no skip hint. About page in Settings (MARLI-style): icon replays intro, letter meanings, version, what the app does, What's new sheet. v0.2.0.
- Fix: update bar could get stuck (c4b9845). Import history as cards on phone.
- Bold intro ideas board (5 live prototypes) on the design canvas — waiting for the user's pick; when picked, replace the intro in index.html + src/intro.js.

## Where I stopped

Step 10 done (src/gemini.js: own key in Settings, device-only, header not URL; photos/PDF/pasted text → strict-JSON rows → review → import; src/xlsx.js reads real .xlsx without a library; fake reading delays removed). Waiting on intro pick (board "Uvod"). Next: step 11 — Drive sync (src/sync.js: visible 'TOMA' folder via drive.file, one file per device dev-<id>.json.gz, merge newest rev; sync button + status pill; tests with a fake Drive).
