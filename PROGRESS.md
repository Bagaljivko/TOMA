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
- Intro: departures board (user's pick, idea 1), scales from phone to big desktop screens.
- Settings simplified; About is its own page (Settings → O aplikaciji); About card light/dark from tokens. v0.3.0.
- Gemini upgrade (MARLI lessons): Automatski model from the key's model list (cached), last good model first, fallback on gone/overload/quota, minimal thinking, schema/thinking refusals retried, short quota waits only, daily-limit reset time, real key check reporting the model, attempt log, usage today; 'key on all my devices' switch (on) — honoured by Drive sync in step 11.
- Sample plan upgrades itself on devices with older sample data (src/seedupgrade.js; SEED_VERSION in demo.js) — edits kept.

## Where I stopped

Steps 1–10 done and pushed. Step 11 (Drive sync) is being rebuilt to the user's detailed spec (engine + unit tests → Drive layer → UI mockup for approval → e2e → 4-device simulation). A first draft is on local branch `wip-sync` (NOT pushed). Do not push sync until all three test runs + the simulation pass, and tell the user first. Next after sync: visual pass against the renders (desktop sidebar trip card + avatar, Rute photo header, group detail, room board, phone layouts).
