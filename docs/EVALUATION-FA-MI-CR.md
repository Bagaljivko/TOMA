# Evaluation: FA, MI, CR (future proposals)

Date: 2026-11-29. Asked by the user: "for FA MI CR let agents do the evaluation". Nothing here is built or scheduled.
Evaluators: toma-product, toma-designer, toma-qa, toma-agency-expert, toma-tech-privacy, plus a temporary telephony / AI / legal evaluator (web search only; no statute or price page could be opened, so legal and price points are unverified).

## Verdicts

| Part | Verdict | Main reason |
|---|---|---|
| FA.1 Guide's day view | Build, right after 3c | Highest value per effort; reuses the driver page (third link kind). Needs 3c's encrypted Drive file (emergency data is too big for a link) and the P2 API key. |
| FA.3 Checklists | Build after FA.1 | The existing tick list, extended to hotel check-in and return. |
| FA.2 Delay / incident report | Fold into N4 | No server: a report leaves the phone only as a prepared SMS / Viber / WhatsApp message. Never show "sent". |
| MI.2 Action items per trip | Build later, text-only | A task list per trip, confirmed by the planner before saving. Needs a new "task" record (sync format is guarded: user's OK). |
| MI.1 Meeting summaries | Only from typed or pasted notes | Agencies do not record meetings; schools would refuse; audio would go to Google. |
| MI.3 Search past meetings | Not before N9 | Nothing to search with one trip. |
| CR.1 Keep existing numbers | Research only | Decides the whole item. Findings below. |
| CR.2 Consent + legal check | One lawyer hour, only if CR.1 finds a route | Not a code task. |
| CR.3 Transcript linked to the trip | Don't build | Needs a server and a paid telephony provider; a different product. |

## Conditions and risks the agents raised

FA
- "Today" on a multi-day trip needs a day model (6.4), not only 3c and N9. Recommendation: add 6.4 as a dependency of FA.1 (user's decision).
- The class teacher counts too, so they need the same link.
- Head counts live on one phone: two guides, or the same link in two browsers, each see half a count. No fix without a shared channel.
- Children's emergency data would sit on a guide's private phone: encrypted, expiring, tap-to-call instead of a visible list of numbers.
- FA.2: Viber's forward link has no recipient, so an incident text can land in the wrong chat. Keep child health details out of the default text. Optional later: the message carries a TOMA link the office taps to save the report.
- Design: extract the shared parts of the viewer first; a scrolling day row instead of a segmented control; touch targets 44 px.

MI
- Free-tier Gemini keys let Google reuse content: text only, or a paid tier, before any audio.
- Tasks must not sit inside "Spremnost putovanja": the score is computed, tasks are not.
- An AI-invented or misattached task is the main risk: nothing saved without the planner's confirmation.
- "Obriši putnika svuda" removes traveler records only; names inside free-text notes would survive.
- Transcripts must not be store records (sync re-uploads every changed record); one Drive file per meeting plus a pointer.

CR
- Sales reps use their own mobiles and Viber / WhatsApp; no operator or PBX recording captures Viber.
- Staff would read recording as surveillance; schools and parents dislike it; calls about a child's health should not be recorded.
- It conflicts with TOMA's "no backend, no paid providers" principle.

## CR.1 research (unverified)

- Operators (Yettel, A1 Srbija, MTS): no public offer for recording on mobile numbers was found; may exist on request. Next step: one e-mail to each operator's business sales.
- Porting a 06x number to a VoIP provider: probably not possible.
- Cloud PBX with forwarding: keeps the number for incoming calls only; about $10–30 per user per month.
- On-device recording: Android blocks third-party apps; iPhone's built-in recording may not be available in Serbia.
- A web page can never capture a phone call.

## CR.2 pointers for a lawyer (not legal advice)

Criminal Code Art. 143 (unauthorised recording), the personal-data law (ZZPL: legal basis, notice before recording, purpose, retention), the Law on Electronic Communications (confidentiality), children's health data, transfer to a US AI provider, employee notice.

## Speech-to-text (unverified prices)

Gemini audio about $0.03–0.10 per hour; Whisper about $0.36 per hour; Google Speech-to-Text about $0.96 per hour. Serbian accuracy unknown: only a test on real audio will tell. One hour of speech is 7–14 MB.

## New ideas from the evaluation (appended to the roadmap as proposed)

- "Beleška o pozivu": a 10-second note after a call, attached to the trip (replaces CR.3's value without recording).
- Driver page touch targets to 44 px.
- A sixth agent, toma-integrations-legal, for outside services, AI providers' terms and legal pointers.

## Decisions for the user

1. FA.2 as part of N4?
2. FA.1 also depends on 6.4?
3. MI as text-only (notes → summary → tasks)?
4. CR: stop at the cheap checks (operator e-mails, a lawyer hour), or drop it?
5. Save the sixth agent?
