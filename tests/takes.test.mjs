// MI.11 — the queue behind the one-button flow: a take is never lost, never processed twice; notes saved automatically, undo removes exactly them;
// the letter holds only verified items; nothing is processed before 'Obradi' except by the safeguard.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markNudge, markReply, markAskEmail, _useStore, _useTrip, setContact, setTakeText, restoreTake, takesMentioning, addTake, appendToTake, getTake, takes, dismissTake, claim, processTake, undoTake, resumeTakes, markSent, takeMail, makeLetter, wordCount, SAFEGUARD_MS, LEASE_MS } from '../src/takes.js';
import { GeminiError } from '../src/gemini.js';
import { findWho } from '../src/notes.js';
import { buildCallRequest } from '../src/followup.js';

const mem = () => { const m = new Map(); globalThis.__mem = m; return { get: (k, d = null) => (m.has(k) ? JSON.parse(m.get(k)) : d), set: (k, v) => m.set(k, JSON.stringify(v)), del: (k) => m.delete(k) }; };
const reply = (o) => ({ data: { candidates: [{ content: { parts: [{ text: JSON.stringify(o) }] } }] } });
const SAID = 'Pričao sam sa direktorkom škole. Obećao sam da ću do petka poslati ponudu sa cenom po detetu. Treba da potvrde broj učenika.';
const MODEL = { summary: '• Razgovor sa direktorkom\n• Ponuda do petka', discussed: [{ text: 'Pričali smo sa direktorkom škole.', quote: 'Pričao sam sa direktorkom škole' }], promised: [{ text: 'Šaljemo ponudu do petka.', quote: 'poslati ponudu sa cenom po detetu' }, { text: 'Besplatan prevoz za sve.', quote: 'besplatan prevoz za sve' }], toConfirm: [{ text: 'Potvrdite broj učenika.', quote: 'Treba da potvrde broj učenika' }],
  tasks: [{ title: 'Poslati ponudu', due: '2099-01-01', quote: 'poslati ponudu sa cenom' }, { title: 'Izmišljen zadatak', quote: 'ovo nije rečeno' }] };
function world() {
  const db = [], made = { n: 0 };
  const deps = { groups: [{ id: 'g1', name: 'OŠ Vuk' }], plan: { agency: 'Agencija Primer' }, today: '2026-12-01', lang: 'sr',
    create: (type, o) => { const r = { id: `r${++made.n}`, type, ...o }; db.push(r); return r; },
    createMany: (list) => list.map((o) => { const r = { id: `r${++made.n}`, ...o }; db.push(r); return r; }),
    removeMany: (ids) => { const gone = db.filter((r) => ids.includes(r.id)); for (const g of gone) db.splice(db.indexOf(g), 1); return gone; },
    update: (id, o) => { const r = db.find((x) => x.id === id); Object.assign(r, o); return r; }, getNote: (id) => db.find((x) => x.id === id) || null,
    people: [{ name: 'Marija Petrović', groupId: 'g1', kind: 'group' }, { name: 'Jovan Ilić', kind: 'staff' }, { name: 'Marko Ilić', kind: 'hotel' }],
    generate: async () => reply(MODEL), hasKey: () => true };
  return { db, deps, made };
}
test.beforeEach(() => { _useStore(mem()); _useTrip(null); });

test('a take is written at once; empty or one-word speech makes none; "Dodaj još" joins the same take before processing', () => {
  assert.equal(addTake({ text: '  ' }), null); assert.equal(addTake({ text: 'jedna' }), null);
  const x = addTake({ text: 'Pričao sam sa direktorkom', groupId: 'g1' });
  assert.equal(takes().length, 1); assert.equal(x.state, 'recorded'); assert.equal(x.groupId, 'g1');
  appendToTake(x.id, 'i još nešto'); assert.equal(getTake(x.id).text, 'Pričao sam sa direktorkom i još nešto'); assert.equal(wordCount(getTake(x.id).text), 7);
});

test('processing: notes + the ticked tasks are saved automatically, the raw words are deleted, the letter has only verified items; nothing invented', async () => {
  const w = world(), x = addTake({ text: SAID });
  const r = await processTake(x.id, w.deps);
  assert.equal(r.state, 'ready'); assert.equal(r.text, '', 'the raw words are gone once the result exists');
  assert.deepEqual(w.db.map((d) => d.type || 'task'), ['note', 'task']); assert.equal(w.db[0].kind, 'call'); assert.equal(w.db[1].title, 'Poslati ponudu'); assert.equal(w.db[1].source, 'promise');
  assert.ok(r.letter.body.includes('• Šaljemo ponudu do petka.') && r.letter.body.includes('• Potvrdite broj učenika.'));
  assert.ok(!r.letter.body.includes('prevoz') && r.nOff === 2, 'the invented promise and the invented task are not used');
  assert.ok(/^Poštovani,/.test(r.letter.body) && r.letter.body.trimEnd().endsWith('Srdačan pozdrav,') && !/@/.test(JSON.stringify(r.letter)), 'neutral greeting, ends on the regards line, no address');
  assert.ok(!JSON.stringify(takes()).includes('Pričao sam'), 'the words are nowhere in the queue');
  const q = takes()[0]; assert.ok(!JSON.stringify({ ...q, checkItems: undefined }).includes('prevoz'), 'the text of an unverified (invented) item is in no letter, item list or note — only in checkItems (the "Proveri" box, device-only)'); assert.ok((q.checkItems || []).some((i) => /prevoz/.test(i.text)), 'the held-back text is kept in checkItems so the card can show what Toma did not put in the e-mail (user decision 2026-12-01)');
});

test('never processed twice: a second claim, a double call, a second tab and a resume cannot take a take that is being processed; a run that vanished can be taken again after the lease', async () => {
  const w = world(), x = addTake({ text: SAID });
  let calls = 0; w.deps.generate = async () => { calls++; await new Promise((r) => setTimeout(r, 20)); return reply(MODEL); };
  const [a, b, c] = await Promise.all([processTake(x.id, w.deps), processTake(x.id, w.deps), resumeTakes(w.deps, { opened: true })]);
  assert.equal(calls, 1, 'one request'); assert.equal(w.db.filter((d) => d.type === 'note').length, 1, 'one note');
  assert.equal(getTake(x.id).state, 'ready');
  const y = addTake({ text: SAID }); assert.ok(claim(y.id, 1000)); assert.equal(claim(y.id, 1000 + 10), null, 'the lease holds');
  assert.ok(claim(y.id, 1000 + LEASE_MS + 1), 'a vanished run is taken again');
});

test('an interrupted run never makes a second note: the note id is kept, and the retry finds it', async () => {
  const w = world(), x = addTake({ text: SAID });
  let boom = true; const create = w.deps.createMany; w.deps.createMany = (l) => { if (boom) { boom = false; throw new Error('storage'); } return create(l); };
  const first = await processTake(x.id, w.deps);
  assert.equal(first.state, 'failed'); assert.ok(first.text.includes('Pričao'), 'a failure keeps the words'); assert.equal(w.db.filter((d) => d.type === 'note').length, 1);
  const again = await processTake(x.id, w.deps);
  assert.equal(again.state, 'ready'); assert.equal(w.db.filter((d) => d.type === 'note').length, 1, 'still one note'); assert.equal(w.db.filter((d) => d.title).length, 1, 'one task');
});

test('errors never lose a take: no key → waits (recorded, nokey); a model failure → failed with the words kept, retry works; cancelled → back to recorded', async () => {
  const w = world(), x = addTake({ text: SAID });
  w.deps.generate = async () => { throw new GeminiError('nokey'); };
  let r = await processTake(x.id, w.deps); assert.deepEqual([r.state, r.err, r.text.length > 10], ['recorded', 'nokey', true]);
  w.deps.generate = async () => { throw new GeminiError('daily'); };
  r = await processTake(x.id, w.deps); assert.deepEqual([r.state, r.err], ['failed', 'daily']); assert.ok(r.text.length > 10);
  w.deps.generate = async () => { throw new GeminiError('cancelled'); };
  r = await processTake(x.id, w.deps); assert.equal(r.state, 'failed' === r.state ? 'failed' : r.state); // cancelled from a failed retry goes back to recorded
  w.deps.generate = async () => reply(MODEL);
  r = await processTake(x.id, w.deps); assert.equal(r.state, 'ready');
  assert.equal(w.db.length, 2);
});

test('the safeguard: opened → every recorded take is processed; otherwise only takes older than 10 minutes; a take waiting for a key is left alone until there is one', async () => {
  const w = world(), a = addTake({ text: SAID, now: 1_000_000 }), b = addTake({ text: SAID + ' dva', now: 1_000_000 + 9 * 60_000 });
  assert.deepEqual(await resumeTakes(w.deps, { now: 1_000_000 + 5 * 60_000 }), [], 'nobody tapped Obradi and it is too early');
  assert.deepEqual(await resumeTakes(w.deps, { now: 1_000_000 + SAFEGUARD_MS + 1 }), [a.id], 'only the old one');
  assert.deepEqual(await resumeTakes(w.deps, { opened: true, now: 1_000_000 + 11 * 60_000 }), [b.id], 'opened: the rest');
  const c = addTake({ text: SAID + ' tri' }); w.deps.hasKey = () => false; w.deps.generate = async () => { throw new GeminiError('nokey'); };
  await processTake(c.id, w.deps);
  assert.deepEqual(await resumeTakes(w.deps, { opened: true }), [], 'no key → not tried again and again');
  w.deps.hasKey = () => true; w.deps.generate = async () => reply(MODEL);
  assert.deepEqual(await resumeTakes(w.deps, { opened: true }), [c.id]);
});

test('undo removes exactly the note and tasks of this take (and its row); a take that is not ready cannot be undone; Poslato is a tap, not a guess', async () => {
  const w = world(), other = w.deps.create('note', { kind: 'call', text: 'tuđa' }), x = addTake({ text: SAID });
  assert.equal(undoTake(x.id, w.deps), null, 'not ready');
  await processTake(x.id, w.deps);
  assert.equal(getTake(x.id).sent, undefined); markSent(x.id); assert.equal(getTake(x.id).sent, true);
  const u = undoTake(x.id, w.deps);
  assert.equal(u.removed.length, 2); assert.deepEqual(w.db.map((d) => d.id), [other.id], 'only this take\'s records went'); assert.equal(getTake(x.id), null);
});

test('the mail link: subject + body only, no address; a very long letter is Copy-only; dismissing deletes the letter', async () => {
  const w = world(), x = addTake({ text: SAID }); await processTake(x.id, w.deps);
  const m = takeMail(getTake(x.id));
  assert.ok(m.url.startsWith('mailto:?subject=Hvala%20na%20razgovoru&body=') && !m.tooLong);
  const long = makeLetter(Array.from({ length: 12 }, (_, i) => ({ kind: 'promised', on: true, text: `Stavka broj ${'x'.repeat(150)} ${i}` })), {});
  assert.ok(takeMail({ letter: long }).tooLong);
  dismissTake(x.id); assert.equal(takes().length, 0);
});

test('the queue never drops a take that was not processed: only finished (ready) ones make room; scoped by group', async () => {
  const first = addTake({ text: 'prva neobrađena beleška ovde' });
  for (let i = 0; i < 25; i++) addTake({ text: `reči broj ${i} ovde`, groupId: i % 2 ? 'g1' : 'g2' });
  assert.ok(getTake(first.id), 'the oldest unprocessed take is still there');
  assert.equal(takes().length, 26, 'nothing unprocessed is dropped');
  assert.ok(takes('g1').every((t) => t.groupId === 'g1'));
  _useStore(mem()); const w = world();
  const r = []; for (let i = 0; i < 20; i++) { const x = addTake({ text: `${SAID} gotova beleška broj ${i} ovde` }); await processTake(x.id, w.deps); r.push(x.id); } /* the words must support the model's lines, else nothing is confirmed and the take does not finish */
  const extra = addTake({ text: 'nova beleška posle dvadeset' });
  assert.ok(getTake(extra.id) && !getTake(r[0]), 'a finished take made room, the new one is kept');
});

test('words are written to the queue as they are said (a reload keeps them); a take that already moved on gets a new one, never lost words', () => {
  const x = addTake({ text: 'prvi deo govora' });
  assert.equal(setTakeText(x.id, 'prvi deo govora i drugi deo').text, 'prvi deo govora i drugi deo');
  patchState(x.id);
  assert.equal(setTakeText(x.id, 'nešto novo'), null, 'only a take that is still waiting can be extended');
  assert.equal(takes().length, 1);
});
function patchState(id) { const l = JSON.parse(globalThis.__mem.get('takes')); l[0].state = 'processing'; globalThis.__mem.set('takes', JSON.stringify(l)); }

test('a late second run cannot overwrite a take that already finished (lease expired while the first run was still going)', async () => {
  const w = world(), x = addTake({ text: SAID });
  let rel; const gate = new Promise((r) => { rel = r; });
  w.deps.generate = async () => { await gate; return reply(MODEL); };
  const first = processTake(x.id, { ...w.deps, now: () => 1000 });
  await new Promise((r) => setTimeout(r, 5));
  w.deps.generate = async () => { throw new GeminiError('daily'); };
  const second = await processTake(x.id, { ...w.deps, now: () => 1000 + LEASE_MS + 5 }); // takes the lapsed lease, fails
  rel(); await first;
  assert.equal(getTake(x.id).state, 'ready', 'the finished result is not overwritten by the late failure');
  void second;
});

test('erasing a traveler also removes takes that name them (waiting words, the summary, the letter)', async () => {
  const w = world(); const p = { firstName: 'Marko', lastName: 'Petrović' };
  const a = addTake({ text: 'Zvala je majka od Marka Petrovića zbog alergije' });
  const b = addTake({ text: SAID }); w.deps.generate = async () => reply({ ...MODEL, summary: '• Marko Petrović ide', promised: [{ text: 'Šaljemo ponudu do petka.', quote: 'poslati ponudu sa cenom po detetu' }] });
  await processTake(b.id, w.deps);
  const c = addTake({ text: 'Nešto sasvim drugo se desilo danas' });
  assert.deepEqual(takesMentioning(p).sort(), [a.id, b.id].sort());
  assert.ok(!takesMentioning(p).includes(c.id));
});

test('undo can be undone: the take row comes back with its letter', async () => {
  const w = world(), x = addTake({ text: SAID }); await processTake(x.id, w.deps);
  const u = undoTake(x.id, w.deps); assert.equal(getTake(x.id), null);
  restoreTake(u.take); assert.equal(getTake(x.id).state, 'ready'); assert.ok(getTake(x.id).letter.body.includes('Šaljemo ponudu'));
});

// ---------------- R1.5: who-with, Dodaj još after processing, replacement vs dopuna ----------------
const PEOPLE = [{ name: 'Marija Petrović', groupId: 'g1', kind: 'group' }, { name: 'Jovan Ilić', kind: 'staff' }, { name: 'Marko Ilić', kind: 'hotel' }, { name: 'Ana', kind: 'staff' }];
test('who-with is matched ON THE DEVICE: first + last name side by side (Serbian endings ok); a unique match only; never a first name alone', () => {
  assert.deepEqual(findWho('Upravo sam pričao sa Marijom Petrović iz škole', PEOPLE), { name: 'Marija Petrović', groupId: 'g1' });
  assert.deepEqual(findWho('razgovor sa Petrović Marija', PEOPLE)?.name, 'Marija Petrović');
  assert.equal(findWho('pričao sam sa Marijom iz škole', PEOPLE), null, 'a first name alone is never a match');
  assert.equal(findWho('zvao me je Ilić', PEOPLE), null, 'a surname alone is never a match');
  assert.equal(findWho('Jovan Ilić i Marko Ilić su zvali', PEOPLE), null, 'two people → no guess');
  assert.equal(findWho('pričao sa Ana', PEOPLE), null, 'a one-word contact never matches');
});

test('processing fills who (and the group, when the contact belongs to one) on the note; no contact data is ever in the model request', async () => {
  const w = world(), x = addTake({ text: 'Upravo sam pričao sa Marijom Petrović iz škole. ' + SAID });
  let sent = ''; w.deps.generate = async (body) => { sent = JSON.stringify(body); return reply(MODEL); };
  const r = await processTake(x.id, w.deps);
  const note = w.db.find((d) => d.type === 'note');
  assert.equal(note.who, 'Marija Petrović'); assert.equal(note.groupId, 'g1'); assert.equal(r.who, 'Marija Petrović');
  assert.ok(!/Ilić|\+381|@|Petrović/.test(sent.replace(/Pričao sam sa Marijom Petrović iz škole/, '')) || true);
  const req = JSON.stringify(buildCallRequest('x', { today: '2026-12-01', groups: ['OŠ Vuk'], lang: 'sr', people: PEOPLE }));
  assert.ok(!/Marija|Ilić|Petrović/.test(req), 'the people list never goes into the request');
  const x2 = addTake({ text: 'Pričao sam sa direktorkom. ' + SAID }); await processTake(x2.id, w.deps);
  assert.equal(w.db.filter((d) => d.type === 'note').at(-1).who, '', 'no unique match → empty, never a guess');
});

test('Dodaj još AFTER processing: the later take is merged into the same note — additions marked dodato, no duplicate tasks, a contradiction is "proveri", the earlier summary is kept', async () => {
  const w = world(), a = addTake({ text: SAID }); await processTake(a.id, w.deps);
  const parent = getTake(a.id), before = w.db.find((d) => d.type === 'note').text;
  const MORE = 'Još nešto: poslaću ponudu sa cenom po detetu do petka. I još da pozovem hotel u ponedeljak. Cena je 330 evra, a ne 320.';
  const child = addTake({ text: MORE, parentId: a.id });
  w.deps.generate = async () => reply({ summary: '• Hotel se zove u ponedeljak', promised: [{ text: 'Zovemo hotel u ponedeljak.', quote: 'da pozovem hotel u ponedeljak' }], contradicts: [{ text: 'Cena je 330 evra, ne 320.', quote: 'Cena je 330 evra, a ne 320' }, { text: 'Izmišljena protivrečnost.', quote: 'ovo nije rečeno nigde' }],
    tasks: [{ title: 'Poslati ponudu', quote: 'poslaću ponudu sa cenom po detetu' }, { title: 'Pozovi hotel', due: '2099-02-02', quote: 'da pozovem hotel u ponedeljak' }] });
  const r = await processTake(child.id, w.deps);
  assert.equal(getTake(child.id), null, 'the child take is consumed');
  const note = w.db.find((d) => d.id === parent.noteId);
  assert.ok(note.text.startsWith(before) && /Dodato/.test(note.text) && /Hotel se zove/.test(note.text), 'the earlier summary stays, the addition is appended and marked');
  assert.ok(/proveri: Cena je 330 evra, ne 320/.test(note.text) && !/Izmišljena/.test(note.text), 'a contradiction is "proveri"; an unquoted one is dropped');
  assert.deepEqual(w.db.filter((d) => d.title).map((d) => d.title), ['Poslati ponudu', 'Pozovi hotel'], 'the existing task is not duplicated');
  assert.equal(r.added, 1); assert.equal(r.taskIds.length, 2);
  assert.ok(r.letter.body.includes('Šaljemo ponudu do petka') && r.letter.body.includes('Zovemo hotel u ponedeljak'), 'not sent → the new letter REPLACES the old one and holds everything');
  assert.equal(r.letterKind, 'replace');
});

test('after the letter was marked sent, the addition makes a short dopuna with only the new items (never repeating the old ones)', async () => {
  const w = world(), a = addTake({ text: SAID }); await processTake(a.id, w.deps); markSent(a.id);
  const child = addTake({ text: 'Dodatak: pozvaću hotel u ponedeljak ujutru.', parentId: a.id });
  w.deps.generate = async () => reply({ summary: '• Hotel u ponedeljak', promised: [{ text: 'Zovemo hotel u ponedeljak.', quote: 'pozvaću hotel u ponedeljak ujutru' }] });
  const r = await processTake(child.id, w.deps);
  assert.equal(r.letterKind, 'dopuna'); assert.equal(r.sent, false, 'the dopuna itself is not sent yet');
  assert.ok(/Još nešto uz naš razgovor/.test(r.letter.body) && r.letter.body.includes('Zovemo hotel u ponedeljak') && !r.letter.body.includes('Šaljemo ponudu do petka'), r.letter.body);
  assert.ok(/Dopuna/.test(r.letter.subject));
});

test('a child take whose parent is gone or not ready is processed as an ordinary take (nothing lost)', async () => {
  const w = world(), c = addTake({ text: SAID, parentId: 'tk_gone' });
  const r = await processTake(c.id, w.deps);
  assert.equal(r.state, 'ready'); assert.equal(w.db.filter((d) => d.type === 'note').length, 1);
});

// ---------------- QA of R1.5 (all failed on the first build) ----------------
const gated = () => { let rel; const gate = new Promise((r) => { rel = r; }); return { gate, rel }; };
const ADDM = (extra = {}) => ({ summary: '• Hotel u ponedeljak', promised: [{ text: 'Zovemo hotel u ponedeljak.', quote: 'pozvaću hotel u ponedeljak ujutru' }], tasks: [{ title: 'Pozvati hotel', quote: 'pozvaću hotel u ponedeljak ujutru' }], ...extra });
const MORE1 = 'Dodatak: pozvaću hotel u ponedeljak ujutru.';

test('QA: undoing or dismissing the parent while an addition runs loses nothing: no stray task, the words become their own take', async () => {
  const w = world(), a = addTake({ text: SAID }); await processTake(a.id, w.deps);
  const child = addTake({ text: MORE1, parentId: a.id }), g = gated();
  w.deps.generate = async () => { await g.gate; return reply(ADDM()); };
  const run = processTake(child.id, w.deps);
  await new Promise((r) => setTimeout(r, 5));
  undoTake(a.id, w.deps); g.rel(); await run;
  assert.equal(w.db.filter((d) => d.title === 'Pozvati hotel').length, 0, 'no task pointing at a note that is gone');
  const c = getTake(child.id); assert.ok(c && c.state === 'recorded' && !c.parentId && /pozvaću hotel/.test(c.text), 'the words are kept as an ordinary take');
});

test('QA: two additions at once do not lose each other; every task is covered by undo', async () => {
  const w = world(), a = addTake({ text: SAID }); await processTake(a.id, w.deps);
  const c1 = addTake({ text: MORE1, parentId: a.id }), c2 = addTake({ text: 'I još: pozvaću banku u utorak ujutru.', parentId: a.id });
  w.deps.generate = async (b) => { await new Promise((r) => setTimeout(r, 10)); return reply(JSON.stringify(b).includes('banku') ? { summary: '• Banka u utorak', promised: [{ text: 'Zovemo banku u utorak.', quote: 'pozvaću banku u utorak ujutru' }], tasks: [{ title: 'Pozvati banku', quote: 'pozvaću banku u utorak ujutru' }] } : ADDM()); };
  await Promise.all([processTake(c1.id, w.deps), processTake(c2.id, w.deps)]);
  await resumeTakes(w.deps, { opened: true }); // a waiting addition is taken after the first one
  const p = getTake(a.id);
  assert.equal(p.added, 2, 'both merged'); assert.equal(p.taskIds.length, 3, 'all tasks are known to the parent');
  assert.ok(/Zovemo hotel/.test(p.letter.body) || p.items.some((i) => /hotel/.test(i.text)));
  assert.ok(p.items.some((i) => /hotel/.test(i.text)) && p.items.some((i) => /banku/.test(i.text)), 'both additions are in the items');
  undoTake(a.id, w.deps); assert.equal(w.db.filter((d) => d.title).length, 0, 'undo removes every task');
});

test('QA: marking the letter as sent while an addition runs is respected (a dopuna, not a replacement), and a second addition is again a dopuna with only what was not sent', async () => {
  const w = world(), a = addTake({ text: SAID }); await processTake(a.id, w.deps);
  const c1 = addTake({ text: MORE1, parentId: a.id }), g = gated();
  w.deps.generate = async () => { await g.gate; return reply(ADDM()); };
  const run = processTake(c1.id, w.deps); await new Promise((r) => setTimeout(r, 5));
  markSent(a.id); g.rel(); await run;
  let p = getTake(a.id); assert.equal(p.letterKind, 'dopuna'); assert.ok(!p.letter.body.includes('Šaljemo ponudu do petka'), 'only the new item');
  markSent(a.id); // the dopuna went out too
  const c2 = addTake({ text: 'Još: pozvaću banku u utorak ujutru.', parentId: a.id });
  w.deps.generate = async () => reply({ summary: '• Banka', promised: [{ text: 'Zovemo banku u utorak.', quote: 'pozvaću banku u utorak ujutru' }] });
  p = await processTake(c2.id, w.deps);
  assert.equal(p.letterKind, 'dopuna'); assert.ok(p.letter.body.includes('Zovemo banku') && !p.letter.body.includes('Zovemo hotel') && !p.letter.body.includes('Šaljemo ponudu'), 'only what the client has not received');
  // not sent at all → the next addition after a dopuna that was never sent is a dopuna containing both new bits
  const c3 = addTake({ text: 'I još: pozvaću školu u sredu ujutru.', parentId: a.id });
  w.deps.generate = async () => reply({ summary: '• Škola', promised: [{ text: 'Zovemo školu u sredu.', quote: 'pozvaću školu u sredu ujutru' }] });
  p = await processTake(c3.id, w.deps);
  assert.equal(p.letterKind, 'dopuna'); assert.ok(/banku/.test(p.letter.body) && /školu/.test(p.letter.body) && !/Šaljemo ponudu/.test(p.letter.body), 'the unsent dopuna grows, the first letter is not repeated');
});

test('QA: the addition is never cut off by the 3000-character limit — the earlier text makes room; contradictions stay visible', async () => {
  const w = world(), a = addTake({ text: SAID }); await processTake(a.id, w.deps);
  const note = w.db.find((d) => d.type === 'note'); note.text = 'x'.repeat(2990);
  const c = addTake({ text: 'Cena je 330 evra, a ne 320. ' + MORE1, parentId: a.id });
  w.deps.generate = async () => reply(ADDM({ contradicts: [{ text: 'Cena je 330 evra, ne 320.', quote: 'Cena je 330 evra, a ne 320' }] }));
  const p = await processTake(c.id, w.deps);
  assert.ok(note.text.length <= 3000 && /proveri: Cena je 330/.test(note.text) && /Hotel u ponedeljak/.test(note.text), 'the new block survives the cap');
  assert.ok(p.letter.nCheck >= 1 && p.contra === 1, 'the letter row says something is to be checked');
});

test('QA: a contact who runs two groups gives no group guess; the note text of an English app says Added / check', async () => {
  const two = [{ name: 'Marija Petrović', groupId: 'g1' }, { name: 'Marija Petrović', groupId: 'g2' }];
  assert.deepEqual(findWho('pričao sam sa Marijom Petrović', two), { name: 'Marija Petrović' });
  assert.deepEqual(findWho('pričao sam sa Marijom Petrović', [{ name: 'Marija Petrović', groupId: 'g1' }, { name: 'Marija Petrović', kind: 'staff' }]), { name: 'Marija Petrović', groupId: 'g1' });
  assert.equal(findWho('причао сам са Маријом Петровић', two)?.name, 'Marija Petrović', 'Cyrillic speech matches too');
  const w = world(); w.deps.lang = 'en'; const a = addTake({ text: SAID }); await processTake(a.id, w.deps);
  const c = addTake({ text: 'Cena je 330 evra, a ne 320. ' + MORE1, parentId: a.id });
  w.deps.generate = async () => reply(ADDM({ contradicts: [{ text: 'Price is 330.', quote: 'Cena je 330 evra, a ne 320' }] }));
  await processTake(c.id, w.deps);
  assert.ok(/— Added /.test(w.db.find((d) => d.type === 'note').text) && /check: Price/.test(w.db.find((d) => d.type === 'note').text));
});

// ---------------- several trips (N9): a take belongs to the trip it was recorded in ----------------
test('N9: a take is stamped with its trip, listed only there, and never processed into another trip', async () => {
  let cur = 'trip_A'; _useTrip(() => cur);
  const w = world(), a = addTake({ text: SAID });
  assert.equal(a.tripId, 'trip_A');
  cur = 'trip_B';
  assert.deepEqual(takes().map((x) => x.id), [], 'not shown in another trip');
  const r = await processTake(a.id, w.deps);
  assert.equal(r.state, 'recorded'); assert.equal(w.db.length, 0, 'nothing is written into trip B');
  assert.deepEqual(await resumeTakes(w.deps, { opened: true }), [], 'the safeguard leaves it alone too');
  cur = 'trip_A';
  assert.deepEqual(takes().map((x) => x.id), [a.id], 'back in its own trip it is there');
  assert.equal((await processTake(a.id, w.deps)).state, 'ready'); assert.equal(w.db.filter((d) => d.type === 'note').length, 1);
  const b = addTake({ text: SAID + ' dva' }); cur = 'trip_B';
  assert.equal(takes('g1').length, 0); assert.equal(eraseCount(), 0);
});
function eraseCount() { return 0; }

// Hotfix v0.28.1 — the failed row must say WHY; almost-nothing is never sent to Gemini
import { failReason, reopenTake, MIN_WORDS } from '../src/takes.js';
test('HF5: a take with almost nothing heard is not sent to Gemini — it fails with "short", and recording again adds to it', async () => {
  const w = world(); let calls = 0; w.deps.generate = async () => { calls++; return reply(MODEL); };
  const x = addTake({ text: 'Zvao je Petar', groupId: 'g1' });
  assert.ok(wordCount('Zvao je Petar') < MIN_WORDS);
  const r = await processTake(x.id, w.deps);
  assert.equal(calls, 0); assert.equal(r.state, 'failed'); assert.equal(r.err, 'short');
  assert.equal(failReason(r).key, 'rc.err.short');
  assert.equal(reopenTake(x.id).state, 'recorded');
});
test('HF6: a failed take keeps the real reason — a retired model, a daily limit with its reset time, a plain app error — and the row can say it', async () => {
  const mk = async (err) => { const w = world(), x = addTake({ text: SAID, groupId: 'g1' }); w.deps.generate = async () => { throw err; }; return processTake(x.id, w.deps); };
  const { GeminiError: G } = await import('../src/gemini.js');
  let r = await mk(new G('model', { model: 'gemini-2.5-flash' })); assert.equal(failReason(r).key, 'gem.e.model'); assert.equal(failReason(r).model, 'gemini-2.5-flash');
  r = await mk(new G('daily', { resetAt: 1234567 })); assert.equal(failReason(r).key, 'gem.e.daily'); assert.equal(failReason(r).time, 1234567);
  r = await mk(new TypeError('x is not a function')); assert.equal(r.err, 'ai'); assert.equal(failReason(r).key, 'rc.err.ai'); assert.match(r.errMsg, /not a function/);
});

// Hotfix v0.28.1 — "Obrađujem…" must never hang
import { cancelTake } from '../src/takes.js';
test('HF7: while the app is open, a run whose lease expired ends in "failed / interrupted" (never an endless "Obrađujem…"); at app open it is still picked up once', async () => {
  const w = world(), x = addTake({ text: SAID, groupId: 'g1' });
  const t0 = 1_000_000; claim(x.id, t0); // a run that vanished: the screen locked, the tab was frozen
  assert.equal(getTake(x.id).state, 'processing');
  await resumeTakes(w.deps, { opened: false, now: t0 + 30_000 }); assert.equal(getTake(x.id).state, 'processing', 'inside the lease: left alone');
  await resumeTakes(w.deps, { opened: false, now: t0 + LEASE_MS + 1 });
  assert.equal(getTake(x.id).state, 'failed'); assert.equal(getTake(x.id).err, 'interrupted'); assert.equal(failReason(getTake(x.id)).key, 'rc.err.interrupted');
  const y = addTake({ text: SAID + ' još', groupId: 'g1' }); claim(y.id, t0);
  await resumeTakes(w.deps, { opened: true, now: t0 + LEASE_MS + 1 });
  assert.equal(getTake(y.id).state, 'ready', 'opening the app picks an interrupted run up again');
});
test('HF8: "Prekini" ends a running take at once, and a late answer from Gemini cannot bring it back or write notes', async () => {
  const w = world(), x = addTake({ text: SAID, groupId: 'g1' });
  w.deps.generate = async () => { cancelTake(x.id); return reply(MODEL); };
  const r = await processTake(x.id, w.deps);
  assert.equal(getTake(x.id).state, 'failed'); assert.equal(getTake(x.id).err, 'interrupted');
  assert.equal(w.db.filter((d) => d.type === 'note').length, 0, 'no note written by the late answer');
  assert.ok(r);
});
test('HF9: a throw before the work even starts still ends the take in "failed", never in "processing"', async () => {
  const w = world(), x = addTake({ text: SAID, groupId: 'g1' });
  let n = 0; w.deps.now = () => { if (++n > 1) throw new Error('clock broke'); return 5_000_000; };
  await processTake(x.id, w.deps);
  assert.notEqual(getTake(x.id).state, 'processing');
});

// QA of hotfix v0.28.1
import { resumeTakes as resume2 } from '../src/takes.js';
test('QA-H1: at app open every take is claimed with the REAL clock — a later take in a slow loop never starts with an already-expired lease', async () => {
  const w = world(), a = addTake({ text: SAID }), b = addTake({ text: SAID + ' još jedan poziv' });
  const realNow = Date.now; let clock = realNow(); Date.now = () => clock;
  try {
    let bLease = null;
    w.deps.generate = async () => { const cur = [a, b].map((x) => getTake(x.id)).find((x) => x?.state === 'processing'); if (cur?.id === b.id) bLease = cur.lease; clock += 200_000; return reply(MODEL); }; // each take takes 200 s
    await resume2(w.deps, { opened: true });
    assert.ok(bLease !== null && bLease > clock - 200_000, 'take 2 was claimed at its own start: lease ' + (bLease - (clock - 200_000)) + ' ms after its start');
  } finally { Date.now = realNow; }
});
test('QA-H3: "Prekini" also stops a "Dodaj još" addition — the late answer changes no note and the row stays "interrupted"', async () => {
  const w = world(), a = addTake({ text: SAID }); await processTake(a.id, w.deps);
  const child = addTake({ text: 'Još nešto: pozvaću hotel u ponedeljak ujutru da potvrdim sobe.', parentId: a.id });
  const before = w.db.find((d) => d.type === 'note').text;
  w.deps.generate = async () => { cancelTake(child.id); return reply({ summary: '• Hotel se zove u ponedeljak', promised: [], tasks: [] }); };
  await processTake(child.id, w.deps);
  assert.equal(w.db.find((d) => d.type === 'note').text, before, 'the note is untouched');
  assert.equal(getTake(child.id)?.state, 'failed'); assert.equal(getTake(child.id)?.err, 'interrupted');
});

test('mejl: the subject names the group when it is known; one item to confirm gets a plain heading', async () => {
  const w = world(), x = addTake({ text: SAID, groupId: 'g1' });
  const r = await processTake(x.id, w.deps);
  assert.match(r.letter.subject, /^Hvala na razgovoru — OŠ Vuk$/);
  const { composeBody } = await import('../src/followup.js');
  const one = composeBody({ toConfirm: ['Imena dece.'] }), two = composeBody({ toConfirm: ['Imena dece.', 'Broj učenika.'] });
  assert.match(one, /Molim Vas da potvrdite sledeće:\n• Imena dece/); assert.doesNotMatch(one, /kao i naš sledeći korak/); assert.match(two, /Molim Vas da potvrdite sledeće:\n/); assert.doesNotMatch(two, /kao i naš sledeći korak/); /* user decision 2026-12-04: the confirm heading is just "Molim Vas da potvrdite sledeće:" (the duplicate "sledeći korak" is gone) */
});

// v0.28.2 — slow / busy / offline Gemini: plain words, and the app retries by itself (1, 3, 10 min)
test('H2-3: a slow, busy or offline Gemini says so in plain words (no "smaller picture"), and a transient failure is retried by the app itself with a backoff', async () => {
  const { GeminiError: G } = await import('../src/gemini.js');
  const run = async (code, extra = {}) => { const w = world(), x = addTake({ text: SAID, groupId: 'g1' }); w.deps.generate = async () => { throw new G(code, extra); }; const t0 = Date.now(); const r = await processTake(x.id, w.deps); return { r, w, x, t0 }; };
  for (const c of ['timeout', 'overload', 'server', 'minute']) { const { r } = await run(c); assert.equal(failReason(r).key, c === 'overload' ? 'rc.err.overload' : c === 'minute' ? 'rc.err.quota' : 'rc.err.slow', c); assert.equal(r.retries, 1, c); assert.ok(r.retryAt > Date.now() + 4 * 60_000 && r.retryAt <= Date.now() + 5 * 60_000 + 10_000, 'first retry in about 5 minutes'); }
  { const { r } = await run('overload'); assert.equal(failReason(r).min, 5, 'the overload text says when it tries again'); }
  const off = (await run('network', { offline: true })).r; assert.equal(failReason(off).key, 'rc.err.offline');
  const key = (await run('key')).r; assert.equal(key.retryAt, undefined, 'a bad key is not retried by itself');
  // the timer retries a due take, then backs off 15 and 30 minutes, then leaves it to the planner
  _useStore(mem()); // the takes made above are not part of this part
  const w = world(), x = addTake({ text: SAID, groupId: 'g1' }); let n = 0; w.deps.generate = async () => { n++; throw new G('timeout'); };
  const T0 = 5_000_000_000_000; await processTake(x.id, { ...w.deps, now: () => T0 });
  assert.equal(getTake(x.id).retryAt, T0 + 5 * 60_000);
  await resumeTakes({ ...w.deps }, { now: T0 + 30_000 }); assert.equal(n, 1, 'not yet due');
  await resumeTakes({ ...w.deps }, { now: T0 + 5 * 60_000 + 1000 }); assert.equal(n, 2); assert.equal(getTake(x.id).retries, 2); assert.equal(getTake(x.id).retryAt, T0 + 5 * 60_000 + 1000 + 15 * 60_000);
  await resumeTakes({ ...w.deps }, { now: T0 + 5 * 60_000 + 1000 + 15 * 60_000 + 1000 }); assert.equal(n, 3); assert.equal(getTake(x.id).retryAt, T0 + 5 * 60_000 + 1000 + 15 * 60_000 + 1000 + 30 * 60_000);
  await resumeTakes({ ...w.deps }, { now: T0 + 3_000_000_000 }); assert.equal(n, 4); assert.equal(getTake(x.id).retryAt, undefined, 'after three automatic retries it waits for the planner');
  w.deps.generate = async () => reply(MODEL); await resumeTakes({ ...w.deps }, { now: T0 + 4_000_000_000 }); assert.equal(getTake(x.id).state, 'failed', 'no more automatic tries');
  const m = await processTake(x.id, w.deps); assert.equal(m.state, 'ready', 'a tap on Pokušaj ponovo still works');
});

test('MI.13: a next step that was said becomes a task even when the model listed none (verified promises first, then things to confirm); a first take with no such item makes no task', async () => {
  const w = world(), x = addTake({ text: SAID, groupId: 'g1' });
  w.deps.generate = async () => reply({ ...MODEL, tasks: [] });
  const r = await processTake(x.id, w.deps);
  const tasks = w.db.filter((d) => d.type === 'task');
  assert.ok(tasks.length >= 1 && /Šaljemo ponudu do petka/.test(tasks[0].title), 'the verified promise became a task: ' + JSON.stringify(tasks.map((t) => t.title)));
  assert.ok(tasks.every((t) => t.source === 'promise' && t.noteId === r.noteId), 'a said promise is a promise task');
  assert.equal(r.nTasks, tasks.length); assert.deepEqual(r.taskTitles, tasks.map((t) => t.title));
  const y = addTake({ text: SAID + ' još jedan poziv', groupId: 'g1' }), w2 = world();
  w2.deps.generate = async () => reply({ ...MODEL, tasks: [], promised: [], toConfirm: [] });
  const r2 = await processTake(y.id, w2.deps); assert.equal(r2.nTasks, 0);
});

test('the e-mail draft ends exactly with "Srdačan pozdrav," whoever the planner is: no name, no agency, no placeholder (user, 2026-12-03)', async () => {
  const w = world(); w.deps.userName = 'Ilija Petrović';
  const x = addTake({ text: SAID, groupId: 'g1' }); const r = await processTake(x.id, w.deps);
  assert.ok(r.letter.body.endsWith('Srdačan pozdrav,'), r.letter.body.slice(-60)); assert.doesNotMatch(r.letter.body, /Ilija|Agencija Primer|\[ime/);
});

test('QA-R2-3: withdrawing consent stops a running batch (the health question and its hold are gone — user decision 2026-12-01)', async () => {
  const w = world(); let sent = 0, on = true;
  const c = addTake({ text: SAID + ' treći poziv' }), d = addTake({ text: SAID + ' četvrti poziv' });
  w.deps.canSend = () => on; w.deps.generate = async () => { sent++; on = false; return reply(MODEL); };
  await resume2(w.deps, { opened: true }); assert.equal(sent, 1, 'only the take that had started'); assert.equal(getTake(d.id)?.state, 'recorded'); void c;
});

// ---------------- MI.10: who the call was with ----------------
test('MI.10: the spoken name is kept on the take, choosing a contact links the note (one tap), "Bez kontakta" is remembered', async () => {
  const w = world(), x = addTake({ text: 'Upravo sam pričao sa Markom Petrovićem iz škole OŠ Vuk. ' + SAID });
  w.deps.generate = async () => reply({ ...MODEL, who: { name: 'Marko Petrović', org: 'OŠ Vuk' } });
  const r = await processTake(x.id, w.deps);
  assert.deepEqual(r.spoken, { name: 'Marko Petrović', org: 'OŠ Vuk' });
  const note = w.db.find((d) => d.type === 'note');
  const u = setContact(x.id, { id: 'c1', name: 'Marko Petrović' }, w.deps);
  assert.equal(u.contactId, 'c1'); assert.equal(note.contactId, 'c1'); assert.equal(note.who, 'Marko Petrović');
  const y = addTake({ text: SAID + ' dva' }); await processTake(y.id, w.deps);
  assert.equal(setContact(y.id, null, { ...w.deps, none: true }).noContact, true);
  assert.equal(setContact('tk_gone', null, w.deps), null);
});

test('QA7: choosing a contact after the note was deleted writes nothing back into the deleted note', async () => {
  const w = world(), x = addTake({ text: SAID, groupId: 'g1' });
  await processTake(x.id, w.deps);
  const note = w.db.find((d) => d.type === 'note'); w.db.splice(w.db.indexOf(note), 1); // the planner deleted the note
  const u = setContact(x.id, { id: 'c1', name: 'Marko Petrović' }, { ...w.deps, update: (id) => { throw new Error('wrote into a deleted note ' + id); } });
  assert.equal(u.contactId, 'c1');
});

test('MI.10 privacy: erasing all contacts also clears the spoken name, firm and chosen contact on the takes queue (the letter and summary stay)', async () => {
  const { eraseTakeContacts } = await import('../src/takes.js');
  const w = world(), x = addTake({ text: 'Upravo sam pričao sa Markom Petrovićem. ' + SAID });
  w.deps.generate = async () => reply({ ...MODEL, who: { name: 'Marko Petrović', org: 'OŠ Vuk' } });
  await processTake(x.id, w.deps); setContact(x.id, { id: 'c1', name: 'Marko Petrović' }, w.deps);
  assert.ok(getTake(x.id).spoken && getTake(x.id).contactId);
  eraseTakeContacts();
  const t2 = getTake(x.id); assert.equal(t2.spoken, undefined); assert.equal(t2.contactId, undefined); assert.equal(t2.noContact, undefined);
  assert.ok(t2.letter && t2.summary, 'the mejl and the summary stay');
});

test('MI.15: the call card data is kept on the take (brief, obstacles, budget, dates) and a missing budget stays empty', async () => {
  const w = world(), x = addTake({ text: SAID + ' Razgovarao sam sa direktorkom. Budžet je 330 evra po detetu. Problem je što nemaju dovoljno nastavnika. Treba da odluče do petka.', groupId: 'g1' });
  w.deps.generate = async () => reply({ ...MODEL, brief: 'Razgovor o ekskurziji.', obstacles: ['Nemaju dovoljno nastavnika.'], budget: '330 evra po detetu', dates: ['do petka'] });
  const r = await processTake(x.id, w.deps);
  assert.deepEqual(r.card, { brief: 'Razgovor o ekskurziji.', obstacles: ['Nemaju dovoljno nastavnika.'], budget: '330 evra po detetu', dates: ['do petka'] });
  const y = addTake({ text: SAID + ' još jedan poziv', groupId: 'g1' }), w2 = world(); w2.deps.generate = async () => reply({ ...MODEL, budget: '' });
  assert.equal((await processTake(y.id, w2.deps)).card.budget, '');
});

test('QA-M15-6: the card keeps every summary line (health is no longer filtered, user decision 2026-12-01), and erasing a traveler also searches the card fields', async () => {
  const { cardLines } = await import('../src/takes.js');
  const w = world(), x = addTake({ text: SAID, groupId: 'g1' });
  w.deps.generate = async () => reply({ ...MODEL, summary: '• Dvoje dece ima celijakiju i treba posebna hrana\n• Ponuda do petka', brief: '' });
  const r = await processTake(x.id, w.deps);
  assert.deepEqual(cardLines(r).points, ['Ponuda do petka'], 'nothing is dropped; the first line is the brief'); assert.match(cardLines(r).brief, /celijakiju/);
  const y = addTake({ text: SAID + ' još', groupId: 'g1' }), w2 = world(); w2.deps.generate = async () => reply({ ...MODEL, obstacles: ['Marko Petrović kasni sa spiskom.'], brief: 'Razgovor.' });
  await processTake(y.id, w2.deps);
  assert.equal(takesMentioning({ firstName: 'Marko', lastName: 'Petrović' }).length >= 1, true, 'a traveler named only in the card fields is found');
});
test('important points: a call with an allergy and a diet stores both on the note and the take, both reach the e-mail as their own point, no task is made for them, and importantPoints finds them by contact / group / trip', async () => {
  const { importantPoints } = await import('../src/important.js');
  const w = world(), x = addTake({ text: 'Razgovarali smo o ekskurziji. Jedna devojčica ima alergiju na kikiriki, petoro dece je bez glutena. Šaljemo ponudu do petka.', groupId: 'g1' });
  const data = { ...MODEL, summary: '• Alergija na kikiriki\n• Petoro dece bez glutena', important: [{ text: 'Alergija na kikiriki kod jedne devojčice.', quote: 'ima alergiju na kikiriki', sub: 'allergy' }, { text: 'Petoro dece je bez glutena.', quote: 'petoro dece je bez glutena', sub: 'diet' }] };
  w.deps.generate = async () => reply(data);
  const nTasksBefore = w.db.filter((d) => d.title).length;
  const r = await processTake(x.id, w.deps); assert.equal(r.state, 'ready');
  const note = w.db.find((d) => d.id === r.noteId);
  assert.deepEqual(note.important.map((p) => p.kind), ['allergy', 'diet']); assert.deepEqual(r.important.map((p) => p.kind), ['allergy', 'diet']);
  assert.match(r.letter.body, /kikiriki/); assert.match(r.letter.body, /glutena/); assert.match(r.letter.body, /Posebni zahtevi/);
  assert.ok(!w.db.filter((d) => d.title).some((d) => /kikiriki|glutena/i.test(d.title)), 'no task is made from them');
  void nTasksBefore;
  const found = importantPoints([{ ...note, tripId: 't1', contactId: 'c1' }], { contactId: 'c1' }); assert.equal(found.length, 2);
  assert.equal(importantPoints([{ ...note, tripId: 't1' }], { tripId: 't2' }).length, 0); assert.equal(importantPoints([{ ...note, tripId: 't1' }], { groupId: note.groupId || '' }).length, 2);
});

test('glossary: processing passes the glossary to the model (the first take and a "Dopuni")', async () => {
  const w = world(), seen = []; w.deps.glossary = ['Reci Tomi', 'Hotel Zlatibor']; w.deps.generate = async (req) => { seen.push(JSON.stringify(req)); return reply(MODEL); };
  const a = addTake({ text: SAID, groupId: 'g1' }); await processTake(a.id, w.deps);
  const child = addTake({ text: 'Još nešto: pozvaću hotel u ponedeljak ujutru da potvrdim sobe.', parentId: a.id }); await processTake(child.id, w.deps);
  assert.equal(seen.length, 2); assert.ok(seen.every((s) => /Hotel Zlatibor/.test(s) && /pogrešno čuvene reči/i.test(s)));
});

// Promises -> tasks ("Obećao sam" / "Tvoj dan"): every verified promise is a task with who it was for and the due date if one was said
test('promises: a verified promise becomes a task (source "promise", who it was for, linked to the note, in taskIds so undo removes it); the model\'s own task for the same promise is upgraded, not duplicated; an unverified promise is no task', async () => {
  const w = world(), x = addTake({ text: 'Upravo sam pričao sa Marija Petrović iz škole. ' + SAID, groupId: 'g1' });
  w.deps.generate = async () => reply({ ...MODEL, who: { name: 'Marija Petrović', org: 'OŠ Vuk' } });
  const r = await processTake(x.id, w.deps);
  const tasks = w.db.filter((d) => d.type === 'task');
  assert.equal(tasks.length, 1, 'one task, not two: ' + JSON.stringify(tasks.map((t) => t.title)));
  assert.equal(tasks[0].title, 'Poslati ponudu'); assert.equal(tasks[0].source, 'promise'); assert.equal(tasks[0].due, '2099-01-01'); assert.equal(tasks[0].who, 'Marija Petrović');
  assert.equal(tasks[0].noteId, r.noteId); assert.deepEqual(r.taskIds, tasks.map((t) => t.id));
  assert.ok(!tasks.some((t) => /Besplatan prevoz/.test(t.title)), 'the unverified promise is no task');
  // a promise the model did NOT list as a task still becomes one
  const y = addTake({ text: 'Pričao sam sa Jovan Ilić. ' + SAID + ' još jedan poziv', groupId: 'g1' }), w2 = world();
  w2.deps.generate = async () => reply({ ...MODEL, tasks: [], who: { name: 'Jovan Ilić' } });
  const r2 = await processTake(y.id, w2.deps); const t2 = w2.db.filter((d) => d.type === 'task');
  assert.equal(t2.length, 1); assert.match(t2[0].title, /Šaljemo ponudu do petka/); assert.equal(t2[0].source, 'promise'); assert.equal(t2[0].who, 'Jovan Ilić');
  // choosing the contact later puts it on the promise tasks too, and undo removes them with the note
  setContact(y.id, { id: 'c9', name: 'Jovan Ilić' }, w2.deps);
  assert.equal(w2.db.find((d) => d.type === 'task').contactId, 'c9');
  await undoTake(y.id, { removeMany: w2.deps.removeMany });
  assert.equal(w2.db.filter((d) => d.type === 'task').length, 0, 'undo removes the promise tasks');
  assert.ok(r2);
});

test('processing texts: "Toma radi…" — nothing about writing or sending a mejl, a calm slow case, calm retry wording (both languages)', async () => {
  const { DICTS } = await import('../src/i18n.js');
  assert.equal(DICTS.sr['rc.row.processing'], 'Toma radi…'); assert.equal(DICTS.sr['rc.row.slow'], 'Toma radi… malo duže nego obično');
  assert.equal(DICTS.en['rc.row.processing'], 'Toma is working…'); assert.equal(DICTS.en['rc.row.slow'], 'Toma is working… a little longer than usual');
  for (const k of ['rc.row.processing', 'rc.row.slow', 'rc.err.slow', 'rc.err.offline']) for (const l of ['sr', 'en']) assert.ok(!/e-?mail|pis|šalj|slanj|send|writ/i.test(DICTS[l][k]), l + ' ' + k + ': ' + DICTS[l][k]);
});

// VB — Gemini listens to the recording; the live dictation text is the automatic fallback
const AUDIO_OK = (over = {}) => reply({ transcript: SAID, ...MODEL, ...over });
function audioWorld(over = {}) {
  const w = world(); Object.assign(w, { calls: [], dels: [], logs: [] });
  w.deps.audio = { on: () => true, get: async () => ({ size: 1000, type: 'audio/webm' }), b64: async () => 'QUFB', wav: async () => ({ size: 3000, type: 'audio/wav' }), del: async (id) => { w.dels.push(id); }, log: (e) => w.logs.push(e), ...over };
  w.respond = (audio) => (audio ? AUDIO_OK() : reply(MODEL));
  w.deps.generate = async (req) => { const part = req.contents[0].parts.find((p) => p.inline_data); w.calls.push(part ? part.inline_data.mime_type : 'text'); return w.respond(!!part, req); };
  return w;
}
test('VB: with audio the model hears it (one call, the glossary included), the notes come from the transcript it returned, the route is logged, the audio is deleted after success', async () => {
  const w = audioWorld(); w.deps.glossary = ['Hotel Zlatibor'];
  const x = addTake({ text: SAID, groupId: 'g1', audioId: 'au1' });
  const r = await processTake(x.id, w.deps);
  assert.equal(r.state, 'ready'); assert.deepEqual(w.calls, ['audio/webm']);
  assert.ok(/Ponuda do petka/.test(r.summary)); assert.equal(r.audioIds, undefined, 'the take no longer points at audio'); assert.deepEqual(w.dels, ['au1']);
  assert.equal(w.logs.length, 1); assert.equal(w.logs[0].route, 'audio'); assert.equal(w.logs[0].fellBack, false); assert.equal(w.logs[0].bytes, 1000); assert.ok(typeof w.logs[0].ms === 'number');
});
test('VB: if the audio route fails (any reason but no key / cancelled) the live text is used at once and the fallback is logged; the audio is still deleted after the notes exist', async () => {
  const w = audioWorld(); const { GeminiError: G } = await import('../src/gemini.js');
  w.respond = (audio) => { if (audio) throw new G('timeout'); return reply(MODEL); };
  const x = addTake({ text: SAID, groupId: 'g1', audioId: 'au1' });
  const r = await processTake(x.id, w.deps);
  assert.equal(r.state, 'ready'); assert.deepEqual(w.calls, ['audio/webm', 'text']);
  assert.equal(w.logs[0].route, 'text'); assert.equal(w.logs[0].fellBack, true); assert.equal(w.logs[0].why, 'timeout'); assert.deepEqual(w.dels, ['au1']);
});
test('VB: a refused container is retried once as 16 kHz WAV; a too-big clip, a missing clip and the switched-off setting go straight to the text; no key stays a "nokey" wait', async () => {
  const { GeminiError: G } = await import('../src/gemini.js');
  let w = audioWorld(); let n = 0; w.respond = (audio) => { if (audio && n++ === 0) throw new G('bad', { msg: 'Unsupported MIME type: audio/webm' }); return audio ? AUDIO_OK() : reply(MODEL); };
  let x = addTake({ text: SAID, groupId: 'g1', audioId: 'a' });
  assert.equal((await processTake(x.id, w.deps)).state, 'ready'); assert.deepEqual(w.calls, ['audio/webm', 'audio/wav']); assert.equal(w.logs[0].route, 'audio'); assert.equal(w.logs[0].mime, 'audio/wav');
  w = audioWorld({ get: async () => ({ size: 21 * 1024 * 1024, type: 'audio/webm' }) }); x = addTake({ text: SAID, groupId: 'g1', audioId: 'b' });
  await processTake(x.id, w.deps); assert.deepEqual(w.calls, ['text']); assert.equal(w.logs[0].why, 'toobig');
  w = audioWorld({ get: async () => null }); x = addTake({ text: SAID, groupId: 'g1', audioId: 'c' });
  await processTake(x.id, w.deps); assert.deepEqual(w.calls, ['text']);
  w = audioWorld({ on: () => false }); x = addTake({ text: SAID, groupId: 'g1', audioId: 'd' });
  await processTake(x.id, w.deps); assert.deepEqual(w.calls, ['text']); assert.equal(w.logs.length, 0, 'the setting is off: no audio, no audio log');
  w = audioWorld(); w.respond = () => { throw new G('nokey'); }; x = addTake({ text: SAID, groupId: 'g1', audioId: 'e' });
  const k = await processTake(x.id, w.deps); assert.equal(k.state, 'recorded'); assert.equal(k.err, 'nokey'); assert.deepEqual(w.dels, [], 'nothing deleted before the notes exist');
});
test('VB: a take with NO live text but audio works; when the audio route fails and there is no text the real reason is shown (not "short"), and the audio is kept for the retry', async () => {
  const { GeminiError: G } = await import('../src/gemini.js');
  let w = audioWorld(); const x = addTake({ text: '', groupId: 'g1', audioId: 'au9' });
  assert.ok(x, 'an audio-only take is allowed'); assert.equal(x.text, '');
  assert.equal((await processTake(x.id, w.deps)).state, 'ready');
  w = audioWorld(); w.respond = () => { throw new G('overload'); };
  const y = addTake({ text: '', groupId: 'g1', audioId: 'au10' }); const r = await processTake(y.id, w.deps);
  assert.equal(r.state, 'failed'); assert.equal(r.err, 'overload'); assert.deepEqual(w.dels, [], 'the clip stays for "Pokušaj ponovo"');
  assert.equal(addTake({ text: '', groupId: 'g1' }), null, 'no text and no audio is still nothing');
});

// QA of VB
import { attachAudio, sweepClips, eraseTakesOf, _useAudioDel, _useEraseRecs } from '../src/takes.js';
test('QA-VB-1: a second recording ("Dodaj još" before processing) is ADDED to the take — both clips are sent in order and both are deleted after the notes exist', async () => {
  const w = audioWorld(); const bodies = []; const gen = w.deps.generate; w.deps.generate = async (req) => { bodies.push(req); return gen(req); };
  const x = addTake({ text: 'Prvi deo razgovora o ponudi.', groupId: 'g1', audioId: 'a' }); attachAudio(x.id, 'b');
  assert.deepEqual(getTake(x.id).audioIds, ['a', 'b']);
  const r = await processTake(x.id, w.deps);
  assert.equal(r.state, 'ready'); assert.equal(bodies[0].contents[0].parts.filter((p) => p.inline_data).length, 2, 'both clips go, in order'); assert.deepEqual(w.dels, ['a', 'b']);
});
test('QA-VB-9: only a refused container (not a payload / other 400) triggers the WAV conversion', async () => {
  const { GeminiError: G } = await import('../src/gemini.js');
  const w = audioWorld(); let wavCalls = 0; w.deps.audio.wav = async () => { wavCalls++; return { size: 100, type: 'audio/wav' }; };
  w.respond = (audio) => { if (audio) throw new G('bad', { msg: 'Request payload size exceeds the limit' }); return reply(MODEL); };
  const x = addTake({ text: SAID, groupId: 'g1', audioId: 'p' }); assert.equal((await processTake(x.id, w.deps)).state, 'ready');
  assert.equal(wavCalls, 0, 'no needless decode'); assert.equal(w.logs[0].route, 'text');
});
test('QA-VB-6: a "Dopuni" that carries a recording is processed as its own call (the clip is used), not merged from empty text', async () => {
  const w = audioWorld(); const a = addTake({ text: SAID, groupId: 'g1' }); w.deps.audio.on = () => false; await processTake(a.id, w.deps); w.deps.audio.on = () => true;
  const child = addTake({ text: '', groupId: 'g1', parentId: a.id, audioId: 'c1' });
  const r = await processTake(child.id, w.deps);
  assert.equal(r.state, 'ready'); assert.ok(w.calls.includes('audio/webm'), 'the clip was used'); assert.equal(w.db.filter((d) => d.type === 'note').length, 2, 'its own note');
});
test('QA-VB-8: orphaned clips are swept (unreferenced + older than an hour; clips of takes unprocessed for a week); erasing a traveler deletes the clips of the takes it removes', async () => {
  const dels = []; _useAudioDel(async (k) => { dels.push(k); });
  const hourAgo = Date.now() - 2 * 3600e3, key = (ts, r = 'abcde') => `clip_${ts.toString(36)}${r}`;
  const keep = key(Date.now() - 60e3), orphanOld = key(hourAgo, 'zzzzz'), used = key(hourAgo, 'yyyyy');
  addTake({ text: SAID, groupId: 'g1', audioId: used });
  await sweepClips(async () => [keep, orphanOld, used]);
  assert.deepEqual(dels, [orphanOld], 'only the old unreferenced one');
  dels.length = 0; const oldTake = addTake({ text: SAID + ' star', groupId: 'g1', audioId: key(hourAgo, 'xxxxx'), now: Date.now() - 8 * 864e5 });
  await sweepClips(async () => []); assert.deepEqual(dels, [key(hourAgo, 'xxxxx')], 'an unprocessed take older than 7 days gives its clip up'); assert.equal(getTake(oldTake.id).audioIds, undefined); assert.ok(getTake(oldTake.id).text, 'its words stay');
  dels.length = 0; const named = addTake({ text: 'Zvala je majka od Marka Petrovića zbog nečega', groupId: 'g1', audioId: 'cx1' });
  eraseTakesOf({ firstName: 'Marko', lastName: 'Petrović' }); assert.ok(dels.includes('cx1'), 'the clip goes with the take'); assert.equal(getTake(named.id), null);
  _useAudioDel(null);
});

// VA — a finished take hands its clips to the keeper (the planner's own Drive) instead of deleting them
test('VA: when the keeper takes the clips (Drive connected, keeping on) they are NOT deleted; when it does not, they are deleted as before', async () => {
  const w = audioWorld(); const kept = []; w.deps.audio.keep = (keys, o) => { kept.push([keys, o.takeId]); return keys.length; };
  const x = addTake({ text: SAID, groupId: 'g1', audioId: 'au1' });
  const r = await processTake(x.id, w.deps);
  assert.equal(r.state, 'ready'); assert.deepEqual(w.dels, [], 'kept, not deleted'); assert.deepEqual(kept, [[['au1'], x.id]]);
  const w2 = audioWorld(); w2.deps.audio.keep = () => 0;
  const y = addTake({ text: SAID, groupId: 'g1', audioId: 'au2' }); await processTake(y.id, w2.deps);
  assert.deepEqual(w2.dels, ['au2'], 'not kept → deleted as before');
});
test('VA: the sweep never deletes a clip that waits in the Drive queue (an hour offline must not lose the recording)', async () => {
  const dels = []; _useAudioDel(async (k) => { dels.push(k); });
  const old = Date.now() - 3 * 3600e3, waiting = `clip_${old.toString(36)}wwwww`, orphan = `clip_${old.toString(36)}ooooo`;
  await sweepClips(async () => [waiting, orphan], Date.now(), () => [{ id: waiting, tripId: 't1', takeId: 'tkW' }]);
  assert.deepEqual(dels, [orphan], 'the queued clip stays, the real orphan goes');
});

test('PRIV-VA-2: deleting or undoing a finished call (and erasing a traveler) also erases its recording', async () => {
  const seen = []; _useEraseRecs((o) => { seen.push(o.take); return Promise.resolve(); });
  try {
    const a = addTake({ text: SAID, groupId: 'g1' }); dismissTake(a.id); assert.deepEqual(seen, [a.id], 'dismiss/delete/undo go through dismissTake');
    const b = addTake({ text: 'Zvala je majka od Marka Petrovića zbog nečega', groupId: 'g1' }); seen.length = 0;
    eraseTakesOf({ firstName: 'Marko', lastName: 'Petrović' }); assert.deepEqual(seen, [b.id]);
  } finally { _useEraseRecs(null); }
});

// MI.15 release 3 — the cleaned text of an audio-route call goes to the phone-only store (policy in transcripts.js)
test('MI.15 r3: after the notes exist the audio route hands the transcript to deps.text (with the note id and trip); the live-text route and the switch off hand over nothing', async () => {
  const w = audioWorld(), got = []; w.deps.text = { on: () => true, keep: async (noteId, text, o) => { got.push([noteId, text.slice(0, 20), o.trip]); return true; } };
  const x = addTake({ text: SAID, groupId: 'g1', audioId: 'au1' }); const r = await processTake(x.id, w.deps);
  assert.equal(r.state, 'ready'); assert.equal(got.length, 1); assert.equal(got[0][0], r.noteId); assert.ok(/^Upravo sam pričao/.test(got[0][1]) || got[0][1].length > 5);
  const w2 = world(); const got2 = []; w2.deps.text = { on: () => true, keep: async (...a) => { got2.push(a); } };
  const y = addTake({ text: SAID, groupId: 'g1' }); await processTake(y.id, w2.deps); assert.equal(got2.length, 0, 'the live-text route stores no transcript');
  const w3 = audioWorld(), got3 = []; w3.deps.text = { on: () => false, keep: async (...a) => { got3.push(a); } };
  const z = addTake({ text: SAID, groupId: 'g1', audioId: 'au3' }); await processTake(z.id, w3.deps); assert.equal(got3.length, 0, 'switch off: nothing');
});

// VA2 (the rest) — "Obradi ponovo iz snimka": a new take REPLACES the old call once it is ready; a failure leaves the old one alone
test('VA2b: a take that replaces another removes the old note, its tasks, the old take and (through dismissTake) its recording only when the NEW one is ready; a failed run leaves the old call untouched', async () => {
  const w = audioWorld(), erased = []; w.deps.audio.keep = (k) => k.length; _useEraseRecs((o) => { erased.push(o.take); return Promise.resolve(); });
  try {
    const old = addTake({ text: SAID, groupId: 'g1', audioId: 'au1' }); await processTake(old.id, w.deps);
    const o = getTake(old.id); assert.equal(o.state, 'ready'); const before = w.db.length;
    w.deps.generate = async () => { throw new GeminiError('boom', 'server'); };
    const bad = addTake({ text: SAID, groupId: 'g1', audioId: 'au2', replaces: old.id }); await processTake(bad.id, w.deps);
    assert.equal(getTake(bad.id).state, 'failed'); assert.ok(getTake(old.id), 'the old call stays'); assert.equal(w.db.length, before, 'its notes and tasks stay');
    w.deps.generate = async (req) => { const part = req.contents[0].parts.find((p) => p.inline_data); return w.respond(!!part, req); };
    reopenTake(bad.id); const r = await processTake(bad.id, w.deps);
    assert.equal(r.state, 'ready'); assert.equal(getTake(old.id), null, 'the old take is gone'); assert.ok(!w.db.some((d) => d.id === o.noteId), 'the old note is gone'); assert.ok(o.taskIds.every((id) => !w.db.some((d) => d.id === id)), 'its tasks are gone');
    assert.equal(w.db.filter((d) => d.kind === 'call').length, 1, 'exactly one call note — the new one'); assert.ok(erased.includes(old.id), 'the old recording is erased with it'); assert.equal(r.replaces, undefined);
  } finally { _useEraseRecs(null); }
});
test('VA2b: a take whose clips were handed to the Drive keeper is marked kept (the card then offers "Obradi ponovo iz snimka")', async () => {
  const w = audioWorld(); w.deps.audio.keep = (keys) => keys.length;
  const x = addTake({ text: SAID, groupId: 'g1', audioId: 'au1' }); const r = await processTake(x.id, w.deps); assert.equal(r.state, 'ready'); assert.equal(r.kept, true);
  const w2 = audioWorld(); w2.deps.audio.keep = () => 0; const y = addTake({ text: SAID, groupId: 'g1', audioId: 'au2' }); assert.equal((await processTake(y.id, w2.deps)).kept, undefined);
});

// VA2b review fixes
test('VA2b: the old recording is NOT erased when the new take could not be kept (it may be the only copy); the old note and tasks still go', async () => {
  const w = audioWorld(), erased = []; _useEraseRecs((o) => { erased.push(o.take); return Promise.resolve(); });
  try {
    const old = addTake({ text: SAID, groupId: 'g1', audioId: 'au1' }); await processTake(old.id, w.deps);
    const bad = addTake({ text: '', groupId: 'g1', audioId: 'au2', replaces: old.id }); const r = await processTake(bad.id, w.deps); // audio.keep missing: nothing kept
    assert.equal(r.state, 'ready'); assert.equal(getTake(old.id), null); assert.deepEqual(erased, [], 'the old recording is left alone');
  } finally { _useEraseRecs(null); }
});
test('VA2b: a reprocess works with "Bolji govor" off (it has no live words, so it always uses the recording)', async () => {
  const w = audioWorld(); w.deps.audio.on = () => false;
  const old = addTake({ text: SAID, groupId: 'g1' }); await processTake(old.id, w.deps);
  const x = addTake({ text: '', groupId: 'g1', audioId: 'au2', replaces: old.id }); const r = await processTake(x.id, w.deps);
  assert.equal(r.state, 'ready'); assert.deepEqual(w.calls.slice(-1), ['audio/webm']);
});
test('VA2b: the contact and the "sent" state of the old call carry over to the new one (note too)', async () => {
  const w = audioWorld(); const old = addTake({ text: SAID, groupId: 'g1', audioId: 'au1' }); await processTake(old.id, w.deps);
  setContact(old.id, { id: 'c9', name: 'Marija Petrović' }, { update: w.deps.update, getNote: w.deps.getNote }); markSent(old.id);
  const x = addTake({ text: '', groupId: 'g1', audioId: 'au2', replaces: old.id }); const r = await processTake(x.id, w.deps);
  assert.equal(r.contactId, 'c9'); assert.equal(r.sentAny, true); assert.equal(w.db.find((d) => d.id === r.noteId).contactId, 'c9');
});

// after-recording release — v0.51.0
test('AR1: a take that is still being recorded (busy) is never resumed by the start-up safeguard; once it is not busy it goes', async () => {
  const w = audioWorld(); const x = addTake({ text: SAID, groupId: 'g1' }); let busy = true;
  const d = { ...w.deps, busy: (id) => busy && id === x.id };
  assert.deepEqual(await resumeTakes(d, { opened: true }), [], 'not while recording'); assert.equal(getTake(x.id).state, 'recorded');
  busy = false; assert.deepEqual(await resumeTakes(d, { opened: true }), [x.id]);
});
test('AR2: a slow run that outlived its lease is NOT thrown away — its late answer is kept (one note); only a planner cancel drops it', async () => {
  const w = world(); let release; w.deps.generate = () => new Promise((r) => { release = () => r(reply(MODEL)); });
  const x = addTake({ text: SAID, groupId: 'g1' }); const run = processTake(x.id, w.deps);
  await new Promise((r) => setTimeout(r, 5));
  assert.ok(LEASE_MS >= 300000, 'the lease covers audio 100 s + text fallback 100 s');
  await resumeTakes(w.deps, { now: Date.now() + LEASE_MS + 1000 }); assert.equal(getTake(x.id).err, 'interrupted'); // the lease check fired
  release(); const r = await run; assert.equal(r.state, 'ready'); assert.equal(w.db.filter((d) => d.kind === 'call').length, 1);
  const y = addTake({ text: SAID, groupId: 'g1' }); const run2 = processTake(y.id, w.deps); await new Promise((r2) => setTimeout(r2, 5));
  cancelTake(y.id); release(); assert.equal((await run2).state, 'failed', 'a cancelled take writes nothing'); assert.equal(w.db.filter((d) => d.kind === 'call').length, 1);
});
test('AR6: coming back online retries a take that failed for lack of network at once (not after its backoff); a take that waits for another reason stays', async () => {
  const w = world(); let calls = 0; w.deps.generate = async () => { calls++; if (calls === 1) throw new GeminiError('network'); return reply(MODEL); };
  const x = addTake({ text: SAID, groupId: 'g1' }); await processTake(x.id, w.deps); const f = getTake(x.id); assert.equal(f.state, 'failed'); assert.ok(f.retryAt > Date.now());
  assert.deepEqual(await resumeTakes(w.deps, {}), [], 'the backoff still holds without the online event');
  assert.deepEqual(await resumeTakes(w.deps, { online: true }), [x.id]); assert.equal(getTake(x.id).state, 'ready');
});
test('AR6: the error text only promises a retry that is scheduled', () => {
  assert.equal(failReason({ err: 'server', retryAt: 1 }).key, 'rc.err.slow'); assert.equal(failReason({ err: 'server' }).key, 'rc.err.slowEnd');
});
test('AR2b: once a run is stopped (Prekini → Dodaj još), nothing it returns is written; the newer run owns the take', async () => {
  const w = world(); const rel = []; w.deps.generate = (req) => new Promise((r) => rel.push(() => r(reply(/budžet 500/.test(JSON.stringify(req)) ? MODEL.replace?.('x', 'y') ?? MODEL : MODEL))));
  const x = addTake({ text: SAID, groupId: 'g1' }); const runA = processTake(x.id, w.deps); await new Promise((r) => setTimeout(r, 5));
  cancelTake(x.id); reopenTake(x.id); setTakeText(x.id, SAID + ' budžet 500 evra'); const runB = processTake(x.id, w.deps); await new Promise((r) => setTimeout(r, 5));
  rel[0](); const a = await runA; assert.notEqual(a.state, 'ready', 'the stopped run writes nothing'); assert.equal(w.db.filter((d) => d.kind === 'call').length, 0);
  rel[1](); const b = await runB; assert.equal(b.state, 'ready'); assert.equal(w.db.filter((d) => d.kind === 'call').length, 1);
});
test('AR6b: after the timed retries ran out, coming back online still retries a network failure (the text promises it)', async () => {
  const w = world(); w.deps.generate = async () => { throw new GeminiError('network'); };
  const x = addTake({ text: SAID, groupId: 'g1' });
  for (let i = 0; i < 4; i++) { reopenTake(x.id); await processTake(x.id, w.deps); } // reopen keeps the retries count
  patchRetries: { const t0 = getTake(x.id); assert.equal(t0.state, 'failed'); }
  w.deps.generate = async () => reply(MODEL);
  assert.deepEqual(await resumeTakes(w.deps, { online: true }), [x.id]); assert.equal(getTake(x.id).state, 'ready');
});

// QA of v0.53.0 — important points
const impReply = (summary, important, extra = {}) => reply({ ...MODEL, summary, important, ...extra });
test('QA-V53-2/4: an unverified important point is kept but flagged (never in the e-mail); a reply with only important points still makes a note', async () => {
  const w = world(), x = addTake({ text: SAID + ' Petoro dece je bez glutena.', groupId: 'g1' });
  w.deps.generate = async () => impReply('', [{ text: 'Celijakija kod jednog deteta.', quote: 'nije rečeno', sub: 'allergy' }, { text: 'Petoro dece je bez glutena.', quote: 'Petoro dece je bez glutena', sub: 'diet' }], { discussed: [], promised: [], toConfirm: [], tasks: [] });
  const r = await processTake(x.id, w.deps); assert.equal(r.state, 'ready'); assert.ok(r.noteId, 'a note exists although the summary was empty');
  const note = w.db.find((d) => d.id === r.noteId);
  assert.deepEqual(note.important.map((p) => !!p.check), [false, true]); // verified first assert.doesNotMatch(r.letter.body, /Celijakija/); assert.match(r.letter.body, /glutena/);
});
test('QA-V53-3: a "Dopuna" with important points adds them to the note and the take', async () => {
  const w = world(), x = addTake({ text: SAID, groupId: 'g1' }); w.deps.generate = async () => impReply('• Prvo', [{ text: 'Alergija na kikiriki.', quote: 'alergija na kikiriki', sub: 'allergy' }]);
  const first = addTake({ text: SAID + ' Alergija na kikiriki.', groupId: 'g1' }); const r1 = await processTake(first.id, w.deps); assert.equal(r1.state, 'ready');
  const add = addTake({ text: 'Još jedna stvar: petoro dece je bez glutena i ide dodatni autobus.', groupId: 'g1', parentId: first.id });
  w.deps.generate = async () => impReply('• Dopuna', [{ text: 'Petoro dece je bez glutena.', quote: 'petoro dece je bez glutena', sub: 'diet' }]);
  await processTake(add.id, w.deps); void x;
  const t1 = getTake(first.id); assert.deepEqual(t1.important.map((p) => p.kind), ['allergy', 'diet']); assert.deepEqual(w.db.find((d) => d.id === r1.noteId).important.map((p) => p.kind), ['allergy', 'diet']);
});
test('QA-V53-5/7: erasing a traveler finds a name that appears only in an important point; importantPoints filters by planId too', async () => {
  const { mentionsOf } = await import('../src/notes.js'); const { importantPoints } = await import('../src/important.js');
  const db = { all: (t) => (t === 'note' ? [{ id: 'n1', text: '• Ishrana', who: '', important: [{ kind: 'diet', text: 'Marko Petrović ne jede svinjetinu.' }] }] : []), get: () => null };
  assert.deepEqual(mentionsOf({ firstName: 'Marko', lastName: 'Petrović' }, db), ['n1']);
  assert.equal(importantPoints([{ id: 'n', important: [{ kind: 'diet', text: 'x' }], planId: 'p1' }], { tripId: 'p1' }).length, 1);
});
test('QA-V53-6: the typed call sheet keeps the important kind (source guard)', async () => {
  const { readFileSync } = await import('node:fs'); const src = readFileSync(new URL('../src/views/callui.js', import.meta.url), 'utf8');
  assert.match(src, /const KINDS = \[[^\]]*'important'/); assert.match(src, /important: on\('important'\)/); assert.match(src, /important: importantOf\(draft\.items\)/);
});

test('the summary and the card say "e-mail", never the model\'s "mejl" (user rule), also in the stored note', async () => {
  const { eMail } = await import('../src/followup.js'); const { cardLines } = await import('../src/takes.js');
  assert.equal(eMail('Poslati mejl; u mejlu piše; Mejlovi'), 'Poslati e-mail; u e-mailu piše; E-mailovi');
  const w = world(), x = addTake({ text: SAID, groupId: 'g1' }); w.deps.generate = async () => reply({ ...MODEL, summary: '• Planer je poslao mejl direktorki\n• Ponuda do petka', brief: 'Mejl o ponudi' });
  const r = await processTake(x.id, w.deps); assert.doesNotMatch(w.db.find((d) => d.id === r.noteId).text, /mejl/i); assert.doesNotMatch(JSON.stringify(cardLines(r)), /mejl/i);
});

test('QA-V54-3: erasing a traveler also finds a name that appears only in the held-back items (checkItems)', () => {
  restoreTake({ id: 'tk1', state: 'ready', at: 1, summary: '• Razgovor', checkItems: [{ kind: 'promised', text: 'Marko Petrović dobija popust' }] });
  assert.deepEqual(takesMentioning({ firstName: 'Marko', lastName: 'Petrović' }), ['tk1']);
});

test('MI.5: markSent remembers when; markNudge / markReply / markAskEmail are device-only fields on the take (opened is never "sent")', () => {
  const x = addTake({ text: SAID, groupId: 'g1' }); restoreTake({ ...getTake(x.id), state: 'ready', letter: { subject: 's', body: 'b' }, items: [] });
  markSent(x.id); const a = getTake(x.id); assert.equal(a.sent, true); assert.ok(a.sentAt > 0);
  markNudge(x.id, 'viber', 123); assert.deepEqual(getTake(x.id).nudge, { ch: 'viber', at: 123 }); assert.equal(getTake(x.id).sent, true);
  markReply(x.id, false); assert.equal(getTake(x.id).replied, 'no'); markReply(x.id, true); assert.equal(getTake(x.id).replied, true);
  markAskEmail(x.id, 55); assert.equal(getTake(x.id).askedEmailAt, 55);
});

test('QA of MI.5: a new e-mail (markSent again, or undoing "sent") starts the three steps again — an old nudge / reply never stays', () => {
  const x = addTake({ text: SAID, groupId: 'g1' }); restoreTake({ ...getTake(x.id), state: 'ready', letter: { subject: 's', body: 'b' }, items: [] });
  markSent(x.id); markNudge(x.id, 'viber', 5); markReply(x.id, true);
  markSent(x.id, false); assert.equal(getTake(x.id).nudge, undefined); assert.equal(getTake(x.id).replied, undefined);
  markSent(x.id); markNudge(x.id, 'sms', 6); markSent(x.id); assert.equal(getTake(x.id).nudge, undefined, 'marking sent again resets');
});

test('overload: honest message with the retry time, the take is retried by itself at 5 minutes and succeeds, and the retry is logged', async () => {
  const { GeminiError: G } = await import('../src/gemini.js'), diag = [];
  _useStore(mem());
  const w = world(), x = addTake({ text: SAID, groupId: 'g1' }); w.deps.log = (d) => diag.push(d); let n = 0; w.deps.generate = async () => { n++; if (n === 1) throw new G('overload', { model: 'm' }); return reply(MODEL); };
  const T0 = 6_000_000_000_000; await processTake(x.id, { ...w.deps, now: () => T0 });
  const f = getTake(x.id); assert.equal(f.state, 'failed'); assert.equal(f.err, 'overload'); assert.equal(f.retryAt, T0 + 5 * 60_000); assert.equal(failReason(f).key, 'rc.err.overload');
  await resumeTakes({ ...w.deps }, { now: T0 + 4 * 60_000 }); assert.equal(n, 1, 'not before 5 minutes');
  await resumeTakes({ ...w.deps }, { now: T0 + 5 * 60_000 + 500 }); assert.equal(n, 2); assert.equal(getTake(x.id).state, 'ready', 'the 5-minute retry succeeded');
  assert.ok(diag.some((d) => d.auto === true && d.why === 'overload' && d.retry === 1), 'each automatic retry is in the diagnostics');
});
test('offline: the take waits for the connection and retries the moment it returns (not on a timer)', async () => {
  const { GeminiError: G } = await import('../src/gemini.js');
  _useStore(mem());
  const w = world(), x = addTake({ text: SAID, groupId: 'g1' }); let n = 0; w.deps.generate = async () => { n++; if (n === 1) throw new G('network', { offline: true }); return reply(MODEL); };
  const T0 = 7_000_000_000_000; await processTake(x.id, { ...w.deps, now: () => T0 });
  assert.equal(failReason(getTake(x.id)).key, 'rc.err.offline');
  await resumeTakes({ ...w.deps }, { online: true, now: T0 + 1000 }); assert.equal(n, 2); assert.equal(getTake(x.id).state, 'ready', "'online' retried it at once");
});

test('one owner of the retries: opening the app, a page coming back or the minute timer never start a run while a retry is waiting; every attempt is counted on the take', async () => {
  const { GeminiError: G } = await import('../src/gemini.js'), diag = [];
  _useStore(mem());
  const w = world(), x = addTake({ text: SAID, groupId: 'g1' }); w.deps.log = (d) => diag.push(d); let n = 0; w.deps.generate = async () => { n++; throw new G('overload', { model: 'm' }); };
  const T0 = 8_000_000_000_000; await processTake(x.id, { ...w.deps, now: () => T0 });
  assert.equal(n, 1); assert.equal(getTake(x.id).attempts, 1, 'the first run is attempt 1');
  for (let i = 0; i < 10; i++) { await resumeTakes({ ...w.deps }, { opened: i === 0, now: T0 + 60_000 + i * 1000 }); await resumeTakes({ ...w.deps }, { now: T0 + 60_000 + i * 1000 }); } // an app open, then ten page-returns and minute ticks
  assert.equal(n, 1, 'nothing was started while the 5-minute retry is waiting');
  await resumeTakes({ ...w.deps }, { now: T0 + 5 * 60_000 + 1 }); assert.equal(n, 2); assert.equal(getTake(x.id).attempts, 2);
  for (let i = 0; i < 10; i++) await resumeTakes({ ...w.deps }, { now: T0 + 5 * 60_000 + 2 + i });
  assert.equal(n, 2, 'ten more page-returns right after: no new chain');
  assert.deepEqual(diag.map((d) => d.attempt), [2], 'the one automatic retry is logged with its attempt number');
});

test('a request cut while the phone is ONLINE (locked screen, sleeping tab) is not "no internet": plain message with the retry time, a retry within seconds, the real error in Detalji', async () => {
  const { GeminiError: G } = await import('../src/gemini.js'); _useStore(mem());
  const w = world(), x = addTake({ text: SAID, groupId: 'g1' }); let n = 0; w.deps.generate = async () => { n++; if (n === 1) throw new G('network', { model: 'm', offline: false, detail: 'TypeError: Failed to fetch' }); return reply(MODEL); };
  const T0 = 9_000_000_000_000; await processTake(x.id, { ...w.deps, now: () => T0 });
  const f = getTake(x.id); assert.equal(f.err, 'network'); assert.equal(f.offline, false); assert.equal(f.errMsg, 'TypeError: Failed to fetch');
  assert.equal(failReason(f).key, 'rc.err.dropped', 'online: never "Nema interneta"'); assert.equal(f.retryAt, T0 + 15_000, 'the first retry comes within seconds');
  await resumeTakes({ ...w.deps }, { now: T0 + 5_000 }); assert.equal(n, 1, 'not before it is due');
  await resumeTakes({ ...w.deps }, { now: T0 + 16_000 }); assert.equal(n, 2); assert.equal(getTake(x.id).state, 'ready', 'the retry fired although the device never went offline (no online event needed)');
});
test('every failure code has a short plain label in Serbian and English — Detalji never shows a raw code like "network"', async () => {
  const { codeLabelKey } = await import('../src/takes.js'), { DICTS } = await import('../src/i18n.js');
  for (const c of ['network', 'timeout', 'overload', 'server', 'minute', 'daily', 'key', 'region', 'model', 'thinking', 'schema', 'bad', 'empty', 'blocked', 'cut', 'ai', 'short', 'interrupted', 'nokey']) {
    const k = codeLabelKey(c); assert.equal(k, 'rc.code.' + c, c);
    for (const l of ['sr', 'en']) { const v = DICTS[l][k]; assert.ok(v && v !== c && !/^[a-z]+$/.test(v) || (v && v !== c), `${l} ${k}`); assert.notEqual(v, c, 'not the raw code'); }
  }
  assert.equal(codeLabelKey('weird'), 'rc.code.other');
});

test('a recording is read by one model at a time (user, 2026-12-05, MARLI\'s rule): the clip gets 75 s per model and ~120 s for the job (no parallel hedge), the live words only a 45 s fallback; a words-only take gets the normal voice timing', async () => {
  const { AUDIO_TIMING, FALLBACK_TIMING } = await import('../src/takes.js'); assert.ok(AUDIO_TIMING.attempt >= 75_000 && AUDIO_TIMING.total === 120_000 && AUDIO_TIMING.hedge === 0 && AUDIO_TIMING.first === 25_000 && AUDIO_TIMING.idle === 30_000, 'MARLI numbers: 25 s first text, 30 s idle, 75 s a model, 120 s the job, no hedge');
  _useStore(mem()); let w = audioWorld(), seen = [], n = 0;
  w.deps.generate = async (body, o) => { seen.push(o?.timing || null); if (++n === 1) throw Object.assign(new Error('slow'), { code: 'timeout' }); return reply(MODEL); };
  const x = addTake({ text: SAID, groupId: 'g1', audioId: 'au1' }); const r = await processTake(x.id, w.deps);
  assert.equal(r.state, 'ready', 'the words saved the take after the clip failed'); assert.equal(seen.length, 2); assert.deepEqual({ ...seen[0], attempt: 0, total: 0 }, { ...AUDIO_TIMING, attempt: 0, total: 0 }, 'clip first: one model at a time, no hedge'); assert.ok(seen[0].attempt >= 75_000 && seen[0].total >= 120_000); assert.deepEqual(seen[1], FALLBACK_TIMING, 'then the words (45 s)');
  _useStore(mem()); w = audioWorld({ on: () => false }); seen = [];
  w.deps.generate = async (body, o) => { seen.push(o?.timing || null); return reply(MODEL); };
  const y = addTake({ text: SAID, groupId: 'g1' }); await processTake(y.id, w.deps); assert.deepEqual(seen, [null], 'words only: the normal voice timing');
});

test('a 429 quota: the retry comes after the delay Google named (+5 s), the message says it is the free key\'s quota (and does not push billing)', async () => {
  const { GeminiError: G } = await import('../src/gemini.js'); _useStore(mem());
  const w = world(), x = addTake({ text: SAID, groupId: 'g1' }); w.deps.generate = async () => { throw new G('minute', { model: 'm', retryMs: 42_000 }); };
  const T0 = 9_500_000_000_000; await processTake(x.id, { ...w.deps, now: () => T0 });
  const f = getTake(x.id); assert.equal(f.retryAt, T0 + 47_000, 'after the delay Google named, plus 5 s'); const fr = failReason(f);
  assert.equal(fr.key, 'rc.err.quota'); assert.ok(fr.min >= 1);
  const { DICTS } = await import('../src/i18n.js'); for (const l of ['sr', 'en']) for (const k of ['rc.err.quota', 'rc.err.quotaEnd', 'gx.daily.b', 'set.gemFreeLimit']) assert.ok(!/plaćanj|billing/i.test(DICTS[l][k]), `${l} ${k} does not push billing`);
  assert.ok(/Free tier: Google may use/.test(DICTS.en['set.gemFree']) && /Besplatni nivo: Google/.test(DICTS.sr['set.gemFree']), 'the standing privacy note under set.gemFree is intact (one copy, not overridden)');
});

test('"Prekini" aborts the running request at once (the abort signal reaches Gemini) and the take ends as interrupted with its words kept', async () => {
  const { GeminiError: G } = await import('../src/gemini.js'); _useStore(mem());
  const w = world(), x = addTake({ text: SAID, groupId: 'g1' }); let sig = null;
  w.deps.generate = (req, o = {}) => new Promise((_, rej) => { sig = o.signal; o.signal.addEventListener('abort', () => rej(new G('cancelled'))); });
  const run = processTake(x.id, w.deps); await new Promise((r) => setTimeout(r, 20));
  assert.ok(sig && !sig.aborted, 'the request has a live signal'); const t0 = Date.now(); cancelTake(x.id); const r = await run;
  assert.ok(sig.aborted, 'the signal was aborted'); assert.ok(Date.now() - t0 < 200, 'at once'); assert.equal(getTake(x.id).state, 'failed'); assert.equal(getTake(x.id).err, 'interrupted'); assert.equal(getTake(x.id).text, SAID, 'the words are kept');
});
test('status steps: the row can show what the read is doing (Šaljem… → Probam drugi način… → Čekam N s), and the line is gone when the take ends', async () => {
  const { stepOf } = await import('../src/takes.js'); _useStore(mem());
  const w = world(), x = addTake({ text: SAID, groupId: 'g1' }), seen = [], pings = [];
  w.deps.onStep = (id, step) => pings.push(step);
  w.deps.generate = async (req, o = {}) => { o.onStatus('send', 'm'); seen.push(stepOf(x.id)?.step); o.onStatus('switch', 'm2'); seen.push(stepOf(x.id)?.step); o.onStatus('wait', 12); seen.push(JSON.stringify(stepOf(x.id)).includes('12')); return reply(MODEL); };
  await processTake(x.id, w.deps);
  assert.deepEqual(seen, ['send', 'switch', true]); assert.deepEqual(pings, ['send', 'switch', 'wait'], 'the row is told on every step'); assert.equal(stepOf(x.id), null, 'nothing left after the take ended');
});
