// MI.15 release 3 — the cleaned transcript kept on this phone only: what may be stored, the caps, the cleanup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scrubDigits, prepare, keepTranscript, sweepTranscripts, dropWhere, keepFullText, textDbName, setKeepFullText, MAX_PER_TRIP, MAX_CHARS } from '../src/transcripts.js';
import { namesPerson } from '../src/notes.js';

const mem = () => { const m = new Map(); return { get: (k, d = null) => (m.has(k) ? JSON.parse(m.get(k)) : d), set: (k, v) => m.set(k, JSON.stringify(v)) }; };
const fake = () => { const rows = new Map(); return { rows, put: async (id, v) => { rows.set(id, v); return true; }, all: async () => [...rows].map(([id, v]) => ({ id, ...v })), del: async (id) => { rows.delete(id); return true; } }; };

test('on by default; the Settings switch turns it off', () => { const s = mem(); assert.equal(keepFullText(s), true); setKeepFullText(false, s); assert.equal(keepFullText(s), false); setKeepFullText(true, s); assert.equal(keepFullText(s), true); });
test('digit runs of 8+ (phones, ID numbers) are scrubbed; dates and small amounts stay', () => {
  assert.equal(scrubDigits('Pozovi je na 064 123 4567 sutra'), 'Pozovi je na … sutra');
  assert.equal(scrubDigits('JMBG 0101990710123, broj 123456789'), 'JMBG …, broj …');
  assert.equal(scrubDigits('Zovi 011/123-4567 ili 0641234567'), 'Zovi … ili …');
  assert.equal(scrubDigits('+381 (64) 123-45-67'), '…');
  for (const keep of ['Do 15.12. za 48 učenika, 12000 dinara, 2026', 'budžet je 12 000 000 dinara', 'datumi 15 16 17 18 decembra', 'polazak 2026-12-15', 'godine 2026 2027 2028', '45 50 55 60 mesta', 'cena 1 500 000, 12000000 za sve']) assert.equal(scrubDigits(keep), keep, 'figures a planner goes back for stay: ' + keep);
});
test('nothing is stored when a health word is found, when a traveler of the trip is named, or when the text is tiny; otherwise the scrubbed text', () => {
  const people = [{ firstName: 'Marko', lastName: 'Petrović' }];
  assert.equal(prepare('Jedna devojčica ima celijakiju i ide sa nama', { people }), null, 'health');
  assert.equal(prepare('Marko Petrović je rekao da dolazi sa ocem', { people }), null, 'a traveler named');
  assert.equal(prepare('Petroviću Marko ide dalje', { people }), null, 'either order, a Serbian ending');
  assert.equal(prepare('ok dobro', { people }), null, 'too short');
  assert.equal(prepare('Direktorka je rekla da zovemo na 0641234567 do petka', { people }), 'Direktorka je rekla da zovemo na … do petka');
  assert.equal(prepare('Marko je rekao da zovemo u petak', { people }), 'Marko je rekao da zovemo u petak', 'a first name alone is not a traveler');
  assert.equal(prepare('reč '.repeat(10000), { people }).length, MAX_CHARS, 'capped');
});
test('at most 100 per trip: the oldest of THAT trip go first, other trips are untouched', async () => {
  const f = fake(); let t = 0; const now = () => ++t;
  for (let i = 0; i < MAX_PER_TRIP + 3; i++) assert.equal(await keepTranscript('n' + i, 'tekst razgovora broj ' + i, { trip: 'A', put: f.put, all: f.all, del: f.del, now }), true);
  await keepTranscript('other', 'tekst razgovora druge', { trip: 'B', put: f.put, all: f.all, del: f.del, now });
  assert.equal([...f.rows.values()].filter((x) => x.trip === 'A').length, MAX_PER_TRIP); assert.ok(!f.rows.has('n0') && !f.rows.has('n2') && f.rows.has('n3') && f.rows.has('other'));
  assert.equal(await keepTranscript('x', 'ok', { trip: 'A', put: f.put, all: f.all, del: f.del }), false, 'refused text stores nothing');
});
test('sweep: a transcript whose note is gone, or whose trip is archived or gone, leaves the phone; the rest stays', async () => {
  const f = fake(); for (const [id, trip] of [['n1', 'pA'], ['n2', 'pA'], ['n3', 'pB'], ['n4', 'pGone']]) await f.put(id, { t: 'tekst', at: 1, trip });
  const db = { n1: { id: 'n1' }, n2: { id: 'n2', deleted: true }, n3: { id: 'n3' }, n4: { id: 'n4' }, pA: { id: 'pA' }, pB: { id: 'pB', archived: true } };
  assert.equal(await sweepTranscripts({ all: f.all, del: f.del, get: (id) => db[id], demo: () => false }), 3); assert.deepEqual([...f.rows.keys()], ['n1']);
});
test('erase helpers: by predicate (a person\'s notes), and a traveler named in a kept text is found by the same test as the notes', async () => {
  const f = fake(); await f.put('n1', { t: 'Zvala je Ana Jović zbog autobusa', trip: 'A' }); await f.put('n2', { t: 'Pitala za cenu', trip: 'A' });
  assert.equal(await dropWhere((x) => namesPerson(x.t, { firstName: 'Ana', lastName: 'Jović' }), { all: f.all, del: f.del }), 1); assert.deepEqual([...f.rows.keys()], ['n2']);
  assert.equal(await dropWhere((x) => ['n2'].includes(x.id), { all: f.all, del: f.del }), 1); assert.equal(f.rows.size, 0);
});

test('QA-MI15-1: the sample plan and the real data have separate text stores; the sweep never runs in the sample (it would see none of the real notes)', async () => {
  assert.notEqual(textDbName(true), textDbName(false)); assert.ok(/^toma-/.test(textDbName(true)) && /^toma-/.test(textDbName(false)));
  const f = fake(); await f.put('realNote', { t: 'tekst', at: 1, trip: 'pReal' });
  assert.equal(await sweepTranscripts({ all: f.all, del: f.del, get: () => null, demo: () => true }), 0); assert.equal(f.rows.size, 1, 'in the sample nothing is swept');
});
test('QA-MI15-health: a few more clear dietary / health words keep a call out of the store (and the summary rules)', () => {
  for (const w of ['Dete ide u kolicima i treba rampa', 'Treba mu pelene za put', 'Ima autizam, pa mirnije sedenje', 'Ide kod psihijatra', 'Ima tegobe sa stomakom', 'Svi su vegetarijanci', 'Hrana mora da bude halal', 'Ne jede meso uopšte u gradu']) assert.equal(prepare(w + ' danas i sutra', {}), null, w);
});
