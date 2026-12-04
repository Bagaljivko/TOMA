# TOMA — open items

What is **not done yet**, in one place: questions that need a person outside the code, requirements that were proposed or
deferred, and what the reviews did not look at. The ordered plan and every decision stay in `.toma/roadmap.json`; this file
is the readable overview and the two question lists to forward. Keep it current: when an item ships, move it to "Closed" with the version.

State on 2026-11-30, app v0.22.1 (header refreshed 2026-12-03: the app is v0.70.0 — the list below was not re-audited; see docs/GUIDE-INVENTORY.md for the feature list built from the code).

---

## 1. For a person (not for a session)

### 1.1 Lawyer — about 1 hour
Why: TOMA now helps an agency collect children's data (including health) through a Google Form it owns. The review agents
could only mark the legal points as assumptions. Nothing in the app is blocked by this; it matters before real parents get the text.

Context to send: TOMA prepares a notice the agency copies into its own Google Form (parents / adults version, `src/i18n-intake.sr.js`,
`fn.minor` / `fn.adult`), the consent text under Podešavanja › Podaci i privatnost (`pv.consent`), and `privacy.html`.
The agency is the data controller; TOMA itself has no server and keeps data on the planner's devices and the team's Google Drive.

Questions (Serbian, ready to forward):
1. Da li je tekst obaveštenja koji aplikacija priprema (rukovalac, svrha, rok čuvanja, prava, pritužba Povereniku) dovoljan za prikupljanje podataka o putnicima i maloletnoj deci preko Google obrasca? Šta mu nedostaje?
2. Šta je pravni osnov za školsko putovanje — ugovor sa školom/roditeljem ili saglasnost? Da li je „popunjavanjem obrasca roditelj daje saglasnost“ dovoljno, ili je potrebno posebno, izričito polje (kvačica) pre pitanja o zdravlju, alergijama i terapiji?
3. Od koje starosti dete samo daje saglasnost, a kada je potreban roditelj? Da li se to uopšte primenjuje na putovanje koje organizuje agencija?
4. Google je primalac podataka i podaci mogu biti van Srbije. Šta obaveštenje mora da kaže o prenosu? Da li je dovoljna besplatna Gmail adresa za obrazac, ili agencija treba Google Workspace nalog sa ugovorom o obradi podataka?
5. Rok čuvanja: koliko dugo sme da se čuvaju odgovori (zdravlje, alergije) posle putovanja i ko je odgovoran za brisanje odgovora iz Google tabele?
6. Koji podaci su dozvoljeni za granična putovanja (broj pasoša / JMBG za spisak putnika i prijavu u hotelu) i gde se prikupljaju, ako obrazac to izričito ne traži?
7. Da li agencija mora da vodi evidenciju obrade i da li postoji obaveza imenovanja lica za zaštitu podataka za ovakvu delatnost?
8. Deljenje „liste za vodiča“ i stranice za roditelje linkom (rok trajanja: povratak + 3 dana): da li je to prihvatljiv način, šta još treba navesti u obaveštenju?

### 1.2 Accountant — about 1 hour
Why: TOMA records installments, refunds and balances per traveler. The sheet is labelled "evidencija, nije račun", which only says TOMA issues
nothing — it does not release the agency from its own duties.

Context to send: Podaci / Grupa › Uplate — price per person, installments with due dates (the first one = akontacija), payments for one or several
travelers, refunds as separate entries, "otkazao" handling is being added; one currency per trip (RSD or EUR); a prepared reminder text.

Questions (Serbian, ready to forward):
1. Da li se za akontaciju / uplatu rate za paket-aranžman od fizičkog lica izdaje fiskalni račun (avans)? Da li važi i kada je uplata virmanom/uplatnicom?
2. Šta agencija mora da izda putniku za svaku uplatu — potvrdu o uplati, račun, ugovor o putovanju, potvrdu o putovanju? Šta pokriva garancija putovanja?
3. Uplata od škole ili roditeljskog saveta za grupu: ko je kupac, šta se izdaje i kome (jedan račun za školu ili po detetu)?
4. Cena u evrima, naplata u dinarima: po kom kursu i kog dana? Šta se beleži na računu i u evidenciji?
5. Povraćaj uplate kada dete odustane: šta je knjiženje (storno, zadržan iznos / naknada za otkaz), koji dokument ide detetu/roditelju?
6. Šta od ovoga mora da stoji u izvozu za knjigovođu (Excel iz aplikacije: grupa, putnik, rata, datum, iznos, napomena) da bi bio koristan?
7. Da li je „evidencija, nije račun“ prihvatljiva oznaka na pregledu uplata, ili je potreban drugi tekst?

### 1.3 Other tasks only the user can do
- **T3 — real try of the guide's list with a Google account** (connect Google in Podešavanja, then group → List za vodiča → Napravi link, open on a phone, Opozovi link, reload on the phone). Tests cannot do this.
- **Guarded parts** (sync file format and merge rules, intro, About layout, translation parity) change only with the user's OK. No session has asked yet; if one skipped something because of this it is listed in section 3.
- **Voice (MI.4 / V1) — only you can do:**
  1. Record the real-audio samples of `docs/EVALUATION-VOICE.md` section 6 (30 sentences, quiet and noisy, an Android and an iPhone, two speakers) and send them or the results; they decide whether browser dictation stays and whether V1 is realistic. Nobody here can hear audio.
  2. Decide on a **paid Gemini key** only if you want audio sent to Gemini later (MI.6); the free tier lets Google use and have people read the content. Not needed for what is built.
  3. Put the voice / call-summary points into the lawyer hour (1.1): Criminal Code Art. 143 and the boundary "own summary afterwards", ZZPL controller / processor roles for Google / Apple / Microsoft speech, transfers abroad, the wording of the dictation tick (`cs.voiceTick`).
  4. One e-mail to Google: do the paid Gemini API terms cover a Serbian user, and what is the retention period?
  5. Decide V1's shape when the recordings are in (buttons first / dictation / incidents typed only).
- **Decisions relayed to the voice session (not typed by you directly) — please confirm:** (1) ~~letters in the recipient's language variant~~ — ANSWERED 2026-11-30: no, the letter is always Serbian (MI.9 on hold); (2) "who did I speak with" contacts + meetings (MI.10, light, no CRM) — the user wants it NOW (2026-11-30); design + mockup first, v0.27.0; (3) keep the dictation audio (V2) — answers to the questions in `docs/EVALUATION-VOICE.md` section 9.
- **Direction change relayed to the voice session, please confirm in the session you use to talk to it (MI.11):** one record button, notes saved automatically, e-mail draft opened right after, no review gate, a lighter consent. It reverses review-before-saving and the tick-every-time; the release of the review-first text path (v0.23.0) is held on main until you confirm. A real Gmail draft (gmail.compose, Google verification) is MI.12, not built.
- **Decide the status of "N9 several trips + archive"** if a checkpoint is wanted: the sessions run it without stopping (standing rule of 2026-11-29).

---

## 2. Requirements not built yet

### 2.1 Approved order (in `.toma/roadmap.json`)
| Item | What | Effort |
|---|---|---|
| N7 | Save as template (planner copy without travelers) | M |
| MI.3 | Waits for N9 | — |
| MI.4 | Sažetak poziva: your words after a call → summary, tasks, a draft follow-up letter (copy / mailto, never sent); text first, then dictation | M |
| V1 | Voice notes for the guide — evaluated, not built; waits for the recordings (EVALUATION-VOICE.md) | M |
| FA.2 | Built inside N4 | — |

### 2.2 Proposed (appended by reviews, not scheduled)
N9 follow-ups: N9b shared catalog (drivers, vehicles, hotels, places across trips) · N9c offer to delete travelers' data in archived trips after N days · N9d sent links / guide files of an archived or deleted trip · N9e same driver / vehicle on two trips the same day · N9f richer trip cards · N9g (the SYNC_V bump) is done in v0.30.0.
Days and routes: E7 "Stići do" time for a day trip · E8 optional excursion with sign-up and price · E9 driver's daily rest between days · E10 transfer
day / second hotel · E11 day trips and the return on the guide's and parents' pages, "today" first · E12 readiness items for days · E13 optimiser for the return day,
day trip on travel days, several day trips a day · E14 lock a group to a vehicle, hand-set start time per vehicle.
Rooms: E5 readiness item for rooms over the allotment and option date · E6 visible ring on every selected segment in dark.
Payments: E15 how it was paid / who took it / payer record / EUR rate · E16 payments and the law (see 1.2) · E17 "otkazao" status · E18 account number and
"poziv na broj" on the reminder · E19 currency + exchange rate per payment · E20 "N-th gratis" and a per-group summary for the accountant · E21 note on the `.toma` copy that it carries money, change trip currency after
payments exist · E22 traveler moved to another group — count payments by traveler.
Who to tell: E23 say WHAT changed · E24 all parents' groups at once, urgency under 24 h, per-recipient history · E25 hotel and rooming changes for guides, same list for "who owes".
Intake: E26 old → new per field for a second answer, "Odgovor nije stigao" list, wrong birth date in the roster never corrected by the form.
Branding: N8b logo on the parents' page (needs a sealed file on Drive) · N8c website / Viber line, licence under the name, "Organizator: škola" line.

Voice: MI.5 short Viber / SMS version · MI.6 Gemini audio with a paid-key tick (blocked on recordings) · MI.7 keep the draft letter with the note (only if asked) · MI.8 attachments checklist + greeting gender · MI.9 language variants of the letter · MI.10 light contacts + meetings (no CRM) · V2 keep dictation audio (questions, not built) · MI.11 one-button record flow (held on the user's confirmation) · MI.12 real Gmail draft.

### 2.3 From the v0.16–v0.18 reviews, not yet in the roadmap as items (session D adds them)
### 2.3 From the v0.16–v0.18 reviews — now roadmap items E27–E39 and later (fix session); kept here as the readable list
_(Renumbering 2026-11-30: duplicate ids E26–E33 — the later ones are now E50–E57; the family suggestion that was a second E27 is E51. See the roadmap decision.)_
- Family suggestion from the same parent phone + surname (siblings are never linked; feeds payments, buses, rooms).
- A printable "potvrda o uplati" for cash at the office; own price / gratis for several travelers at once.
- A printable paper intake form for seniors who will not fill a Google Form.
- Where the document / passport number is collected for trips abroad (manifest, hotel registration); the intake notice forbids collecting it.
- "Koga obavestiti": driver's phone / call button, urgency by departure time, drivers reached only by phone are not tracked, room changes reach the hotel and parents.
- US-locale form exports (M/D/YYYY) swap day and month; `/a/<domain>/forms/` links are refused.
- Lawyer and accountant hours (section 1).

### 2.4 Will not be built (decisions)
Automatic WhatsApp/Viber/SMS/e-mail sending · live tracking dashboard · self-hosted passenger portal · accounts / roles / multi-tenant SaaS · a separate "TOMA Agency" app ·
analytics before trip history exists · push notifications from TOMA · call recording (CR).

---

## 3. What the reviews did not look at

Everything below is an unknown, not a finding.
- Sync merge internals with older builds, the encrypted guide file, `seedupgrade`, xlsx/BOM parsing of form exports, importer cell sanitising.
- Whether the orphan-payment sweep (`src/main.js`) can delete payments during a partial remote sync.
- Drive version-history retention (what an erased traveler leaves in old file versions).
- Tablet payment sheets in detail, the refund sheet, the own-price sheet, the Gemini consent sheet, text size 1.3 on tablet/desktop, the English dark "Prikupi podatke" sheet.
- Real-device date formats (headless Chromium shows US-style dates under Serbian).
- English strings and larger text sizes for the screens of 6.3 / 6.4 / 6.6, and the tablet / desktop layouts of 6.3 (room allotments) and the Izlet sheet.
- Content-Security-Policy for `index.html` (only `v.html` has one); session D tries it and leaves it proposed if the checks block it.

---

## 4. Closed (moved here when shipped)
- 2026-11-30 (fix session): v0.21.1 — Cyrillic import, repeated rows, replaced drivers (`Koga obavestiti`), payments price limit, ?pay=1, 'otkazao' state + 'Svi koji plaćaju / duguju' chips (shipped as v0.20.1); honest intake notice with the retention typed by the agency and a required consent question, rewritten parent consent, erase that lists what it does not reach and clears the backup and opened link pages, copy sheet warning + 'copy without payments', privacy.html v3, CSP for index.html, spec / test hygiene. v0.23.1 — the designer's report (see PROGRESS.md).
- 2026-11-29: 6.3 room allotments v0.13.0 · 6.4 return trip + day trips v0.14.0 · 6.6 optimizer locks v0.15.0 · 6.7 payments v0.16.0 · 6.8 who to tell v0.17.0 · N5 / N6 intake and import v0.18.0 · N8 branding v0.19.0.
- 2026-11-30: MI.1 + MI.2 + E1 tasks and notes v0.20.0 · P7 smoother rendering v0.21.0
- 2026-11-30: N7 save as template v0.22.0 (open: E43 day trips in templates, E44 template library with N9, E45 Optimizuj on a template, E46 free-text warning) · N3 Poruke v0.23.0 · N4 javljanja sa puta v0.24.0

- 2026-11-30: N9 several trips + archive v0.25.0 (open: N9b catalog, N9c delete travelers' data after N days, N9d links of archived trips, N9e same driver two trips, N9f richer cards, N9g guarded hard stop — for the user, N9h fresh-device pln_main)

- 2026-11-30: N10 agency analytics v0.26.0 (open: N10b repeat clients / destinations need an organizer field, N10c costs for a margin — a decision for the user, N10d charts)

- 2026-11-30: TOUR v0.27.0 (two tours: start here / everything else)

- 2026-11-30: P7 real-device 120 Hz check — done by the user: "I think its fine" (relayed by the orchestrator); nothing else about P7 changed
- 2026-11-30: N9h v0.29.0 — a fresh device's empty starter plan can no longer overwrite the real plan on its first sync

- 2026-11-30: N9g SYNC_V 2 v0.30.0 (the user's own typed OK) — older builds stop at 'update the app' and never mix trips; the second-trip refusal is gone

## 5. Left by the fix session (v0.20.1 – v0.23.1) — for a person
- Lawyer: the wording of the intake notice, the consent question, pv.consent, the erase text and privacy.html was drafted as pointers; the ZZPL article numbers the drafting agent quoted from memory are unverified (section 1.1 already lists the questions).
- Not built (in the roadmap as `proposed`): CSP script hashes instead of 'unsafe-inline'; scrubbing money mentioned in free-text notes from a 'copy without payments'; an agency e-mail in the notice; cancelled travelers dropping out of manifest / rooming / bus seat counts and the guide's list; custom desktop date picker; 44 px base `.btn` on touch; the other proposed items listed in 2.3.
- Real-device check (Android Chrome, cannot be automated): tap plain text on the privacy page header and on app titles/subtitles/cards — Chrome's "Touch to Search" panel must not open (user-select is none on app chrome; only .sel text, inputs and the policy body are selectable).
- Real-Google check of the CSP (sign-in popup, map, Gemini) on a real device: the fake-service tests pass, but only a real session proves it.
- Guarded parts (sync format + merge rules, intro, About layout, translation parity) were not touched.

- **v0.31.0 — E17 + E38 Otkazao** closed. Left open: undo into a room refilled meanwhile is not capacity-checked; cancelling from the editor row loses unsaved edits in that form; reason categories, per-traveler cancellation costs, waiting list for a freed seat (later).
