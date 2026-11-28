# TOMA — work plan (from 2026-11-28)

> **Order approved 2026-11-28 (user):** after 3b come documents & exports (5.2, 5.3, 6.1, 6.2), then Trip Health (N1), then
> data handling & consent (N2); everything else keeps the order below; new items N3–N10 follow. The live, ordered list with
> decisions is `.toma/roadmap.json`. Nothing below was deleted or rewritten.

**In short:**
- Start with **Phase 1**, the blockers: about 1–2 sessions. Without these fixes, an agency can't plan a real trip with its own data.
- **Phase 2** is about 10 minutes of work for you in Google Cloud.
- Then **sharing (step 12)**, then **hotel and place lookup online**, then the expert's bigger features.
- **Before I start, please answer the 5 questions just below.** Nothing has been built yet.

Every step follows the release protocol:
- tests that fail on the old code first
- `npm run verify` (three suites, one at a time)
- push, deploy check, a one-line report, PROGRESS.md
- mockups first for anything visual

Effort: **S** = a few hours, **M** = about a day, **L** = several days.

---

## Questions for you first

1. **Mockups to approve** (I'll send them first):
   - the trip details sheet (1.1)
   - the "Mesta polaska" tab and place pin (1.3)
   - the driver sheet and viewer (3a)
   - the lookup review sheet (4.2)
   - the printed lists (5.2)
2. **Google API key in `src/config.js`.** The receiver of a Drive share needs a browser API key. This kind of key is always visible in the page, by design. It's made safe by restricting it to the Drive API and to the TOMA web address, so it can't be used anywhere else. Is it OK to commit it there? (It's not a password; the sign-in still protects your files.)
3. **Outside lookups.** Searching for a place or hotel sends only the typed text (for example "Slavija, Beograd" or "Hotel Palisad Zlatibor"):
   - to **OpenStreetMap**, which is free and needs no account
   - and, to fill gaps, to **Google through your Gemini key**
   No traveler data is ever sent. OK?
4. **Rules to confirm**: please check these or point me to the source. The expert flagged them as "as I recall":
   - **Tourist tax** age bands: under 7 free, 7–15 half price?
   - **eTurista** fields the hotels need.
   - **Driver hours** (AETR): 45-minute break after 4 h 30 of driving, 9 h a day.
   - **School-trip night-driving rules.**
   *Update 2026-11-28 (quick web check, still to confirm with an agency):*
   - **Tourist tax:** under 7 free, 7–15 pays 50% (news sources). The amount is set by each town (90–240 din a day from 15 Oct 2026). One source says school trips are exempt in Belgrade.
   - **eTurista:** the hotel registers its guests itself. The exact fields are in the official eTurista manual.
   - **Driver hours (AETR):** 45 min break after 4 h 30 (can be split 15 + 30), 9 h a day (10 h twice a week), 11 h daily rest.
   - **School-trip night driving:** no source found for a fixed ban.
   - **Answer (user, 2026-11-28):** assume the agency agrees — these values are the confirmed defaults (editable settings). Split break only as 15 then 30 min; 10 h days are a warning; no night-driving rule is built in.
   - **Decision:** all values become settings with these defaults, each marked "proveri" with its source, and an agency confirms them before Phase 6.
5. **Delete group**: should it really delete, with an "undo" for a few seconds? Today it only shows a placeholder. The other placeholder actions get hidden until they work.

---

## Phase 1 — Blockers (fix first) · release v0.5.1

What breaks today when an agency uses its own data instead of the sample:

| # | Fix | Why | Effort | Mockup |
|---|---|---|---|---|
| 1.1 | **Trip details editable**: name, dates, destination, agency, arrive-by time | A new plan has an empty date, so the Pregled header is blank. Arrive-by is fixed at 11:00 | S–M | yes (small sheet) |
| 1.2 | **Remove the hard-coded sample plan** (`pln_zlatibor`) | Rute subtitle is blank with real data; new groups get the sample plan's id | S | no |
| 1.3 | **Pickup places can be created**: a "Mesta polaska" tab in Profili, "+ new place" in the traveler form, and new places created during import. Location by map pin (search comes in Phase 4) | **The biggest blocker.** With real data, travelers have no pickup place, so routes silently skip them | M | yes |
| 1.4 | **Hotels need a real location**: no more default to Zlatibor; show "lokacija nije postavljena" until the pin is placed | Distances are silently wrong | S | in 1.3 mockup |
| 1.5 | **Unserved travelers say why**: no pickup place / no route at their stop / family bigger than any vehicle | Today they only show "no transport" | S | no |
| 1.6 | **Placeholders**: make delete group work (question 5), hide "new rule" and "exclude vehicle" until real | They look real but do nothing | S | no |
| 1.7 | **No empty phone link** in the group header | Tapping it does nothing | S | no |
| 1.8 | Fix the test counts in docs/TESTING.md (now 52 browser tests) | Housekeeping | S | no |

**Order:**
- Tonight: 1.2, 1.5, 1.6, 1.7, 1.8, with no visuals involved. In the same session I'll send the mockups for 1.1 and 1.3/1.4.
- After you approve the mockups: build 1.1, 1.3 and 1.4.
- Then one release.

**Tests:** for each item, a browser test that starts from **an empty app with real data, not the sample**, for example:
- import a list with unknown pickup places → places created → Optimizuj serves everyone
- the Pregled header shows the trip dates

---

## Phase 2 — Google API key (your part, about 10 minutes)

Only needed from **3c** (guide sharing through Drive). Phases 1, 3a and 3b don't need it, so this can happen any time before 3c.

1. Open **console.cloud.google.com** and pick the **same project** as TOMA's Google sign-in.
2. Go to **APIs & Services → Credentials → Create credentials → API key**.
3. **Edit the key:**
   - **Application restrictions**: Websites, then add `https://bagaljivko.github.io/TOMA/*` (and `http://127.0.0.1/*` for tests if you like).
   - **API restrictions**: restrict the key to **Google Drive API** only.
4. Send me the key. I'll put it in `src/config.js` if you agree (question 2).

On my side:
- Wire the key in, plus a test that it's only read from config.js.
- A test that shares are read with the key and never with your sign-in.

---

## Phase 3 — Sharing (step 12)

You chose all four audiences, both link/QR and Drive ("similar to MARLI, but super efficient"). Each audience gets **only the fields it needs**, from one shared package builder. The expert measured these sizes on the sample plan:

| Audience | Gets | How | Size |
|---|---|---|---|
| **Driver** | Vehicle, plate, stops with time and address, how many board where, first name + initial, phones of group leaders, guide and office | QR / link (works offline), checks Drive for updates | ~760 chars |
| **Travelers (parents)** | Dates, pickup place and time, hotel, agency phone, what to bring. **No personal data** | Link / QR on the printed notice | ~360 chars |
| **Guide** | Their group: names, rooms, stops, diet/health notes, parents' phones for minors | **Encrypted** Drive file only; can be revoked; expires | small link (~70 chars) |
| **Another planner** | Full copy (without your Gemini key or device settings), never merges into your own sync | Drive or a `.toma` file | ~9K chars |

### Steps

| # | Step | Effort | Mockup |
|---|---|---|---|
| 3a+ | *Added 2026-11-28 (user):* the driver sheet link carries the route — **"Pokreni celu rutu"** (Google Maps with every stop; longer routes split into parts), **Navigacija** on each stop (phone's own maps app), and **"Dodaj podsetnik u kalendar"** (calendar entry with a 30-minute alarm, all stops, times, phones and the route link; works offline, no server). A "driver" reminder message too. True push notifications need a server — not planned. | S | in 3a mockup |
| 3a | **Driver sheet**: package builder, light read-only viewer (no install, no Google account, works offline after first open), QR + link, print, Google Maps/Waze link per stop, tap list for counting heads, with a ready text message back to the office ("V1 Slavija 07:12 — 18/19, nedostaje: Petrović M.") | M–L | yes |
| 3b | **Traveler page**: one per group, QR for the printed notice | S–M | yes |
| 3c | **Guide share through Drive**: a "TOMA – deljeno" folder, file encrypted with a key that lives only in the link (Google stores only scrambled data), same link after updates, revoke = delete, expires return date + 3 days | M–L | small |
| 3d | **Planner copy**: Drive or `.toma` file, imported as a separate plan | M | small |

### Tests

- The traveler package contains no personal data.
- Driver/guide packages contain only their own fields.
- QR stays ≤ ~1,100 chars.
- An expired link wipes itself.
- A wrong key can't open a file.
- The viewer works offline.
- Updating keeps the same link.
- Revoking makes the link stop working.

**Privacy (ZZPL):** the minimum per audience, an expiry, Drive files encrypted, minors' data to the guide only.

---

## Phase 4 — Hotel and place lookup online (your new idea, thought through by the expert)

**How it works:**
1. Type the hotel's name.
2. Pick it from a few suggestions on the map and drag the pin if needed.
3. TOMA fills in what's known online.
4. A **review sheet** shows each field with its source ("OSM", a web link, or "uneto ručno") and a tick box. You keep what you want.

**Where the data comes from:**
- **OpenStreetMap** (free): location, address, stars, phone, website.
- **Gemini with Google Search**, using your existing key: fills only the fields still empty (check-in/out, email, description). **Every value comes with a source link.**
- **Wikimedia Commons**: a free photo with its author credit.

**Hard rules against made-up data:**
- **Location never comes from AI**: only from OpenStreetMap or your pin.
- A phone number or email is shown only if it's well-formed and has a source.
- If a value isn't found, it says "nije pronađeno", never a guess.
- If two sources disagree, both are shown and you choose.
- Names are always in **Serbian Latin**: OSM's Latin name if there is one, otherwise converted from Cyrillic.
- Offline, the button is turned off: "Nema mreže — unesi ručno".

**Not reliably online:** room types, allotments, contract prices. Booking-site prices are retail, not agency rates. Instead, enter them by hand, or **read the hotel's offer PDF** with the Gemini import TOMA already has.

| # | Step | Effort |
|---|---|---|
| 4.1 | **Place search**: "Slavija, Beograd" → pin, adjust. When importing, unknown pickup places are looked up in a batch with a progress bar (1 per second, OpenStreetMap's rule) and remembered on the device | S–M |
| 4.2 | **Hotel from OpenStreetMap** + review sheet with sources | M |
| 4.3 | **Gemini web gap-fill** with source links | M |
| 4.4 | **Free photo** from Commons with credits | S |

**Tests:**
- Every outside call is faked in tests; any real call fails the test.
- Recorded cases: Cyrillic names, no results, "too many requests", an AI answer with no source (must become "nije pronađeno"), disagreeing sources.
- Unit tests for the Cyrillic → Latin conversion, phone/email checks, field merge and the 1-per-second queue.

---

## Phase 5 — Quick wins (≤ 1 day each, can be slotted between bigger steps)

| # | What | Effort |
|---|---|---|
| 5.1 | Google Maps / Waze link on every stop and hotel | S |
| 5.2 | **Print**: a vehicle's stop list, a hotel's rooming list (clean paper layout) | S–M, mockup |
| 5.3 | **CSV export** of passenger and rooming lists | S |
| 5.4 | **Kitchen counts** per hotel (vegetarian / allergies, from existing tags) | S |
| 5.5 | **Reminder message** per group, the day before: time, place, plate, guide's phone. Copy, or send by Viber / WhatsApp / SMS | S |

---

## Phase 6 — The expert's bigger features, in order

| # | Feature | Why it matters | Effort |
|---|---|---|---|
| 6.1 | **Minors and emergencies**: date of birth, ID number, parent's phone, health/diet | On a school trip the parent's phone is the most important field; needed by the documents | S–M |
| 6.2 | **Documents**: bus passenger list (border/police), rooming list in hotel format with tourist-tax age bands and eTurista fields, kitchen list | Agencies print these for every trip | M |
| 6.3 | **Room allotments** ("10× DBL, 6× TRPL" before names exist) | That's how hotels confirm rooms | M |
| 6.4 | **Return trip and multi-day plans** (the way home, day trips like Sirogojno or Šargan Eight) | Today it's outbound only | L |
| 6.5 | **Driver-hours check** (AETR, school-trip rules) with warnings in "Šta traži pažnju" | Legal requirement | S–M |
| 6.6 | **Optimizer locks**: pin a vehicle, driver or stop order, earliest pickup | Optimizuj currently overwrites manual changes | M |
| 6.7 | **Payments**: price, paid, balance, due date; "unpaid" on Pregled | Daily agency work | M |
| 6.8 | **Change tracking, "who to tell"**: after sharing, list affected drivers, guides and parents with ready messages | Builds on Phase 3 | M |

---

## Phase 7 — Smoother on 120 Hz screens (after step 12, as you asked)

- Animations and scrolling follow the screen's own refresh rate.
- Only "cheap" visual changes (moving and fading, no re-layout), and long lists drawn only where visible.
- **Nothing heavier for old phones.**
- Measured by the existing smoothness tests on a 6× slower phone, plus a high-refresh check.

---

## Suggested schedule

| Session | Work |
|---|---|
| **Tonight / tomorrow morning** | Phase 1 non-visual fixes (1.2, 1.5–1.8) + mockups for 1.1 and 1.3 |
| Next | 1.1, 1.3, 1.4 after mockup OK → release v0.5.1 |
| Then | 4.1 place search (makes 1.3 fast to use) + quick wins 5.1, 5.5 |
| Then | Phase 3a driver sheet (mockup first) → 3b traveler page |
| When the API key is in | 3c guide share → 3d planner copy |
| Then | 4.2–4.4 hotel lookup, 5.2–5.4, then Phase 6 in order, Phase 7 after step 12 |
