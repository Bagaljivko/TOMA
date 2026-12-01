# Design note: V1, field notes for the guide ("Beleške sa puta")

Status: DRAFT for review, 2026-12-01. Nothing is built. Evaluation basis: `docs/EVALUATION-VOICE.md` (section 5 and the V1 additions of section 6). Session K.
Owner decision still open (EVALUATION-VOICE section 10, point 4): the shape of V1. This note proposes one; the go/no-go is the owner's.

## 1. What the guide records (three things, in this order of build)

1. **Head count** (extends the existing count sheet and FA.1/FA.3). Buttons first: "svi su tu", "+1 / -1", a number pad. Saying "trideset sedam, fali dvoje" is only a shortcut that fills the same fields; it is never trusted without the guide reading the number.
2. **Incident** (extends FA.2 "Problem"). A kind of trouble by chip (kvar, kašnjenje, saobraćajna, zdravlje, drugo; the same list as `PROBLEMS`) plus optional free text, typed or dictated. The default text never contains a child's name together with an illness.
3. **Note** (new): a free sentence for the office ("hotel nema doručak za troje", "putnica ostala u Nišu"). Typed or dictated.

## 2. Where it lives

- **On the guide's phone only**, in `local` under `view-notes-<key>` (the same pattern as `view-count-<key>`, `view-chk-<key>`). Not synced, in no link, no planner copy. It is wiped by the existing `wipe(key)` when the plan expires (return date + 3 days) or is revoked, so the notes cannot outlive the child data that is on the same page.
- A note is `{ id, kind: 'count'|'incident'|'note', text, at, n?, of?, stop?, state: 'draft'|'saved'|'told' }`. Capped (60 notes, 600 characters each).
- **No audio is ever stored.** Dictation yields text; the text is editable and nothing is saved until the guide taps "Sačuvaj".
- No Gemini, no key, no account on this page. There is no summarising step: the words are the guide's own.

## 3. Offline

- Counts and typed notes work with no signal (everything is already on the phone; the page is already cached).
- **Dictation does not work offline** (browser speech is cloud, EVALUATION-VOICE section 5). The page detects `navigator.onLine === false` and the engine's `network` error, says so in one line, and opens the typing field with the text so far kept. This is tested with airplane mode (fake engine in the browser test).
- The queue is a list of "Nije javljeno" notes. Reporting (below) needs a message app, which on a phone works as soon as there is signal; the guide can send later. Nothing auto-retries and nothing is ever shown as "sent": a note becomes "Javljeno" only when the guide taps that (same rule as FA.2: the page cannot know).

## 4. How it reaches the planner (no server)

Same channel as FA.2, no new infrastructure:

1. The guide taps "Javi kancelariji" on a note or on the list. A prepared message opens in Viber / WhatsApp / SMS / Copy (the existing `sendLinks` and `menu`), addressed to the agency phone in the package (`pkg.ap`).
2. The message is readable text (the note) and ends with the tag line `[TOMA/1 note who=<group> at=HH:MM kind=count|incident|note ...]`. Counts add `n=37 of=40 stop=<n>`; an incident adds `why=<kind of trouble>`. The tag carries only letters, digits, `_`, `-` (the existing `clean`), never free text; the free text is the readable body above the tag.
3. The planner pastes it into the existing "Javljanja" sheet (`statusPlannerSheet`). `parseStatus` is extended for the new kinds; the planner confirms; TOMA saves a **note record** `{ kind: 'field', text, who, groupId, at }` through `store.create` (id, createdBy, rev kept), shown in the group's notes as "Sa terena". Unknown group names stay unknown (existing `matchWho` rule). Counts and incidents are also surfaced on the group like the existing status tags, as hints only, never in the readiness score.
4. Nothing from the guide is ever applied to the plan without the planner's confirm tap.

Open for the guard check: a new note kind `field` does not touch the sync file format or merge rules (`note` is already a record type with a `kind` field). I would still run the guard tests; if they flag it I stop and ask for the owner's OK.

## 5. Privacy

- Data classes: head counts are not personal. Incident and note text can name a child, a parent or an illness (health data of a minor). Therefore: (a) the incident default is a type chip, not text; (b) the entry field says in one line "ne upisuj ime deteta i bolest, pozovi kancelariju" (the same stance as the status "problem" hint); (c) text is shown before saving and before sending.
- **Dictation tick, every time, before the first word:** names who receives the sound (Google for Chrome / Edge, Apple for Safari; Firefox has no dictation, so typing only) and repeats the ban on children's health data. Reuses `audioRecipient()` and the existing tick wording (`cs.voiceTick`), without forking `dictation.js`. The word Google appears only here, as the consent text requires; the rest of the flow says "diktiraj".
- Transport: Viber / WhatsApp / SMS are the guide's own apps (as in FA.2). The text then sits in a chat on two phones. The tick text says so; a child's name and illness are not suggested in any default.
- Retention: on the guide's phone until the plan is wiped; in the planner's app as a normal note (the planner's existing note delete and "erase everywhere" paths must be checked to reach `field` notes; this is a review point).
- The planner's phone number is already in the package (`pkg.ap`); no new field enters the link. No new data in links, so no change to the size budget of the guide's file.

## 6. Reuse, no forks

- `src/dictation.js` as is: `createDictation`, `audioRecipient`, `appendSpoken`, `flagsIn` (numbers and "pola tri" shown as "proveri" chips). The viewer imports it; it is already in the service worker shell. F owns the voice code; if the viewer needs a change there I ask F first.
- `src/takes.js` is the planner's own recap queue ("Reci Tomi"). It is **not** reused for the guide: takes are processed by Gemini and kept for the planner; the guide has no key and no account. The guide's list is a small separate local list on the guide page. I take only the idea (write to the device first, never lose a note).
- UI: `sheet`, `menu`, `toast`, `seg`, `chip`, `tag`, `set-row`, existing `vw-*` classes. Texts via `t()` with sr + en keys in a new `i18n-fn` pair; parity test applies. Serbian Latin, ekavica. The "Toma" helper is not involved on the guide page.

## 6a. Wording rules that apply

"Reci Tomi" stays the planner's recap and is not used on this page. The helper is "Toma", the app "TOMA". Wording "E-mail". No Google/Gemini wording except the consent and privacy texts.

## 7. Build plan (after the go), each part with fail-first tests

1. V1a: notes list + count by buttons + typed note/incident, local queue, wipe with plan, prepared message with the tag (unit: builder/parser round trip, forged tag, caps; browser: phone/tablet/desktop, light/dark, reload keeps notes, expiry wipes).
2. V1b: planner side: parse and confirm into a `field` note, group matching, duplicates (unit + browser).
3. V1c: dictation behind the tick (fake engine in tests: online, offline/airplane mode, denied microphone, nothing saved without Sačuvaj).
V1c depends on the owner's real-recording result for sentences 11-15 and the head counts (EVALUATION-VOICE section 6); V1a and V1b do not.

## 8. Not building

Audio storage, any speech-to-text on a server, Gemini on the guide page, automatic sending, location tracking, a guide account, a shared live feed to the planner (no server by design).

## 9. Questions for the owner

1. Is "buttons and typing first, dictation only after the real-recording test" the right shape for V1?
2. Is the planner's side by paste (as FA.2) acceptable for notes, knowing it is manual?
3. Does a note named "Sa terena" in the group's notes suit the agency's words?

## 10. Changes after the toma-tech-privacy review (2026-12-01)

Confirmed by the review: no guarded region is touched (guards are sync-merge, sync-file, intro, intro-style, about, about-name); a `field` kind on the existing `note` type needs no sync-format change. Changes to the design:

1. `wipe(key)` (src/viewer.js:66) deletes only six hard-coded keys; `view-notes-` is added with a fail-first expiry test. The wipe runs only when the page is next opened, so notes can outlive the plan on a phone that is never reopened; the text no longer claims otherwise.
2. Planner side: the pasted body is untrusted. Cap 600 characters, strip control and bidi characters, render only through `esc`, show the full body and a "nalepljeno, neproveren tekst" marker in the confirm sheet before anything is saved. A forged tag can name any group; the confirm tap plus `isDuplicate` stay the guard (same trust level as FA.2, now with text).
3. Erase: `mentionsOf` finds a `field` note only when the text holds a first and last name side by side. Add an explicit path: `field` notes are found by group, and tests prove that "erase everywhere", per-group delete and trip delete remove them. Decision for the owner: do `field` notes expire with the plan (proposed: yes, with the trip archive)?
4. Section 5 is corrected: note text goes into a chat on two phones (and those apps' backups) and, once saved, into the planner's synced Drive plan and every team device.
5. The `zdravlje` incident chip has no free-text field, only "pozovi kancelariju". Free text exists for kvar, kašnjenje, saobraćajna, drugo and for notes.
6. The dictation tick on the guide page writes no consent record (nothing in `consent.js`); it is shown every time. Checked at build: `dictation.js` is in the service-worker shell and the viewer can import it without planner modules.

## 11. Owner decisions relayed by the orchestrator (2026-12-01; the owner delegated design calls)

Supersede points above: (1) buttons + typing first, dictation later (V1c); (2) planner side by paste, no server; (3) `field` notes expire with the trip archive; the `zdravlje`/medical incident DOES allow free text and no health warnings are shown (the owner dropped health filtering; the words are kept as said); (4) V1c dictation: no extra tick; one calm line under the mic ("Diktiranje koristi prepoznavanje govora vašeg telefona (Google/Apple)") plus the privacy page text. The paste-side safety (untrusted body: cap, strip, `esc`, marker) is security, not health filtering, and stays.
