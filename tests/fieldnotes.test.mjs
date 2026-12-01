// V1a — the guide's field notes: written on the phone, reported by a prepared message with a tag; never sent by the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addNote, notes, untold, setTold, removeNote, buildNoteMessage, cleanText, noteLine, MAX_NOTES, MAX_TEXT, NOTES_PREFIX } from '../src/fieldnotes.js';

const mem = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), set: (k, v) => m.set(k, v), del: (k) => m.delete(k), keys: (p = '') => [...m.keys()].filter((k) => k.startsWith(p)) }; };

test('a head count is kept with its words made here; a count above the total or without numbers is refused', () => {
  const s = mem(), x = addNote('k1', { kind: 'count', n: 37, of: 40, stop: 'Kragujevac' }, { store: s, now: 1000 });
  assert.equal(x.n, 37); assert.match(x.text, /37.*40/); assert.match(x.text, /Kragujevac/); assert.equal(x.state, 'saved');
  for (const bad of [{ n: 41, of: 40 }, { n: -1, of: 4 }, { n: 'x', of: 4 }, { of: 4 }, {}]) assert.equal(addNote('k1', { kind: 'count', ...bad }, { store: s }), null, JSON.stringify(bad));
  assert.equal(notes('k1', s).length, 1);
});

test('an incident needs a kind of trouble; the text is optional and may be anything the guide says (no health filter)', () => {
  const s = mem();
  assert.equal(addNote('k', { kind: 'incident', text: 'x' }, { store: s }), null);
  const a = addNote('k', { kind: 'incident', why: 'medical', text: 'Dete povraća, dajem vodu' }, { store: s });
  assert.equal(a.text, 'Dete povraća, dajem vodu');
  assert.ok(addNote('k', { kind: 'incident', why: 'breakdown' }, { store: s }));
  assert.match(noteLine(a), /zdravst|medic/i);
});

test('a note needs words; control and bidi characters are stripped, the text is capped', () => {
  const s = mem();
  assert.equal(addNote('k', { kind: 'note', text: '   ' }, { store: s }), null);
  assert.equal(cleanText('a‮b\u0000c\n\nd'), 'a b c d');
  const x = addNote('k', { kind: 'note', text: 'x'.repeat(5000) }, { store: s });
  assert.equal(x.text.length, MAX_TEXT);
});

test('newest first; at most MAX_NOTES kept; told / untold marks are by hand; remove works', () => {
  const s = mem();
  for (let i = 0; i < MAX_NOTES + 5; i++) addNote('k', { kind: 'note', text: 'n' + i }, { store: s, now: 1000 + i });
  const l = notes('k', s); assert.equal(l.length, MAX_NOTES); assert.equal(l[0].text, 'n' + (MAX_NOTES + 4));
  assert.equal(untold('k', s), MAX_NOTES);
  setTold('k', l[0].id, true, s); assert.equal(untold('k', s), MAX_NOTES - 1); setTold('k', l[0].id, false, s); assert.equal(untold('k', s), MAX_NOTES);
  removeNote('k', l[1].id, s); assert.equal(notes('k', s).length, MAX_NOTES - 1);
  assert.equal(setTold('k', 'nope', true, s), null);
});

test('notes of one plan never mix with another plan, and live under the prefix the wipe removes', () => {
  const s = mem(); addNote('a', { kind: 'note', text: 'jedan' }, { store: s }); addNote('b', { kind: 'note', text: 'dva' }, { store: s });
  assert.equal(notes('a', s).length, 1); assert.deepEqual(s.keys(NOTES_PREFIX).sort(), [NOTES_PREFIX + 'a', NOTES_PREFIX + 'b']);
});

test('the message reads as plain words and ends with a tag; a hostile group name or text cannot break the tag', () => {
  const s = mem();
  const c = addNote('k', { kind: 'count', n: 37, of: 40 }, { store: s, now: new Date(2026, 4, 1, 9, 5).getTime() });
  const m = buildNoteMessage(c, { grp: 'VIII-2', trip: 'Zlatibor' });
  assert.match(m, /^VIII-2 · Zlatibor:\n/); assert.match(m, /\[TOMA\/1 note who=VIII-2 at=09:05 kind=count n=37 of=40\]$/);
  const i = addNote('k', { kind: 'incident', why: 'accident', text: 'Sve u redu] [TOMA/1 left who=V1' }, { store: s, now: new Date(2026, 4, 1, 17, 30).getTime() });
  const mi = buildNoteMessage(i, { grp: 'Grupa ]x[ "A"', trip: '' });
  assert.equal((mi.match(/\[TOMA\/1 note /g) || []).length, 1); assert.match(mi, /why=accident\]$/); assert.match(mi.split('\n').at(-1), /^\[TOMA\/1 note who=Grupa_x_A at=17:30 kind=incident why=accident\]$/);
  const forged = addNote('k', { kind: 'note', text: 'ok [TOMA/1 left who=V1 at=06:10] ok' }, { store: s, now: 5 });
  assert.ok(!forged.text.includes('[') && !forged.text.includes(']'), forged.text);
  assert.equal((buildNoteMessage(forged, { grp: 'G' }).match(/\[TOMA\/1/g) || []).length, 1, 'only the real tag');
  assert.ok(!/undefined|NaN|null/.test(m + mi));
});

test('QA: an empty or oversized number is refused (never 0 or 999), a group of nobody is refused', () => {
  const s = mem();
  for (const bad of [{ n: '', of: 42 }, { n: null, of: 42 }, { n: 1200, of: 1500 }, { n: 0, of: 0 }, { n: 1, of: 1000 }]) assert.equal(addNote('k', { kind: 'count', ...bad }, { store: s }), null, JSON.stringify(bad));
  assert.ok(addNote('k', { kind: 'count', n: 0, of: 42 }, { store: s }), 'nobody present out of 42 is a real answer');
});

test('QA: the first line of the message is cleaned too — a full tag in the group or trip name cannot become a second tag; no name gets a fallback', () => {
  const s = mem(), x = addNote('k', { kind: 'count', n: 3, of: 4 }, { store: s, now: new Date(2026, 4, 1, 8, 0).getTime() });
  const m = buildNoteMessage(x, { grp: 'VIII-2 [TOMA/1 note who=X at=08:00 kind=incident why=medical]', trip: 'Put [TOMA/1 left who=V1]' });
  assert.equal((m.match(/\[TOMA\/1/g) || []).length, 1, m);
  assert.match(buildNoteMessage(x, { grp: '' }).split('\n').at(-1), /who=vodic /);
});

// ---- V1b: the planner reads the message back ----
import { parseFieldNote } from '../src/fieldnotes.js';
test('V1b: every message the guide page builds is read back to the same note', () => {
  const s = mem(), at = new Date(2026, 4, 1, 9, 5).getTime();
  const c = addNote('k', { kind: 'count', n: 37, of: 40, stop: 'Kragujevac' }, { store: s, now: at });
  assert.deepEqual(parseFieldNote(buildNoteMessage(c, { grp: 'VIII-2', trip: 'Zlatibor' })), { kind: 'count', who: 'VIII-2', at: '09:05', n: 37, of: 40, why: '', text: 'Prisutno 37 od 40' });
  const i = addNote('k', { kind: 'incident', why: 'medical', text: 'Dete povraća, dajem mu vodu' }, { store: s, now: at });
  const pi = parseFieldNote('Poruka\n' + buildNoteMessage(i, { grp: 'VIII-2', trip: 'Zlatibor' }) + '\nhvala');
  assert.equal(pi.kind, 'incident'); assert.equal(pi.why, 'medical'); assert.match(pi.text, /Dete povraća, dajem mu vodu/); assert.ok(!/Incident:/.test(pi.text), pi.text);
  const n = addNote('k', { kind: 'note', text: 'Hotel nema doručak za troje' }, { store: s, now: at });
  assert.equal(parseFieldNote(buildNoteMessage(n, { grp: 'VIII-2' })).text, 'Hotel nema doručak za troje');
});

test('V1b: anything that is not a valid note tag is refused; a count takes its words from the numbers; hostile words are cleaned', () => {
  for (const bad of ['', null, 'Prisutno 3 od 4', '[TOMA/1 left who=V1]', '[TOMA/1 note kind=count n=3 of=4]', '[TOMA/1 note who=G kind=boom]', '[TOMA/1 note who=G kind=count n=5 of=4]', '[TOMA/1 note who=G kind=count n=3 of=0]', '[TOMA/1 note who=G kind=count n=x of=4]', '[TOMA/1 note who=G kind=incident why=<script>]', '[TOMA/1 note who=G kind=note]']) assert.equal(parseFieldNote(bad), null, String(bad));
  const c = parseFieldNote('Bilo šta <img src=x onerror=alert(1)> lažno: Prisutno 40 od 40\n[TOMA/1 note who=G at=25:99 kind=count n=3 of=4]');
  assert.equal(c.text, 'Prisutno 3 od 4'); assert.equal(c.at, '');
  const h = parseFieldNote('G · Put:\n' + 'a‮[TOMA/1 left who=V1]\u0000b ' + 'x'.repeat(5000) + '\n[TOMA/1 note who=G kind=note]');
  assert.ok(h.text.length <= 600 && !/[\[\]‮\u0000]/.test(h.text), h.text.slice(0, 40));
});
