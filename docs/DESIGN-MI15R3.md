# MI.15 release 3 — the cleaned transcript kept, hidden behind "Ceo transkript" (design note, no code yet)

Status: DRAFT 2026-12-01 for toma-tech-privacy. The user approved the DIRECTION earlier ("transcripts kept but hidden", MI.15, relayed); this note says exactly what is stored and what the rules are.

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
