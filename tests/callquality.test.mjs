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
test('the clip gets a real listening time (≥ 45 s on one attempt) and the whole read still ends inside 90 s', () => {
  assert.ok(AUDIO_TIMING.attempt >= 45000, 'attempt ' + AUDIO_TIMING.attempt); assert.ok(AUDIO_TIMING.total + FALLBACK_TIMING.total <= 90000);
});
test('call summaries never ask for the lite model first (recui.js passes no prefer)', () => {
  const src = readFileSync(new URL('../src/views/recui.js', import.meta.url), 'utf8').split('\n').filter((l) => /gemGenerate\(/.test(l)).join('\n');
  assert.ok(src && !/prefer\s*:\s*'lite'/.test(src), 'recui generate wrapper: ' + src.slice(0, 160));
});
