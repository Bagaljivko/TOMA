// MI.4 — Sažetak poziva: the planner's OWN monologue after a call → detailed notes, proposed tasks and a DRAFT follow-up e-mail.
// Not a recording: nothing of the other party is captured. Drafts only — sent by hand (copy / mailto), never automatically.
//
// How "the e-mail never invents a promise" is enforced (in code, not in the prompt):
//  • The model does NOT write the letter. It returns short ITEMS (discussed / promised / toConfirm), each with a QUOTE — the exact words
//    from the planner's notes it is based on. The letter's frame (thanks, headings, request, sign-off) is fixed text in Serbian Latin,
//    ekavica, formal "Vi" — see the fu.* keys — so register and spelling cannot drift.
//  • An item whose quote cannot be found in the notes, or whose text holds a number / time / date / amount that is not in the notes,
//    is marked "proveri" and is OFF in the letter until the planner looks at it and ticks it.
//  • Greeting and sign-off are typed by the planner (declension of names is never guessed). Links are stripped; model text never reaches
//    innerHTML or a mailto header.
// Pure functions over plain data — unit-tested; the screen is views/callui.js.
import { safeLine } from './fuhook.js';
import { GeminiError } from './gemini.js';
import { toLatin } from './translit.js';
import { DICTS } from './i18n.js';

/** A fixed text in the letter's language (not the app's): the planner may write to a client in English from a Serbian app. */
const T = (key, lang = 'sr') => DICTS[lang]?.[key] ?? DICTS.sr[key] ?? key;

export const MAX_ITEMS = 12;
export const FU_SUBJECT_MAX = 120;
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const realDate = (d) => DATE.test(d) && new Date(d + 'T12:00:00Z').toISOString().slice(0, 10) === d;
const cut = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
/** Serbian says "e-mail" everywhere (user rule): a model's "mejl" / "mejla" / "mejlu"… becomes "e-mail" / "e-maila" / "e-mailu"… */
export const eMail = (x) => String(x ?? '').replace(/\bmejl/g, 'e-mail').replace(/\bMejl/g, 'E-mail');
export const fold = (x) => toLatin(String(x ?? '')).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'dj').replace(/[^a-z0-9]+/g, ' ').trim();

/** Text from a model or a speech engine: Cyrillic → Latin, links removed (unless the planner typed them), no control characters. */
export function cleanText(x, source = '') {
  const typed = new Set((String(source).match(/(?:https?:\/\/|www\.)\S+/gi) || []).map((u) => u.toLowerCase()));
  return toLatin(String(x ?? '')).replace(/<\/?[a-zA-Z][^>]*>/g, '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/(?:https?:\/\/|www\.)\S+/gi, (u) => (typed.has(u.toLowerCase()) ? u : '')).replace(/[ \t]+\n/g, '\n').trim();
}

/** One number by MEANING: "12.000" (thousands) → 12000, "320,50" (decimal) → 320.50, "06:30" → 6:30. So "32.050" ≠ "320,50", "12:00" ≠ "1200", "510" ≠ "5,10". */
const canon = (n) => {
  if (/^\d{1,2}:\d{2}$/.test(n)) return n.replace(/^0/, '');
  if (/^\d{1,3}([.,]\d{3})+$/.test(n)) return n.replace(/[.,]/g, '');
  if (/^\d+[.,]\d{1,2}$/.test(n)) return n.replace(',', '.');
  return n.replace(/[.,:]/g, '');
};
const NUM = /(\d[\d.,:]*\d|\d)(?:[ \t]+([a-zčćšžđA-ZČĆŠŽĐ]+))?/g;
const stem = (w, n = 4) => fold(w).replace(/[^a-z0-9]/g, '').slice(0, n);
/** Numbers in a text as [{ n (by meaning), next (the word right after it, folded to 4 letters, or '') }]. */
const numberPairs = (x) => [...String(x ?? '').matchAll(NUM)].map((m) => ({ n: canon(m[1]), next: m[2] ? stem(m[2]) : '' }));
export const numbersIn = (x) => numberPairs(x).map((p) => p.n);
/** Every number / time / amount in `text` is in the notes WITH the word that follows it ("12 evra" is not "12 učenika"). Words are not numbers: "dvanaest hiljada" in the notes does not clear "12.000". */
export function numbersCovered(text, notes) {
  const have = numberPairs(notes);
  return numberPairs(text).every((p) => have.some((h) => h.n === p.n && (!p.next || h.next.startsWith(p.next) || p.next.startsWith(h.next))));
}
const NEG = /\b(nisam|nisi|nije|nismo|niste|nisu|neću|nećemo|nema|nemam|nemamo|ne|bez|odustali|odbio|odbila)\b/;
/** The notes sentence holding the quote has a negation ("nisam obećao …") — the item may say the opposite. */
const NEG_IMP = /\b(nisam|nisi|nije|nismo|niste|nisu|nema|nemam|nemamo|ne)\b/; // for important points: "bez glutena" is a diet, but "nije alergičan" says the opposite
function negated(quote, notes, neg = NEG) {
  const q = fold(quote);
  for (const sentence of String(notes).split(/(?<=[.!?\n])/)) if (` ${fold(sentence)} `.includes(` ${q} `)) return neg.test(fold(sentence));
  return false;
}
const VERB_PREFIX = ['po', 'do', 'pre', 'pro', 'pri', 'za', 'na', 'iz', 'raz', 'od', 'ob', 'uz', 'u', 's', 'pod', 'nad'];
/** Share of the item's longer words (5-letter stems) that the notes also use. Invented content ("besplatnim prevozom") has none in the notes. */
function wordSupport(text, notes) {
  const nw = fold(notes).split(' '), have = new Set(nw.map((w) => w.slice(0, 5))), ws = fold(text).split(' ').filter((w) => w.length >= 5 && !/\d/.test(w));
  const used = (w) => have.has(w.slice(0, 5)) || VERB_PREFIX.some((p) => nw.some((n) => n.length > p.length + 4 && n.startsWith(p) && n.slice(p.length, p.length + 5) === w.slice(0, 5))); /* a prefixed verb form counts too ("šaljemo" is in "pošaljem"): the stem is 5+ letters and ONLY these prefixes are peeled, never an arbitrary part of a word */
  return ws.length ? ws.filter(used).length / ws.length : 1;
}
const CURRENCY = /^(evr|eur|din|rsd|usd)/;
/** Numbers with the word right after them and where they are — for spotting a number the speaker took back ("320, ne, 330 evra"). */
function numberSpots(x) {
  const t = String(x ?? ''), out = [];
  for (const m of t.matchAll(NUM)) out.push({ n: canon(m[1]), unit: m[2] ? stem(m[2]) : '', pos: t.slice(0, m.index).split(/\s+/).length, from: m.index, to: m.index + m[0].length, time: m[1].includes(':') });
  return out;
}
const TAKEBACK = /\b(ne|čekaj|cekaj|mislim|pardon|odnosno|nego|ispravka)\b/i; // "ne, 330", "čekaj, ..." ("to jest" can also just explain, so it is not one)
/**
 * The NEXT or previous number (no other number in between) is different and within 8 words of one of the item's numbers, with a take-back word between them ("320, ne, 330 evra", "15. decembra, ne, 5.")
 * or the same unit right after both within 4 words: the speaker may have corrected themselves, so the item is for the planner to check.
 */
function corrected(text, notes) {
  const t = String(notes ?? ''), spots = numberSpots(t), mine = numberSpots(text).filter((p) => !p.time);
  return mine.some((p) => spots.some((a) => a.n === p.n && !a.time && spots.some((b) => Math.abs(spots.indexOf(b) - spots.indexOf(a)) === 1 && !b.time && b.n !== a.n && Math.abs(b.pos - a.pos) <= 8 &&
    (TAKEBACK.test(t.slice(Math.min(a.to, b.to), Math.max(a.from, b.from))) || (a.unit && a.unit === b.unit && Math.abs(b.pos - a.pos) <= 4)))));
}
/** An item's number that the speaker said as "oko / otprilike …" — a rounded figure the letter would otherwise state as exact. */
const approx = (text, notes) => [...String(text).matchAll(NUM)].some((m) => new RegExp(`(?:^|[^\\p{L}])(?:oko|otprilike|približno|priblizno|cirka)\\s+(?:\\p{L}+\\s+)?${m[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\d])`, 'iu').test(notes));
const HEDGE = /\b(možda|mozda|verovatno|valjda|nisam siguran|nisam sigurna|ne znam)\b/i;
/** The notes sentence that holds the quote ('' if none). */
function sentenceOf(quote, notes) {
  const q = fold(quote);
  return String(notes).split(/(?<=[.!?\n])/).find((x) => ` ${fold(x)} `.includes(` ${q} `)) || '';
}
const DATEWORDS = /\d{1,2}\.\s?\d{1,2}\.|\d{4}-\d\d-\d\d|ponedelj|utork|utorn|sred[uae]|četvrt|cetvrt|petk|subot|nedelj|sutra|prekosutra|do kraja|sledeć|sledec|idući|iduci|za \w+ dana/;

/** The quote is in the notes: same words in the same order, ignoring case, diacritics and punctuation; at least 3 words (the prompt asks for 3–15). */
export function quoteFound(quote, notes) {
  const q = fold(quote);
  if (q.split(' ').filter(Boolean).length < 3) return false;
  return ` ${fold(notes)} `.includes(` ${q} `);
}

const KINDS = ['discussed', 'promised', 'toConfirm', 'important'];
const wordCountOf = (x) => String(x || '').trim().split(/\s+/).filter(Boolean).length;
const itemSchema = { type: 'OBJECT', properties: { text: { type: 'STRING' }, quote: { type: 'STRING' } }, required: ['text', 'quote'] };

/** Request for generateContent. Text only. lang: 'sr' | 'en' — the language of the items (the notes' language). */
/**
 * The words that matter for THIS trip, so the summarizer can repair what the speech recogniser misheard: group, hotel and pickup-place names, the agency, and the feature's own name.
 * Never an e-mail, a phone number, a contact's or a traveler's name (callers pass only these four kinds of names; this also drops anything that looks like an address or a number).
 */
export function glossaryOf({ groups = [], hotels = [], places = [], agency = '' } = {}) {
  const ok = (x) => x && x.length >= 2 && x.length <= 60 && !/@|\d{6,}|(?:\d[\s\-/]*){7,}/.test(x);
  const names = [...groups, ...hotels, ...places].map((x) => String(x?.name ?? x ?? '').replace(/\s+/g, ' ').trim());
  return [...new Set(['Reci Tomi', String(agency || '').trim(), ...names].filter(ok))].slice(0, 40);
}
export function buildCallRequest(text, { today = '', groups = [], lang = 'sr', before = null, glossary = [], audio = null } = {}) {
  const clips = audio ? [].concat(audio) : [];
  const L = 'srpskom latinicom, ekavica (č ć š ž đ), bez ćirilice, bez hrvatskih i bosanskih oblika (ali imena i mesta ostaju kako su rečena)';
  const hear = audio ? 'Pričanje je u ZVUČNOM zapisu (govori planer odmah posle poziva, na srpskom, hrvatskom ili bosanskom). Prvo ga DOSLOVNO prepiši u "transcript" (srpska latinica, ekavica, tačno ono što se čuje, ništa ne dodaj, ne popravljaj i ne izmišljaj); sve ostalo (summary, stavke, citati, zadaci) izvedi ISKLJUČIVO iz tog prepisa, a svaki "quote" mora da bude doslovno iz "transcript".\n' : '';
  const prompt = `${hear}Ovo je pričanje turističkog agenta ("planera") odmah posle poziva sa klijentom. Beleške piši bezlično ili u prvom licu (nikad „planer je bio…“), bez roda govornika, i uvek „e-mail“ (nikad „mejl“). Ne izmišljaj ništa: koristi SAMO ono što je u tekstu. Vrati JSON:
- "summary": detaljan sažetak poziva, srpskom latinicom, u 5–12 kratkih tačaka (ko, šta je rečeno, brojevi, rokovi, otvorena pitanja).
- "brief": jedna kratka rečenica o čemu je bio razgovor.
- "topic": o čemu je bio razgovor, kao KRATKA imenička fraza od najviše 8 reči koja staje iza „razgovor o“ (npr. „ekskurziji na Zlatarsko jezero“, „izletu na Taru“; u lokativu), bez razreda i uzrasta, bez brojeva, bez cena, bez imena i prezimena ljudi i dece, bez zdravstvenih podataka; i "topicQuote" (3–15 TAČNIH reči iz teksta na kojima to počiva). Prazno ako nije jasno.
- "ask": JEDNA stvar koju klijent treba da potvrdi, kao kratak nastavak rečenice „Molim Vas da nam javite …“, obraćanje klijentu sa „Vi“ (npr. „da li je april ili maj“, „da li Vam odgovara termin“, „tačan broj učenika“; nikad treće lice „im“, „mu“), samo ako je u tekstu rečeno da klijent to treba da potvrdi; bez brojeva i cena, bez imena; i "askQuote" (3–15 TAČNIH reči iz teksta). Prazno ako nije rečeno.
- "obstacles": prepreke, problemi i prigovori koje je klijent pomenuo (kratke stavke; prazno ako ih nije bilo).
- "budget": budžet ili cena koju je klijent pomenuo, tačno kako je rečeno (npr. „330 evra po detetu“); prazno ako nije pomenut.
- "dates": datumi i rokovi koji su pomenuti (kratke stavke, tačno kako su rečeni).
- "discussed": o čemu se razgovaralo (kratke stavke za e-mail klijentu, ${L}).
- "promised": šta je PLANER IZRIČITO obećao da će poslati ili uraditi klijentu (cena, ponuda, program, dokument, rok). Samo ako to piše u tekstu.
- "important": ono što je klijent pomenuo a mora da se zna pri smeštaju i organizaciji: alergije, ishrana (bez glutena, vegetarijanci…), zdravstveni ili pristupni zahtevi, posebne želje. Svaka stavka kao ostale, i još "sub": "diet", "allergy" ili "other". Samo ako je u tekstu.
- "toConfirm": šta od klijenta treba potvrditi ili odlučiti i koji je sledeći korak (npr. termin, tačan broj dece) — samo ono što je u tekstu.
- OBEĆANJA i STVARI ZA POTVRDU idu kao ZASEBNE stavke u "promised" i "toConfirm" (jedna stavka po obećanju, jedna po stvari za potvrdu); ne spajaj ih u jednu tačku u "summary" i ne izostavljaj ih iz ovih lista.
- svaka stavka: "text" (jedna kratka rečenica bez pozdrava, bez „Vi“ obraćanja, bez roda govornika, bez novih brojeva) i "quote" (TAČNE reči iz teksta na kojima stavka počiva, 3–15 reči, prepisane doslovno). Ako ne možeš da navedeš citat, izostavi stavku.
- "who": s kim je planer razgovarao, SAMO onako kako je izgovoreno u tekstu: "name" (ime i prezime ako su rečeni) i "org" (škola, firma ili hotel ako su rečeni). Ako nije rečeno, ostavi prazno.
- "tasks": zadaci za planera — samo ono što je dogovoreno da se uradi: "title" (kratko, glagolom), "group" (tačan naziv jedne od grupa ako je jasno, inače prazno), "due" (YYYY-MM-DD samo ako je rok izričit; danas je ${today || 'nepoznato'}), "quote".
Pričanje je spontano: planer preskače sa teme na temu, ponavlja se, zapliće, ispravlja se ("ne, čekaj, u utorak a ne u ponedeljak", "ne, 330 evra"), ubacuje uzvike i engleske reči. Zadrži POSLEDNJU ispravku, izostavi uzvike i ponavljanja, grupiši po temi, jedna činjenica po stavci; ono što je dopuna ili ispravka ranijeg stavi u onaj raniji podatak, ne kao novo. Ako je nešto nejasno, "možda", "oko" ili protivreči samo sebi, ostavi to kako je rečeno (citat) — program će ga označiti za proveru. Ono što planer kaže da NIJE obećao ne sme da bude u "promised".
${before ? `Ovo je DOPUNA razgovora koji je već zabeležen. Ranije beleške: ${String(before.summary || '').slice(0, 1500)}. Zadaci koji već postoje: ${(before.tasks || []).join('; ') || '—'}. Vrati SAMO ono što je novo; u "contradicts" stavi ono što protivreči ranijim beleškama (sa citatom iz ove dopune). Ne ponavljaj ranije zadatke ni stavke.\n` : ''}Govornik može da govori srpski, hrvatski, bosanski ili crnogorski (ili meša sa engleskim): razumi sve, ne ispravljaj njegov jezik ni varijantu i ne prevodi imena ljudi, škola, hotela i mesta (Beograd, Zagreb, Sarajevo ostaju kako su rečeni). Stavke za e-mail i sažetak piši uvek na srpskom (latinica, ekavica).
Tekst je izgovoren i zapisao ga je govorni prepoznavač, pa može da sadrži pogrešno čuvene reči: ispravi ih iz konteksta, ali ništa ne dodaj što nije rečeno.${glossary.length ? ` Reči koje su bitne (piši ih tačno ovako): ${glossary.join('; ')}.` : ''}
Ne piši ime primaoca, pozdrav ni potpis. Ne prepisuj lične podatke dece (JMBG, brojevi dokumenata). Alergije, ishrana i slični zahtevi koje je klijent pomenuo su VAŽNI: ne izostavljaj ih i ne generalizuj, stavi ih u „important“ i u „summary“ onako kako su rečeni. Grupe u planu: ${groups.length ? groups.join('; ') : '—'}.`;
  const list = { type: 'ARRAY', items: itemSchema };
  return {
    contents: [{ role: 'user', parts: [{ text: prompt }, ...(audio ? clips.map((c) => ({ inline_data: { mime_type: c.mime, data: c.base64 } })) : [{ text: `Pričanje planera:\n${String(text).slice(0, 30000)}` }]) ] }],
    generationConfig: { temperature: 0, maxOutputTokens: audio ? 12288 : 8192, /* room for a normal memo on the FIRST request (the answer carries the notes, the lists and, for a recording, the transcript) */ responseMimeType: 'application/json',
      responseSchema: { type: 'OBJECT', properties: { ...(audio ? { transcript: { type: 'STRING' } } : {}), summary: { type: 'STRING' }, brief: { type: 'STRING' }, topic: { type: 'STRING' }, topicQuote: { type: 'STRING' }, ask: { type: 'STRING' }, askQuote: { type: 'STRING' }, obstacles: { type: 'ARRAY', items: { type: 'STRING' } }, budget: { type: 'STRING' }, dates: { type: 'ARRAY', items: { type: 'STRING' } }, who: { type: 'OBJECT', properties: { name: { type: 'STRING' }, org: { type: 'STRING' } } }, discussed: list, promised: list, toConfirm: list, important: { type: 'ARRAY', items: { type: 'OBJECT', properties: { text: { type: 'STRING' }, quote: { type: 'STRING' }, sub: { type: 'STRING' } }, required: ['text', 'quote'] } }, ...(before ? { contradicts: list } : {}),
        tasks: { type: 'ARRAY', items: { type: 'OBJECT', properties: { title: { type: 'STRING' }, group: { type: 'STRING' }, due: { type: 'STRING' }, quote: { type: 'STRING' } }, required: ['title'] } } }, required: audio ? ['transcript', 'summary'] : ['summary'] } },
  };
}

/** A JSON answer that stopped halfway: close the open string / arrays / objects after the last complete value. → the object, or null when nothing usable is left (then the caller treats it as an empty answer). */
export function repairCut(raw) {
  let t = String(raw || '').replace(/^```(?:json)?\s*/, '').trim(); if (!t.startsWith('{')) return null;
  for (let cut = /[}\]]$/.test(t) ? t.length : t.lastIndexOf(','); cut > 1; cut = t.lastIndexOf(',', cut - 1)) { /* an unfinished last element is dropped: start at the last comma unless the text ends on a closed value */
    const head = t.slice(0, cut).replace(/,\s*$/, ''), stack = []; let inStr = false, esc = false;
    for (const ch of head) { if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; } else if (ch === '"') inStr = true; else if (ch === '{') stack.push('}'); else if (ch === '[') stack.push(']'); else if (ch === '}' || ch === ']') stack.pop(); }
    const tail = (inStr ? '"' : '') + stack.reverse().join('');
    try { const o = JSON.parse(head + tail); if (o && typeof o === 'object' && (o.summary || o.transcript)) return o; } catch { /* try an earlier comma */ }
    if (cut <= 1) break;
  }
  return null;
}

/**
 * generateContent response → { summary, items: [{ kind, text, quote, check: 'ok' | 'proveri', why?, on }], tasks: [{ title, due, quote, check, why?, on }] }.
 * `on` (in the letter / saved) is true only when the quote is in `notes` AND every number of the text is in `notes`.
 * Group matching for tasks is left to notes.js (the screen passes the planner's groups); here only text and dates are checked.
 */
export function parseCall(json, notes, { maxItems = MAX_ITEMS, fromAudio = false, live = '' } = {}) {
  const raw = json?.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text || '').join('') || '';
  if (!raw) throw new GeminiError(json?.promptFeedback?.blockReason ? 'blocked' : 'empty');
  let data;
  try { data = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { data = repairCut(raw); if (!data) throw new GeminiError('empty'); } // an answer that was cut off (MAX_TOKENS) is repaired when its beginning is usable, instead of asking again
  const transcript = fromAudio ? toLatin(String(data?.transcript ?? '')).replace(/\s+/g, ' ').trim().slice(0, 20000) : '';
  if (fromAudio && wordCountOf(transcript) < 3) throw new GeminiError('empty'); // audio route: no transcript, nothing to check the quotes against
  notes = fromAudio ? transcript : toLatin(String(notes ?? ''));
  const judge = (text, quote, kind = '') => {
    if (!quoteFound(quote, notes)) return { check: 'proveri', why: quote ? 'quote' : 'noquote', on: false };
    if (!numbersCovered(text, notes) || !numbersCovered(text, quote)) return { check: 'proveri', why: 'number', on: false };
    if (wordSupport(text, notes) < 0.6) return { check: 'proveri', why: 'words', on: false };
    if (corrected(text, notes)) return { check: 'proveri', why: 'corrected', on: false };
    const sen = sentenceOf(quote, notes);
    if (approx(text, notes)) return { check: 'proveri', why: 'approx', on: false };
    if (negated(quote, notes, kind === 'important' ? NEG_IMP : NEG)) return { check: 'proveri', why: 'negation', on: false };
    if (kind !== 'toConfirm' && HEDGE.test(sen)) return { check: 'proveri', why: 'hedge', on: false }; /* a thing to confirm is uncertain by nature ("april ili možda maj") — that is exactly why it is asked */
    return { check: 'ok', on: true };
  };
  // audio route: the quotes are checked against the transcript Gemini itself returned — a self-consistent check. So a PROMISE (and a task) must also have its numbers in the LIVE dictation text;
  // with no usable live text nothing is switched on by itself (the planner ticks it). Words are not compared: live Serbian recognition is too weak for that.
  const liveL = fromAudio ? toLatin(String(live || '')) : '', liveOk = wordCountOf(liveL) >= 5;
  const liveCheck = (text, j) => (fromAudio && j.on && (!liveOk || !numbersCovered(text, liveL)) ? { check: 'proveri', why: 'live', on: false } : j);
  const items = [];
  for (const kind of KINDS) {
    for (const x of Array.isArray(data?.[kind]) ? data[kind] : []) {
      const text = cleanText(cut(x?.text, 240), notes).replace(/\s+/g, ' '), quote = cut(x?.quote, 300);
      if (text) items.push({ kind, text, quote, ...(kind === 'important' ? { sub: ['diet', 'allergy', 'other'].includes(x?.sub) ? x.sub : 'other' } : {}), ...(kind === 'promised' ? liveCheck(text, judge(text, quote)) : judge(text, quote, kind)) });
    }
  }
  const tasks = (Array.isArray(data?.tasks) ? data.tasks : []).map((x) => {
    const title = cleanText(cut(x?.title, 200), notes).replace(/\s+/g, ' '), quote = cut(x?.quote, 300), due = cut(x?.due, 10);
    // a date needs date words in the planner's own text; a relative day ("do petka") is a guess the screen shows for checking
    const evid = DATEWORDS.test(fold(quote) + ' ' + fold(notes).slice(0, 0) + ' ' + String(notes).toLowerCase()), ok = realDate(due) && evid;
    const literal = ok && (notes.includes(due) || notes.includes(due.split('-').reverse().join('.')));
    return { title, group: cut(x?.group, 120), quote, due: ok ? due : '', ...(ok && !literal ? { dueCheck: true } : {}), ...liveCheck(title, judge(title, quote)) };
  }).filter((x) => x.title).slice(0, 20);
  const contradicts = (Array.isArray(data?.contradicts) ? data.contradicts : []).map((x) => ({ text: cleanText(cut(x?.text, 240), notes).replace(/\s+/g, ' '), quote: cut(x?.quote, 300) })).filter((x) => x.text && quoteFound(x.quote, notes)).slice(0, 6);
  // who was spoken to: only text the planner really said (every word of it is in the notes); never a stored contact
  const said = (x) => { const t = cleanText(cut(x, 80), notes).replace(/\s+/g, ' '); const have = fold(notes).split(' ').map((w) => w.slice(0, 4)); return t && fold(t).split(' ').filter((w) => w.length >= 2).every((w) => have.includes(w.slice(0, 4))) ? t : ''; };
  const spoken = { name: said(data?.who?.name), org: said(data?.who?.org) };
  if (!spoken.name) spoken.org = '';
  const summary = cleanText(cut(data?.summary, 3000), notes);
  // per kind cap, keeping the verified ones first
  const capped = KINDS.flatMap((k) => items.filter((i) => i.kind === k).sort((a, b) => (b.on ? 1 : 0) - (a.on ? 1 : 0)).slice(0, maxItems));
  if (!summary && !capped.length && !tasks.length && !contradicts.length) throw new GeminiError('empty');
  // the short card (MI.15): shown to the planner only; each line must be supported by the planner's own words
  const clean1 = (x, n = 160) => cleanText(cut(x, n), notes).replace(/\s+/g, ' ').trim();
  const supported = (x) => x && numbersCovered(x, notes);
  const brief = [clean1(data?.brief, 200)].filter(supported)[0] || '';
  const obstacles = (Array.isArray(data?.obstacles) ? data.obstacles : []).map((x) => clean1(x)).filter(supported).slice(0, 5);
  const cur = (x) => String(x).replace(/\b(?:eur|evra|evro|evri|evra)\b|€/gi, 'evra'); // 'EUR' and 'evra' are the same amount
  const stub = /^(?:nije|nema|nepoznat|nepomenut|skrom|bez\b|-+$)/i;
  const budget = [clean1(data?.budget, 120)].filter((x) => x && !stub.test(fold(x)) && numbersCovered(cur(x), cur(notes)) && !corrected(x, notes) && !approx(x, notes))[0] || '';
  const dates = (Array.isArray(data?.dates) ? data.dates : []).map((x) => clean1(x, 80)).filter(supported).slice(0, 6);
  /* the safety net for the letter: summary lines the planner's own words support (numbers, 60% of the longer words, no hedge/correction) — used under "discussed" only when no item at all survived the checks, so a letter is never the bare frame while the card has key points */
  const keyPoints = summary.split('\n').map((l) => l.replace(/^[•\-\s]+/, '').trim()).filter((l) => l.length >= 12 && numbersCovered(l, notes) && (!fromAudio || !/\d/.test(l) || (liveOk && numbersCovered(l, liveL))) && wordSupport(l, notes) >= 0.6 && !corrected(l, notes) && !approx(l, notes) && !HEDGE.test(l)).slice(0, 5);
  /* FU.2: the personal lines — each must be said by the planner (a verbatim quote of 3+ words, 60% of its longer words, every number covered) before it can open the e-mail or reach a chat line (fuhook.js then decides what may travel) */
  const hookLine = (text, quote) => { const t = clean1(text, 120); return t && quoteFound(quote, notes) && numbersCovered(t, notes) && wordSupport(t, notes) >= 0.6 && !corrected(t, notes) ? t.replace(/[.!\s]+$/, '') : ''; };
  const hook = { topic: hookLine(data?.topic, data?.topicQuote), ask: hookLine(data?.ask, data?.askQuote) };
  return { summary, items: capped, tasks, contradicts, spoken, brief, obstacles, budget, dates, keyPoints, hook, ...(fromAudio ? { transcript } : {}) };
}

// ---------------- the letter ----------------
/** The texts of one kind that are switched on and not empty — the only things that can reach the letter. */
export const itemsOn = (items, kind) => items.filter((x) => x.kind === kind && x.on && String(x.text).trim()).map((x) => String(x.text).trim());

export const GREETINGS = { sr: ['Poštovani,', 'Poštovana,', 'Poštovani kolege,'], en: ['Dear Sir or Madam,'] };

/** Subject: "Hvala na razgovoru — <trip or group>" — one line, no control characters, never from the model. */
export function buildSubject(topic = '', lang = 'sr', kind = '') {
  const base = T(kind === 'dopuna' ? 'fu.dopuna.subject' : 'fu.subject', lang);
  const top = String(topic || '').replace(/[\r\n]+/g, ' ').trim();
  return (top ? `${base} — ${top}` : base).slice(0, FU_SUBJECT_MAX);
}

/**
 * The draft body from the verified pieces. `items` are the ones switched on; the frame text is fixed. Unfilled parts stay out — nothing is guessed.
 * greeting / signature are what the planner typed ('' → a neutral default / a visible "[ime]" placeholder so a blank is never sent unnoticed).
 */
export function composeBody({ greeting = '', discussed = [], promised = [], toConfirm = [], important = [], notOffer = true, intro = '', topic = '', ask = '' } = {}, lang = 'sr') { // (no signature: the letter ends on the regards line)
  const x = (k) => T(k, lang), bullets = (l) => l.map((i) => `• ${i}`);
  const L = [greeting.trim() || x('fu.greetingDefault'), '', intro || (topic ? x('fu.thanksTopic').replace('{topic}', topic) : x('fu.thanks'))]; // FU.2: the opening line names what THIS call was about (when the planner's own words said it)
  const stems = (t) => [...new Set(fold(t).split(' ').filter((w) => w.length >= 5).map((w) => w.slice(0, 5)))], tw = stems(topic);
  const restates = (d) => tw.length >= 2 && stems(d).filter((w) => tw.includes(w)).length / tw.length >= 0.7; /* a discussed line that only says the topic again is dropped: the opening line already did */
  const disc = topic ? discussed.filter((d) => !restates(d)) : discussed;
  if (disc.length) L.push('', x('fu.discussed'), ...bullets(disc));
  if (important.length) L.push('', x('fu.important'), ...bullets(important)); // what the client said must be known for the stay (allergies, diet…): its own point, never buried
  if (promised.length) L.push('', x('fu.promised'), ...bullets(promised));
  if (toConfirm.length) L.push('', x(toConfirm.length === 1 ? 'fu.confirm1' : 'fu.confirm'), ...bullets(toConfirm)); // one item: a plain heading
  else L.push('', x('fu.confirmGeneric'));
  /* the close (user, 2026-12-04): "generic is good when there is no other option; if there is something better based on the call, use that" — the ONE question the client was asked (verified, privacy-guarded),
     else the ONE thing the agency promised (only when exactly one, so nothing arbitrary is picked), else the generic line. Never an unverified sentence. */
  const askStems = ask ? stems(ask) : [], covered = askStems.length > 0 && toConfirm.some((c) => { const cs = stems(c); return askStems.filter((w) => cs.includes(w)).length / askStems.length >= 0.6; }); /* the question the e-mail already lists under "potvrdite sledeće" is not asked twice */
  const askClose = ask && !covered;
  const one = promised.length === 1 ? safeLine(promised[0], { max: 120, loose: true }) : '';
  L.push('', intro ? x('fu.close') : askClose ? x('fu.closeAsk').replace('{ask}', ask) : one ? x('fu.closePromise').replace('{item}', one.charAt(0).toLowerCase() + one.slice(1)) : x('fu.close')); // FU.2: the close is the next step — after a confirm list a soft "as soon as you confirm", the one question when there is no list, else the generic line
  if (notOffer) L.push(x('fu.notOffer'));
  L.push('', x('fu.regards')); // the draft ends exactly here (user, 2026-12-03): no name, no agency, no placeholder — the planner signs in the mail program
  return L.join('\n');
}
/** A next step the model did not list as a task but the planner SAID (a verified promise, or a thing to confirm) still becomes a task — never nothing. Promises first. */
/** Two short texts about the same thing (shared content words, folded) — a promise and the task the model made for it. */
export function similarTitle(a, b) {
  const w = (x) => [...new Set(fold(x).split(' ').filter((t) => t.length >= 4).map((t) => t.slice(0, 5)))];
  const A = w(a), B = w(b); if (!A.length || !B.length) return false;
  return A.filter((t) => B.includes(t)).length / Math.min(A.length, B.length) >= 0.5;
}
export function tasksFromItems(items, max = 3, lang = 'sr', kinds = ['promised', 'toConfirm']) {
  const clean = (x) => String(x).replace(/\s+/g, ' ').replace(/[.!]+$/, '').trim().slice(0, 200);
  const on = (k) => (kinds.includes(k) ? (items || []).filter((i) => i.on && i.kind === k && clean(i.text)) : []);
  return [...on('promised').map((i) => clean(i.text)), ...on('toConfirm').map((i) => `${lang === 'en' ? 'Confirm' : 'Potvrditi'}: ${clean(i.text)}`)].slice(0, max).map((title) => ({ title, on: true }));
}
/** Bracketed placeholders still in a draft ([ime], [proveri …]) — the screen warns before copying. */
export const placeholdersLeft = (body) => (String(body).match(/\[[^\]\n]{1,60}\]/g) || []);

// ---------------- mailto ----------------
const MAIL = /^[^\s@<>"',;?&=%#]+@[^\s@<>"',;?&=%#]+\.[^\s@<>"',;?&=%#]{2,}$/;
export const validEmail = (x) => MAIL.test(String(x || '').trim());
export const MAILTO_MAX = 1800;
/**
 * mailto: link — only `subject` and `body`, encoded; the address is the one the planner typed (validated) or none. Nothing from the model can add
 * cc / bcc (a typed address with a comma, semicolon, space or "?" is refused). → { url, tooLong } — over MAILTO_MAX the screen offers Copy only.
 */
export function mailtoUrl({ to = '', subject = '', body = '' } = {}) {
  const addr = validEmail(to) ? String(to).trim() : '';
  const enc = (x) => encodeURIComponent(String(x).replace(/\r?\n/g, '\r\n'));
  const url = `mailto:${addr}?subject=${encodeURIComponent(String(subject).replace(/[\r\n]+/g, ' '))}&body=${enc(body)}`;
  return { url, tooLong: url.length > MAILTO_MAX };
}
