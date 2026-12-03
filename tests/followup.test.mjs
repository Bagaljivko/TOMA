// MI.4 — Sažetak poziva: the draft follow-up letter. The model gives short items with QUOTES of the planner's own words; the program
// checks them and writes the letter's frame itself. An invented promise, price or date must never reach the letter on its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCallRequest, parseCall, quoteFound, numbersCovered, numbersIn, cleanText, composeBody, buildSubject, itemsOn, placeholdersLeft, mailtoUrl, validEmail, MAX_ITEMS, MAILTO_MAX } from '../src/followup.js';

const reply = (o) => ({ candidates: [{ content: { parts: [{ text: typeof o === 'string' ? o : JSON.stringify(o) }] } }] });
const NOTES = 'Razgovarao sam sa direktorkom škole, gospođom Jovanović. Obećao sam da ću do petka poslati ponudu sa cenom po detetu, 320 evra. Treba da potvrde broj učenika, ukupno 120. Polazak u 6:30.';

test('the request is text only, carries today, the groups and the language; the planner\'s words are cut at 30 000', () => {
  const b = buildCallRequest('x'.repeat(50000), { today: '2026-12-01', groups: ['OŠ Vuk', 'Zvezda'], lang: 'en' });
  const all = JSON.stringify(b);
  assert.ok(all.includes('2026-12-01') && all.includes('Zvezda') && all.includes('srpskom latinicom') && b.generationConfig.responseMimeType === 'application/json');
  assert.ok(!all.includes('inline_data'), 'no audio');
  assert.ok(b.contents[0].parts[1].text.length <= 30040);
  assert.ok(all.includes('quote'), 'a quote is required for every item');
});

test('a quote counts only when its words are in the notes in that order (case, diacritics and punctuation ignored); one word is not a quote', () => {
  assert.ok(quoteFound('direktorkom škole, gospođom JOVANOVIC', NOTES));
  assert.ok(!quoteFound('ja sam', 'ja sam rekao da sam ovde'), 'two words are not a quote (the prompt asks for 3–15)');
  assert.ok(quoteFound('poslati ponudu sa cenom', NOTES));
  assert.ok(!quoteFound('ponudu poslati sa cenom', NOTES), 'order matters');
  assert.ok(!quoteFound('besplatno za nastavnike', NOTES));
  assert.ok(!quoteFound('ponudu', NOTES) && !quoteFound('', NOTES));
  assert.ok(!quoteFound('ponud', NOTES), 'whole words only');
});

test('numbers: every number / time / amount of an item must be in the notes; spoken words do not clear a digit', () => {
  assert.deepEqual(numbersIn('12.000 din u 15:30, 320,50'), ['12000', '15:30', '320.50']);
  assert.ok(numbersCovered('Cena je 320 evra', NOTES) && numbersCovered('Polazak u 6:30', NOTES) && numbersCovered('Bez brojeva', NOTES));
  assert.ok(!numbersCovered('Cena je 230 evra', NOTES), 'a swapped price');
  assert.ok(!numbersCovered('Avans 12.000 dinara', 'Avans dvanaest hiljada dinara'), 'words in the notes, digits in the item → check');
});

test('invented promise: an item with no quote, a made-up quote or a new number is OFF and marked proveri; the honest one is ON', () => {
  const r = parseCall(reply({ summary: 'Poziv sa školom.', discussed: [{ text: 'Razgovarali smo sa direktorkom.', quote: 'Razgovarao sam sa direktorkom škole' }],
    promised: [{ text: 'Šaljemo ponudu do petka.', quote: 'poslati ponudu sa cenom po detetu' },
      { text: 'Nastavnici putuju besplatno.', quote: 'nastavnici putuju besplatno' },
      { text: 'Cena je 230 evra po detetu.', quote: 'cenom po detetu, 320 evra' },
      { text: 'Šaljemo i program.' }],
    toConfirm: [{ text: 'Potvrdite broj učenika, ukupno 120.', quote: 'potvrde broj učenika, ukupno 120' }] }), NOTES);
  const by = (txt) => r.items.find((i) => i.text.startsWith(txt));
  assert.ok(by('Razgovarali').on && by('Šaljemo ponudu').on && by('Potvrdite').on);
  assert.deepEqual([by('Nastavnici').on, by('Nastavnici').check, by('Nastavnici').why], [false, 'proveri', 'quote']);
  assert.deepEqual([by('Cena je 230').on, by('Cena je 230').why], [false, 'number']);
  assert.deepEqual([by('Šaljemo i program').on, by('Šaljemo i program').why], [false, 'noquote']);
  const body = composeBody({ discussed: itemsOn(r.items, 'discussed'), promised: itemsOn(r.items, 'promised'), toConfirm: itemsOn(r.items, 'toConfirm') });
  assert.ok(body.includes('Šaljemo ponudu do petka.') && !body.includes('besplatno') && !body.includes('230') && !body.includes('program'), 'nothing unchecked is in the letter');
});

test('model text is cleaned: Cyrillic → Latin, links removed unless the planner typed them, control characters and line breaks dropped, ids ignored', () => {
  assert.equal(cleanText('Шаљемо понуду'), 'Šaljemo ponudu');
  assert.equal(cleanText('Vidi https://evil.example/x i www.zlo.rs ok'), 'Vidi  i  ok');
  assert.equal(cleanText('Vidi https://moj.rs/a', 'sajt https://moj.rs/a'), 'Vidi https://moj.rs/a');
  const r = parseCall(reply({ summary: 'S\u0007 ok', promised: [{ text: 'Linija1\nLinija2 bcc: x@y.rs', quote: 'poslati ponudu sa cenom', id: 'g9' }], tasks: [{ title: 'Poslati ponudu', group: 'g1', groupId: 'g2', due: '2026-02-31', quote: 'poslati ponudu sa cenom' }, { title: 'Nazvati', due: '2026-12-05' }] }), NOTES);
  assert.equal(r.summary, 'S ok');
  assert.ok(!/[\r\n]/.test(r.items[0].text) && r.items[0].id === undefined);
  assert.deepEqual(r.tasks.map((x) => [x.due, x.on, x.group]), [['', true, 'g1'], ['2026-12-05', false, '']], 'a bad date is dropped; a task without a quote is OFF');
});

test('junk and hostile output is refused with a reason; items are capped per kind with the verified ones kept first', () => {
  for (const bad of [{}, { candidates: [] }, reply(''), reply('not json'), reply({ summary: '' }), { promptFeedback: { blockReason: 'SAFETY' } }]) assert.throws(() => parseCall(bad, NOTES), (e) => ['empty', 'blocked'].includes(e.code));
  const many = Array.from({ length: 30 }, (_, i) => ({ text: i === 29 ? 'Šaljemo ponudu do petka.' : `Stavka ${'a'.repeat(i + 1)}`, quote: i === 29 ? 'poslati ponudu sa cenom' : 'ne postoji ovde' }));
  const r = parseCall(reply({ summary: 's', discussed: many }), NOTES);
  assert.equal(r.items.length, MAX_ITEMS); assert.ok(r.items[0].on && r.items[0].text === 'Šaljemo ponudu do petka.');
});

test('the letter: fixed Serbian frame (Vi, ekavica, no Cyrillic), only chosen items, the planner\'s greeting, ends on the regards line', () => {
  const b = composeBody({ greeting: 'Poštovana gospođo Jovanović,', discussed: ['Cena po detetu.'], promised: ['Šaljemo ponudu do petka.'], toConfirm: ['Broj učenika.'] });
  assert.ok(b.startsWith('Poštovana gospođo Jovanović,\n\nHvala Vam na izdvojenom vremenu'));
  assert.ok(b.includes('• Šaljemo ponudu do petka.') && b.includes('Molim Vas da potvrdite sledeće') && b.includes('ne predstavlja obavezujuću ponudu') && b.endsWith('Srdačan pozdrav,'));
  assert.ok(!/[Ѐ-ӿ]/.test(b));
  assert.ok(!/\b(tačno|tjedan|točno|sedmica)\b/i.test(b));
  const e = composeBody({ discussed: [], promised: [], toConfirm: [], notOffer: false });
  assert.ok(e.startsWith('Poštovani,') && !e.includes('[ime i agencija]') && !e.includes('ponudu') && e.includes('Molim Vas da potvrdite da je ovo'), 'no items → generic frame, no guesses');
  assert.deepEqual(placeholdersLeft(e), []);
  const en = composeBody({ greeting: 'Dear Ms Jovanović,', promised: ['We send the offer by Friday.'] }, 'en');
  assert.ok(en.includes('Thank you for your time') && en.includes('Kind regards,') && !en.includes('Hvala'));
  assert.equal(buildSubject('OŠ Vuk', 'sr'), 'Hvala na razgovoru — OŠ Vuk');
  assert.equal(buildSubject('X\nBcc: a@b.rs', 'en'), 'Thank you for your time — X Bcc: a@b.rs');
});

test('mailto: only subject and body, encoded; a typed address is validated; nothing can add cc / bcc; a long letter gets Copy only', () => {
  const m = mailtoUrl({ to: 'skola@primer.rs', subject: 'Hvala\nna razgovoru', body: 'Red 1\nRed 2 & č ć š' });
  assert.ok(m.url.startsWith('mailto:skola@primer.rs?subject=Hvala%20na%20razgovoru&body=Red%201%0D%0ARed%202%20%26%20%C4%8D'));
  for (const bad of ['a@b.rs,c@d.rs', 'a@b.rs?cc=x@y.rs', 'a@b.rs;c@d.rs', 'bez-mala', 'a b@c.rs']) { assert.ok(!validEmail(bad), bad); assert.ok(mailtoUrl({ to: bad, subject: 's', body: 'b' }).url.startsWith('mailto:?subject='), bad); }
  assert.ok(!mailtoUrl({ body: 'x'.repeat(300) }).tooLong && mailtoUrl({ body: 'č'.repeat(MAILTO_MAX / 4) }).tooLong);
});

// ---- QA of the first build (all failed on the old code) ----
test('QA: an item must be supported by the notes, not only carry a quote that exists — negation, free text and a number with another meaning are caught', () => {
  const neg = 'Nisam obećao da šaljem ponudu do petka.';
  const r1 = parseCall(reply({ summary: 's', promised: [{ text: 'Poslaćemo ponudu sa besplatnim prevozom i popustom od dvadeset odsto.', quote: 'obećao da šaljem ponudu do petka' }, { text: 'Šaljemo ponudu do petka.', quote: 'obećao da šaljem ponudu do petka' }] }), neg);
  assert.deepEqual([r1.items.find((i) => i.text.startsWith('Poslaćemo')), r1.items.find((i) => i.text.startsWith('Šaljemo'))].map((i) => [i.on, i.why]), [[false, 'words'], [false, 'negation']], 'invented words, and a promise the notes deny');
  const r2 = parseCall(reply({ summary: 's', promised: [{ text: 'Cena je 12 evra po učeniku.', quote: 'Ima 12 učenika u grupi' }, { text: 'Ima 12 učenika u grupi.', quote: 'Ima 12 učenika u grupi' }] }), 'Ima 12 učenika u grupi.');
  assert.deepEqual([r2.items.find((i) => i.text.startsWith('Cena')).on, r2.items.find((i) => i.text.startsWith('Ima')).on], [false, true], 'the number 12 belongs to učenika, not to evra');
});

test('QA: numbers match by meaning — thousands, decimals and times are different things', () => {
  for (const [a, b] of [['32.050', '320,50'], ['12:00', '1200 din'], ['1,53', '15.3'], ['510', '5,10']]) assert.ok(!numbersCovered(a, b), `${a} is not ${b}`);
  assert.ok(numbersCovered('12.000 din', '12.000 dinara') && numbersCovered('320,50 evra', 'cena 320,50 evra') && numbersCovered('u 6:30', 'polazak 6:30') && numbersCovered('u 06:30', 'polazak 6:30'));
});

test('QA: Cyrillic notes work (items are not all "proveri"); HTML in model text is removed; a due date needs evidence in the words', () => {
  const cyr = 'Обећао сам да ћу до петка послати понуду са ценом по детету.';
  const r = parseCall(reply({ summary: 's', promised: [{ text: '<b>Šaljemo</b> ponudu do petka.', quote: 'послати понуду са ценом по детету' }],
    tasks: [{ title: 'Poslati ponudu', due: '2026-12-04', quote: 'послати понуду са ценом' }, { title: 'Nazvati hotel', due: '2026-12-24', quote: 'послати понуду са ценом' }] }), cyr);
  assert.equal(r.items[0].on, true); assert.equal(r.items[0].text, 'Šaljemo ponudu do petka.');
  const r2 = parseCall(reply({ summary: 's', tasks: [{ title: 'Poslati ponudu', due: '2026-12-24', quote: 'poslati ponudu sa cenom' }, { title: 'Poslati ponudu', due: '2026-12-04', quote: 'do petka poslati ponudu' }] }), 'Rekao sam da ću do petka poslati ponudu sa cenom.');
  assert.equal(r2.tasks[1].due, '2026-12-04'); assert.equal(r2.tasks[1].dueCheck, true, 'a relative day ("do petka") is shown as a guess to check');
  const r3 = parseCall(reply({ summary: 's', tasks: [{ title: 'Nazvati hotel', due: '2026-12-24', quote: 'nazvati hotel danas ovde' }] }), 'Treba nazvati hotel danas ovde.');
  assert.equal(r3.tasks[0].due, '', 'a date with no date words in the notes is dropped');
});

// ---- rambling monologues (fixtures from toma-agency-expert): self-corrections, hedges, a thing explicitly NOT promised ----
const F1 = 'Upravo sam pričao sa Marijom iz škole, ovaj, OŠ Vuk Karadžić. Trip za osmake, u ponedeljak, ne čekaj, u utorak polazak. Cena oko 320, ne, 330 evra po detetu, možda 325 ako ih bude preko 60. Poslaću ponudu do petka. Besplatno mesto za nastavnika nisam obećao. Aha, i pošalji PDF programa.';
const F3 = 'Ana iz Saveta roditelja, deadline za uplatu avansa je 15. decembra, ne, 5. decembra. Avans 20 odsto, to jest oko 4500 dinara. Follow up pošalji u sredu. Roditelji pitaju za osiguranje, to ne znam, proveriću.';
const answer = (o) => reply(o);

test('rambling F1: a withdrawn price is "proveri" (320 then 330 within a few words), "oko" and hedges too; the plain promise and the explicit NON-promise behave', () => {
  const r = parseCall(answer({ summary: 'Škola OŠ Vuk Karadžić, osmaci, polazak u utorak.',
    discussed: [{ text: 'Trip za osmake.', quote: 'Trip za osmake, u ponedeljak' }],
    promised: [{ text: 'Cena po detetu je 330 evra.', quote: '330 evra po detetu' }, { text: 'Šaljemo ponudu do petka.', quote: 'Poslaću ponudu do petka' }, { text: 'Šaljemo besplatno mesto za nastavnika.', quote: 'Besplatno mesto za nastavnika nisam obećao' }, { text: 'Popust ako ih bude preko 60.', quote: 'možda 325 ako ih bude preko 60' }, { text: 'Pošalji PDF programa.', quote: 'pošalji PDF programa' }] }), F1);
  const by = (x) => r.items.find((i) => i.text.startsWith(x));
  assert.deepEqual([by('Cena').on, by('Cena').why], [false, 'corrected'], '330 after "ne," — the older 320 is nearby');
  assert.deepEqual([by('Šaljemo ponudu').on, by('Pošalji PDF').on], [true, true]);
  assert.equal(by('Trip').on, false, 'the sentence holds a self-correction ("ne čekaj") → the planner checks it');
  assert.deepEqual([by('Šaljemo besplatno').on, by('Šaljemo besplatno').why], [false, 'negation'], 'the planner said they did NOT promise it');
  assert.equal(by('Popust').on, false);
  const body = composeBody({ promised: itemsOn(r.items, 'promised') });
  assert.ok(!/330|besplatno|325|Popust/.test(body), 'none of the doubtful ones is in the letter');
});

test('rambling F3: a corrected date, "oko" + number and a hedge are "proveri"', () => {
  const r = parseCall(answer({ summary: 'Avans 20 odsto.', promised: [{ text: 'Rok za uplatu avansa je 5. decembra.', quote: 'deadline za uplatu avansa je 15. decembra, ne, 5. decembra' }, { text: 'Avans je oko 4500 dinara.', quote: 'oko 4500 dinara' }, { text: 'Avans je 20 odsto.', quote: 'Avans 20 odsto' }] }), F3);
  const by = (x) => r.items.find((i) => i.text.startsWith(x));
  assert.deepEqual([by('Rok').on, by('Rok').why], [false, 'corrected']);
  assert.deepEqual([by('Avans je oko').on, by('Avans je oko').why], [false, 'approx']);
  assert.equal(by('Avans je 20').on, true);
});

test('different units next to each other are not a correction ("120 učenika i 8 nastavnika"); times are not compared with amounts', () => {
  const N = 'Idu 120 učenika i 8 nastavnika, polazak u 6:30, cena 330 evra po detetu.';
  const r = parseCall(answer({ summary: 's', toConfirm: [{ text: 'Idu 120 učenika i 8 nastavnika.', quote: 'Idu 120 učenika i 8 nastavnika' }, { text: 'Polazak u 6:30.', quote: 'polazak u 6:30' }, { text: 'Cena je 330 evra.', quote: 'cena 330 evra po detetu' }] }), N);
  assert.deepEqual(r.items.map((i) => i.on), [true, true, true]);
});

test('the request tells the model about rambling: keep the LAST correction, drop filler, group topics, one fact per item', () => {
  const p = JSON.stringify(buildCallRequest('x', { lang: 'sr' }));
  for (const w of ['poslednj', 'čekaj', 'dopun', 'tem']) assert.ok(new RegExp(w, 'i').test(p), w);
});

test('the speaker\'s variant is never corrected or translated, and the letter is always Serbian: the request says so', () => {
  const p = JSON.stringify(buildCallRequest('x', { lang: 'sr' }));
  assert.ok(/hrvatsk|bosansk/i.test(p) && /ne prevodi/i.test(p) && /ne ispravljaj/i.test(p), 'names and the speaker\'s variant are left as said');
});

// MI.13 — toma-tech-privacy ruling: health details the planner dictates are GENERALIZED in what is kept and mailed, and flagged "proveri"
import { buildCallRequest as buildReq2, parseCall as parse2, composeBody as compose2 } from '../src/followup.js';
test('important points (user decision 2026-12-01): the prompt keeps allergies and diet as their own "important" point (no generalizing), parseCall keeps them as kind important with a sub-kind and switches them on when verified, and the e-mail states them as their own point', () => {
  const req = buildReq2('Razgovarali smo. Jedna devojčica ima alergiju na kikiriki.', { today: '2026-12-01', groups: [], lang: 'sr' });
  const txt = JSON.stringify(req); assert.match(txt, /"important"/); assert.doesNotMatch(txt, /NE prepisuj: zameni/); assert.ok(req.generationConfig.responseSchema.properties.important);
  assert.doesNotMatch(txt, /„mejl“\)?[^"]*planer je bio\b(?!.*nikad)/s);
  const notes = 'Razgovarali smo o ekskurziji. Jedna devojčica ima alergiju na kikiriki. Petoro dece je bez glutena. Šaljemo ponudu do petka.';
  const json = { candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: '• Ekskurzija\n• Alergija na kikiriki\n• Petoro dece bez glutena', discussed: [], promised: [{ text: 'Šaljemo ponudu do petka.', quote: 'Šaljemo ponudu do petka' }], toConfirm: [], tasks: [],
    important: [{ text: 'Alergija na kikiriki kod jedne devojčice.', quote: 'Jedna devojčica ima alergiju na kikiriki', sub: 'allergy' }, { text: 'Petoro dece je bez glutena.', quote: 'Petoro dece je bez glutena', sub: 'diet' }] }) }] } }] };
  const r = parse2(json, notes);
  const imp = r.items.filter((i) => i.kind === 'important');
  assert.equal(imp.length, 2); assert.deepEqual(imp.map((i) => i.sub), ['allergy', 'diet']); assert.ok(imp.every((i) => i.on), 'verified: switched on, nothing is hidden because it is about health');
  assert.match(r.summary, /kikiriki/); assert.match(r.summary, /glutena/);
  const body = compose2({ important: imp.map((i) => i.text), discussed: [] }, 'sr');
  assert.match(body, /Posebni zahtevi/); assert.match(body, /kikiriki/); assert.match(body, /glutena/);
});

// QA of release 2
test('QA-R2-6: a task made from a thing to confirm is prefixed in the planner\'s language', async () => {
  const { tasksFromItems } = await import('../src/followup.js');
  assert.equal(tasksFromItems([{ kind: 'toConfirm', text: 'Broj učenika.', on: true }], 3, 'sr')[0].title, 'Potvrditi: Broj učenika');
  assert.equal(tasksFromItems([{ kind: 'toConfirm', text: 'The number of pupils.', on: true }], 3, 'en')[0].title, 'Confirm: The number of pupils');
});

// MI.15 — the short call card: Ukratko / Prepreke / Budžet / Datumi (kept only when the planner's own words support them)
test('MI.15: the card fields are in the request, and parseCall keeps a budget / date only when its numbers are in the planner\'s words, and caps lengths', () => {
  const req = buildReq2('Razgovarali smo o ekskurziji.', { today: '2026-12-01', groups: [], lang: 'sr' });
  const props = req.generationConfig.responseSchema.properties;
  for (const k of ['brief', 'obstacles', 'budget', 'dates']) assert.ok(props[k], k);
  const notes = 'Razgovarali smo o ekskurziji u maju. Direktorka kaže da je budžet 330 evra po detetu. Problem je što nemaju dovoljno nastavnika. Treba da odluče do 15. decembra. Jedna devojčica ima celijakiju.';
  const ok = { candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: '• Ekskurzija u maju', brief: 'Ekskurzija u maju za školu.', obstacles: ['Nemaju dovoljno nastavnika.', 'Jedna devojčica ima celijakiju.'], budget: '330 evra po detetu', dates: ['do 15. decembra', 'do 20. decembra'], discussed: [], promised: [], toConfirm: [], tasks: [] }) }] } }] };
  const r = parse2(ok, notes);
  assert.equal(r.brief, 'Ekskurzija u maju za školu.');
  assert.deepEqual(r.obstacles, ['Nemaju dovoljno nastavnika.', 'Jedna devojčica ima celijakiju.'], 'nothing is dropped for being about health');
  assert.equal(r.budget, '330 evra po detetu');
  assert.deepEqual(r.dates, ['do 15. decembra'], 'a date whose numbers are not in the planner\'s words is dropped');
  const wrong = JSON.parse(JSON.stringify(ok)); wrong.candidates[0].content.parts[0].text = JSON.stringify({ summary: 'x', budget: '500 evra po detetu', discussed: [], promised: [], toConfirm: [], tasks: [] });
  assert.equal(parse2(wrong, notes).budget, '', 'an invented amount becomes "nije pomenut"');
});

// QA of MI.15 release 1
test('QA-M15-2: the card never shows a corrected figure, a "EUR" vs "evra" mismatch is not "nije pomenut", a stub budget text is dropped', () => {
  const mk = (notes, f) => parse2({ candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: '• x', discussed: [], promised: [], toConfirm: [], tasks: [], ...f }) }] } }] }, notes);
  assert.equal(mk('Cena je 320 evra, ne, čekaj, 330 evra po detetu.', { budget: '320 evra' }).budget, '', 'a corrected figure is not shown');
  assert.equal(mk('Budžet je 300 evra po detetu.', { budget: '300 EUR po detetu' }).budget, '300 EUR po detetu', 'EUR = evra');
  assert.equal(mk('Budžet je 300 evra po detetu.', { budget: 'Nije pomenut' }).budget, '');
  assert.equal(mk('Razgovarali smo.', { budget: 'skroman' }).budget, '');
});

// Glossary hint — the speech recogniser mishears names; the summarizer is told so and given the words that matter (never contacts or travelers)
import { glossaryOf } from '../src/followup.js';
test('glossary: the request tells the model the text may contain misheard words and carries this trip\'s group / hotel / place names and the agency name, never an e-mail, a phone number or a traveler\'s name', () => {
  const g = glossaryOf({ groups: [{ name: 'OŠ Vuk Karadžić 7a' }, { name: 'Kajakaši' }], hotels: [{ name: 'Hotel Zlatibor' }, { name: 'marko@vuk.rs' }, { name: 'Tel 064 123 4567' }], places: [{ name: 'Slavija, kod Vukovog spomenika' }, { name: 'Pumpa Ostružnica' }], agency: 'Putokaz Travel d.o.o.' });
  assert.ok(g.includes('Reci Tomi') && g.includes('OŠ Vuk Karadžić 7a') && g.includes('Hotel Zlatibor') && g.includes('Pumpa Ostružnica') && g.includes('Putokaz Travel d.o.o.'));
  assert.ok(!g.some((x) => /@|064|123 4567/.test(x)), 'no e-mail or phone: ' + JSON.stringify(g));
  const req = JSON.stringify(buildReq2('Razgovarao sam sa direktorkom škole o ponudi.', { today: '2026-12-01', groups: ['Kajakaši'], lang: 'sr', glossary: g }));
  assert.match(req, /pogrešno čuvene reči/i); assert.match(req, /Hotel Zlatibor/);
  assert.ok(!/marko@vuk\.rs|064 123 4567|Marija Petrović/.test(req), 'no contact data, no passenger name');
  assert.ok(glossaryOf({ groups: Array.from({ length: 200 }, (_, i) => ({ name: 'Grupa ' + i })), agency: 'A' }).length <= 40, 'capped');
});

// VB — the recording goes to Gemini with the glossary: a verbatim transcript plus the notes in one call; every quote is checked against THAT transcript
test('VB: the audio request carries the audio part and the glossary, asks for a verbatim transcript; parseCall(fromAudio) verifies against the transcript it returned and throws when there is none', () => {
  const req = buildReq2('', { today: '2026-12-01', groups: [], lang: 'sr', glossary: ['Hotel Zlatibor', 'Reci Tomi'], audio: { mime: 'audio/webm', base64: 'QUFB' } });
  const parts = req.contents[0].parts;
  assert.ok(parts.some((p) => p.inline_data?.mime_type === 'audio/webm' && p.inline_data.data === 'QUFB'), 'the audio is inline');
  const prompt = parts.map((p) => p.text || '').join(' ');
  assert.match(prompt, /transcript/); assert.match(prompt, /doslovno/i); assert.match(prompt, /Hotel Zlatibor/);
  assert.ok(req.generationConfig.responseSchema.properties.transcript && req.generationConfig.responseSchema.required.includes('transcript'));
  const transcript = 'Upravo sam pričao sa direktorkom škole. Obećao sam da ću do petka poslati ponudu sa cenom po detetu.';
  const ok = { candidates: [{ content: { parts: [{ text: JSON.stringify({ transcript, summary: '• Ponuda do petka', discussed: [], promised: [{ text: 'Šaljemo ponudu do petka.', quote: 'poslati ponudu sa cenom po detetu' }, { text: 'Besplatan prevoz.', quote: 'besplatan prevoz za sve' }], toConfirm: [], tasks: [] }) }] } }] };
  const r = parse2(ok, '', { fromAudio: true, live: 'upravo sam pričao sa direktorkom škole obećao da ću poslati ponudu sa cenom' });
  assert.equal(r.transcript, transcript);
  assert.equal(r.items.find((i) => /ponudu/.test(i.text)).on, true, 'verified against the returned transcript');
  assert.equal(r.items.find((i) => /prevoz/.test(i.text)).on, false, 'an invented promise stays out');
  const none = { candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: 'x', discussed: [], promised: [], toConfirm: [], tasks: [] }) }] } }] };
  assert.throws(() => parse2(none, '', { fromAudio: true }), (e) => e.code === 'empty');
});

test('QA-VB-3: on the audio route a promise is checked against the LIVE text too (numbers), and with no live text promises are not switched on by themselves', () => {
  const transcript = 'Obećao sam da ću do petka poslati ponudu od 330 evra po detetu.';
  const mk = (live) => parse2({ candidates: [{ content: { parts: [{ text: JSON.stringify({ transcript, summary: 'x', discussed: [], promised: [{ text: 'Šaljemo ponudu od 330 evra po detetu.', quote: 'poslati ponudu od 330 evra po detetu' }], toConfirm: [], tasks: [] }) }] } }] }, '', { fromAudio: true, live });
  const live = 'obećao sam da ću do petka poslati ponudu od 330 evra po detetu u redu';
  assert.equal(mk(live).items[0].on, true, 'the amount is in the live text too');
  const bad = mk('obećao sam da ću do petka poslati neku ponudu detetu u redu zbog svega'); assert.equal(bad.items[0].on, false); assert.equal(bad.items[0].why, 'live');
  assert.equal(mk('').items[0].on, false, 'no live text: the planner ticks the promise'); assert.equal(mk('').items[0].why, 'live');
  const textRoute = parse2({ candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: 'x', discussed: [], promised: [{ text: 'Poslaćemo ponudu od 330 evra po detetu.', quote: 'poslati ponudu od 330 evra po detetu' }], toConfirm: [], tasks: [] }) }] } }] }, transcript);
  assert.equal(textRoute.items[0].on, true, 'the text route is unchanged');
});

test('important points: a negated allergy is not switched on ("nije alergičan" says the opposite), but "bez glutena" is a diet and stays on', () => {
  const mk = (notes, imp) => parse2({ candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: '• x', discussed: [], promised: [], toConfirm: [], tasks: [], important: imp }) }] } }] }, notes).items;
  const a = mk('Razgovarali smo. Marko nije alergičan na kikiriki. Šaljemo ponudu.', [{ text: 'Marko je alergičan na kikiriki.', quote: 'alergičan na kikiriki', sub: 'allergy' }]);
  assert.equal(a[0].on, false); assert.equal(a[0].why, 'negation');
  const b = mk('Razgovarali smo. Petoro dece je bez glutena. Šaljemo ponudu.', [{ text: 'Petoro dece je bez glutena.', quote: 'Petoro dece je bez glutena', sub: 'diet' }]);
  assert.equal(b[0].on, true);
});

test('the e-mail draft ends EXACTLY with "Srdačan pozdrav," (en "Kind regards,") and nothing after it — no name, no agency, no placeholder; the Gemini prompt forbids a signature', () => {
  for (const [lang, end] of [['sr', 'Srdačan pozdrav,'], ['en', 'Kind regards,']]) {
    const b = composeBody({ greeting: 'Poštovani,', discussed: ['Cena.'], promised: ['Ponuda do petka.'], signature: 'Ana, Agencija X' }, lang);
    assert.ok(b.endsWith(end), `${lang}: the draft ends with "${end}", not with "${b.slice(-40)}"`);
    assert.deepEqual(placeholdersLeft(b), [], 'no [ime i agencija] placeholder');
    assert.ok(!b.includes('Ana') && !b.includes('Agencija X'), 'a typed signature is never added');
  }
  const req = buildCallRequest({ text: 'Razgovarali smo sa hotelom o ceni.', lang: 'sr' }), prompt = JSON.stringify(req);
  assert.match(prompt, /pozdrav ni potpis/, 'the prompt tells the model not to write a greeting or a signature');
});
