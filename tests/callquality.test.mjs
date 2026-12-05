// A call summary that finds nothing it can confirm is never a ready-to-send e-mail (user report 2026-12-03: a bare frame "potvrdite da je ovo…" with nothing behind it);
// the full flash model reads call summaries first; the clip gets a real listening time; the card knows which model answered.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { _useStore, _useTrip, addTake, getTake, processTake, hasLetterLines, failReason, AUDIO_TIMING, FALLBACK_TIMING, takeMail } from '../src/takes.js';
import { composeBody } from '../src/followup.js';

const mem = () => { const m = new Map(); globalThis.__mem = m; return { get: (k, d = null) => (m.has(k) ? JSON.parse(m.get(k)) : d), set: (k, v) => m.set(k, JSON.stringify(v)), del: (k) => m.delete(k) }; };
const reply = (o, model = 'gemini-3.8-flash') => ({ model, data: { candidates: [{ content: { parts: [{ text: JSON.stringify(o) }] } }] } });
const SAID = 'Pričao sam sa direktorkom škole. Obećao sam da ću do petka poslati ponudu sa cenom po detetu. Treba da potvrde broj učenika.';
const GOOD = { summary: '• Razgovor', discussed: [{ text: 'Pričali smo sa direktorkom škole.', quote: 'Pričao sam sa direktorkom škole' }], promised: [{ text: 'Šaljemo ponudu do petka.', quote: 'poslati ponudu sa cenom po detetu' }], toConfirm: [], important: [], tasks: [] };
const BAD = { summary: '', discussed: [{ text: 'Dogovorili smo autobus.', quote: 'autobus za četrdeset i pet putnika' }], promised: [], toConfirm: [{ text: 'Cena 123 evra.', quote: 'cena je sto dvadeset tri evra' }], important: [], tasks: [] };
const deps = (answer) => { const db = []; return { db, deps: { groups: [], plan: {}, today: '2026-12-03', lang: 'sr', create: (t, o) => { const r = { id: `r${db.length + 1}`, type: t, ...o }; db.push(r); return r; }, createMany: (l) => l.map((o) => { const r = { id: `r${db.length + 1}`, ...o }; db.push(r); return r; }), removeMany: () => [], update: () => ({}), getNote: () => null, people: [], generate: async () => answer, hasKey: () => true } }; };
test.beforeEach(() => { _useStore(mem()); _useTrip(null); });

test('every list empty → the take is NOT ready and has no letter: "nothing confirmed" (Pokušaj ponovo / Dopiši), the words stay, no note and no tasks', async () => {
  const x = addTake({ text: SAID }), w = deps(reply(BAD));
  const r = await processTake(x.id, w.deps);
  assert.equal(r.state, 'failed'); assert.equal(r.err, 'nothing'); assert.equal(r.letter, undefined, 'no letter at all');
  assert.ok(r.text.includes('Pričao sam'), 'the words are kept for the retry'); assert.equal(w.db.length, 0, 'no note, no task from an unconfirmed read');
  assert.equal(failReason(r).key, 'rc.err.nothing');
  assert.throws(() => takeMail(r), 'there is no mail to open for it');
});
test('one verified line is enough: the take is ready with a letter that has that line; the model that answered is written down', async () => {
  const x = addTake({ text: SAID }), r = await processTake(x.id, deps(reply(GOOD, 'gemini-3.8-flash')).deps);
  assert.equal(r.state, 'ready'); assert.ok(r.letter.body.includes('• Šaljemo ponudu do petka.')); assert.equal(r.model, 'gemini-3.8-flash');
});
test('hasLetterLines / composeBody: a letter is only made when a line exists (the bare frame is exactly what must never be shown)', () => {
  assert.equal(hasLetterLines([]), false); assert.equal(hasLetterLines([{ kind: 'discussed', text: 'x', on: false }]), false, 'an unchecked line does not count');
  assert.equal(hasLetterLines([{ kind: 'toConfirm', text: 'Broj učenika.', on: true }]), true);
  assert.ok(/potvrdite da je ovo/.test(composeBody({}, 'sr')), 'the bare frame is the thing the take must not produce (this shows what it looks like)');
});
test('the clip gets a real listening time: 75 s per model, 120 s for the job, one model at a time (user, 2026-12-05 — this replaces the earlier 90 s total)', () => {
  assert.ok(AUDIO_TIMING.attempt >= 75000, 'attempt ' + AUDIO_TIMING.attempt); assert.equal(AUDIO_TIMING.total, 120000); assert.equal(AUDIO_TIMING.hedge, 0); assert.ok(FALLBACK_TIMING.total <= 45000);
});
test('call summaries never ask for the lite model first (recui.js passes no prefer)', () => {
  const src = readFileSync(new URL('../src/views/recui.js', import.meta.url), 'utf8').split('\n').filter((l) => /gemGenerate\(/.test(l)).join('\n');
  assert.ok(src && !/prefer\s*:\s*'lite'/.test(src), 'recui generate wrapper: ' + src.slice(0, 160));
});

// ---- the shape of the user's real take (synthetic words): a school contact, a trip to Zlatarsko jezero, two things to send, a month to confirm, the number of children later ----
const TRIP = 'Razgovarao sam sa koleginicom iz osnovne škole o ekskurziji na Zlatarsko jezero za šesti, sedmi i osmi razred. Tačan broj dece će javiti kasnije. Moram da joj pošaljem dve potvrde: cenu prevoza i specifikaciju troškova, da bi mogli da odobre. Ona treba da potvrdi da li ide u aprilu ili možda u maju.';
const SPLIT = { summary: '• Ekskurzija na Zlatarsko jezero za šesti, sedmi i osmi razred', brief: 'Ekskurzija na Zlatarsko jezero.',
  discussed: [{ text: 'Ekskurzija na Zlatarsko jezero za šesti, sedmi i osmi razred.', quote: 'ekskurziji na Zlatarsko jezero za šesti, sedmi i osmi razred' }],
  promised: [{ text: 'Šaljemo cenu prevoza.', quote: 'cenu prevoza i specifikaciju troškova' }, { text: 'Šaljemo specifikaciju troškova.', quote: 'moram da joj pošaljem dve potvrde' }],
  toConfirm: [{ text: 'Potvrda termina: april ili maj.', quote: 'potvrdi da li ide u aprilu ili možda u maju' }, { text: 'Tačan broj dece.', quote: 'Tačan broj dece će javiti kasnije' }], important: [], tasks: [] };
test('the lumped-take shape: promised (transport cost + itemized costs) and toConfirm (April or May + the number of children) reach the letter — word forms ("šaljemo"/"pošaljem", a hedged "možda u maju") do not drop them', async () => {
  const x = addTake({ text: TRIP }), r = await processTake(x.id, deps(reply(SPLIT)).deps);
  assert.equal(r.state, 'ready');
  for (const line of ['• Šaljemo cenu prevoza.', '• Šaljemo specifikaciju troškova.', '• Potvrda termina: april ili maj.', '• Tačan broj dece.']) assert.ok(r.letter.body.includes(line), 'letter has ' + line + '\n' + r.letter.body);
  assert.ok(!/ovo u skladu/.test(r.letter.body), 'not the bare frame');
});
test('every checked item fails but the card has key points the words support → they go into the letter under "discussed" (never the bare frame, never "nothing" while there are points)', async () => {
  const LUMP = { ...SPLIT, summary: '• Ekskurzija na Zlatarsko jezero za šesti, sedmi i osmi razred\n• Pošalje se cena prevoza i specifikacija troškova', discussed: [], promised: [{ text: 'Šaljemo cenu prevoza.', quote: 'nešto što nije rečeno u razgovoru' }], toConfirm: [{ text: 'Potvrda termina.', quote: 'ni ovo nije rečeno u razgovoru' }] };
  const x = addTake({ text: TRIP }), r = await processTake(x.id, deps(reply(LUMP)).deps);
  assert.equal(r.state, 'ready', 'the key points are enough for a letter');
  assert.ok(r.letter.body.includes('• Ekskurzija na Zlatarsko jezero'), 'the point is in the letter:\n' + r.letter.body);
});
test('a key point the words do not support is never put into a letter (an invented line stays out; with no supported point the take says "nothing confirmed")', async () => {
  const INVENT = { ...SPLIT, summary: '• Dogovoren besplatan prevoz sa doručkom u hotelu Moskva', discussed: [], promised: [], toConfirm: [] };
  const x = addTake({ text: TRIP }), r = await processTake(x.id, deps(reply(INVENT)).deps);
  assert.equal(r.state, 'failed'); assert.equal(r.err, 'nothing');
});

test('lean: a normal call summary is exactly ONE generateContent request (no hidden second call, not even when nothing could be confirmed)', async () => {
  for (const [answer, state] of [[reply(GOOD), 'ready'], [reply(BAD), 'failed']]) {
    _useStore(mem()); let n = 0; const w = deps(answer); const g = w.deps.generate; w.deps.generate = async (...a) => { n++; return g(...a); };
    const x = addTake({ text: SAID }), r = await processTake(x.id, w.deps);
    assert.equal(r.state, state); assert.equal(n, 1, 'requests for this memo (' + state + ')');
  }
});

// ---- the checks stay strict: loosening them must not let a made-up line into a letter ----
import { parseCall } from '../src/followup.js';
const one = (notes, kind, text, quote) => parseCall({ candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: '', discussed: [], promised: [], toConfirm: [], important: [], tasks: [], [kind]: [{ text, quote }] }) }] } }] }, notes).items[0];
test('a promise that was never said stays OFF even when a stem of it was said (only "poslati cenu prevoza" was said, not an offer with a discount)', () => {
  const NOTES = 'Obećao sam da ću poslati cenu prevoza do petka.';
  const bad = one(NOTES, 'promised', 'Šaljemo ponudu sa popustom.', 'da ću poslati cenu prevoza'); assert.equal(bad.on, false); assert.equal(bad.why, 'words');
  assert.equal(one(NOTES, 'promised', 'Poslaćemo cenu prevoza.', 'da ću poslati cenu prevoza').on, true, 'the real promise passes');
});
test('a hedged PROMISE stays flagged ("možda pošaljem…"); only a thing to confirm is exempt from the hedge rule', () => {
  const NOTES = 'Možda pošaljem cenu prevoza do petka.';
  assert.equal(one(NOTES, 'promised', 'Šaljemo cenu prevoza.', 'Možda pošaljem cenu prevoza do petka').on, false);
  assert.equal(one(NOTES, 'promised', 'Šaljemo cenu prevoza.', 'Možda pošaljem cenu prevoza do petka').why, 'hedge');
});
test('a corrected number still drops (the old QA cases): "320, ne, 330 evra" never makes "320" a line', () => {
  const NOTES = 'Cena je 320 evra, ne, 330 evra po detetu za prevoz.';
  assert.equal(one(NOTES, 'discussed', 'Cena je 320 evra po detetu.', 'Cena je 320 evra, ne, 330 evra po detetu').on, false);
});
test('a stem inside an unrelated word does not count (no arbitrary substring match)', () => {
  const NOTES = 'Razgovarali smo o doplati za autobus.';
  assert.equal(one(NOTES, 'discussed', 'Razgovarali smo o plaćanju smeštaja.', 'Razgovarali smo o doplati za autobus').on, false);
});

// ---- GF.2(b): the requests a memo cost are counted and written on the take (Detalji / the card show them) ----
test('GF.2(b): the take stores how many requests the read cost — the engine counts every generateContent it sends (a retry, another model, a hedge), a fake that reports nothing counts as one', async () => {
  const x = addTake({ text: SAID }), w = deps(reply(GOOD)); const g = w.deps.generate; w.deps.generate = async (...a) => ({ ...(await g(...a)), requests: 3 });
  const r = await processTake(x.id, w.deps); assert.equal(r.state, 'ready'); assert.equal(r.calls, 3);
  _useStore(mem()); const y = addTake({ text: SAID }), r2 = await processTake(y.id, deps(reply(GOOD)).deps); assert.equal(r2.calls, 1, 'no count reported → one');
  _useStore(mem()); const z = addTake({ text: SAID }), v = deps(reply(GOOD)); v.deps.generate = async () => { throw Object.assign(new Error('x'), { code: 'overload', requests: 2 }); };
  const r3 = await processTake(z.id, v.deps); assert.equal(r3.state, 'failed'); assert.equal(r3.calls, 2, 'a failed read keeps the count too');
});

// ---- VM1: the hidden full text — never shown, but it can redo a call when the recording is gone ----
test('VM1: a call redone from the hidden text keeps that text for the new note, and the replaced note\'s hidden text is dropped with it', async () => {
  const w = deps(reply(GOOD)), kept = [], dropped = []; w.deps.text = { on: () => true, keep: (id, t) => kept.push([id, t]), drop: (id) => dropped.push(id) };
  w.deps.removeMany = (ids) => ids;
  const first = await processTake(addTake({ text: SAID }).id, w.deps); assert.equal(first.state, 'ready');
  const again = addTake({ text: SAID, replaces: first.id, fromTranscript: true }); assert.equal(again.fromTranscript, true);
  const r = await processTake(again.id, w.deps);
  assert.equal(r.state, 'ready'); assert.ok(kept.some(([id, t]) => id === r.noteId && t === SAID), 'the new note keeps the hidden text: ' + JSON.stringify(kept));
  assert.ok(dropped.includes(first.noteId), 'the old note\'s hidden text is dropped');
});
test('VM1 (variant): the call card still shows the hidden text collapsed ("Ceo tekst snimka") and offers Obradi ponovo from it when the recording is gone', () => {
  const src = readFileSync(new URL('../src/views/recui.js', import.meta.url), 'utf8');
  assert.ok(/rc\.card\.tx/.test(src) && /rc-tx/.test(src) && /data-card-act=reprocess/.test(src));
});

// ---- lean: a busy Google is not asked twice ----
test('lean: when the recording is refused because Google is busy / the quota is spent, there is NO second request with the live words (it would hit the same wall and burn quota) — the take fails calmly with an automatic retry and keeps its clip', async () => {
  for (const code of ['overload', 'minute', 'daily']) {
    _useStore(mem()); const w = deps(reply(GOOD)); let n = 0; const { GeminiError } = await import('../src/gemini.js');
    w.deps.generate = async () => { n++; throw new GeminiError(code, { model: 'm', retryMs: code === 'minute' ? 20000 : undefined }); };
    w.deps.audio = { on: () => true, get: async () => ({ size: 4000, type: 'audio/webm' }), b64: async () => 'AAAA', del: () => {}, log: () => {} };
    const x = addTake({ text: SAID, audioId: 'clip_1' }), r = await processTake(x.id, w.deps);
    assert.equal(r.state, 'failed'); assert.equal(r.err, code); assert.equal(n, 1, code + ': one request, not two');
  }
});
test('lean: an unusable ANSWER (200 but empty / unreadable) still falls back to the live words — that is a different failure and the words can save the memo', async () => {
  const w = deps(reply(GOOD)); let n = 0; const { GeminiError } = await import('../src/gemini.js');
  w.deps.generate = async () => { n++; if (n === 1) throw new GeminiError('empty'); return reply(GOOD); };
  w.deps.audio = { on: () => true, get: async () => ({ size: 4000, type: 'audio/webm' }), b64: async () => 'AAAA', del: () => {}, log: () => {} };
  const x = addTake({ text: SAID, audioId: 'clip_1' }), r = await processTake(x.id, w.deps);
  assert.equal(r.state, 'ready'); assert.equal(n, 2);
});
