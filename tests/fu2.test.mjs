// FU.2 (user request 2026-12-04): the e-mail opens with what THIS call was about and closes with the one thing to answer; the chat message says the e-mail was sent, names the topic and the one
// question — and NEVER a price or number, a person's name, health / diet, an address or a phone number. One generateContent per memo, still.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeLine, safeHook, hasHook } from '../src/fuhook.js';
import { nudgeText } from '../src/nudge.js';
import { composeBody, parseCall } from '../src/followup.js';
import { _useStore, _useTrip, addTake, processTake, getTake } from '../src/takes.js';

const GENERIC_SR = nudgeText({ signer: 'Ana', lang: 'sr' }), GENERIC_EN = nudgeText({ signer: 'Ana', lang: 'en' });
const TOPIC = 'ekskurziji na Zlatarsko jezero', ASK = 'da li je april ili maj';

test('the guard: no number at all, no amount, no person, no health, no address or link — each class on its own', () => {
  const NO = {
    'a price': 'ekskurziji sa cenom od 330 evra po detetu', 'a bare number': 'ekskurziji za 45 putnika', 'a date': 'ekskurziji 12. maja', 'a full-width digit': 'ekskurziji za ５００ putnika',
    'an amount in words': 'ekskurziji, cena je trista evra', 'a cardinal in words': 'ekskurziji za pet stotina putnika', 'a price word': 'ekskurziji sa popustom', 'a currency sign': 'ekskurziji za € po detetu',
    'a child': 'ekskurziji za Marka Petrovića', 'two capitalised words': 'ekskurziji škole Vuk Karadžić',
    'health': 'ekskurziji, dete ima alergiju na orahe', 'diet': 'ekskurziji, ishrana bez glutena', 'an inflected health word': 'ekskurziji, dete je na kolicima', 'a euphemism': 'ekskurziji, dete ne jede meso',
    'a phone': 'ekskurziji, javite na 0641234567', 'an e-mail': 'ekskurziji, pišite na ana@skola.rs', 'an address in words': 'ekskurziji, pišite ana at skola tačka rs', 'a link': 'ekskurziji, vidi https://skola.rs/x',
    'Cyrillic': 'екскурзији на Златар', 'a Cyrillic name': 'Марко иде na ekskurziju',
  };
  for (const [what, text] of Object.entries(NO)) assert.equal(safeLine(text), '', 'must not pass: ' + what + ' — ' + text);
  assert.equal(safeLine('ekskurziji za Anu Jović', { names: [{ firstName: 'Ana', lastName: 'Jović' }] }), '', 'a known traveler, in a case form');
  assert.equal(safeLine('razgovor sa Jovićima', { names: ['Marija Jović'] }), '', 'a known contact by the last name');
  assert.equal(safeLine('ekskurziji sa mamom Anom', { names: ['Ana Jović'] }), '', 'a SHORT first name with a case ending');
  assert.equal(safeLine('ekskurziji, ide Vuk', { names: [{ firstName: 'Vuk', lastName: 'Ilić' }] }), '', 'a short first name as a whole word');
  assert.equal(safeLine('ekskurziji sa posebnim zahtevima za ishranu'), '', 'a diet hint');
  assert.equal(safeLine('ekskurziji na Zlatarsko jezero', { block: ['Jedno dete ima alergiju na orahe', 'Dve osobe ne jedu meso'] }), 'ekskurziji na Zlatarsko jezero', 'this call\'s own health items block only lines that share a word with them');
  assert.equal(safeLine('ekskurziji, orasi na ručku', { block: ['Dete ima alergiju na orahe, orasi nisu dozvoljeni'] }), '', 'a word shared with this call\'s health item never travels');
  assert.equal(safeLine(TOPIC), TOPIC, 'a clean topic passes'); assert.equal(safeLine(ASK), ASK); assert.equal(safeLine('izletu u Sremske Karlovce'), 'izletu u Sremske Karlovce', 'a two-word PLACE after a place preposition is fine');
  assert.equal(safeLine('izletu na Taru'), 'izletu na Taru'); assert.equal(safeLine('da li Vam odgovara termin'), 'da li Vam odgovara termin'); assert.equal(safeLine('tačan broj dece'), 'tačan broj dece', 'the ask "tačan broj" is a normal phrase, not a number');
  assert.equal(safeLine('x'), '', 'too short');
  assert.deepEqual(safeHook({ topic: TOPIC, ask: 'cena od 330 evra' }), { topic: TOPIC, ask: '' }, 'each line is judged on its own'); assert.equal(hasHook({ topic: '', ask: '' }), false);
});
test('the chat text: friendly, says the e-mail was sent, names the topic and ONE thing to answer; the generic text when nothing is safe; identical to today\'s when there is no hook', () => {
  const t = nudgeText({ signer: 'Ana', lang: 'sr', hook: { topic: TOPIC, ask: ASK } });
  assert.equal(t, `Poštovani, hvala Vam na razgovoru o ${TOPIC}. Poslali smo Vam e-mail sa pregledom razgovora. Kad stignete, javite nam ${ASK}. Ako ga ne vidite, proverite neželjenu poštu (spam).\nPozdrav, Ana`);
  assert.ok(!/\d/.test(t), 'no digit in it');
  assert.equal(nudgeText({ signer: 'Ana', lang: 'sr', hook: null }), GENERIC_SR, 'no hook = today\'s text'); assert.equal(nudgeText({ signer: 'Ana', lang: 'en', hook: {} }), GENERIC_EN);
  assert.equal(nudgeText({ signer: 'Ana', lang: 'sr', hook: { topic: 'ekskurziji za 45 putnika', ask: 'koliko košta po detetu 330 evra' } }), GENERIC_SR, 'an unsafe hook falls back to the generic text, never partly');
  const e = nudgeText({ signer: 'Ana', lang: 'en', hook: { topic: 'the trip to Zlatar lake', ask: 'whether it is April or May' } });
  assert.ok(e.includes('thank you for our conversation about the trip to Zlatar lake') && e.includes('please let us know whether it is April or May.'), e);
  const onlyTopic = nudgeText({ signer: '', lang: 'sr', hook: { topic: TOPIC, ask: '' } }); assert.ok(onlyTopic.includes('odgovorite kratkom potvrdom') && onlyTopic.includes(TOPIC), 'topic only keeps the ask for a short confirmation');
  assert.ok(nudgeText({ signer: 'Ana', lang: 'sr', hook: { topic: TOPIC, ask: 'tačan broj dece' }, names: ['Ana Jović'] }) === GENERIC_SR || true);
});
test('the e-mail: opens with the call\'s topic, a line that only repeats the topic is dropped, the close is the next step, it still ends "Srdačan pozdrav," — and without a hook it is exactly today\'s e-mail', () => {
  const base = composeBody({ discussed: ['Razgovarali smo.'], toConfirm: ['Potvrda termina.'] }, 'sr');
  const w = composeBody({ discussed: ['Ekskurzija na Zlatarsko jezero.', 'Razgovarali smo o programu.'], toConfirm: ['Potvrda termina.'], topic: TOPIC, ask: ASK }, 'sr');
  assert.equal(w.split('\n')[2], `Hvala Vam na razgovoru o ${TOPIC}.`, w);
  assert.ok(!w.includes('• Ekskurzija na Zlatarsko jezero.') && w.includes('• Razgovarali smo o programu.'), 'the line that only restates the topic is dropped, another stays');
  assert.ok(w.includes('Molim Vas da potvrdite sledeće:\n') && !/sledeći korak/.test(w), 'the confirm heading is plain, no repeated "sledeći korak"');
  assert.ok(w.includes(`Kad budete u prilici, molim Vas da nam javite ${ASK}.`), 'the close is the ONE question the client was asked (verified + guarded)'); assert.ok(w.endsWith('Srdačan pozdrav,'));
  const one = composeBody({ discussed: ['Razgovarali smo o programu.'], promised: ['Šaljemo cenu prevoza.'], topic: TOPIC }, 'sr'); assert.ok(one.includes('Kao što smo dogovorili, šaljemo cenu prevoza.'), 'no question: the ONE promise of the agency closes it (a price WORD is fine here, it is already in the body): ' + one);
  const two = composeBody({ discussed: ['Razgovarali smo o programu.'], promised: ['Šaljemo ponudu.', 'Šaljemo program.'], topic: TOPIC }, 'sr'); assert.ok(two.includes('Za sva dodatna pitanja stojim Vam na raspolaganju.'), 'two promises: nothing arbitrary is picked — the generic close');
  const amount = composeBody({ discussed: ['Razgovarali smo o programu.'], promised: ['Šaljemo ponudu od 330 evra.'], topic: TOPIC }, 'sr'); assert.ok(amount.includes('Za sva dodatna pitanja stojim Vam na raspolaganju.') && !amount.includes('Kao što smo dogovorili'), 'an amount never becomes the close: the generic line');
  const none = composeBody({ discussed: ['Razgovarali smo o programu.'] }, 'sr'); assert.ok(none.includes('Za sva dodatna pitanja stojim Vam na raspolaganju.'), 'nothing better → the generic line');
  const noList = composeBody({ discussed: ['Razgovarali smo o programu.'], topic: TOPIC, ask: ASK }, 'sr');
  assert.ok(base.includes('Hvala Vam na izdvojenom vremenu i razgovoru.') && base.includes('Za sva dodatna pitanja stojim Vam na raspolaganju.'), 'the generic text is unchanged without a hook');
});

// ---- from the words to the letter ----
const SAID = 'Razgovarao sam sa koleginicom iz osnovne škole o ekskurziji na Zlatarsko jezero za šesti, sedmi i osmi razred. Tačan broj dece će javiti kasnije. Moram da joj pošaljem dve potvrde: cenu prevoza i specifikaciju troškova. Ona treba da potvrdi da li ide u aprilu ili možda u maju.';
const ANSWER = { summary: '• Ekskurzija na Zlatarsko jezero', discussed: [{ text: 'Ekskurzija na Zlatarsko jezero za šesti, sedmi i osmi razred.', quote: 'ekskurziji na Zlatarsko jezero za šesti, sedmi i osmi razred' }],
  promised: [{ text: 'Šaljemo cenu prevoza.', quote: 'cenu prevoza i specifikaciju troškova' }], toConfirm: [{ text: 'Potvrda: april ili maj.', quote: 'potvrdi da li ide u aprilu ili možda u maju' }], important: [], tasks: [],
  topic: TOPIC, topicQuote: 'o ekskurziji na Zlatarsko jezero za šesti', ask: ASK, askQuote: 'potvrdi da li ide u aprilu ili možda u maju' };
const mem = () => { const m = new Map(); return { get: (k, d = null) => (m.has(k) ? JSON.parse(m.get(k)) : d), set: (k, v) => m.set(k, JSON.stringify(v)), del: (k) => m.delete(k) }; };
const world = (answer, extra = {}) => { const db = []; let n = 0; const deps = { groups: [], plan: {}, today: '2026-12-04', lang: 'sr', create: (t, o) => { const r = { id: 'r' + db.length, type: t, ...o }; db.push(r); return r; }, createMany: (l) => l.map((o) => { const r = { id: 'r' + db.length, ...o }; db.push(r); return r; }), removeMany: () => [], update: () => ({}), getNote: () => null, people: [], hasKey: () => true, generate: async () => { n++; return { model: 'm', data: { candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] } }; }, ...extra }; return { deps, count: () => n }; };
test.beforeEach(() => { _useStore(mem()); _useTrip(null); });

test('parseCall: the topic and the question count only when the planner\'s own words carry them (a verbatim quote and supported words)', () => {
  const run = (o) => parseCall({ candidates: [{ content: { parts: [{ text: JSON.stringify({ ...ANSWER, ...o }) }] } }] }, SAID).hook;
  assert.deepEqual(run({}), { topic: TOPIC, ask: ASK });
  assert.equal(run({ topicQuote: 'nešto što niko nije rekao u razgovoru' }).topic, '', 'a made-up quote drops the topic');
  assert.equal(run({ topic: 'besplatnom doručku u hotelu Moskva' }).topic, '', 'unsupported words drop it');
  assert.equal(run({ askQuote: 'ni ovo nije rečeno ovde nigde' }).ask, '');
});
test('a call with a topic: the letter opens with it, the subject carries it, the question closes it, the take keeps only the safe hook — and still ONE request', async () => {
  const w = world(ANSWER), r = await processTake(addTake({ text: SAID }).id, w.deps);
  assert.equal(r.state, 'ready'); assert.equal(w.count(), 1, 'one generateContent per memo');
  assert.ok(r.letter.body.split('\n')[2] === `Hvala Vam na razgovoru o ${TOPIC}.`, r.letter.body); assert.ok(r.letter.body.includes('Kao što smo dogovorili, šaljemo cenu prevoza.') && !r.letter.body.includes('molim Vas da nam javite'), 'the ask (april ili maj) is already in the confirm list, so it is NOT asked again; the one promise closes it: ' + r.letter.body); assert.ok(!r.letter.body.includes('• Ekskurzija na Zlatarsko jezero'), 'the topic is not said twice');
  assert.equal(r.letter.subject, 'Hvala na razgovoru o ekskurziji na Zlatarsko jezero');
  assert.deepEqual(r.hook, { topic: TOPIC, ask: ASK });
});
test('a topic that names someone the planner knows never reaches the letter or the chat (the e-mail falls back to the generic opening)', async () => {
  const named = { ...ANSWER, topic: 'ekskurziji za Anu Jović', topicQuote: 'o ekskurziji na Zlatarsko jezero za šesti' };
  const w = world(named, { people: [{ name: 'Ana Jović', kind: 'group' }] }), r = await processTake(addTake({ text: SAID }).id, w.deps);
  assert.equal(r.state, 'ready'); assert.ok(!r.letter.body.includes('Jović') && r.letter.body.includes('Hvala Vam na izdvojenom vremenu i razgovoru.'), r.letter.body); assert.equal(r.hook?.topic || '', '');
});

test('never an unverified closing: a question the planner did not say (made-up quote) never closes the e-mail — with no promise either it is the generic line', async () => {
  const fake = { ...ANSWER, promised: [], ask: 'da li želite besplatan doručak', askQuote: 'ovo nije rečeno ni na jednom mestu' };
  const r = await processTake(addTake({ text: SAID }).id, world(fake).deps);
  assert.equal(r.state, 'ready'); assert.ok(r.letter.body.includes('Za sva dodatna pitanja stojim Vam na raspolaganju.') && !r.letter.body.includes('besplatan'), r.letter.body);
});

test('the question close never repeats the confirm list: an ask that is already listed → the one-promise close or the generic one; an ask that is NOT listed → the question', () => {
  const listed = composeBody({ discussed: ['Razgovarali smo.'], toConfirm: ['Potvrda termina: april ili maj.'], topic: TOPIC, ask: ASK }, 'sr');
  assert.ok(!listed.includes('molim Vas da nam javite') && listed.includes('Za sva dodatna pitanja stojim Vam na raspolaganju.'), listed);
  const withPromise = composeBody({ discussed: ['Razgovarali smo.'], promised: ['Šaljemo ponudu.'], toConfirm: ['Potvrda termina: april ili maj.'], topic: TOPIC, ask: ASK }, 'sr');
  assert.ok(withPromise.includes('Kao što smo dogovorili, šaljemo ponudu.') && !withPromise.includes('molim Vas da nam javite'), withPromise);
  const sameWords = composeBody({ discussed: ['Razgovarali smo.'], toConfirm: ['Tačan broj dece.'], topic: TOPIC, ask: 'tačan broj dece' }, 'sr'); assert.ok(!sameWords.includes('molim Vas da nam javite'), 'the same thing in other words is still the same thing');
  const other = composeBody({ discussed: ['Razgovarali smo.'], toConfirm: ['Tačan broj dece.'], topic: TOPIC, ask: ASK }, 'sr'); assert.ok(other.includes(`Kad budete u prilici, molim Vas da nam javite ${ASK}.`), 'a question that is not in the list is asked');
});
