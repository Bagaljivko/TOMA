# Evaluation: voice (MI.4 "Sažetak poziva", V1 "glasovne beleške za vodiča")

Date: 2026-11-30. Asked by the user: dictate the planner's OWN summary after a call → detailed notes, tasks and a draft follow-up e-mail (kind 3, build now); dictated field notes for the guide (kind 1, on the roadmap, evaluate first). Call recording (CR) stays "not building".
Evaluators: toma-voice-language (new, seventh agent), toma-integrations-legal, toma-tech-privacy, toma-agency-expert, toma-designer (mockup, section 7). **Nobody here can hear audio: every accuracy statement about real Serbian speech is a hypothesis until real recordings are tested (section 6).** Statute points are from memory — a lawyer must confirm. Two agents (tech-privacy, agency expert) say plainly they read only part of the code; their practices are marked "to confirm with a real salesperson".

## 1. Recommendation (read this first)

1. **Build the text path first** (typed / pasted): detailed summary + proposed tasks + a draft e-mail, composed by the program from short items the model must QUOTE from the planner's notes.
2. **Speech route: the browser's own dictation (Web Speech API), optional, behind its own tick that names who receives the audio** (Google for Chrome / Edge, Apple for Safari; Firefox has none → typing only). Transcript is live, editable, converted to Latin, never acted on by itself; audio is never stored by TOMA.
3. **Gemini audio: not in this build.** A free key lets Google use and have people read the content; the key's tier cannot be detected from the browser. Revisit only with a paid-key tick and the real-recording result.
4. **Whisper (in-browser or API) and Google Cloud STT: no.** Weak Serbian at small sizes / heavy setup (project, billing) for a travel planner.
5. **V1: one-tap counts first, dictation only as a later option**, after the recordings (section 6) — see section 5.

Where agents differed: the voice agent listed Gemini audio (paid key) as route 2; tech-privacy said NO-GO for the first build → the safer option (no audio to Gemini) is taken. The voice agent said ship dictation only if the test passes; since a transcript is always shown for editing and nothing is saved or sent from it, dictation ships behind the tick, labelled "isprobaj", and the result of the test decides whether it stays.

## 2. Speech options (ranked)

| Option | Where audio goes | Serbian | Offline | Verdict |
|---|---|---|---|---|
| Browser dictation (Web Speech) | Chrome / Edge: the vendor's cloud (Google / Microsoft); Safari: Apple (server or on device, by language and settings); Firefox: none. MDN: audio is sent to a web service unless `processLocally` is required | sr-RS works in Chrome from memory; Latin vs Cyrillic output, diacritics and digits unknown; on-device sr unlikely | No | **Usable with a stated condition** (tick naming the recipient); unknown until tested |
| Gemini audio, planner's key | Google. Free tier: content used "to provide, improve, and develop" products, "human reviewers may read" it; paid: not used for products, logged briefly for abuse ([terms](https://aistudio.google.com/docs/terms)) | Not stated on the audio page; unknown | No | **Not now** (tier undetectable); paid key + test later |
| Whisper in the browser (WASM / WebGPU) | Nowhere (on device) | Weak at tiny / base; 40–500 MB download | Yes | Not for Serbian yet |
| OpenAI transcription API | OpenAI; second provider and key | Supported, quality from memory unknown | No | Not now |
| Google Cloud STT | Google Cloud; needs a project, billing | sr-RS listed for chirp models | No | Not realistic for a small agency |

Prices (Gemini audio, from the Google audio page): about $0.035–0.12 per hour of audio; a 90 s summary is under 1 MB and fits inline.

## 3. Law and terms (pointers, not legal advice — from memory, verify)

- **The "recording" boundary.** Criminal Code Art. 143 (unauthorised wiretapping and recording) concerns capturing someone else's communication without authority. Dictating your own account afterwards does not obviously fall under it; a lawyer must confirm. TOMA cannot and does not capture the other party. What we can back up: the feature never opens a call, never records a call, never stores audio. What we cannot back up: that the planner does not dictate other people's data — which is why the text of the tick says it.
- **Personal data (ZZPL).** Names, phones, school names and what a person said are personal data even in the planner's own words; sending them to a provider is processing. The agency is the controller; the speech and AI providers act as processors (a processor contract is needed — unconfirmed whether the providers' standard terms serve). Transfer outside Serbia: ZZPL's transfer chapter; with the planner's own key the contract is between the agency and the provider.
- **Children's and health data:** a call summary does not need them → the tick says "do not speak or type children's data, health, JMBG, document numbers"; it is shown every time.
- **The e-mail** is a summary, not an offer: the draft carries a switchable line "ovaj mejl je pregled razgovora i ne predstavlja obavezujuću ponudu" (on by default). Law on Trade / consumer rules / Law on Tourism: pointers only.
- **Cheapest tests for the user:** one lawyer hour together with CR.2 and the intake questions (Art. 143, controller / processor roles, transfers, the wording below); one e-mail to Google asking whether paid Gemini terms cover a Serbian user and the retention period; the real-recording test (section 6).

Wording drafted by the legal agent (the lawyer must approve): dictation tick, Serbian Latin — see `cs.voiceTick` in `src/i18n-fu.sr.js`.

## 4. Data flow, privacy and design rules (tech-privacy + voice)

- **Stored:** only what the planner confirms — the summary (note kind `call`) and ticked tasks, as in v0.20.0. **No new record fields, no sync or guard change.** The e-mail draft, the transcript, the recipient's address and the audio are never stored; a reload loses an unsent draft on purpose (no device cache of children's data in plain localStorage).
- **Web Speech needs no CSP host** (the browser does the transport). Nothing new for the service worker except the new files. Microphone permission is asked by the browser; iOS standalone PWAs are unreliable for speech → needs a real phone.
- **Safe design:** transcript shown and editable before anything is done; never acted on the first time; numbers, times, amounts and "pola X" found in the text are listed as "proveri" chips (the speech engine may return "15:30", "petnaest i trideset" or "12.000"; "pola tri" is 2:30 and is the main trap); dictation capped (about 5 minutes, 30 000 characters); the speech engine is aborted on page hide; a clear microphone state and a stop button; typing always works; Cyrillic always converted to Latin.
- **Invented promises (the main risk), enforced in code:** the model returns items with a QUOTE of the planner's own words; the program verifies the quote is in the notes and that every number in the item is in the notes. Items that fail are "proveri" and OFF in the letter until the planner reads and ticks them. The letter's frame (thanks, headings, request, sign-off) is fixed text, not model text.
- **Language:** greeting and sign-off are typed by the planner (vocative of names is never guessed; the frame uses no gendered verbs); links are stripped from model text; Croatian / ijekavian markers are flagged; a model's capital "Vi" is not relied on because the frame supplies it.
- **mailto:** only `subject` and `body`, encoded; the address typed by the planner is validated and not kept; over about 1 800 characters only Copy is offered; model text never reaches innerHTML.
- **Consent:** the existing "ticked each time" tick for text to Gemini; a separate tick each time for dictation naming Google / Apple. A free-key warning stays. (Stricter than a once-per-device consent, which tech-privacy suggested as `call` / `voice` channels — kept per use.)

## 5. How the agency really works, and V1

- After a call to a school the follow-up is an **e-mail** with the offer / programme (formal, traceable: it goes to the director, secretary, parents' council); teachers and parent representatives get Viber / WhatsApp; seniors a phone call or Viber. A short Viber / SMS version is worth having (proposed, not in this build).
- Promises on calls: price per child, free places for teachers, deposit and date, programme, hotel and board, offer validity, documents. The draft lists only what the notes say; unit-less numbers ("oko 300"), relative dates ("u petak") and unclear names stay "proveri".
- Worst failures: a wrong price, a wrong child count, a promise never made, a wrong greeting for a director. Hence: no sending, items off until checked, every number checked against the notes.
- **V1 (guide, offline):** guides count at stops and report; an incident with a child's name and illness is health data of a minor; on a noisy bus dictation will fail and most guides prefer a "+1 / svi su tu" button; mountain roads → offline. Web Speech is cloud-only, so **V1 cannot be offline with the browser engine** — offline would need small on-device Whisper, which is not good enough for Serbian yet. Recommendation: counts by buttons (extends FA.1 / FA.3), dictation only after the recordings, and incidents typed, never with a child's name and illness in the default text. Needs the user's decision when V1 comes up.

## 6. Real-recording test plan (the user or a guide records; nobody else can)

Run each sentence on: Chrome on Android, Safari on iPhone (browser dictation, Serbian), and later Gemini audio on a paid key. Each sentence read by at least two people, one with a regional accent. Conditions: (a) quiet room, (b) bus or hotel lobby, (c) phone at arm's length, (d) a second speaker in the background. Record per take: Latin or Cyrillic, time to first text, words wrong, numbers / dates / amounts / names right or wrong, and whether a wrong one was visible before saving.

**Pass bar** (clean takes, 10 per item): every number, date and amount right in at least 9 of 10; every wrong one visible to the user before saving, 10 of 10; names and places right in at least 8 of 10; output Latin after conversion; first text under 3 s (browser) / a 90 s clip under 10 s (Gemini); noisy takes (b–d) at least 7 of 10 usable with errors always visible. If browser dictation fails this on Android, MI.4 stays text-first and typing is the product; if Gemini beats it clearly, the paid-key route is reconsidered.

Sentences (Serbian Latin):
1. Razgovarao sam sa direktorkom Osnovne škole Vuk Karadžić u Kragujevcu.
2. Putovanje je u Čačak, hotel Ovčar, od petnaestog do sedamnaestog maja.
3. Đurđevdan slavimo u Novom Sadu, polazak u šest i trideset.
4. Polazak autobusa je u petnaest i trideset ispred škole.
5. Cena je dvanaest hiljada dinara po detetu.
6. Za dve stotine pedeset putnika potrebno je pet autobusa.
7. Sastanak je u pola tri, a ne u tri.
8. Poslaću ponudu do petka, a potvrdu čekam do sledećeg ponedeljka.
9. Avans je dvadeset odsto, to jest četiri hiljade pet stotina dinara.
10. Imamo četrdeset dvoje dece i troje nastavnika.
11. U autobusu je trideset sedam putnika, fali dvoje.
12. Dvadeset osam dece i šest odraslih, ukupno trideset četiri.
13. Dete se onesvestilo, pozvali smo hitnu pomoć u deset i petnaest.
14. Vozač je zakasnio dvadeset minuta zbog gužve na obilaznici.
15. Jedna putnica je zaboravila pasoš u hotelu u Nišu.
16. Razgovarao sam sa gospođom Jovanović, a kolega se zove Nikola Đorđević.
17. Pitala je za dosije, transfer i late check-out.
18. Rekla je da možda dolaze u petak, ali nije potvrdila.
19. Hotel ima wi-fi i breakfast, ali parking se plaća posebno.
20. Poštovani, hvala na izdvojenom vremenu, javićemo se sutra.
21. Šaljem Vam program putovanja, molim Vas da potvrdite broj učenika.
22. Dogovorili smo besplatno mesto za jednog nastavnika na svakih petnaest učenika.
23. Polazak je u utorak u sedam nula nula, povratak u subotu oko ponoći.
24. Do kraja meseca treba da uplate prvu ratu od pet hiljada dinara.
25. Vegetarijanski obrok za troje, jedno dete ima alergiju na orahe.
26. Kragujevac, Šabac, Zrenjanin, Đakovo, Žabalj, Kruševac, Čačak.
27. Dolazimo u Beograd u osam i petnaest, ručak u trinaest časova u restoranu Šumatovac.
28. Moram da proverim sa hotelom da li je doručak uključen u cenu.
29. (60–90 s) "Danas sam razgovarao sa direktorkom Osnovne škole Branko Radičević iz Šapca, gospođom Jovanović. Zanima ih trodnevna ekskurzija za učenike osmog razreda, oko sto dvadeset učenika i osam nastavnika, krajem maja. Razmatraju Zlatibor i Vrnjačku Banju. Obećao sam da ću do petka poslati ponudu sa cenom po učeniku, programom i opcijom za tri autobusa. Rekla je da cena treba da bude do dvadeset hiljada dinara, ali nije sigurna oko termina. Pitala je za osiguranje i besplatna mesta za nastavnike, rekao sam da ću proveriti. Dogovorili smo se da se čujemo u sredu u deset ujutru, a do tada će roditeljski savet da razmotri predlog."
30. (60 s) Sopstveni sažetak jednog stvarnog poziva sa najmanje tri broja, dva datuma i dva imena.

**V1 additions** (bus or street, phone at arm's length, engine on): sentences 11–15 five times each; head counts "trideset sedam, fali dvoje" and "dvadeset osam dece i šest odraslih"; airplane mode (browser dictation must fail visibly with a typing fallback; nothing saved without a confirm tap).

## 7. Screens and mockup (toma-designer)

Mockup drawn inside the real app (phone, light + dark, one low-res JPEG sent in chat): three steps — words → summary and tasks → draft letter — in one sheet, reusing the notes sheet components. Designer's "change first" (all applied): the footer buttons stay on screen (sticky) on the long letter step; the "nije obavezujuća ponuda" tick gets room and body-size text; a switched-off "proveri" item is a dashed, transparent field with the reason in neutral text and only the word "proveri" accented; greeting chips 44 px; plus a step indicator ("Korak 2 od 3") instead of the same sub-line, and ghost "Dodaj" buttons. A browser test checks phone dark, tablet and desktop: no overflow and the footer on screen. Not verified by the designer: real contrast ratios (judged by eye).

## 8. Gemini model class and the free tier for the drafts

A **Flash-class model is enough** for these drafts: the model only reads the planner's words and returns short quoted items, and the program checks them and writes the letter's frame (`gemini.js` already tries the newest Flash, then Flash-Lite, then Pro, automatically with the planner's key). Pro adds cost and waiting without fixing the real risks (invented promises are caught by the quote and number checks, not by a bigger model). The free tier means Google may use the content "to provide, improve, and develop" its products and human reviewers may read it ([terms](https://aistudio.google.com/docs/terms)); a call summary names schools and contacts → the warning and the tick stay every time, a paid key is advised, and the planner can always write the summary and letter by hand.

## 9. Open questions for the user (inputs relayed 2026-11-30, not yet confirmed by the user directly)

**Language variants (MI.9).** Serbian, Croatian, Bosnian (and Montenegrin) are close; understanding the monologue is not the problem (the model reads all of them). What matters: (a) the speech engine's language code (sr-RS / hr-HR / bs-BA are separate) — a switch Srpski / Hrvatski / English (default Serbian, remembered per device) ships with MI.4(b); Bosnian and auto-detection are not offered because only real recordings can show whether it is reliable (the test plan adds one speaker per variant if possible); (b) the written variant of the letter — ekavian vs ijekavian (mleko / mlijeko, lepo / lijepo), vocabulary (hiljada / tisuća, sedmica / tjedan, tačno / točno, voz / vlak), future tense, greetings. Proposed default (MI.9, not built): the letter in the RECIPIENT's variant, chosen in the letter step, always shown before use; notes stay in the planner's variant; names and places are never translated or "corrected"; a marker-word checker with unit tests per variant. **Answered by the user (2026-11-30, relayed):** no letter variants — the follow-up e-mail is always Serbian (Latin, ekavica) until further notice; speech input still understands Croatian, Bosnian and other languages, and nothing the speaker said is "corrected" or translated (names and places stay as said). MI.9 is on hold.

**"Who did I speak with" (MI.10).** A light contact + meeting record is a design with privacy consequences (new personal data of third parties, erase paths, never in a link or template, the address never sent to the model — only a first name). Not built; needs the user's OK and a tech-privacy design.

**Keeping the dictation audio (V2).** Not built; audio is not stored. Questions the agents cannot decide: where would it live (this device only, or the team's Drive — a minute of speech is roughly 0.2–0.5 MB as Opus; sync cost; encryption at rest, as for the guide's file); retention and deletion (per-meeting delete, "erase everywhere" reaching it, an expiry reminder); who may hear it (author only, or the team); which purposes may be picked (re-transcribe, re-summarise, search, attach — and **training any model needs its own legal basis and is not offered**; purpose limitation under the data-protection law, from memory — a lawyer must confirm); consent wording. A stored dictation is the planner's own voice; extending it to recording the call itself is CR again with different legal footing and stays not building.

## 10. What only the user can do

1. Record the real-audio samples (section 6) on an Android and an iPhone, in quiet and in noise, and send them or the results.
2. Decide on a paid Gemini key only if you want the audio-to-Gemini route later (not needed for this build).
3. One lawyer hour: the points in section 3 (can be the same hour as the intake and CR questions).
4. Decide V1's shape (buttons first / dictation / typed incidents) when MI.4's recordings are in.
