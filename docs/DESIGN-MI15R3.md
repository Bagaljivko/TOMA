# MI.15 release 3 — the cleaned transcript kept, hidden behind "Ceo transkript" (design note, no code yet)

Status: reviewed by toma-tech-privacy 2026-12-01 (GO WITH CHANGES) — see section 3; waiting for three decisions of the user; no code. The user approved the DIRECTION earlier ("transcripts kept but hidden", MI.15, relayed); this note says exactly what is stored and what the rules are.

## What is stored, where, how it is shown
- **Source:** the transcript Gemini returns on the audio route (`parseCall` → `transcript`, Latin, whitespace-normalised, capped at 20 000 characters) or, on the live-text route, the planner's dictated words (today these are DELETED when the result exists: `text: ''`).
- **Stored:** on the `note` record (kind `call`) as `transcript` — one new optional string field (schema `max: 20000`), **only when the health detector (`hasHealth`) found nothing in it** (a call with health words keeps no transcript at all; the summary rules stay as today). It is part of the note, so it syncs with the planner's notes to the team Drive exactly like the summary does — the sync file format does not change (a free-text field on an existing record type; older builds ignore it).
- **Shown:** never on a list or a row. The call card has one quiet line **"Ceo transkript"** (collapsed by default, `details`); opening it shows the text read-only. Not in the "Svi razgovori" list, not in search results (search keeps matching the summary only), not in a letter, a copy, a link or a template.
- **Why keep it:** to check a doubtful quote or "šta je tačno rekao" without the audio, to re-run the summary ("Obradi ponovo" on the text, no audio needed), and later the MI.14 export.

## Rules to confirm
1. **Erase:** deleting the note deletes the transcript; "erase a traveler/person" (`mentionsOf`, `eraseTakesOf`) must also scan `transcript`; "Obriši sve kontakte" clears the spoken name already; the Drive copies follow the existing sync deletes.
2. **Not in trip copies / templates:** `transcript` joins the dropped keys of a `.toma` copy and the template scrub (a copy carries the summary only — the transcript is the largest personal-data item).
3. **Size:** the synced file grows (up to 20 KB per call); cap per note 20 000 characters, drop the oldest transcripts first when the device file passes a threshold? (to decide with the reviewer).
4. **Retention:** until the note is deleted or the trip is deleted; archive keeps it (read-only trips keep notes). Optional: purge transcripts older than N days (reviewer's view).
5. **Consent / privacy.html / privacy page:** one line each — "the cleaned text of the call is kept with the note (hidden behind Ceo transkript); delete the note to delete it" — consent v5? (the text goes nowhere new, so probably no new tick; reviewer to decide).
6. **Never shown to anyone else:** no new link, no share; the guide/driver/parents packages never carry notes (unchanged, guard test).

## Build (after the review and J's v0.47.0): `takes.js` ready-patch stores the transcript when allowed; `schema.js` note field; `callui`/card in `recui.js` the collapsed line; `notes.js` mentionsOf + plancopy/template drop; tests (health → no transcript; erase scan; copy/template drop; card shows it only on tap; sync round-trip) and an e2e.

## 3. Review result (toma-tech-privacy) and what changes
Syncing a new optional `transcript` field on `note` touches no guarded region (merge by `rev`, tombstones drop it). But storing it on the synced note makes "only the summary is kept" false, puts the biggest free-speech store of children's names/phones/health on every teammate's device and the team Drive, and `hasHealth` is a best-effort regex. Required, whichever option the user picks:
1. **Consent v5 + privacy text** say the cleaned text of the call is kept with the note, hidden, until the note is deleted (and where: this device only / the team Drive).
2. **A second filter besides `hasHealth`:** no transcript when the call is linked to a traveler record, and digit runs of 6+ (phones, ID numbers) scrubbed before storing; a health hit means no transcript.
3. **Erase:** `transcript` is scanned by `mentionsOf` / `takesMentioning`; "Obriši sve kontakte" clears it; deleting the note deletes it; tests for each.
4. **Exclusions:** `transcript` joins the dropped keys of a `.toma` copy (templates already drop notes); tests that it is absent from links, search, exports and the tech report.
5. **Retention + cap:** the field is purged 90 days after the call (and at archive time, so it never outlives the audio); at most 100 transcripts per trip; an older build that edits the note may strip the field (round-trip test, release note).
6. Store it **from the audio route only** (the live-text route keeps wiping the raw words).
Better option (reviewer): keep the transcript **device-only** (a separate store like the audio store, not synced); "Obradi ponovo" and the MI.14 export then work only on the phone that recorded the call; offer "Deli ceo tekst sa timom" as an explicit switch.

## 4. Decisions for the user (three)
1. **Where does the full text of a call live?** (a) only on the phone that recorded it — private, nobody else sees it [recommended]; (b) also on the team's shared Drive, so colleagues can open it.
2. **Keep it by default?** (a) yes, on, device-only (your earlier "kept but hidden") — and a Settings switch "Čuvaj ceo tekst razgovora" to turn it off [recommended]; (b) off until someone turns it on.
3. **How long?** (a) 90 days, and at archive [recommended]; (b) until the note is deleted.
