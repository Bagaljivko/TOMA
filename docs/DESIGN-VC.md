# VC — "record and leave": the salesperson's own Apps Script (design note, no code yet)

Status: DRAFT for review by toma-tech-privacy, toma-integrations-legal and toma-ux (2026-12-01). Gmail only until an agency beta (user decision 2026-11-30). Free Gemini key for now (user).

## 1. What the person experiences (as little input as possible)
1. Reci Tomi → record → **Gotovo**. Nothing else to answer: no "who", no "obradi", no waiting. The phone can be closed or offline.
2. Later (5–10 minutes) a **"Spremno"** row appears in Reci Tomi (the same calm row as today): who · when · one-line gist. The e-mail is already a **draft in the person's own Gmail Drafts**, and a **reminder is in their Calendar** ("javi se Marku Petroviću"). Nothing is ever sent by TOMA or the script.
3. Everything the app already does on the phone (verified quotes, tasks from promises, health detector, glossary, call card) stays: the phone applies the script's result through the same verified pipeline.

## 2. The parts
- **Phone (TOMA):** after Gotovo the clip is uploaded to the person's own Drive `TOMA/Snimci` (VA, already built) together with a small **job file** created by TOMA (`appProperties.state = pending`, trip, group, language, glossary words — never travelers' names). Offline: the upload waits (VA queue).
- **The script (Google Apps Script, the person's own account, time trigger every 5–10 min):** for each pending job it reads the audio, calls Gemini with the person's own key (same request as the phone's VB route, same JSON schema), runs the **same checks as the app** (quote verification, health detector, glossary) and then: `GmailApp.createDraft` (never `send`), `CalendarApp` reminder, and writes the result **into the job file** (state `done`, cleaned transcript, items, draft id, event id).
- **Why the job file:** TOMA's Drive scope (`drive.file`) only sees files TOMA created; a result file made by the script would be invisible. A file TOMA created stays readable by TOMA even after the script updates it.
- **The script is generated, not hand-written twice:** `scripts/build-script.mjs` produces `tools/toma-script.gs` from `src/followup.js` (+ the health detector), and a unit test fails if the generated file differs from the sources — the app and the script can never drift apart on what counts as "health", "verified" or "a promise".
- **Setup (once per person, ~10 minutes, guided in the app):** copy the script from a link, paste the Gemini key into the script's private settings, press "Run" once and accept Google's permission screen (for a personal script Google shows "unverified app" → Advanced → continue), add the 5-minute trigger. A one-hour **VT test** by the user (planned) checks exactly this screen, audio formats and Serbian quality before any code.

## 3. Privacy and safety rules (to be confirmed by the reviews)
- Each salesperson runs the script **in their own Google account**: drafts land in their own Gmail; no one reads another person's mail; no TOMA server exists.
- **Scopes:** Gmail `gmail.compose` (create drafts — this scope technically also allows sending: "never auto-send" is enforced by the script's code, which has no `send` call, and by the script being short and readable; an honest line says so), Calendar events, Drive (to read the audio in the person's own folder). All three are "sensitive/restricted" scopes for a *published* app — avoided because the script is the person's own, not a published app.
- **Children's health** never leaves the phone / the script unfiltered: the same detector runs in the script; a call that mentions health is held (draft not created) and the row says why.
- **Retention:** audio stays until the trip is archived (decided for VA); the transcript in the job file is removed by the script once the phone has stored the result (or after 7 days); the Gmail draft and Calendar entry are the person's own, deleted by them.
- **Consent:** the existing single tick at key setup is extended (the audio and text go to Gemini by the person's own script, with their own key, from their own Drive); privacy.html and the consent text change and are asked again (consent v5).
- **Never in the script:** travelers' names, phones, health data; contacts' e-mails are used only for the draft's address (the phone passes the chosen contact's e-mail in the job file; the script never reads the address book).

## 4. Build order (after the decisions)
1. Phone: "leave" upload mode (job file + clip), "Spremno" from a result, tests with a fake Drive.
2. `build-script.mjs` + `tools/toma-script.gs` + drift test + the guided setup screen (texts sr/en).
3. Real-account smoke test by the user (VT is the dress rehearsal) and an agency beta.

## 5. Open questions (the decisions list for the user is in the orchestrator message)
