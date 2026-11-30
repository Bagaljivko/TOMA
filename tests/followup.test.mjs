// MI.4 — Sažetak poziva: the draft follow-up letter. The model gives short items with QUOTES of the planner's own words; the program
// checks them and writes the letter's frame itself. An invented promise, price or date must never reach the letter on its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCallRequest, parseCall, quoteFound, numbersCovered, numbersIn, cleanText, composeBody, buildSubject, itemsOn, placeholdersLeft, mailtoUrl, validEmail, MAX_ITEMS, MAILTO_MAX } from '../src/followup.js';

const reply = (o) => ({ candidates: [{ content: { parts: [{ text: typeof o === 'string' ? o : JSON.stringify(o) }] } }] });
const NOTES = 'Razgovarao sam sa direktorkom škole, gospođom Jovanović. Obećao sam da ću do petka poslati ponudu sa cenom po detetu, 320 evra. Treba da potvrde broj učenika, oko 120. Polazak u 6:30.';

test('the request is text only, carries today, the groups and the language; the planner\'s words are cut at 30 000', () => {
  const b = buildCallRequest('x'.repeat(50000), { today: '2026-12-01', groups: ['OŠ Vuk', 'Zvezda'], lang: 'en' });
  const all = JSON.stringify(b);
  assert.ok(all.includes('2026-12-01') && all.includes('Zvezda') && all.includes('English') && b.generationConfig.responseMimeType === 'application/json');
  assert.ok(!all.includes('inline_data'), 'no audio');
  assert.ok(b.contents[0].parts[1].text.length <= 30040);
  assert.ok(all.includes('quote'), 'a quote is required for every item');
});

test('a quote counts only when its words are in the notes in that order (case, diacritics and punctuation ignored); one word is not a quote', () => {
  assert.ok(quoteFound('direktorkom škole, gospođom JOVANOVIC', NOTES));
  assert.ok(quoteFound('poslati ponudu sa cenom', NOTES));
  assert.ok(!quoteFound('ponudu poslati sa cenom', NOTES), 'order matters');
  assert.ok(!quoteFound('besplatno za nastavnike', NOTES));
  assert.ok(!quoteFound('ponudu', NOTES) && !quoteFound('', NOTES));
  assert.ok(!quoteFound('ponud', NOTES), 'whole words only');
});

test('numbers: every number / time / amount of an item must be in the notes; spoken words do not clear a digit', () => {
  assert.deepEqual(numbersIn('12.000 din u 15:30, 320,50'), ['12000', '1530', '32050']);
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
    toConfirm: [{ text: 'Potvrdite broj učenika, oko 120.', quote: 'potvrde broj učenika, oko 120' }] }), NOTES);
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
  const many = Array.from({ length: 30 }, (_, i) => ({ text: `Stavka ${'a'.repeat(i + 1)}`, quote: i === 29 ? 'poslati ponudu sa cenom' : 'ne postoji ovde' }));
  const r = parseCall(reply({ summary: 's', discussed: many }), NOTES);
  assert.equal(r.items.length, MAX_ITEMS); assert.ok(r.items[0].on && r.items[0].text === `Stavka ${'a'.repeat(30)}`);
});

test('the letter: fixed Serbian frame (Vi, ekavica, no Cyrillic), only chosen items, the planner\'s greeting and signature, a visible placeholder when empty', () => {
  const b = composeBody({ greeting: 'Poštovana gospođo Jovanović,', discussed: ['Cena po detetu.'], promised: ['Šaljemo ponudu do petka.'], toConfirm: ['Broj učenika.'], signature: 'Ana, Agencija X' });
  assert.ok(b.startsWith('Poštovana gospođo Jovanović,\n\nHvala Vam na izdvojenom vremenu'));
  assert.ok(b.includes('• Šaljemo ponudu do petka.') && b.includes('Molim Vas da potvrdite sledeće') && b.includes('ne predstavlja obavezujuću ponudu') && b.trim().endsWith('Ana, Agencija X'));
  assert.ok(!/[Ѐ-ӿ]/.test(b));
  assert.ok(!/\b(tačno|tjedan|točno|sedmica)\b/i.test(b));
  const e = composeBody({ discussed: [], promised: [], toConfirm: [], notOffer: false });
  assert.ok(e.startsWith('Poštovani,') && e.includes('[ime i agencija]') && !e.includes('ponudu') && e.includes('Molim Vas da potvrdite da je ovo'), 'no items → generic frame, no guesses');
  assert.deepEqual(placeholdersLeft(e), ['[ime i agencija]']);
  const en = composeBody({ greeting: 'Dear Ms Jovanović,', promised: ['We send the offer by Friday.'], signature: 'Ana' }, 'en');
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
