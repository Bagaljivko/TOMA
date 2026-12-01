# VC — "record and leave": the salesperson's own Apps Script (design note, no code yet)

Status: reviewed by toma-tech-privacy (GO WITH CHANGES), toma-integrations-legal (feasible, one legal blocker: the free Gemini key) and toma-ux (2026-12-01); the changes below are folded in. Nothing is built. Gmail only until an agency beta (user decision 2026-11-30). Free Gemini key for now (user).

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

## 5. Required changes from the reviews (all folded into the design)
**Safety (privacy):**
1. **The health rule cannot be enforced on audio by a text detector** (the sentence has already reached Gemini and Drive when the text is checked). So the control is not the detector: VC is allowed only with a paid / no-training Gemini key, the notice before recording stays ("ne pominji zdravlje i decu"), and when the detector fires the script **keeps nothing** — it deletes the audio and clears the transcript, creates no draft, and the row says only "Zadržano: pomenuto je zdravlje" (never the sentence). The detector stays best-effort (generated from `src/followup.js`, drift test).
2. **The job file is not trusted:** the script re-validates the address, the draft always starts with a visible "proveri primaoca" line, and the address comes only from the contact the person picked (never from the audio); the glossary and contact name are passed to Gemini as data, the draft body is the app's fixed frame + verified items; the script checks that the job's owner is the account the script runs under (`Session.getActiveUser`).
3. **No send, by test:** the generated script must contain no `.send`, `sendEmail` or `MailApp`; `oauthScopes` are pinned in `appsscript.json`; the setup text says plainly that the Gmail permission technically allows sending and that the script is short enough to read.
4. **Honest Drive scope:** the script touches only the `TOMA/Snimci` folder id, but the permission it asks for is wider than TOMA's own; the setup says so and how to revoke it (myaccount.google.com/permissions). The key lives in the script's private settings (readable by anyone with edit rights to the script or the account).
5. **Retention and erase:** the transcript is removed by the script once the phone stored the result and in any case after 7 days; the audio stays until the trip is archived (decided for VA; the lawyer may shorten it — see decision 4); erasing in the app writes a `delete` job the script executes (draft, calendar event, transcript). Gemini's own copy (Files API) is deleted by the script after use.
6. **Consent v5 and privacy.html** are rewritten: audio and text go to Gemini from the person's own script with their own key; the script (not the phone) writes a transcript into a job file and creates a Gmail draft and a Calendar event; the scopes, the "unverified app" screen, revocation, the 7 days and the free-tier warning are stated.

**Robustness (integrations):** Gemini inline audio is limited to 20 MB per request (a 14 MB clip is ~19 MB of base64): use the Files API; one job per run, a state machine `pending → processing(lockedAt) → done | failed` under `LockService`, a retry cap, a visible "nije uspelo" state; the trigger budget is 90 min/day on a consumer account (empty polls must take seconds); iPhone Safari records `audio/mp4`, which Gemini does not list — reuse the phone's 16 kHz WAV fallback (`toWav16k`) for those clips; one execution is capped at 6 minutes.

**Flow (UX):** (a) Gotovo never asks anything; one optional chip "Za koga je poziv?" (last / nearest contact pre-filled); no contact → a draft with an empty "Za", the reminder says "javi se klijentu"; an uncertain name match is one tap on the row ("Marko ili Marka?"), never a silent guess. (b) Setup is a **desktop checklist of 4 steps** with a Copy button and a tick each (open the script · paste the key · run once and allow · done — the script creates its own trigger), plus a **"Proveri" button** that uploads a 3-second test job and ticks when the script answers; on a phone the app says "Podešavanje se radi na računaru" with a drafted "Pošalji mi link". (c) States, one calm row each:

| State | Row | Action |
|---|---|---|
| recording | Snimam… | Gotovo |
| offline | Čeka vezu, sačuvano na telefonu | – |
| waiting for the script | Toma radi… biće gotovo za nekoliko minuta | – |
| ready | Spremno · Marko · danas · jedna rečenica | Otvori nacrt |
| held (health) | Zadržano: pomenuto je zdravlje | Pogledaj |
| failed | Nije uspelo. Snimak je sačuvan | Pokušaj opet |
| too long (> 20 min) | Toma još nije odgovorila | Proveri |

The card links to "Nacrt u Gmailu" and "Podsetnik u kalendaru" plus the tasks (no third place). Without the script the phone keeps today's flow unchanged; with it, "leave" becomes the default and "Obradi odmah ovde" stays in a menu.

## 6. Legal pointers (not legal advice; the lawyer hour decides)
Gemini's free tier uses content to improve Google products and people may read it; its terms say not to submit sensitive or personal information; the paid tier does not train on data and has a data-processing addendum; the service is 18+. A client call recorded and stored in a salesperson's personal Google account raises: recording consent (a spoken "snimam radi beleški" line is the cheap safeguard), who is the controller (the agency, probably), and children's data. Not found: any Apps Script or Gemini term forbidding this pattern. Facts checked: trigger limits 90 min/day (consumer) / 6 h (Workspace), 6 min per execution, UrlFetch 50 MB, Script Properties 9 KB per value, `gmail.compose` is the draft scope and is "manage drafts **and send** emails" (no draft-only scope exists).

## 7. Decisions for the user (at most four — see the orchestrator message)
1. **Whose Google account runs the script?** Recommended: each salesperson's own for now; for an agency beta, one agency-owned account per person (the agency controls the data) — never one shared mailbox.
2. **A paid Gemini key for this feature?** Recommended: yes, required for real client calls (a few euros a month); the free key stays for text-only testing. Google's terms bar personal data on the free tier and people may read it.
3. **When a child's health is mentioned, the script keeps nothing?** Recommended: yes — it deletes the audio and transcript, makes no draft, and tells the person (no sentence shown).
4. **How long does the audio stay?** Recommended: 30 days after the notes are made (the lawyer hour may change it), not "until the trip is archived".

Before any code: the user's one-hour **VT** test (a Workspace test account too, a paid-key call with an iPhone clip) and the lawyer hour (recording consent, controller, children's data).
