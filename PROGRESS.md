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
13. [x] Sample-plan switch (Settings → Opšte): on = fresh sample for showing TOMA, badge on every screen; off = own data (separate database `toma-data`), untouched. Replaces "Vrati primer plana".

## Done log

- Stage 1 screens, PWA, deploy, Google sign-in (confirmed on a real phone), privacy page.
- Design direction Itinerer + palette Mastilo chosen; app icon "Grupa + red" (ca66aa0).
- Loading screen (ea3f08e); shortened, no skip hint. About page in Settings (MARLI-style): icon replays intro, letter meanings, version, what the app does, What's new sheet. v0.2.0.
- Fix: update bar could get stuck (c4b9845). Import history as cards on phone.
- Intro: departures board (user's pick, idea 1), scales from phone to big desktop screens.
- Settings simplified; About is its own page (Settings → O aplikaciji); About card light/dark from tokens. v0.3.0.
- Gemini upgrade (MARLI lessons): Automatski model from the key's model list (cached), last good model first, fallback on gone/overload/quota, minimal thinking, schema/thinking refusals retried, short quota waits only, daily-limit reset time, real key check reporting the model, attempt log, usage today; 'key on all my devices' switch (on) — honoured by Drive sync in step 11.
- Settings split: main (Opšte, Drive, Tim) + own pages Gemini, Povratne informacije, O aplikaciji; privacy in a footer. Feedback & diagnostics like MARLI (src/feedback.js queue, src/diag.js report without keys, Share TOMA with QR via vendor/qrcode). Sheet script tools/feedback-apps-script.gs + tools/FEEDBACK-SETUP.md — FEEDBACK_URL in src/config.js still empty (user deploys, sends URL).
- Sample plan upgrades itself on devices with older sample data (src/seedupgrade.js; SEED_VERSION in demo.js) — edits kept.

## Where I stopped

Steps 1–10 done and pushed (+ Gemini upgrade, Settings pages, feedback). Queue, in the user's order:
1. ✓ Dashboard 'Pregled' is the start screen (trip hero, Šta traži pažnju, Polasci, photo tiles; Podaci is a tile; tab bar Pregled·Grupe·Rute·Sobe·Podešavanja).
2. Visual pass: one consistent premium design language across every screen, more photos (like Grupe), very subtle consistent gradients (don't overdo), light and fast.
3. Step 11 Drive sync to the user's full spec (draft on local branch `wip-sync`, NOT pushed; tell the user before pushing).
4. Step 12 (share plan by QR/link). Step 13 done.
5. Comprehensive guided tour of the whole app, at the end.
Waiting on the user: FEEDBACK_URL (deploy tools/feedback-apps-script.gs).
