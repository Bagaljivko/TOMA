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
11. [x] Drive sync (TOMA folder) — shipped v0.4.0 (ticked 2026-11-28 with the user's OK)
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
- QA review fixes (import reasons/skips, age validation, focus trap, sheets close on navigation, gentle Rasporedi, 'already optimal', phone inputs/targets, contrast). Release run caught a Settings crash (missing `coarse` import) — fixed before push.
- Feedback live: FEEDBACK_URL set; test feedback + diagnostics POSTs answered {"ok":true} (2026-11-28).
- Intro: letter meanings in a 2×2 grid (T O / M A) + one status line (07:30 · PERON 1 — UKRCAVANJE). White phone bar fixed: manifest theme/background #0A0A0B, one theme-color tag driven by window.__tomaBar() (dark during intro, then app theme). Unit + browser tests.
- Intro switch moved out of Settings: desktop only, a quiet row on O aplikaciji (Aplikacija section). Phones/tablets always play the intro once per start (a stored 'off' is ignored below 1180 px). Browser tests for both.
- Pregled pills (designer): one pill spec on photos (same height/glass/type, never wraps; shorter text on phones), PRIMER as a tag next to the agency, numbers panel as an even grid (3 + 2 on phones, dividers), attention buttons one quiet style, even width, chevron. Browser test.
- Step 11 Drive sync (v0.4.0), built to the user's full spec (mockup approval skipped at the user's request):
  engine + 19 unit tests with a fake Drive (src/sync.js, tests/sync.test.mjs) → Drive layer (src/drive.js), gzip worker,
  store v2 'mine' + outbox/touch/purge/reload → wiring (src/syncwire.js), Web Lock / claim+lease fallback,
  BroadcastChannel, polling/backoff → UI (pill, Settings card, device list, prompts) → 6 browser tests incl. the
  4-device simulation (desktop, phone, slow tablet with 4× CPU throttle, iPhone without Web Locks).
- User clarified: the 2×2 request was the About text, not the intro. Intro back to the original four rows; About shows 'Turistički Optimizator' / 'Maršruta i Aranžmana' (EN: 'Tour Optimization and' / 'Management Assistant').
- Tester feedback (Aleksa): could not find how to assign a guide. Now: 'Dodeli vodiča' on the group photo (or head), guide picker (photo, languages, free / already leads X, remove), Pregled 'Dodeli' opens the group with the picker, overview row and group menu open it too. Browser test.
- D1 colour discipline: one muted 8-colour category palette (no red) for vehicles and groups; no gender colour; family/child/wants tags, avatars and info banners neutral; hotel stars neutral. tests/design.test.mjs (failed on the old code, passes now).
- `npm run verify` added (release protocol as one command).
- Settings footer: privacy · version · map credit on one line (align-items center). Browser test failed before, passes after.
- D2/D4/D6: Uvoz — the dashed zone is the file picker (no accent buttons in the cards); sheet confirm buttons in ink (one accent per screen); zero 'bez sobe/bez prevoza' stats hidden; radius scale 6·10·14·22·pill; chips never wrap; Pregled readiness row (Prevoz · Smeštaj · Vodiči) + departure status dots. Browser test failed before, passes after.
- D3 navigation (mockup approved): phone tabs Pregled·Grupe·Rute·Sobe·Podaci, Settings from the photo at the top right (with the sync dot); sidebar Podaci with Uvoz/Profili, gear next to the name (alert dot), shortcut numbers only on hover; no back arrow on Podaci; Settings has a way back; key 5 = Podaci. Browser test failed before, passes after.
- D7 (mockup approved): Optimizuj proposal opens as a panel beside the map (tablet/desktop; bottom sheet on phones); proposed routes drawn dashed over the dimmed current ones and fitted beside the panel; removed on close. Browser test failed before, passes after.
- D5 photography (mockup approved): 8 real Serbian places from Wikimedia Commons (credited in img/CREDITS.md + About), SEED_VERSION 3 brings them to devices with the old sample; Grupe Lista/Kartice photo cards (remembered), slim trip strip instead of the hero; no photo twice on a screen; photos dimmed in dark mode. Unit + browser tests failed before, pass after. Vehicle photo cards skipped: no freely licensed photos of these exact vehicles.
- D8 group detail (mockup approved): on desktop the group list makes room while a group is open (back arrow returns); travelers grouped by family (household · people · rooms), then those travelling alone; traveler inspector (room, vehicle + time, family, phone, Prikaži u sobama, Pozovi) above the edit form; search/filter bar sticky. Browser test failed before, passes after.
- D9: command palette in sections (Ekrani · Grupe · Putnici · Radnje, screens in tab order); custom pickers on desktop (the real select stays for values/keyboard), phones keep their own picker restyled; pages keep a readable width (1280 px) on very wide screens; edge fades were done with the QA leftovers. Intro exit motion: done after the user's OK (gentle zoom + blur, plain fade with reduced motion; own test). Browser test failed before, passes after.
- Guided tour (v0.5.0): 11 spotlight steps across Pregled, Grupe, Rute, Sobe, Podaci, Settings (phone/tablet/desktop), Nazad/Dalje/Preskoči, arrows and Esc; from About, the palette, and a one-time first-launch offer. Browser test failed before, passes after. Design backlog D1–D9 + QA leftovers done (intro exit motion added after the user's OK).
- Bug found through a flaky test: a sheet's delayed auto-focus could steal focus from a field the user had just clicked, so typing landed in the first field (plate text appended to the vehicle name). Fixed in ui.js sheet(); its own browser test failed before, passes after; profiles test 8/8. Test runner now reports which element a failed wait was for.

## Review backlog (user: "do all as QA and designer said", test everything before pushing)

QA (done in "QA fixes" commit unless noted): import reasons in words; review predicts skips; empty age refused (schema, Serbian messages); focus trap in sheets; sheets close on navigation; Rasporedi gentle mode + named errors; "already optimal"; 16px phone inputs; 40px tap targets; no "Faza 1"; touch text-size hint; accent button contrast.
QA leftovers done: long names wrap to two lines (phone header, route stops), reserve vehicle (V6) line readable, horizontal scrollers fade where more hides (tablet Sobe chips, map chips, tables, KPI rows), review numbers 2×2 on phones. Browser test.

Design, in small pushed steps:
D1 colour discipline: muted 8-colour category palette (bars/dots), no gender colour, neutral info banners, role/stars/family tags neutral, accent max one per view.
D2 buttons: primary (accent, 1/screen) / confirm (ink, sheets) / secondary (outline); attention list secondary + severity tick; Uvoz one dropzone.
D3 navigation: tabs Pregled·Grupe·Rute·Sobe·Podaci (phone), sidebar Podaci with sub-items, Settings from avatar; hide 1–5 numbers unless Ctrl/hover; no back arrow on top-level.
D4 scale: 7 type sizes, radii 6/10/14/22/pill, stat component (hide zeros), page header (no truncation; long names in hero).
D5 photography: real Serbian places (Wikimedia Commons, credits), no repeats per screen, generated covers, dark-mode dimming, one scrim/glass recipe; Grupe photo-led cards (+ Lista/Kartice), slim trip strip instead of hero on Grupe; vehicle photo cards.
D6 Pregled: readiness row, hero eyebrow contrast, chips never wrap, departures status dots.
D7 Rute: Optimizuj preview as right panel over map with proposed routes drawn; phone action in sheet header.
D8 Group detail: 2 columns + traveler inspector; family grouping; sticky search fix.
D9 Sobe/Podaci/Profili/Settings notes; edge-fade chip rows; custom pickers instead of native selects; palette sections; intro exit motion; content width rule.

## Testing upgrade (user, 2026-11-28) — after the backlog, before any new feature
1. `npm run verify`: suites in order, one at a time, source-tree hash before/after, fail on change; push only if green.
2. After every push: check the Pages deploy run; report version · change · deploy OK in one line.
3. Every fix: its own test that fails on the old code first (show fail-before / pass-after).
4. Sync tests (unit + browser): 429 / 403 rateLimitExceeded + Retry-After (backoff respected, outbox kept, plain status);
   stale device (weeks behind, ~2 weeks of failed uploads, then back: nothing lost, older never overwrites newer, photos/links
   survive); long outages then recovery; wiped iPhone, late device, simultaneous opens in the browser simulation;
   damaged / half-written files, missing folder, device files deleted in Drive.
5. Simulation as deep as MARLI: ≥5 seeds per run, longer runs; simultaneous opens, several tabs, late device, offline device,
   wrong account, wiped iPhone; checks: no duplicate files, no lost data, all identical, own file only; version-upgrade
   scenario (old sync format → new, every update order across 4 devices).
6. Screen checks: every screen × phone/tablet/desktop × light/dark × sr/en; no horizontal spill, no cut-off buttons/text,
   no console errors; render time per screen; memory-leak check (open/close screens and sheets many times).
7. Fake Gemini: timeout, cut-off answer, daily limit, model removed, wrong key — import never hangs, says what happened.
8. Guard tests: sync format + merge rules, intro, About layout, translation parity.
Done so far: T1 guards (tests/guards.test.mjs + scripts/guards.mjs + approve-guard.mjs; 6 locked regions + translation completeness; shown failing on an unapproved edit of the intro and the mass-delete rule).
T2 screen checks: 15 screens × phone/tablet/desktop × light/dark × sr/en — no sideways scroll/spill (only intended sideways scrollers exempt), no cut-off buttons, no overlapping header controls, no squeezed titles, no raw keys, no console errors; speed on a 4× slower phone (≤1.5 s per screen) and memory over 5 screen rounds and 25 sheet open/close (nodes/listeners flat). The checks found and fixed: phone Sobe photo button off-screen, Rute photo over Optimizuj, Rute title squeezed. Each new check shown failing on a planted problem first.
T3 fake Gemini: silent, cut-off (MAX_TOKENS), daily limit, model removed (falls to the next model), wrong key — browser test on the real paste import (answers within seconds, can retry at once) + unit tests. Fixed: one 60 s deadline for the whole read (was up to 5×45 s), 'Gemini se ne javlja' and 'prekinuo odgovor' messages, typo 'ne odgovora'. Browser test failed before (silent import just waited).
T4 sync hardening: Drive 429 / 403 rateLimitExceeded → a pause honouring Retry-After (was shown as 'access refused'), kept across reopening, plain words, nothing lost (browser + unit); long outages (12 failing rounds) then recovery; a stale device (two weeks of failed uploads) — newer edits win, its own edits, photos and links survive; damaged/half-written files skipped; a file deleted between listing and download no longer fails the round; a device notices its own file was deleted in Drive and writes it again. New tests failed on the old code first.
T5 deep simulation: tests/syncsim.test.mjs — 6 seeds × 1000 steps with a late device, a wiped iPhone, the wrong account (no writes), offline gaps and simultaneous syncs; checks all identical, newest version of every record everywhere, one file per device, each device writes only its own file (a planted tombstone bug fails all 6 seeds). Format upgrade v1 → v2 in all 24 update orders (old apps say 'update' and never apply newer files; identical at the end) — v2 simulated around the engine, guarded format code untouched; new engine rule: rewrite own file when its format is older (failed before). Browser simulation now 5 seeds with three devices opening at once, a second tab, a late device and a wiped iPhone.
T6: screen checks also on phone landscape and tablet portrait; layout-shift check (screens don't jump while loading, planted jump caught at 0.43); docs/TESTING.md with the side-by-side against MARLI and what is still missing.
Gaps closed: (1) update from real older builds — v0.3 (before sync) and v0.4.0 (first sync) from git history, used with real data, then updated through the update bar; a planted database-upgrade bug is caught; (2) scrolling ≥ 55 fps on a 6× slower phone, a planted slow scroll handler is caught (~45 fps). Test server can switch builds at the same address.
Then: side-by-side of TOMA vs MARLI tests (counts, time, coverage) and what is still missing.

## Plan Phase 1 — blockers (2026-11-28)
User OK'd the plan (questions 1, 2, 3, 5 = yes; rule values in Q4 stay placeholders until confirmed).
- 1.2 no hard-coded sample plan: Rute subtitle and new groups use the real plan.
- 1.5 every traveler without transport says why (no pickup place / group without hotel / no vehicles / family bigger than any vehicle / not placed yet).
- 1.6 delete group really deletes the group and its travelers, with undo (store: removeMany + restore); 'exclude vehicle' and 'new rule' hidden until they work.
- 1.7 no empty phone link.
- 1.8 docs/TESTING.md counts.
Tests: two new browser tests on own data; on the old code they fail ('Rute subtitle blank', 'exclude vehicle still shown').
Seen while testing, for 1.1: own plan without routes shows 'Polasci 00:00 — 00:00' on Grupe.

## Plan Phase 1 — trip details + pickup places (v0.5.1, 2026-11-28)
User approved the mockups ("Great do it").
- 1.1 Trip details sheet (src/views/trip.js): name, destination, dates, latest arrival (Optimizuj), agency + phone; 'Dodaj podatke o putovanju' card on Pregled until the date is set, pencil on the hero; return before departure refused. Grupe no longer shows 'Polasci 00:00 — 00:00' without routes.
- 1.3 Pickup places: schema 'place' (kind pickup/rest, location optional); Profili › Mesta polaska tab with no-location warning; place sheet with a draggable map pin (tap or drag), riders listed, delete with confirm; traveler form '+ Novo mesto polaska…'; import creates one new place per unknown pickup text (never a guessed match) and the result asks to pin them.
- 1.4 Hotels: no made-up Zlatibor location; pin in the hotel sheet; warning in the list.
- Schema: 'plan' rules (date format, return after departure, arrival time, agency phone).
Tests: unit (schema place/plan rules, import new places) + 3 browser tests; all failed on the old code first.
Caught by the full run: Rute crashed (map) and the route calculator would use empty coordinates when a pickup place or hotel has no pin yet → maps skip them, solver/route info/km treat them as not routable (unit test failed before; the QA browser test failed in verify before the fix).
Design pass (user: follow app design + designer recommendations): trip prompt neutral (D1, design test), desktop picker label follows the new place (D9, failed before the fix), map + address full width, pin tag sized to its text; checked phone/tablet/desktop, light/dark.
Question 4 (rules): user unsure → values become settings with sources, an agency confirms before Phase 6 (docs/PLAN.md).


Steps 1–10 done and pushed (+ Gemini upgrade, Settings pages, feedback). Queue, in the user's order:
1. ✓ Dashboard 'Pregled' is the start screen (trip hero, Šta traži pažnju, Polasci, photo tiles; Podaci is a tile; tab bar Pregled·Grupe·Rute·Sobe·Podešavanja).
2. ✓ Visual pass + designer D1–D9 + guided tour (v0.5.0).
3. ✓ Step 11 Drive sync (v0.4.0). Local branch `wip-sync` is obsolete.
4. Step 12 (share plan by QR/link). Step 13 done.
5. Comprehensive guided tour of the whole app, at the end.
Next: 3b traveler page (mockup first, in-app low-res image), then 3c guide share (needs the Google API key). Earlier note: docs/PLAN.md (2026-11-28) — Phase 1 blockers (expert review) → Google API key → step 12 sharing (driver, traveler, guide via encrypted Drive, planner) → hotel/place lookup online (OSM + Gemini grounded, sourced, never guessed) → quick wins → expert's bigger features → 120 Hz after step 12. Waiting for the user's answers to the plan's 5 questions before building.

## v0.5.2 — address search, Navigacija, reminder message (toma-v61, 2026-11-28)
- Address search (OpenStreetMap) in the place and hotel sheet: only the typed text is sent, 1 request per second, cached on the device, Serbian Latin names; after an import, new pickup places are looked up one by one and pinned when found.
- Navigacija by pin: Android lets the phone choose (geo:), iPhone asks once and remembers (Settings › Navigacija), desktop opens Google Maps; stop menu with Google Maps, Waze, Kopiraj adresu.
- Poruka-podsetnik for a group (day before / time change), editable, copy or Viber / WhatsApp / SMS.
Tests: unit (geo, nav, reminder) + 4 browser tests, each failed on the old code first; tests never call the real OSM.

## v0.6.0 — driver sheet (3a, toma-v63)
- Rute: 'Pošalji vozaču' (Viber / WhatsApp / SMS, copy). Whitelisted driver package in the link fragment (never travelers' phones, ages, notes), compressed, versioned, expires return + 3 days.
- v.html: Pokreni celu rutu, navigation per stop, head count check list (user: list, not pills), Javi kancelariji, call guide/agency, calendar entry 1 h before (user), works offline, expired sheets wipe themselves.
Tests: unit + browser (send → open on a phone → whitelist, route, count, report, calendar, offline, expiry); failed on the old code first.

## Roadmap + agent team (toma-v64)
.toma/roadmap.json (ordered plan, decisions, not building, open questions), .claude/agents (product, designer, QA, agency expert, tech & privacy; read-only), CLAUDE.md roadmap-first + agent-check protocol. Housekeeping: Drive sync ticked, APP_STAGE 'pilot'.

## v0.6.1 — F1: driver sheet security & storage fixes (first all-agents check, toma-v65)
- A forged link can't run code (every field checked and coerced, unknown kind = 'newer app', CSP on v.html).
- Every open sweeps expired sheets off the phone; an expired link never replaces a valid stored sheet; storage per sheet (kind + vehicle + plan), counts never mix; local-date expiry; after-midnight pickups on the right calendar day; no map button for stops without a pin.
Tests: unit (+2) + browser 'F1 driver page' — failed on v0.6.0 (the forged link ran its code), pass now.

## v0.7.0 — parents' / travelers' page (3b, toma-v67)
- Group: 'Stranica za roditelje' — QR, Viber / WhatsApp, printable A4 notice with QR, copy link; 'Link je zastareo' when the plan changed after sending.
- Page (v.html, kind 'trv'): dates, return time + place, the group's pickups with map buttons, 'Dođite N minuta ranije', calendar with two reminders (evening before 20:00 + 1 h), hotel, tickable packing list, notes, guide (phone only with consent), agency, licence, privacy line; nothing about the children.
- Trip details: return, arrive-early minutes, licence, packing list (from a template), notes for parents. Staff: phone-for-parents consent switch (off by default).
- Fix: shared pages couldn't scroll and printing was clipped.
Tests: unit (+4) + two browser tests; failed on v0.6.1 first.

## v0.7.1 — T1 Google sign-in simulator + Drive-permission fix (toma-v68)
- tests/e2e/fakegoogle.mjs: scenario-driven fake of Google sign-in, the token helper and userinfo; 7 real-world cases (closed window, blocked popup, refused, Drive unticked, helper down at sign-in and later, stuck window).
- Fix (failed on v0.7.0): unticking Google Drive on the consent screen no longer half-connects TOMA.
Process slip: the 'in progress' mark went into the release commit, not a separate commit first.

## T2 — browser tests split per area (toma-v69)
tests/e2e/specs/01-plan … 06-updates-sync + lib.mjs; run.mjs is only the runner (--list, --spec, --only, --built). tests/e2e-structure.test.mjs failed on the old single-file layout.

## Groundwork (no screens; screens wait for the mockup OK)
- Documents 5.2/5.3/6.2 (toma-v70): src/xlsxw.js (.xlsx + CSV), src/docs.js (passenger list per vehicle, stop list, rooming list with tourist-tax bands marked 'proveri', kitchen list, all travelers). Unit + browser round trip through TOMA's own Excel reader.
- Planner copy 3d + hotel lookup 4.2–4.4 (toma-v71): src/plancopy.js (.toma copy, never the Gemini key, checked on read, id remap), src/hotellookup.js (OSM fields, Gemini grounded gap-fill with sources only and never coordinates, conflicts offered both ways, Commons photo with author + licence). 7 unit tests, no network.
- Trip Health N1 + driver hours 6.5 (toma-v72): src/health.js — one ordered list of what keeps a trip from being ready (critical first, count, where to fix), a plain score, driving stretches checked against AETR limits (a setting marked 'proveri'). 3 unit tests + 1 browser test.
Note: PROGRESS entries for v0.5.2 → groundwork were missing during the night run and were filled in from the commit messages at the end.

## Where I stopped (night run, 2026-11-28)
Done and pushed: v0.6.1, v0.7.0, v0.7.1, T2, three groundwork steps (toma-v65 … toma-v72); deploys confirmed.
Half-done: nothing.
Every next step in the approved order needs the user:
- Mockup approvals (sent in chat, listed in roadmap open_questions): 5.2/5.3/6.2 documents, 6.1, N1 Trip Health, N2 data handling, 3d planner copy, 4.2–4.4 hotel lookup, 5.4.
- Question 4 rule values (tourist tax, eTurista, AETR, school night driving) — an agency confirms.
- Google API key (restricted) for 3c guide share → src/config.js.
- T3 needs real test accounts.
Next action once approved: build the screens on the existing groundwork — documents (src/docs.js + src/xlsxw.js), Trip Health on Pregled (src/health.js gatherHealth), planner copy (src/plancopy.js), hotel review sheet (src/hotellookup.js).

## Question 4 answered — rule values confirmed (2026-11-28)
User: "let's assume the agency would agree". The researched values are now the confirmed defaults, still editable settings; 'proveri' marks removed (src/docs.js, src/health.js; roadmap decision + docs/PLAN.md).
- Tourist tax: under 7 free, 7–15 half, 15+ full; amount per town is a setting.
- AETR (driverHours): a split break counts only as ≥ 15 min first, then ≥ 30 min (25 + 25 or 30 then 15 no longer reset the 4 h 30 stretch; pauses under 15 min don't count); over 9 h a day = warning (10 h allowed twice a week), over 10 h = critical; Trip Health shows them as h.driver (critical) and h.driverLong (warning).
- eTurista: the hotel registers guests; the rooming list carries name, date of birth, document number. Night driving: no fixed ban found → no rule built in.
Tests: 2 new unit tests in tests/health.test.mjs failed on the old code (25 + 25 counted as a break; no warning/critical split), pass now.

## v0.8.0 — Documents & export (5.2 + 5.3, most of 6.2) (2026-11-28)
User approved the mockups ("Mockup look good").
- Podaci › Uvoz: 'Dokumenti i izvoz' card above the upload cards — passenger list per vehicle, stop list per vehicle, rooming list per hotel, kitchen list, all travelers. Each: a scope chip (all vehicles / hotels, or one), Štampaj (A4, ink only, one page per vehicle or hotel) and Excel (real .xlsx, one sheet per vehicle or hotel) — src/views/docsui.js on top of src/docs.js + src/xlsxw.js.
- Passenger list: agency + licence, vehicle + plate, driver, missing birth date / document number shown as '— nedostaje' (never invented), totals (children / adults), signature lines. Rooming list: tax bands, guest-nights, eTurista line.
- Fixes found while checking: rooming list showed the internal room type ('DOUBLE') → Serbian label (unit test failed before); download names with č/ć/š/ž/đ or a dash were saved as 'download' by Chromium → file names in plain ASCII.
- Phone: the scope chip shrinks, 'Svi hoteli (2)' instead of a cut-off list. Checked phone, tablet (dark), desktop (light), A4.
Tests: tests/e2e/specs/07-documents.mjs (3) — all failed on v0.7.1 (no card), pass now; docs unit test for the room-type label.

## v0.8.1 — Emergency fields on the traveler (6.1; completes 6.2) (2026-11-28)
Approved mockup. Traveler form: 'Za hitne slučajeve' — date of birth (never in the future; age follows it on the trip date), document number, parent/guardian + phone, health & diet, with the line on who sees it (that group's guide and the planner; never the driver or other parents). Schema fields birthDate / docNo / guardianName / guardianPhone / health (+ 'future' check). The passenger list now prints the date of birth and document number; Trip Health groundwork can count missing ones. Driver and parents' links stay whitelists — a browser test checks none of these values reach them. The planner copy (3d) carries them (colleague planner only; the mockup's warning says so).
Tests: unit (schema 6.1) + tests/e2e/specs/08-emergency.mjs (2) — all failed on v0.8.0, pass now.

## v0.9.0 — Trip readiness on Pregled (N1; shows 6.5) (2026-11-28)
Approved mockup. 'Spremnost putovanja' replaces 'Šta traži pažnju': score (100 − 15 per kind of critical problem − 5 per kind of warning), bar, 'N kritično · N upozorenja', every problem with a detail line and a fix button — Optimizuj, Prikaži sobu (new #/sobe?room=… highlights the room), Rasporedi, Postavi iglu (opens the place/hotel), Dodeli (guide picker), Pošalji ponovo (new ?parents=1 opens the parents' sheet), Dopuni (opens the traveler), Prikaži rutu (AETR). Hints (Gemini, empty plan) stay below and don't count. Re-checked on every store change. src/health.js: healthInput() (sync, used by the screen), 'h.noRoom'; missing document numbers / parents' phones are counted once the trip uses those fields. Tour step text updated. Phone: buttons under the text.
Tests: unit (health: no-room item, fields-in-use rule) failed on the old health.js; tests/e2e/specs/09-readiness.mjs (4) — all failed on v0.8.1, pass now. The older Pregled tests still pass (same classes).

## v0.9.1 — Data & privacy page (N2) (2026-11-28)
Approved mockup. Podešavanja › Podaci i privatnost (row under 'Više'): where the data lives (device, Drive only with sync, Gemini only on import with the planner's key, OpenStreetMap only the typed place), who sees what in links (driver, parents, emergency details, 3-day expiry), a parents' consent text filled with agency + trip, copied with one tap (marked as a sample to adapt — no legal promises), and 'Obriši putnika svuda': find by name → confirm (says Drive + team devices, and that an already-sent driver link shows the name until it expires) → the record becomes an empty marker (id/type only) that sync carries everywhere; other travelers' 'wants to be with' forget them. src/views/privacy.js.
Tests: tests/e2e/specs/10-privacy.mjs (3) — failed on v0.9.0, pass now.

## v0.9.2 — Planner copy (3d) (2026-11-28)
Approved mockup, as drawn (opening replaces the plan until N9; the user was told they can say 'wait for N9'). Podaci: 'Kopija plana za drugog planera' card — Pošalji kopiju (sheet: what's in it, never the Gemini key; Sačuvaj .toma fajl; Pošalji fajl where the phone can share files; personal-data warning) and Otvori kopiju (file → preview: trip, from, groups/travelers/vehicles; backup switch on by default → the current plan is kept on this device; then every trip record is replaced in one change with fresh ids). 'Vrati moj plan' row while a backup exists. Not a TOMA copy / newer version → clear message, nothing changes. Safety decision: while Drive sync is on, opening (and restoring) is blocked — the replacement would reach the whole team's devices. store.js: createMany(). ui.js: sheet actions can be disabled.
Tests: tests/e2e/specs/11-plancopy.mjs (3, incl. sync on with the fake Drive) — failed on v0.9.1, pass now.

## v0.10.0 — Hotel "from the internet" (4.2–4.4) (2026-11-29)
Approved mockup. Hotel sheet: 'Sa interneta' → review sheet 'Proveri i štikliraj šta preuzimaš'. OpenStreetMap gives address, location, stars, phone (several matches → the planner picks, or 'Nijedan od ovih'); with a Gemini key, Google Search fills only what is still missing (check-in / check-out, e-mail, description), each with its source as a link; a Wikimedia Commons photo (free licences only) with author + licence. Hard rules kept: coordinates never from AI, a malformed value is 'nije pronađeno', OSM vs web disagreement shows both. Without a key: OSM + photo, with a line on what a key adds. For an existing hotel, values that would overwrite start unticked and show 'sada: …'. Ticked values go into the open form; nothing is saved until the hotel is saved. The photo is kept as a small JPEG with the hotel (works offline) with photoCredit / photoPage, shown in the hotel sheet. Only the hotel's name and town leave the device. src/views/hotelweb.js; hotellookup.js: groundedLookup(), and the source name now comes from the grounding chunk title (Gemini's links are Google redirect addresses — unit test failed before).
Also: privacy page wording corrected (found by toma-tech-privacy during the FA/MI/CR evaluation): expired links are wiped from the phone the next time the page is opened, not on their own; Commons added to 'Gde su podaci'.
Tests: hotellookup unit test + tests/e2e/specs/12-hotelweb.mjs (3, fake OSM / Gemini / Commons) — failed on v0.9.2, pass now.

## FA / MI / CR evaluation (2026-11-29) — nothing built
User: "for FA MI CR let agents do the evaluation". All five agents + a temporary telephony / AI / legal evaluator. Result in docs/EVALUATION-FA-MI-CR.md; new ideas appended to the roadmap as proposed (E1 call note, E2 driver page touch targets, E3 sixth agent); the decisions wait in open_questions.

## v0.10.0 additions (2026-11-29): missing trip photo (user report), API key, a flaky test
- User report (screenshot): the trip photo on Pregled was a broken-image mark. Cause: D5 deleted the old sample photos; the sample upgrade only ADDS missing fields to records the planner edited, and Optimizuj edits the trip — so the trip kept the old path (img/places/zlatibor-road.jpg). Fix: the upgrade replaces a bundled photo the app no longer ships (the planner's own photos and still-existing ones stay), SEED_VERSION 4 so already-upgraded devices repair themselves; plus a safety net — any photo that cannot load is hidden (app and shared pages). Tests: seedupgrade unit test + browser test 'missing photo (user report)' — both failed before, pass now.
- Google API key (P2) from the user → src/config.js as GOOGLE_API_KEY (approved earlier). Restrictions checked against Google: accepted for the Drive API from TOMA's address, refused without it, refused for another API. 3c is unblocked (mockup first).
- Flaky test fixed: 'F1 driver page' failed in 2 of 9 full built runs. Cause in the test: it opened three links in one tab by changing only the part after #, and sometimes read the count before the page redrew. Now each link opens as a fresh page (4 clean runs).
- Test fix: 'update from a real older build (v0.3)' accepted only versions 0.5–0.9; it now checks for the current version.

## v0.10.1 — Kitchen counts (5.4) (2026-11-29)
Approved mockup. Sobe: 'Kuhinja' pill → sheet for the chosen hotel: guests, vegetarians, allergies by name with what it is, per group (only non-zero diet counts), and 'Pošalji hotelu' → E-pošta (to the hotel's address when it has one) / Viber / WhatsApp / Kopiraj tekst. The message carries only counts and the names of guests with an allergy — no phones, no parents, no ordinary notes (browser test checks). docs.js kitchen() now finds allergies and diets in tags like 'alergija: gluten' and in the health note (6.1) — before it only matched the exact tag 'alergija', so the sample's allergies counted as 0 (unit test failed before); the printed kitchen list and its Excel use the same counts. src/views/kitchenui.js.
Tests: docs unit test + tests/e2e/specs/13-kitchen.mjs (2) — failed on v0.10.0, pass now.
3c guide share: mockup sent to the user (in-app, low-res), waiting for the OK.

## v0.11.0 — Guide share (3c) (2026-11-29)
User: "Go all, order by your recommendation" (3c mockup approved; FA / MI / E1 / E2 approved and ordered; CR not built — see roadmap decisions).
- Group: 'List za vodiča' sheet (src/views/guideui.js). Not connected → explains and offers 'Poveži Google Drive'. 'Napravi link' → the guide's package is encrypted on this device (AES-256-GCM, fresh nonce per save) and saved as ONE file in the TOMA folder, shared by link (ciphertext only); file id + key are kept with the group (guideLink) so any of the planner's devices can update it. QR, Viber / WhatsApp, Kopiraj link. 'Ažuriraj' rewrites the same file → the link never changes; a warning + a tag on the group when the plan changed since. 'Opozovi link' (confirm) deletes the file. Sharing by link refused by the Google account (organisation rule) → the file is removed again and a clear message is shown. Sync ignores the file (no app:'toma' property, not dev-*.json.gz). Planner copies (.toma) never carry guideLink.
- Guide's page (v.html, kind 'gd'): no sign-in — the file is read with the browser API key (the page address is sent as referrer, never the part after #), decrypted with the key from the link, checked field by field. Shows trip, group, guide, the group's stops with head count (shared tick-list sheet with the driver's page) and map buttons, travelers (flagged first; search by name or room), per traveler: age, room, pickup, health note, parent/guardian as a CALL BUTTON (number not shown), roommates; hotel, driver, agency calls. Kept on the phone → opens without signal; refreshed on every open; file deleted → 'link je opozvan' and the copy is wiped; wrong key / changed file → 'link nije ispravan'.
- Whitelist: only this group's travelers; parent's name + phone, health note, room, pickup. Never: travelers' own phones, document numbers, dates of birth, ordinary notes, other groups.
- v.html CSP: connect-src adds https://www.googleapis.com. privacy.html + Podaci i privatnost say what the guide's list is.
- Found while building: Google refuses the key when the browser sends only the site name as referrer (the default) → the request sends the full page address.
Tests: tests/guideshare.test.mjs (4: seal/open, link, forged package, planner copy) + tests/e2e/specs/14-guide.mjs (3, fake Drive extended with link-sharing, anonymous read and delete) — all failed before, pass now. Not covered by tests: real Google (sharing rules of a real account, the real key) → part of T3.

## v0.11.1 — Touch targets on the driver's / guide's page (E2) (2026-11-29)
Count pill 34 → 44 px high, map buttons 38 → 44 px (the designer's finding from the FA / MI / CR evaluation). Found while checking: the count ('0/40') sat against the left edge of its pill → centred. Test 'touch targets (E2)' failed before on both points, passes now.
FA.1: most of it shipped with 3c (departure day). A real 'today' across days needs 6.4. FA.3 checklists mockup sent to the user (drawn on the real guide page), waiting for the OK.

## Sixth agent saved (2026-11-29)
User: "Save the 6th agent". .claude/agents/toma-integrations-legal.md — outside services (telephony, AI providers, messaging), their terms, cost and data location, and Serbian legal pointers (never legal advice); part of the all-agents check (CLAUDE.md, roadmap agent_check).

## v0.11.2 — Designer's review of the guide share and the FA.3 mockup (2026-11-29)
User asked what the design agent thinks of the mockups. toma-designer reviewed both (read-only).
- Applied to the built guide share (user's standing rule: follow the designer's recommendations): call buttons 44 px (parent 'Pozovi' was 32, the bottom call buttons 38 — also on the driver's and parents' pages); the health note in the traveler sheet is 16 px, bold, in the text colour (was 13 px orange); every traveler with an allergy or diet is on the first screen (the short list used to cut at five rows); 'Opozovi link' is a quiet text button (red stays in the confirm step); the top line stays on one line; tick box and icon radius on the scale (6 px). Checks added to the guide share browser test — it failed before, passes now.
- NOT applied, waiting for the user (they change the approved driver's page): time under the stop name so long names fit; '−42' and the finished count in neutral colour.
- FA.3 mockup redrawn (v2) with the designer's changes and sent: no 'Ukrcavanje' row (it duplicated the count buttons), hotel tasks neutral, one tap = handed to the listed parent with hold-for-exception, a real call button, undo toast, new wording, no document details.

## v0.12.0 — Checklists on the guide's page (FA.3) + dark mode pass (2026-11-29)
User: mockup v2 "looks good", make sure dark mode looks good, wants the design agent's opinion. toma-designer reviewed the dark renders (verdict: good with fixes) before the build.
- Guide's page: 'Provere' card (plain counters) → 'Prijava u hotel': tasks to tick — rooming list handed over, guest list handed over, keys (rooms), tourist tax (bands from ages × nights), allergies told to the kitchen (names; only when there are any), meal times — with 'Javi kancelariji' (prepared message). 'Povratak — predaja dece' (school groups only): one row per child, one tap = handed to the listed parent with an undo toast, right-click / hold for an exception (drugi roditelj · baka / deka · drugo lice · nije predato), a separate 44 px call button for parents still waiting (number never shown), search, counter ('čeka N' turns orange only once counting has started), report message. Rows never jump (alphabetical). Ticks live in view-chk-<list> on the phone and are wiped with the list (expiry, revoke).
- Package: group kind + return time / place added (cleaned like every field). A list made before this shows no return check until the planner presses Ažuriraj (the sheet flags it as changed).
- Dark mode (designer): empty tick boxes use --muted (were 1.4:1, now ~5:1, light too); toast gets an edge on dark; small grey text on the field pages lighter in dark (--muted #9A9A94 on body.viewer); the orange ring of the count pill softened; search border stronger. Esc now closes a sheet on the shared pages.
- Found while checking the built screens: a ticked box in the return list was not filled like the other lists → fixed (test added).
Tests: guideshare unit test (new fields) + browser test 'checklists (FA.3)' incl. reload persistence, contrast in dark (tick box ≥ 3:1, text ≥ 4.5:1), wipe on revoke, adult group — failed before, pass now.

## v0.12.1 — Designer's final check of the built checklists (2026-11-29)
toma-designer looked at the real screens, light and dark: "ship with small follow-ups", no blockers. Applied:
- Bug: after a long press (the exception menu) many phones send no click, and the helper then swallowed the NEXT tap in the list — a tick on the next child could be lost. longPress() in ui.js now starts every press clean (also fixes the same latent case in Grupe and Rute menus). The browser test failed on exactly this before the fix.
- 'Provere' card rows are really 56 px (the rule lost to .vw-pax's 48 px); one undo toast at a time (they piled up over the rows); the tip on how to mark an exception sits above the list, in phone or mouse words; 'Oznake ostaju samo na ovom telefonu' stays below.
Still waiting for the user (they change the approved driver's page; the designer recommends both, more so in dark): time under the stop name; '−42' and the finished count in neutral colour.

## v0.12.2 — Driver's / guide's page: time under the stop name, neutral colours (E4) (2026-11-29)
User: "Yes" to the designer's two changes on the approved driver's page. The time moved into the line under the stop name (mono, text colour, 14 px), so the name has the full width: 'OŠ „Vuk Karadžić“', 'Železnička stanica' and 'Hotel Borova Kosa' now fit on one line on a phone (they wrapped to two) and rows are shorter. '−42' is neutral (was blue); a finished count is neutral with a check mark (was green) — orange (people not yet counted) is the only accent. Same on the guide's page. Before / after image (light + dark) sent to the user.
Test 'driver page layout (E4, designer)' failed before (every name on two lines), passes now.

## 6.3 Room allotments — mockup sent, waiting for the user (2026-11-29)
Started at 16:00 as the user asked. Mockup drawn inside the real app (phone, light + dark), reviewed by toma-designer (read-only): "change first" — neutral note instead of an orange banner, steppers and room-number rows on one line, extend the hotel's existing type table instead of a second one, 'Brojevi soba' as a full tappable row, 'Status kod hotela' instead of a Traženo / Potvrđeno switch that looked like a filter. Version 2 with all of it sent to the user. Nothing built; 6.4 not started. Question recorded in roadmap open_questions.

## v0.13.0 — Room allotments (6.3) (2026-11-29)
User: "Ok Continue" on mockup v2 — one set of numbers with a status, as drawn.
- Sobe › hotel: the type table now reads Potvrđeno (or Traženo) / Raspoređeno / Slobodno with a total row; a neutral note (only the icon coloured) when more rooms are in use than the hotel holds; a 'Brojevi soba' row.
- 'Kontingent' sheet: − N + per room type (the hotel's own types plus the standard kinds it lacks), totals for rooms / beds / guests, a warning when beds are fewer than guests, a suggestion from who travels (families a room their size, adults in doubles, children in the largest room up to four beds — then checked with the automatic assignment so everyone fits and no room stays empty), 'Status kod hotela', 'Opcija važi do', 'Pošalji upit hotelu' (e-mail, Viber, WhatsApp, copy — room counts only, no names).
- Saving adds rooms without a number ('Dvokrevetna 3') or removes empty ones (without a number first); a room with guests is never removed. Such rooms sit in their own 'Čekaju broj sobe' section on the board and are called by that name everywhere (board, move sheet, warnings, traveler, rooming list, guide's list).
- 'Brojevi soba' sheet: paste the hotel's list + 'Upiši redom', or type a number per room; a number used twice is refused; the floor is read from a 3–4 digit number; guests stay put.
- Data: roomType.allot, room.slot (number '' until known), hotel.allotStatus + optionUntil (schema). An older plan without a typed allotment counts the rooms that exist — nothing changes for it.
- Layout: the side pane's minimum width went from 260 to 310 px so four columns fit; a width saved under older limits is brought inside (ui.js resizer).
- toma-designer: mockup v1 "change first" (5 points, all in v2); built screens "ship with small follow-ups" — applied: hints beside status / date wrap (were cut off), status control 44 px (was 40), a waiting room's title in the text font on one line. Checks added; the phone test failed before these fixes.
Tests: tests/allotment.test.mjs (8) + tests/e2e/specs/15-allotment.mjs (4: phone flow, over-allotment + suggestion + request, tablet and desktop dark layout).
Proposed (roadmap E5, E6): allotment and option date in Spremnost putovanja; the visible ring on every segmented control in dark.

## 6.4 Return trip + multi-day plans — mockup sent, waiting for the user (2026-11-29)
Mockup drawn inside the real app (phone, light + dark). toma-designer: "change first" — day strip as the app's own segmented control (not ink tiles), 'Napravi povratak' on the return day itself, no '+' (days come from the dates), no transfer row in a first version, the Pregled card under Spremnost with one-line summaries, 24 h time fields, neutral +/− counts. toma-agency-expert: the cut is right; a day trip needs two or three places (drawn), the return must stay editable incl. vehicle, one source for the return time; wording 'Napravi povratak', 'Program po danima'. Version 2 with all of it sent. Nothing built. Proposed for later: E7 'Stići do', E8 fakultativni with price, E9 rest between days, E10 transfer / second hotel.

## v0.14.0 — Return trip + multi-day plans (6.4) (2026-11-29)
User: "Yes yes go for it" on mockup v2 (day kind stays 'Polazak').
- Rute by day: a day strip (the app's segmented control) from the departure date to the return date — Polazak · Slobodan dan / Izlet · Povratak. The day scopes the header, KPIs, lists and the map. Without a return date nothing changes (no strip). Optimizuj works on the departure day only.
- Day trip (Izlet): from a hotel to one or more places and back — place search (OpenStreetMap, as elsewhere) or a place without a location, a stay per place ('2 h', '1:30', '45 min'), arrival times and the return computed, who goes (groups), vehicles (the fewest that seat everyone, changeable), a note. Shown in Rute as hotel → places → hotel with a line and numbered pins on the map; edit / delete.
- Return: 'Polazak iz hotela' (starts from the earliest check-out) + 'Napravi povratak' → one way home per vehicle in use: same vehicles, stops reversed (hotel first, rest stops kept, pickups become drop-offs with how many get off). Then edited like the departure: stop order from the stop's menu (the hotel stays first), another bus for the same travelers from the vehicle's menu, 'Napravi ponovo'. A note appears when the departure changes after the return was made, and when someone came with a vehicle that has no way home.
- 'Pošalji vozaču' on the return day sends a sheet for the way home (its own id, dated the return day); the departure sheet is untouched.
- One source for the return time and place: once the return is made, the parents' page and the guide's list take them from it (per group: earliest drop-off, places in order); trip details then show where they come from instead of the two fields.
- Pregled: 'Program po danima' under Spremnost putovanja — one row per day with a one-line summary and a neutral tag (spremno / N bez prevoza / nije napravljen / proveri / malo mesta / bez lokacije); a row opens that day in Rute.
- Data: new record type 'leg' (kind 'back' per vehicle, kind 'trip' per day trip) — every screen that reads 'route' still means the departure day; planner copies carry legs. routeInfo() understands a return leg; the departure maths is unchanged (same road factor and speeds, now shared helpers).
- toma-designer on the mockup: "change first" (seg instead of ink tiles, return on its own day, no '+', no transfer row, card under Spremnost, 24 h fields) — all in v2. toma-agency-expert: several places per day trip, editable return incl. vehicle, one return time — built; 'Stići do', fakultativni, rest between days, transfer — proposed (E7–E10).
Tests: tests/days.test.mjs (9) + tests/e2e/specs/16-days.mjs (5: phone flow, editing + sharing + staleness + Pregled, tablet and desktop dark layout, one-day trip).
- toma-designer on the built screens: "ship with small follow-ups" — applied: the hotel picker in the Izlet sheet has room for the name; on a phone the map is fitted above what the list really covers; a switched-off Optimizuj is neutral (was a faded accent); 'Izmeni' and 'Napravi ponovo' are 44 px targets; notes about the plan (not about people) have a grey icon; the day strip fades at its edges when it scrolls and brings the chosen day into view.
- toma-qa read the new code before release and found nine real issues — all fixed, each with a test: (1) the driver's sheet for the way home now numbers the drop-offs and says where they are; (2) the time the buses leave the hotel can be changed after the return is made; (3) OLDER BUG: a time could come out as 'HH:60' (14:60) — minutes are now rounded before they are split (model, documents, optimiser); (4) opening a planner copy no longer marks the return out of date (the fingerprint is built from names and map positions, not ids); (5) day trips move with the trip dates, and one left outside the trip is removed with an undo; (6) a group nobody drives home gets no return time instead of one typed earlier; (7) OLDER BUG: 'Pomeri ranije / kasnije' moved the wrong stop when an earlier place had no location — fail-before shown (the pickup moved instead of the rest stop), passes now; (8) a mistyped stay stays as typed and marked through redraws, and the tap that ends the typing is no longer lost; (9) on the way home a rest stop can never become the last stop. Also: fixed record ids for return legs (two devices making the return do not double it); times typed without a colon ('930') are understood.
- The first full run failed the existing all-screens test: on an upright tablet (768 px) the day strip squeezed the 'Rute' title. The strip now takes its own row below 900 px, the title keeps its room on wider screens, and on a long trip the strip scrolls with the chosen day in view (new test with a ten-day trip).
Tests now: tests/days.test.mjs (15) + tests/e2e/specs/16-days.mjs (8).
Proposed: E11 day trips / return on the guide's and parents' pages and a real 'today'; E12 readiness items for days; E13 optimiser for the return, day trip on travel days.

## 6.6 Optimizer locks — mockup sent, waiting for the user (2026-11-29)
Mockup drawn inside the real app (phone, light + dark). toma-designer: "change first" — a visible 44 px lock button on the vehicle card (not only in the hold / right-click menu), two switches instead of three (nobody sets a start time by hand, so 'Vreme polaska ostaje' is dropped), 'Najraniji polazak' in trip details next to the latest arrival (it replaces a fixed 05:00 in the optimiser), one wording for the tags (zaključano / putnici / redosled), the on-state of a switch must read in dark. Version 2 with all of it sent. Nothing built.

## v0.15.0 — Optimizer locks (6.6) (2026-11-29)
User: after the mockup, 'Do you need anything else from me?' and then 'Continue' — read as the OK and said so in chat.
- Rute › Vozila (departure day): a lock button beside every vehicle card opens 'Zaključavanje' — 'Putnici ostaju u ovom vozilu' (nobody leaves, nobody is added) and 'Redosled stanica ostaje'. The card shows a neutral tag: zaključano / putnici / redosled. Also in the vehicle's menu.
- Optimizuj: a vehicle with locked travelers is taken out of the puzzle with its people; with the order locked too its route is left exactly as it is, otherwise only its stop order is worked out again. Order locked alone: the vehicle gets the route that shares most stops with its old one (only when nobody loses a seat over it), its old stops keep the planner's order and a new stop is slotted in where it costs least. When the vehicle no longer drives those stops, the proposal says so. Apply never touches a fully locked route; undo unchanged.
- 'Najraniji polazak' in trip details, next to the latest arrival (the optimiser had a fixed 05:00). The proposal shows 'polazak od … dolazak do …' and names vehicles that arrive late because of it.
- Every switch in the app: in dark the knob is now dark on the light track, so 'on' reads at a glance (designer).
Tests: tests/solver.test.mjs (+2) + tests/e2e/specs/17-locks.mjs (4: lock → propose → apply → undo; kept order incl. a new stop and 'order lost'; earliest start; phone dark targets and switch contrast).
- toma-designer on the built screens: "ship with small follow-ups" — applied: the card gives back most of the lock column's width (names and numbers keep their lines), an unlocked vehicle shows an open padlock (a closed one on every card read as "all locked"), the tag keeps the app's normal size, the dark-switch rule sits with the switch.
- toma-qa read the code before release — eight findings, all fixed with tests: (1) a traveler of a fully locked vehicle whose pickup place is not on its route is named in the proposal (was silently left without a stop); (2) a locked vehicle with more travelers than seats keeps its route and is named (the solver would have dropped a stop to make it fit); (3) new trip times count as a change — Optimizuj no longer answers "already fine" after 'Najraniji polazak' or the arrival time changed; (4) a family split by a lock is named; (5) a locked route's start follows the trip's times and is flagged when late (its stops stay untouched); (6) a locked order keeps the planner's rest stop where it was; (7) an earliest start at or after the arrival time is refused in trip details; (8) FROM v0.14.0: the "→ Optimizuj" shortcut after an import did nothing when another day was open last — it now opens the proposal on the departure day.
Tests now: tests/solver.test.mjs (+5) + tests/e2e/specs/17-locks.mjs (6).
Proposed: E14 lock a group to a vehicle; a hand-set start time per vehicle.

## 6.7 Payments — mockup sent, waiting for the user (2026-11-29)
Mockup drawn inside the real app (phone, light + dark). toma-agency-expert: without installments everyone "owes" until the last rata and the Pregled row would be ignored — musts: group-level rate with dates (akontacija = the first), one payment for several travelers, 'Povraćaj' as its own entry; softer wording (Preostalo / Kasni, 'Podsetnik za uplatu'); for a school one text for the teacher; label 'evidencija, nije račun'; legal pointers as assumptions (E16). toma-designer: "change first" — the Pregled row must not count against readiness (neutral, last, only when overdue), the traveler sheet only for payments (price / gratis behind one row), one figure with a bar instead of three totals that clip, stacked amount / date, no extra stat tile, 44 px chips. Version 2 with all of it sent. Nothing built; the scope grew, so this one waits for an explicit OK.

## v0.16.0 — Payments (6.7) (2026-11-29)
User: 6.7 approved with the FULL scope of mockup v2; then the standing rule — agents approve each step instead of the user.
- Group › 'Uplate': one figure 'Preostalo' with a bar, 'Cena i rate' (price per person, one currency per trip, installments with dates — the first is the akontacija, the last is always the rest, so the sum is exact; presets Odjednom / 2 / 3 / 4 rate), filters Svi / Kasni / Preostalo / Plaćeno, a row per traveler.
- 'Upiši uplatu' for one or several travelers at once (teacher's envelope, a parent with two children, 'Cela porodica', 'Svi koji kasne'): a typed total is split equally and editable per person; one batch id. A traveler's sheet: history, 'Povraćaj' as its own entry (never more than was paid; deleting a payment its refund depends on is refused), own price / gratis behind one row. Overdue only after the due date.
- Pregled: one calm neutral row, last, only when something is overdue — it is a hint, not a readiness item (score unchanged; test).
- 'Podsetnik za uplatu': a text for the group's contact with names and amounts (warns: not for a group chat) and a text without names (shown first); sent by hand (Viber / WhatsApp / SMS / copy).
- Money never goes into driver / guide / parent links, exports, diagnostics (test scans the sources); labelled 'evidencija, nije račun'. Payments leave with their traveler (delete group, erase traveler, and a sweep when another device deletes one). Planner copy (.toma) carries them.
- Data: record type 'payment'; group.price / group.rates; passenger.price (0 = gratis); plan.currency. Schema validates payments and rates; hostile data from sync / a copy cannot throw or distort sums.
- Agents: toma-designer 'small follow-ups' (preset chips shrank to 0 on a phone, one-line rows, neutral summary, radius scale — applied); toma-agency-expert (greeting, refund prefill; E17–E20 proposed); toma-tech-privacy (guards + orphan sweep); toma-integrations-legal (no-names text first, group-chat warning, no sensitive notes); toma-qa found 6 real bugs, all fixed with tests that failed before: (1) installments typed out of date order shifted amounts, (2) suggested installments fell after the trip, (3) deleting a payment left a negative 'paid', (4) '1e3' / '0x10' accepted as amounts, (5) euro float noise (0.5700000000000001), (6) ticking another traveler overwrote typed amounts.
Tests: tests/payments.test.mjs (22) + tests/e2e/specs/18-payments.mjs (6).
Proposed: E17 dropped-out status, E18 account number in the reminder, E19 payment currency + rate, E20 N-th gratis + accountant summary, E21 copy note + currency change, E22 traveler moved between groups.

## QA agent pinned to Opus 5.5 (2026-11-29)
User: "always opus 5.5" for the QA agent. .claude/agents/toma-qa.md now has `model: claude-opus-5-5`, so the bug check before each release runs on Opus 5.5 even in a session on a cheaper model. The other agents follow the session's model.

## v0.17.0 — Who to tell (6.8) (2026-11-29)
Standing rule: agents approve each step.
- TOMA now remembers what the planner sent (a fingerprint + time + who got it): the driver's sheet per vehicle and for the way home, the guide's list, the parents' link. When the plan changes, the recipient appears in 'Koga obavestiti' (a sheet from one calm Pregled row; the row is a hint, not a readiness item).
- Each row has 'Pošalji ponovo' → the existing send sheet; its message now says 'Izmena plana' and the sheet remembers what it sent, so the row goes. 'Obavešten telefonom' for people told another way. A vehicle that lost its route is listed as cancelled; a replaced driver: the old one is told he is off the trip, the new one has not been sent anything. Guides get 'Ažuriraj' (their list is a live link).
- No noise: re-saving the same plan, internal notes and health data change nothing (tested). The fingerprint ignores the expiry date (a plan without dates moved it daily); fingerprints stored by earlier versions still compare equal.
- Sent marks stay out of planner copies (.toma) — a colleague's device did not send them.
- Agents: toma-designer small follow-ups (applied); toma-agency-expert (wording, manual mark, cancelled — applied; 'what changed' line proposed E23, batch / urgent E24, hotel changes E25); toma-tech-privacy (copy fields, escaped ids); toma-qa seven confirmed issues, all fixed with tests that failed before: the return remade wiped the sent mark, the daily-moving fingerprint, replaced driver, ?tell=1 reopening the list, guide label, unguarded linkStale, cancelled state.
Tests: tests/changes.test.mjs (9) + tests/e2e/specs/19-tell.mjs (5).

## v0.18.0 — Import upgrades (N6) + Google Form intake (N5) (2026-11-29, parallel session)
Standing rule from the user (recorded in the roadmap): work without waiting for approval; the agents approve (designer, agency expert, tech & privacy, integrations & legal, QA). Mockup (phone, light + dark, one JPEG) sent in chat.
- Review: every wrong cell is marked with its own reason (red) — bad phone, impossible / future date, missing required; soft marks (orange): new pickup place, date read day-first. Our own form question titles map to columns exactly; loose guesses are tighter ('Mesto polaska' is no longer 'Pol').
- Duplicates: same name + date of birth (or age ±1 when only one side has a date of birth) in ANOTHER group is never merged silently — default Preskoči, choose Dopuni postojećeg / Dodaj kao novog (same group keeps updating, filling gaps only). Fixed on the way: the same name in two groups of one file was refused as a duplicate; school-style group names ('5-1') never matched and made a group per row; a group made for refused rows is no longer kept; a chosen duplicate action was shown but not applied on import (QA, fail-before shown).
- New import columns: Datum rođenja, Roditelj / staratelj, Telefon roditelja, Zdravlje i ishrana; age is worked out from the date of birth when the file has none (a form has none). Dates: dd.mm.gggg day-first, ISO, Excel day numbers; a date that does not exist is refused.
- 'Šta još nedostaje' (Podaci card + after a passenger import): chase order guardian > health ("Nema" is an answer) > date of birth > pickup > phone (adults) > age; everyone-lacks-X said once; copy-reminder for everyone. Computed, never stored.
- Gemini notice: before the first photo / PDF / pasted text per device and channel; tick required; only { v, at } kept on this device (not synced); the text says paid key advised, children's data, legal basis is the agency's.
- Prikupi podatke (N5): questions + a data notice (template, 'not legal advice') to copy for parents or adults; paste the pre-filled link (type GRUPA, optionally PUTOVANJE); one link per group with only the names; answers imported from the form's CSV / Excel. Edit links and forms.gle are refused. Device-only (never synced, not in plan copies).
- Decisions where agents differed: duplicate in another group = skip by default (agency-expert) over add (safer for a child's record; privacy: never merge silently); form config kept on this device, not a synced record (privacy suggested a record type — device-only is the smaller risk, revisit with N9).
- Guarded parts untouched (sync format, intro, About, translation parity). New texts live in src/i18n-intake.sr.js / .en.js (merged into the dictionaries; parity test passes).
Tests: tests/importflags.test.mjs (5) + tests/intake.test.mjs (11) + tests/e2e/specs/18-intake.mjs (6); the two existing Gemini import tests now pass through the notice.
Proposed: E26 (second answer old → new, missing-answer list, billing check, withdraw consent switch, delete-answers reminder).

## v0.20.0 — Tasks and notes (MI.1, MI.2, E1) (2026-11-29)
Standing rule: agents approve each step. Text only — no audio.
- Pregled card 'Zadaci' (not part of readiness): open tasks, an overdue count, tick off with undo, 'Beleška o pozivu', 'Sažetak sastanka', 'Sve'. The group's page has 'Zadaci i beleške' for that group.
- 'Beleška o pozivu': who, group, what was agreed, optional follow-up task with quick dates (Sutra / Petak / Sledeće nedelje). No recording.
- 'Sažetak sastanka': notes typed or pasted → summary + proposed tasks by Gemini with the planner's own key (a fixed free-key warning, the consent tick starts unticked every time) or written by hand; a review step; nothing is saved before confirming; the raw text is never stored. Groups matched by name (distinctive words), never ids from the model; dates checked; capped.
- Erasing a traveler also removes notes and tasks naming them (whole words with Serbian endings, first and last name together; the confirmation lists what goes). Deleting a group takes its notes and tasks (undo brings them back).
- Data: record types 'note' and 'task' (sync is generic — no guarded change). In planner copies; in no link or export.
- Sheets: an action button ignores a second tap (a double tap on Save made two records — in every sheet).
- Agents: designer (applied), agency expert (applied; E26), tech-privacy (applied), legal (consent wording; E27), toma-qa: four confirmed bugs + three smaller, all fixed with tests that failed before: erase matched other people's notes, double tap duplicated, the add box emptied itself, wrong plural in the toast; Gemini errors all alike, consent could not be taken back, group delete left its tasks.
Tests: tests/notes.test.mjs (10) + tests/e2e/specs/20-notes.mjs (5).
## v0.19.0 — Branding: agency logo + colour (N8) (2026-11-29)
Parallel session; the standing rule applies (agents approve, no waiting). Mockup (real app, light + dark, one JPEG) sent in chat.
- Putovanje › 'Izgled stranica agencije': logo (picked file, made ≤64 px and ≤2.8 KB on this device, png/webp) + one of 8 colours + 'Boja i na listu za vozača'; live preview of the strip. New plan fields agencyLogo / agencyColor / brandDriver (optional; sync and planner copies carry them; no guarded part touched).
- Pages: strip = tile (logo on a white plate; else the agency's initials in the colour; else TOMA icon) + name + role; the colour only reaches the page through --b-fill / --b-on and only the main button and the tile take it (counters stay status colours). Guide's list: logo + colour. Parents' page: name + colour, never a picture (QR size). Driver's sheet: unchanged unless the switch is on (then colour; never a picture). Unbranded links are byte-for-byte as before (no stale flags).
- Colours: designer's 8 swatches, light and dark variants; the unit test checks every one ≥ 4.5:1 for the fill on the page and the text on the fill in both themes. Link carries the swatch id only; read strictly (id in the set, logo = png/webp data URI ≤ 2800 chars) so a forged link cannot smuggle CSS, SVG or a picture.
- toma-designer: change first (colour only on the main button + tile, white logo plate, id + light/dark table instead of a lightness nudge) — applied. toma-tech-privacy: no picture in the parents'/driver's links, strict validation, no guard touched — applied. toma-agency-expert: driver page neutral (subcontracted bus companies), initials fallback, white plate — applied; website/Viber/organizer/licence line → N8c. Disagreement driver branding: took the safer option (neutral behind a switch), noted in the roadmap.
- toma-qa before release, three bugs, all fixed with tests (fail-before shown: Save blocked): (1) an unknown colour / bad logo in the plan (sync, older/newer version) blocked Save silently — cleared on open; (2) a name without letters gave an empty coloured tile — TOMA icon instead; (3) the editor preview kept the light colours after switching to dark — now by CSS.
Tests: tests/brand.test.mjs (6) + tests/e2e/specs/18-branding.mjs (4).
Proposed: N8b logo on the parents' page via a sealed Drive file; N8c website / Viber / organizer line.

## v0.20.1 — Fix batch 1–2: import, replaced drivers, payments (VERIFY OK: unit 245, browser 137, built 137) (2026-11-29, fix session)
Standing rule: agents approve (agency expert wording for 'otkazao'; legal wording drafted by integrations-legal for the next release; QA on the new code). Every fix below has a test that FAILED on the old code first:
- Cyrillic import (fail-before: 3 tests — two Cyrillic children collapsed into one, a Cyrillic name missed its Latin twin, all Cyrillic pickups became one place): transliterated in `norm()` and in every cell read (new src/translit.js, geo.js re-exports it); Cyrillic column titles are read too.
- A child sent twice in one file: the LATER row wins, the earlier is listed as 'replaced by a later row' (fail-before: second row dropped silently). QA found: skips counted twice, a chip choice on the earlier row lost — both fixed with tests.
- Replaced driver (fail-before: new tests could not even import `toldPatch / sentPatch / isChange`): 'Obavešten telefonom' has a role (old holder / new driver) and a holder id; the new driver's mark writes sig + time + holder together; the replacement driver's first message no longer says 'the plan changed'. QA found three more (driver replaced twice lost the middle one; a cancelled trip was not reported to the driver holding the current sheet; switching back listed her twice) — former holders are now a list; 3 scenario tests.
- MAX_AMOUNT 999,999,999 → 100,000,000 (the schema's price limit) (fail-before: a 200,000,000 price was accepted then failed validation). The old test pinning the old limit was updated on purpose.
- ?pay=1 leaves the address when they open their sheet (fail-before in browser: Uplate reopened on reload).
- Payments: 'Otkazao' per traveler (schema: cancelled date + kept amount): balance = kept − paid, never late, not in the reminder / Pregled row / 'Kasni' counts, reversible; filter chip 'Otkazali' appears when somebody cancelled; 'Svi koji plaćaju' and 'Svi koji duguju' chips in 'Upiši uplatu'. (fail-before: standing() had no such state.)
- Erasing a traveler also deletes the `toma-copy-backup` (whole plan, health data, payments), the confirm says what erase does not reach (old Drive versions, other devices, the guide file, the form's response sheet, CSVs, copies sent by message) and a toast offers to refresh / revoke the guide link (fail-before: backup stayed).
- Hygiene: 'money never leaves' test also scans diag, feedback, gemini, reminder, tellui, changes, importer; `sentTo` / `sentOld` are not carried in planner copies; the payments browser spec is now 20-payments (three specs were numbered 18); new tests/syntax.test.mjs — a comment that swallowed half a line in data.js passed every unit test and broke the app on load, only the browser run showed it.
Tests added: importflags (+6), changes (+7), payments (+3, 1 updated), e2e: 20-payments (+2), 10-privacy (+1).
Proposed (roadmap E27–E39): family suggestion, what changed in 'Koga obavestiti', account number in the reminder, EUR paid in RSD, potvrda o uplati, gratis for several, paper prijavni list, document number for trips abroad, birth-date correction, US-locale dates, /a/<domain>/ links, cancelled travelers in other lists, lawyer / accountant hours.
## docs/OPEN-ITEMS.md (2026-11-29)
User: keep the lawyer / accountant question lists and the requirements not dealt with yet in the repo. docs/OPEN-ITEMS.md holds: the two question lists in Serbian (ready to forward), tasks only the user can do, every requirement not built yet (approved order, proposed items, review findings not yet in the roadmap, will-not-build), what the reviews did not look at, and a Closed list. Keep it current: when an item ships, move it to Closed with the version.

## v0.21.1 — Fix batch 3: privacy and honesty of wording (2026-11-30, fix session)
Wording drafted by toma-integrations-legal (pointers, not legal advice), reviewed by toma-tech-privacy (CSP, noPay, erase) and toma-qa (4 findings, all fixed with tests that failed before).
- Intake notice (fn.minor / fn.adult): drivers get the name and boarding place (the old text said only staff and guides saw the data); legal basis = explicit consent; Google as processor, transfer; controller contact; Poverenik; the retention period is typed by the agency in the intake sheet (device-only, no more hard-coded 30 days) and deleting is the agency's job. New REQUIRED consent question in both question sets (not read as a health column on import, with or without '(obavezno)'). `in.sub` and the intake.js comment no longer claim the answers stay with the planner / nothing is sent. Placeholders are localised (QA: English notice had Serbian ones). `pv.consent`: no document number, retention, controller contact, Poverenik.
- Intake sheet warns that the pre-filled link stops matching after a question is re-added or the group option differs, and advises a Workspace account over free Gmail.
- Planner copy: warning (payments + health data, can be forwarded), 'Napravi kopiju bez uplata' (no payment records, prices, installments, kept amounts, currency; the cancellation STATUS stays; the file says it has no payments and the open sheet warns the receiver's payments will be removed).
- Erase: also removes pages the planner opened from links on this device (view-*; they hold whole lists).
- privacy.html (sr + en): Google Forms intake, date of birth, parent / guardian, health, payments, Nominatim, Wikimedia Commons; v3.
- Content-Security-Policy for index.html (connect-src limited to the hosts the app talks to; no wildcard); unit test checks every fetched host is listed.
- Fail-before: the new unit tests failed on the old code (missing exports / old texts), shown before each fix.
Tests added: intake (+4), plancopy (+2), syntax (+2), e2e: 11-plancopy (+1), 18-intake (+1), 10-privacy (extended).
Proposed (roadmap): CSP script hashes, scrub free-text money in no-payment copies, agency e-mail in the notice.
## v0.21.0 — Smoother rendering (P7) (2026-11-30)
Standing rule: agents approve each step. No new screen; nothing heavier for old phones.
- The long lists (traveler rows, stops, vehicles) are drawn only where visible (content-visibility with measured size guesses); the browser skips what is off screen. Not applied to the ticket rows (their notches stick out), nor to the short lists inside sheets (their buttons touch the row's edge).
- The pane resizer line thickens with a transform instead of changing its width; scroll listeners (edge fades, tour) are passive.
- Static checks (tests/smooth.test.mjs): no 'transition: all'; layout properties animate only in an allowlist (the phone sheet snap, the tour, a progress bar); no 60 Hz constants or timer-driven animation; passive scroll listeners; the long-list rule at top level and never overridden; no decoration outside a skipped row's box.
- Browser (21-smooth.mjs): a 42-traveler list skips off-screen rows and scrolls at ≥ 55 fps on a 6× slower phone (failed before: all rows were drawn); a geometry check that no focus ring is cut by a skipped row.
- A real 120 Hz screen cannot be emulated in a headless browser (it paints at 60 Hz): that check stays with the user (docs/OPEN-ITEMS.md).
- Agents: designer (size guesses); toma-qa: two real visual regressions of the first version — focus ring cut on the notes / tell rows, ticket notches clipped on desktop — both fixed, and the tests made stricter after QA showed they could pass while the thing was broken.
Tests: tests/smooth.test.mjs (7) + tests/e2e/specs/21-smooth.mjs (2).

## v0.23.1 — Fix batch 4: the designer's report on v0.16–v0.18 (2026-11-30, fix session)
Tests first (tests/e2e/specs/22-designer-fixes.mjs, 6 browser tests; all failed on the old code with the measured values shown), then the fixes; toma-designer re-checked on screenshots (tablet / phone / desktop, light and dark, text size 1.3, English dark) and toma-qa read the diff (3 confirmed issues, fixed).
- Import review: the duplicate choices span the whole card (they were cut off in the right half); chips 44 px.
- Cena i rate at text size 1.3: the date has its own row. Amount fields (payment total, per-person amounts, price, installments) read 960.000; typed text is still read back exactly (400k random values round-tripped by QA).
- Koga obavestiti: 'Obavešten telefonom' is a real ghost button (44 px, aligned with the name); the row wraps instead of squeezing the name at large text.
- Pregled: one row per fact — the calm 'Koga obavestiti' row skips parents' links that readiness already shows (QA: hiding the readiness row had silently removed its penalty from the score; kept scored). The pay row shortens a long group name.
- Podaci: no stray line over the first row; Prikupi podatke: the not-yet-available step keeps its heading; warnings: `.hint.warn` red in the intake sheet only, advisories are a calm `.hint.caution`; copy buttons and '+N još' 44 px; `.btn.small` 44 px on touch.
- Overdue tag is neutral bold ink (amber means 'people not accounted for').
Decisions (roadmap): native date inputs stay (custom picker proposed, E-item); base `.btn` 44 px on touch proposed after a phone pass.
## v0.23.0 — Poruke (N3) (2026-11-30)
Standing rule: agents approve each step. TOMA sends nothing; the planner's own app does.
- The old reminder sheet on a group became 'Poruke': day before, change (as before for parents) and new confirmation, return and urgent notices; for the parents / travelers (a forward with no recipient — a group chat) or for the guide (greeted by first name, chat opened on the guide's own number). The urgent text has one marked line the planner fills in (an input above the text); a text that still holds the blank is never sent. No child's name or health data in any template.
- A log of what was prepared: kind, audience, channel, time — no text, no names ('TOMA ne zna da li je zaista poslato'). It follows its group (deleted with it, swept when the group is gone, left out of planner copies and cleared when a plan is replaced).
- Phone numbers: '+381 (0)64…', '064/123-4567 ext 2', '0038164…', no trunk zero and landlines become the right chat number; rubbish gives no recipient. A guide without a phone: the send buttons are off. A double tap opens the app once and logs once. The text you edit is kept per kind and audience.
- Agents: designer (applied); agency expert (closing line, wording; E28 driver / hotel / delay messages, E29 'ko nije potvrdio'); tech-privacy (clean; orphan sweep); toma-qa eight confirmed issues, all fixed with tests that failed before.
Tests: tests/comms.test.mjs (10) + tests/e2e/specs/22-comms.mjs (6).
## v0.22.0 — Save as template (N7) (2026-11-30, parallel session)
Standing rule: agents approve, nothing waits. Mockup (real app, phone, light + dark, one JPEG) sent in chat.
- Podaci › 'Kopija plana' sheet › 'Šablon za sledeće putovanje': the same .toma file with the structure and NO travelers — plan (name, destination, agency, times, return place/time, packing, notes for parents, branding; dates cleared), group shells, vehicles with drivers, guides, places, hotels with room types and rooms, rules, the routes' stop skeleton. Switches: 'Zadrži nazive grupa' (default on), 'Obriši telefone i e-poštu vozača i vodiča' (default on).
- Never in a template: travelers, payments, call notes / tasks, return legs and day trips, group contact / price / installments / photo, hotel contact, room prices, hotel allotment status, optimizer locks, sent marks, guide links, Gemini key. Pickup places only individual / family groups use (often a home) are left out together with the stops and road shape that used them; those groups are renamed.
- One scrub function (src/plancopy.js `scrubTemplate`) serves saving AND reading. A file marked `tpl: 1` that carries a dropped record type is refused ('bad'); stale fields are scrubbed silently. The copy format is unchanged (COPY_V 1; an older app opens a template as a copy with 0 travelers).
- Opening a template: preview says 'šablon', asks for departure + return date (optional), keeps the user's plan as a backup first (until N9 it still replaces the plan; blocked while Drive sync is on). Sync format and merge rules untouched; texts in src/i18n-tpl.sr.js / .en.js.
- Agents: tech-privacy, agency-expert, designer ('change first' — applied), QA on Opus 5.5: 3 bugs fixed, each with a test that failed first (shared public stop dropped, road shape of a dropped stop, hotel-only route kept). Details in the roadmap decisions.
Tests: tests/template.test.mjs (6) + tests/e2e/specs/21-template.mjs (4).
**What N9 (several trips) must keep in mind:** build on `buildTemplate` / `scrubTemplate` / `readCopy` (src/plancopy.js) and `copyui.js` — a template is a file today, so a template library would store the packed bytes per device (`local`), never as synced records; opening a template or copy should create a NEW trip (remapIds already gives fresh ids) instead of `replaceWith`; `homePlaceIds` needs travelers, so scrub on save, not later; every new record type or field must be added to the template drop lists (TEMPLATE_DROP_TYPES / TEMPLATE_DROP_FIELDS) or the sensitive-data unit test will show it; plan.date shifting for day trips is E43.
Proposed: E43 day trips + day numbers in templates, E44 template library, E45 Optimizuj on a template, E46 free-text warning.

## v0.28.0 — Sažetak poziva, text path (MI.4 a) + the voice evaluation (2026-11-30, parallel session MI)
Standing rule: agents approve, nothing waits; where agents differed the safer option was taken (roadmap decisions). Mockup (real app, phone, light + dark, one JPEG) sent in chat.
- Seventh agent `.claude/agents/toma-voice-language.md` (audio and language evaluator; cannot hear audio; writes the real-recording test plan). Registered in CLAUDE.md and the roadmap's agent_check; the harness only lists a new agent type after a restart, so this session ran it as a general-purpose agent following its file.
- docs/EVALUATION-VOICE.md: speech route = the browser's own dictation only, optional, behind a per-use tick that names the recipient of the audio; Gemini audio NOT built (free tier: Google may use the content and reviewers may read it; the tier cannot be detected); Whisper / Cloud STT no; V1 (guide) = one-tap counts before dictation; test plan with 30 sentences + pass bar; what only the user can do. Roadmap: MI.4 + V1 as asked, CR still not building; proposed MI.5–MI.10 and V2 (see roadmap); OPEN-ITEMS updated.
- Pregled card › 'Sažetak poziva' (src/views/callui.js, src/followup.js): the planner's own words (typed / pasted) → detailed summary, proposed tasks and a DRAFT letter. The model returns short ITEMS each with a QUOTE of the planner's words; the program writes the letter frame itself (src/i18n-fu.*.js: Serbian Latin, ekavica, formal Vi, no gendered verbs; or English) and puts an item in only if its quote is in the notes (≥ 3 words, same order), its numbers are in the notes WITH the word that follows them, most of its words are the planner's, and the sentence is not a denial; everything else is 'proveri' and OFF until the planner switches it on. Greeting and signature typed by the planner (no guessed vocative); "nije obavezujuća ponuda" line on by default; Copy and 'Otvori u e-pošti' (mailto: only subject + body, a typed address validated, never cc/bcc, Copy only when too long); nothing is sent.
- Saved only after confirming: the summary (note kind 'call') and the ticked tasks. Words, letter, address and audio are never stored. No new record fields: sync and guards untouched. Same consent rules as v0.20.0 (tick every time + free-key warning).
- Agents: toma-integrations-legal (tick wording, provider terms), toma-tech-privacy (nothing stored, mailto, CSP: Web Speech needs no host), toma-agency-expert (letters, promises, Viber idea → MI.5), toma-designer (sticky footer, spacing, 'proveri' off-state, chips 44 px, step indicator — applied), toma-qa on Opus: 8 confirmed bugs, all fixed with tests that failed first: an item with a real quote but invented text (negation, free words, 12 evra vs 12 učenika), numbers matching by accident (32.050 = 320,50; 12:00 = 1200), the planner's edited letter lost on Dodaj stavku / language switch / Nazad-Dalje, Nazad a dead end, a slow answer overwriting the hand-written path, Cyrillic notes making every item 'proveri', an invented due date saved ON (now needs date words in the notes; relative days shown as a guess), focus / scroll between steps.
- Left as noted risks: the summary itself is not verified (the planner reads it; a hint says so); the signature typed by the planner stays on this device (call-signature) after erase flows; an English letter over Serbian items shows a hint.
Tests: tests/followup.test.mjs (12) + tests/dictation.test.mjs (6, module ready for 0.25) + tests/e2e/specs/22-callsummary.mjs (4).
Next: MI.4 (b) dictation (v0.25.0): Web Speech, live editable transcript, per-use tick naming Google / Apple, language sr-RS / hr-HR / en-US, 'proveri' chips for numbers, times and 'pola tri'.
Held: v0.24.0 is verified (unit 303, browser 160, built 160) and pushed to the branch claude/mi4-call-summary, NOT to main — messages relayed from the coordinating session ask for a one-button flow instead (MI.11); the relayed text is not the user's own message in this session. toma-product + toma-agency-expert scope verdicts for MI.11 are in the roadmap decisions (R1/R2/R3, grace, mail opens on a tap, a withdrawn number must be 'proveri'); the designer / mockup step and the build are not done.

## MI.11 R1 — one record button (in v0.28.0; branch claude/mi4-call-summary) (2026-11-30)
Built on the safer-option calls of the coordinating session's brief (relayed, not typed to this session) and the agents' verdicts (roadmap decisions). Mockup (real app, phone, light + dark, one JPEG) sent twice; toma-designer APPROVED after one round (radius scale, row hierarchy, timer, shorter notice), toma-product APPROVED R1 with two conditions (both applied).
- Pregled card and the group's notes sheet: a big 'Snimi sažetak poziva' button ('isprobaj') + one permanent line naming who hears the speech. Tap → one-time acknowledgment per device (consent channel 'voice'; revocable in Podešavanja › Gemini) → listening sheet (timer, live text in Latin, language chips sr-RS / hr-HR / en-US, Stop) → 'Zabeleženo' (Dodaj još / Obradi). Browser without dictation → the typed 'Sažetak poziva'.
- Queue (src/takes.js, device-only `toma-takes`): recorded → processing → ready / failed. Words are written as they are said (a reload keeps them); never lost, never processed twice (claim + lease; the note id kept so an interrupted run makes no second note; a late run cannot overwrite a finished take); nothing is processed before 'Obradi' except the safeguard (app opened / after 10 min); words deleted once the result exists; unprocessed takes are never dropped by the cap.
- Result: notes (kind 'call') + the verified tasks saved automatically, persistent 'Poništi' (and undo of undo), a 'Spremno' row: one primary 'Otvori pismo' (mailto, empty To, only on a TAP; too long → copied) + Kopiraj, quiet Poslato / Poništi / Gotovo. Letter from verified items only. Rambling: the prompt keeps the LAST correction; the code marks a withdrawn number ('320, ne, 330'), 'oko' figures, hedges and denials 'proveri'.
- Erasing a traveler also removes takes that name them. privacy.html (sr + en) says what the button does.
- toma-qa (Opus): 8 bugs + 3 risks, all fixed with tests that failed first: Dodaj još after the take moved on lost words; grey words lost on Stop; reload while listening lost everything; the cap dropped an unprocessed take; erase left names in takes; undo did not restore the row; the language error was a dead end; Settings showed 'on' after Cancel; plus a late run overwriting a finished take, no cross-tab refresh.
- Not built (by the scope call): contacts / who-with, Dodaj još after processing, dopuna / replacement draft, local Notification, language variants of the letter, saved audio, Viber version.
- Honest limits: no notification with the app closed (no push server); Serbian speech accuracy unknown until the real recordings; the mail opens on a tap, not by itself (differs from the brief — safer, to confirm).
Tests: tests/takes.test.mjs (13), tests/followup.test.mjs (+rambling fixtures), tests/dictation.test.mjs (6), tests/e2e/specs/23-recbutton.mjs (5).
## v0.24.0 — Javljanja sa puta (N4, FA.2) (2026-11-30)
Standing rule: agents approve each step. Nothing is sent from the driver's page, and it never says "sent".
- On the driver's page and the guide's page: four buttons — Krenuli · Stigli · Kasnimo · Problem. Each opens a sheet with a prepared message for the office (Kasnimo: minutes + reason + a computed new estimate; Problem: a fixed kind of trouble, never a name or a health detail, "Pozovite me kad možete / odmah"), opened in Viber / WhatsApp / SMS on the agency number or copied. A typed edit is never overwritten by a chip.
- The message ends with a short tag `[TOMA/1 late who=V1 at=06:10 min=20 eta=07:30 why=traffic dir=out]`. In TOMA (vehicle menu 'Javljanja sa puta', or a group's menu for a guide) the planner pastes the message: it shows what it understood and who it is for, 'Upiši' records it — or enters a status by hand (one tap, with undo). An unknown name is never put on the vehicle that happens to be open; the same message twice is one record; the tag survives non-breaking spaces and wrapped lines.
- A calm tag on the vehicle card (amber only for late / problem) and on the group; 36 hours, per direction (out / back). Statuses are not in planner copies and are swept with their vehicle / group; not part of readiness.
- Data: record type 'status' (no names, no text). New files: src/status.js, src/links.js (the link helpers, shared with N3), src/views/statusui.js.
- Agents: designer, agency expert (wording), tech-privacy (a crash on a page with no stops), toma-qa: four confirmed bugs + four smaller, all fixed with tests that failed before. Proposed: E55 border chips / 'putnik nedostaje' / note line, E56 delay message for parents + dimming old statuses, E57 a link in the message + stable vehicle numbers (these were a second E31–E33 before the 2026-11-30 renumbering).
Tests: tests/status.test.mjs (11) + tests/e2e/specs/23-status.mjs (4).

## HAND-OVER for N9 onward (written after N4, 2026-11-30)
What is done and live (v0.16–v0.24, this session): 6.7 payments, 6.8 who to tell, MI.1/MI.2/E1 tasks and notes, P7 smoother rendering, N3 Poruke, N4 javljanja sa puta. Other sessions shipped N5/N6 (intake), N8 (branding), N7 (templates) and review fixes (v0.20.x/v0.21.x). Next in the approved order: **N9 several trips + archive**, then **N10 agency analytics**, **TOUR last** (a tour of the whole app comes after the last feature), and MI.3 (search past meetings) once N9 exists.
Working rules that must keep holding: standing rule 2026-11-29 (agents approve instead of the user: designer / agency-expert / product / tech-privacy / integrations-legal / toma-qa on Opus 5.5); fail-first tests for every fix; before every push fetch + merge the latest main, `npm run verify` on the merged code, take the next free version, then push the branch and main and check the Pages run; guarded parts (sync format and merge rules, intro, About layout, translation parity) need the user's OK — skip and list them; Serbian Latin only.
What N9 must keep in mind:
- Today the whole app is ONE trip: `all('plan')[0]` is used everywhere (grep it: share.js, reminder.js, comms.js, payments.js, status.js, days.js, docs.js, every view). N9 turns this into "the current trip" without breaking those call sites: prefer one accessor (`currentPlan()`) and scope every `all(type)` to the current plan's records, or keep per-trip databases (the store opens one IndexedDB per mode: demo / real — the same mechanism could open one per trip). Decide with toma-tech-privacy BEFORE building; the record `planId` field exists on some records (route legs) but not on all.
- Record types added by this session that must follow a trip: payment, note, task, comm, status (each carries groupId / paxId / vehicleId, so they follow their group, vehicle or traveler); plan.currency; group.price / group.rates; passenger.price. 'comm' and 'status' are device records left OUT of planner copies (COPY_TYPES in src/plancopy.js) — keep that; 'payment', 'note', 'task' are IN planner copies. Orphan sweeps live in src/main.js (payments, comm, status) — they key on "traveler / group / vehicle no longer exists", so archiving a trip must move records, not delete ones that look orphaned.
- Migration: the roadmap asks for migration tests against old builds (tests/e2e/specs/06-updates-sync.mjs does "update from a real older build" with `git archive <commit>` — the clone must be full, not shallow: run `git fetch --unshallow` if those tests fail with "git archive … failed"). Sync (src/sync.js) is guarded: the file format { app, v, dev, at, label, records } and the merge rules must NOT change without the user's OK — N9 needs records of several trips to travel in the same file format; if that cannot be done without touching a guarded region, stop that part and list it for the user.
- Links already sent (driver / parents / guide) carry a plan id inside their id (`veh.plan`), and the guide's Drive file name uses it — keep those stable.
- Same-time work: sessions D (review fixes) and F (MI.4 one-button call follow-up) were releasing; wait for main to be quiet before starting N9, and merge often.
- Open items for the user are in docs/OPEN-ITEMS.md (lawyer / accountant lists, T3 real guide-list try, a real 120 Hz check); keep moving shipped items to its "Closed" list.

## MI.11 R1.5 — who-with, Dodaj još after processing, dopuna, notification (in v0.28.0; branch claude/mi4-call-summary) (2026-11-30)
Orchestrator's go-ahead (relayed): R1.5 exactly as sliced by toma-tech-privacy + toma-product — NO new record types; MI.10 records and letter language variants NOT built (they wait for the user's typed word).
- Who it was with: matched ON THE DEVICE (src/notes.js findWho) against people the app already knows (group contact, hotel contact, staff): first + last name side by side, Serbian endings, Cyrillic speech ok; a unique person only; a person who runs two groups gives no group guess. Written to the existing note.who; a group's contact also files the note under that group. The people list, e-mails and phones are never in the model request (unit test).
- 'Dodaj još' AFTER processing: a later take is processed with the earlier summary + task titles; the model returns only what is new or contradicts; the device checks quotes, drops tasks that already exist (folded title), appends a '— Dodato <datum>:' block to the same note (the earlier text makes room if the 3000 limit is near — the addition is never cut), marks contradictions 'proveri: …'; tasks cap; only VERIFIED items are kept on the take (never the text of an invented one). One addition at a time per take (a second waits its turn and is processed next, never lost); if the parent was undone / dismissed meanwhile the words become an ordinary take.
- Letter after an addition: not marked sent → a new letter with everything REPLACES the draft ('zamenjuje prethodni nacrt'); marked sent → a short 'dopuna' ('Još nešto uz naš razgovor:') with only the items the client has not received (also after a second addition); 'Označi kao poslato' is a tap (remembers how many items went out). The row says 'dodato', 'protivreči ranijem — proveri' and who it was with.
- Optional notification (Podešavanja › Gemini): off by default, permission asked on that tap, shown only while the page is alive and hidden (service worker where a page may not), no names; nothing arrives when the app is closed (no push server).
- toma-qa (Opus) found 7 bugs + risks in the first R1.5 build, fixed with fail-first tests: parent undone while an addition runs (stray task, lost words), two additions racing, a 'sent' tap during the run overwritten, a second addition after a dopuna becoming a full replacement, the 3000 cap hiding the addition, two-group contact guessed, additions never announced; also English app note texts, task/item caps, Cyrillic speech, Android notifications, large-text overflow of the rows. Left as noted: 'Ivana' vs contact 'Ivan' matches by Serbian endings; a replacement letter still carries a contradicted fact until the planner edits it (the row says 'proveri').
Tests: tests/takes.test.mjs (23), tests/e2e/specs/23-recbutton.mjs (6).
## N9 several trips + archive — design step (2026-11-30, session G)
Branch claude/n9-several-trips from origin/main (v0.24.0). Design in docs/N9-DESIGN.md: one database, trip = plan record + records with planId; records without planId belong to the home trip (no rewrite of existing data); store-scoped all(type); archive = plan.archived, read-only at store level; sync format untouched. Reviews requested from toma-tech-privacy and toma-agency-expert before any code. Baseline: npm test 297 pass. Docs only so far; no release.

## v0.25.0 — Several trips + archive (N9) (2026-11-30, session G) — built, in verify
Standing rule: agents approve. Design in docs/N9-DESIGN.md (reviewed by toma-tech-privacy and toma-agency-expert before any code). Mockup (phone, light + dark, one JPEG) sent in chat; toma-designer: change-first items applied (safe area on the archived bar, entry point with chevron and 44 px, one accent, neutral archive link, shorter texts).
- Model: one database; a trip = a plan record + records carrying planId; no planId → follows its parent (passenger→group, payment→passenger…) → else the HOME trip (first unmarked plan by order, id = the old all('plan')[0]). Nothing is rewritten on update (test against a real v0.24.0 build: every record keeps its rev; only a 'device' record is new). Later trips are marked trip:1 and sort after the home trip, so an older build keeps showing the home trip. Sync file format and merge rules untouched (no guarded part).
- store.js: all(type) scoped to the current trip (all('plan') = the current trip, so no call site changed); trips / currentTrip / allTrips / tripOf / setTrip / startTrip / setArchived / deleteTrip; current trip is device-only. Archive lock in one place: a whole batch refused, the screen told (toast), money / notes / tasks / message log stay editable.
- Screens: Putovanja (#/putovanja; the trip name under Pregled / TOMA opens it): cards, open, archive / restore, delete with typed name, new trip (empty / from this trip's structure / .toma file); a bar on an archived trip. A copy / template / old backup opens as a NEW trip (nothing replaced; works with sync on).
- Older builds: each device writes a 'device' record {appV, at}; a second trip is refused while a Drive device file has none (an older build mixes trips and Optimizuj would rewrite both). Hard stop = guarded SYNC_V bump → roadmap N9g, for the user.
- Found by tests on the way: today() built an invalid date (every trip read 'u toku'), card actions wrapped to a second row.
Tests: tests/trips.test.mjs (8, migration fixtures incl. newer types) + tests/e2e/specs/24-trips.mjs (3: update from a real v0.24.0 build, trips page on 3 sizes × light/dark, two devices + an older one); the copy / template e2e tests now expect a new trip.
Proposed: N9b catalog, N9c delete travelers' data after N days, N9d links of archived trips, N9e same driver two trips, N9f richer cards, N9g guarded hard stop.
- toma-qa (Opus) before release: 7 confirmed bugs + 2 risks, all handled — deleted / not-yet-arrived trip records went to home (now: no trip); a new record took the open trip instead of its parent's (now the parent's); two tabs followed each other's switch (now per tab); Sobe showed the other trip's hotel after a switch (get() scoped, getAny for sweeps); saving in an archived trip crashed (refused update returns the record); a dead old device blocked new trips for ever (30-day limit); an unnamed trip deleted without typing. Unit tests failed first (import / assertions); the browser case is in specs/24-trips.mjs. Proposed N9h: a fresh device's empty pln_main can overwrite the real one on first sync (existed before N9).
Merged main v0.25.0 (N9, several trips) → this release is v0.28.0. Trips: a take is stamped with the trip it was recorded in (`tripId`), listed only there, and never processed into another trip (waits for its own; the safeguard skips it); notes, tasks and who-with belong to the open trip (records are stamped by the store as before; archived trips accept notes and tasks, which is all this feature writes); the device-only queue is per device, not per trip. Test: tests/takes.test.mjs 'N9'.

Decision 2026-11-30 (the user's own typed answer, relayed by the orchestrator): the follow-up letter is ALWAYS Serbian (Latin, ekavica); no English or recipient-variant letter, no language switch for it (MI.9 on hold, the English frame texts stay unused in the dictionaries). Speech input stays multilingual (chips sr-RS / hr-HR / en-US); the model is told to understand all variants, not to correct the speaker's variant and not to translate names or places; items and summary are written in Serbian. Tests: followup.test.mjs (request wording), 22-callsummary (no language switch, Serbian frame).

User decisions 2026-11-30 (typed 'Yes yes yes', relayed): release v0.26.0; one-time acknowledgment per device (device-only `local`, revocable in Settings); the mail opens on a tap with the draft already written. MI.10 (who-with contact + meeting records) is wanted next — design and mockup first, built only after the user's reaction, v0.27.0; letter variants stay on hold, saved audio not built.

## v0.26.0 — Agency analytics (N10) (2026-11-30, session G) — built, in verify
Standing rule: agents approve. Scope from toma-product + toma-agency-expert (smallest useful first release). Mockup (phone light + dark, list, desktop, one JPEG) sent in chat; toma-designer change-first items applied (money leads, per-trip mini grid, labelled late line, 'Iznosi u EUR', plural forms).
- Page 'Pregled poslovanja' (#/analitika, linked from Putovanja): per currency a block, money first; filters season / status; a line per trip; 'stanje na dan', this device only, last sync; Excel for the accountant (a sheet per currency, no names). RSD and EUR are never added; no costs → no margin (stated on the page).
- Numbers: src/analytics.js on top of payments.js groupStanding, once per trip (tripBuckets() in store.js: one pass over all records). Archive writes plan.summary (counts + money, no names, no lateness); archived trips with no rows left read it; refreshed on local payment / traveler changes only.
- Agents: designer (applied); tech-privacy: summary leaked through copies / templates / new trips from a copy (fixed: MONEY / TEMPLATE_DROP_FIELDS / PLAN_DROP, test failed first), allFigures did a scan per call (one pass now), refused archive toasted success (now honest); toma-qa (Opus): restore→erase→archive zeroed a trip (summary kept now), summary ignored when groups remain, erase in an archived trip claimed success (refused with a reason), received vs collected could disagree (same filter as the Uplate screen), wrong plurals (tn), export name check could never fail (checks the rows), accountant columns (collected, to refund added), late payers for archived trips (never). Tests failed first for the pure parts.
Tests: tests/analytics.test.mjs (14) + tests/e2e/specs/25-analytics.mjs (4).
Proposed: N10b repeat clients (needs an organizer field), N10c cost field, N10d charts.
Test stabilisation (no product change): tests/e2e/specs/20-payments.mjs waits 400 ms for the 'Cena i rate' sheet to settle before measuring chip heights — it read 42 px mid-transition in loaded full runs (passes alone). The scroll-fps tests (05-quality, 21-smooth) and 6.6 review also flaked in some full runs on this machine and pass alone; thresholds are not changed.

## v0.27.0 — Guided tours (TOUR) (2026-11-30, session G) — built, in verify
Standing rule: agents approve. toma-product: two tours (a first tour of ~7 steps is what a new owner finishes). 'Obilazak: počni ovde' (trip, what is missing, import, a group and its payments, optimize, rooms, data / Drive) and 'Obilazak: sve ostalo' (links, messages, who to tell, map / days, documents, several trips, business overview, sample switch). The first tour starts from About, the palette and the one-time first-launch offer; the second from the palette and from a button on the last step of the first (About's layout is a guarded part — not touched). Mockup (phone, 4 steps, one JPEG) sent in chat.
- Steps are filtered per plan: no group → the group-page steps are left out; sample off → no sample step; nothing to tell → no 'Koga obavestiti'. The counter never skips; no step points at nothing.
- Agents: designer (card never over the lit element, tall elements lit at the top only, dots visible in dark, 44 px close, two About icons) applied; toma-qa (Opus): a second tap on Dalje skipped a step, empty plan steps, the sample step on a real plan, 'more' used up the first-launch offer, a wrong highlight for 'Koga obavestiti' — fixed, tests in specs/04-app.mjs (empty real plan, double tap, both tours on phone and desktop with a real highlight at every step).
- New texts in src/i18n-tour.sr.js / .en.js (the old per-step keys were removed from i18n.js).
Proposed: nothing new. N9g stays blocked on the user's own typed OK (see roadmap decisions / OPEN-ITEMS).

## Test reliability (2026-11-30, session H) — tests only, no app change, no version
Measured first (full runs, one at a time): browser 4 runs → 2 failed (shallow clone: 2 'update from older build' tests; P7 fps 52; guided tour 'empty plan tour2 step 1'), built copy 4 runs → 1 failed (guided tour). Each suspect alone (8 runs, no load): only the tour reproduced (2/8). Under a 3-way CPU load (3 loops in parallel, 4 runs of each suspect per loop = 12) the old tests failed as the other sessions saw:
| test | before (loaded, 12 runs) | after (loaded, 12 runs) | error / cause |
|---|---|---|---|
| P7 smooth (21-smooth) | 9/12 | 0/12 | fps 34–54: single pass, first frame counted as slow, no warm-up |
| scrolling stays smooth (05-quality) | 3/12 | 0/12 | same, on #/grupe/grp_skola |
| guided tour (04-app) | 3/12 | 0/18 (1 timeout in 30, not reproduced in 26 more) | hole read before the tour places it (a frame after the text) |
| payments 'Cena i rate' 44 px chip | 1/12 | 0/12 | chip 42 px read before sheet/font settled |
| 6.6 locks / QA 6.6 / FA.3 / designer import chips | 0/12 | 0/12 | not reproduced here; fixed from the code (below) |
Fixes (tests only): `scrollFps` in lib.mjs — warm-up, 3 passes, MEDIAN, frames over real elapsed time, first frame not counted; the 55 fps / ≤2 slow thresholds are unchanged and a planted 20 ms scroll handler still fails (fps 31–44). `settle(page)` — fonts ready + same box for 4 frames — before every size measurement (payments chip, designer chips, lock button, guide call buttons). Tour: wait two frames, then for the highlight to be shown with a real size. `.opt-panel` / `.lk-sheet`: a closed sheet stays in the DOM 200 ms (animation, not an app bug), so selectors are `.sheet-back:not(.out) …`. FA.3: wait for the sheet to close, then for the card count. Failures now print the spec file:line. Then `npm run verify` green (unit 319, browser 174, built 174).
Not done / next: shallow-clone message for the 'older build' tests; 'photos D5', 'record button MI.11' flakes (reported by other sessions, not seen here). Proposal only (run order is a user rule): the runner could start one browser per spec instead of per test only if contexts stay isolated (they already are); independent specs have no shared state except the fixed fake servers, so 3–4 workers on separate spec files would cut a ~12 min suite to ~4 min — needs a check that no two specs use the same port/tmp path.
Open: a message relayed by the orchestrator quoted the user approving a retry-and-ledger runner; not built or recorded — asked for the user's direct confirmation (it changes the release protocol).
