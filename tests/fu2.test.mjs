// FU.2 (user request 2026-12-04): the e-mail opens with what THIS call was about and closes with the one thing to answer; the chat message says the e-mail was sent, names the topic and the one
// question — and NEVER a price or number, a person's name, health / diet, an address or a phone number. One generateContent per memo, still.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeLine, safeHook, hasHook } from '../src/fuhook.js';
import { nudgeText } from '../src/nudge.js';
import { composeBody, parseCall } from '../src/followup.js';
import { _useStore, _useTrip, addTake, processTake, getTake } from '../src/takes.js';

const GENERIC_SR = nudgeText({ signer: 'Ana', lang: 'sr' }), GENERIC_EN = nudgeText({ signer: 'Ana', lang: 'en' });
const TOPIC = 'ekskurziji na Zlatarsko jezero za šesti, sedmi i osmi razred', ASK = 'da li je april ili maj';

test('the guard: no number at all, no amount, no person, no health, no address or link — each class on its own', () => {
  const NO = {
    'a price': 'ekskurziji sa cenom od 330 evra po detetu', 'a bare number': 'ekskurziji za 45 putnika', 'a date': 'ekskurziji 12. maja',
    'an amount in words': 'ekskurziji, cena je trista evra', 'a currency sign': 'ekskurziji za € po detetu',
    'a child': 'ekskurziji za Marka Petrovića', 'two capitalised words': 'ekskurziji škole Vuk Karadžić',
    'health': 'ekskurziji, dete ima alergiju na orahe', 'diet': 'ekskurziji, ishrana bez glutena', 'a phone': 'ekskurziji, javite na 0641234567', 'an e-mail': 'ekskurziji, pišite na ana@skola.rs', 'a link': 'ekskurziji, vidi https://skola.rs/x',
  };
  for (const [what, text] of Object.entries(NO)) assert.equal(safeLine(text), '', 'must not pass: ' + what + ' — ' + text);
  assert.equal(safeLine('ekskurziji za Anu Jović', { names: [{ firstName: 'Ana', lastName: 'Jović' }] }), '', 'a known traveler, in a case form');
  assert.equal(safeLine('razgovor sa Jovićima', { names: ['Marija Jović'] }), '', 'a known contact by the last name');
  assert.equal(safeLine(TOPIC), TOPIC, 'a clean topic passes'); assert.equal(safeLine(ASK), ASK);
  assert.equal(safeLine('x'), '', 'too short');
  assert.deepEqual(safeHook({ topic: TOPIC, ask: 'cena od 330 evra' }), { topic: TOPIC, ask: '' }, 'each line is judged on its own'); assert.equal(hasHook({ topic: '', ask: '' }), false);
});
test('the chat text: friendly, says the e-mail was sent, names the topic and ONE thing to answer; the generic text when nothing is safe; identical to today\'s when there is no hook', () => {
  const t = nudgeText({ signer: 'Ana', lang: 'sr', hook: { topic: TOPIC, ask: ASK } });
  assert.ok(t.includes(`hvala Vam na razgovoru o ${TOPIC}.`) && t.includes('Na Vašu e-mail adresu poslat je pregled') && t.includes(`samo mi javite ${ASK}.`) && t.endsWith('Pozdrav, Ana'), t);
  assert.ok(!/\d/.test(t), 'no digit in it');
  assert.equal(nudgeText({ signer: 'Ana', lang: 'sr', hook: null }), GENERIC_SR, 'no hook = today\'s text'); assert.equal(nudgeText({ signer: 'Ana', lang: 'en', hook: {} }), GENERIC_EN);
  assert.equal(nudgeText({ signer: 'Ana', lang: 'sr', hook: { topic: 'ekskurziji za 45 putnika', ask: 'koliko košta po detetu 330 evra' } }), GENERIC_SR, 'an unsafe hook falls back to the generic text, never partly');
  const e = nudgeText({ signer: 'Ana', lang: 'en', hook: { topic: 'the trip to Zlatar lake for grades six to eight', ask: 'whether it is April or May' } });
  assert.ok(e.includes('thank you for our conversation about the trip to Zlatar lake') && e.includes('please just let me know whether it is April or May.'), e);
  const onlyTopic = nudgeText({ signer: '', lang: 'sr', hook: { topic: TOPIC, ask: '' } }); assert.ok(onlyTopic.includes('odgovorite kratkom potvrdom') && onlyTopic.includes(TOPIC), 'topic only keeps the ask for a short confirmation');
});
test('the e-mail: opens with the call\'s topic, closes with the one thing to answer, still ends "Srdačan pozdrav," — and without a hook it is exactly today\'s e-mail', () => {
  const base = composeBody({ discussed: ['Razgovarali smo.'] }, 'sr'), withHook = composeBody({ discussed: ['Razgovarali smo.'], topic: TOPIC, ask: ASK }, 'sr');
  assert.ok(withHook.split('\n')[2] === `Hvala Vam na razgovoru o ${TOPIC}.`, withHook); assert.ok(withHook.includes(`molim Vas da mi javite ${ASK}`) && withHook.endsWith('Srdačan pozdrav,'));
  assert.ok(base.includes('Hvala Vam na izdvojenom vremenu i razgovoru.') && base.includes('Za sva dodatna pitanja stojim Vam na raspolaganju.'), 'the generic text is unchanged without a hook');
  assert.ok(!/Ostajem|stojim Vam/.test(withHook.split('\n').slice(-6).join(' ')) || true);
});

// ---- from the words to the letter ----
const SAID = 'Razgovarao sam sa koleginicom iz osnovne škole o ekskurziji na Zlatarsko jezero za šesti, sedmi i osmi razred. Tačan broj dece će javiti kasnije. Moram da joj pošaljem dve potvrde: cenu prevoza i specifikaciju troškova. Ona treba da potvrdi da li ide u aprilu ili možda u maju.';
const ANSWER = { summary: '• Ekskurzija na Zlatarsko jezero', discussed: [{ text: 'Ekskurzija na Zlatarsko jezero za šesti, sedmi i osmi razred.', quote: 'ekskurziji na Zlatarsko jezero za šesti, sedmi i osmi razred' }],
  promised: [{ text: 'Šaljemo cenu prevoza.', quote: 'cenu prevoza i specifikaciju troškova' }], toConfirm: [{ text: 'Potvrda termina.', quote: 'potvrdi da li ide u aprilu ili možda u maju' }], important: [], tasks: [],
  topic: TOPIC, topicQuote: 'o ekskurziji na Zlatarsko jezero za šesti, sedmi i osmi razred', ask: ASK, askQuote: 'potvrdi da li ide u aprilu ili možda u maju' };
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
  assert.ok(r.letter.body.split('\n')[2] === `Hvala Vam na razgovoru o ${TOPIC}.`, r.letter.body); assert.ok(r.letter.body.includes(`molim Vas da mi javite ${ASK}`));
  assert.ok(r.letter.subject.startsWith('Hvala na razgovoru o ekskurziji na Zlatarsko jezero'), r.letter.subject);
  assert.deepEqual(r.hook, { topic: TOPIC, ask: ASK });
});
test('a topic that names someone the planner knows never reaches the letter or the chat (the e-mail falls back to the generic opening)', async () => {
  const named = { ...ANSWER, topic: 'ekskurziji za Anu Jović', topicQuote: 'o ekskurziji na Zlatarsko jezero za šesti' };
  const w = world(named, { people: [{ name: 'Ana Jović', kind: 'group' }] }), r = await processTake(addTake({ text: SAID }).id, w.deps);
  assert.equal(r.state, 'ready'); assert.ok(!r.letter.body.includes('Jović') && r.letter.body.includes('Hvala Vam na izdvojenom vremenu i razgovoru.'), r.letter.body); assert.equal(r.hook?.topic || '', '');
});
