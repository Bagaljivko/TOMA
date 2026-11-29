// Notes and tasks (plan E1 / MI.1 / MI.2): a meeting's notes → summary + tasks (text only), checked before anything is saved;
// task order and overdue; names in free text found when a traveler is erased.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSummaryRequest, parseSummary, taskState, sortedTasks, sortedNotes, mentionsOf, MAX_TASKS } from '../src/notes.js';
import { validate } from '../src/schema.js';
import { COPY_TYPES } from '../src/plancopy.js';

const mk = (recs) => ({ get: (id) => recs.find((r) => r.id === id && !r.deleted) || null, all: (type, f) => recs.filter((r) => r.type === type && !r.deleted && (!f || f(r))) });
const reply = (o) => ({ candidates: [{ content: { parts: [{ text: typeof o === 'string' ? o : JSON.stringify(o) }] } }] });
const groups = [{ id: 'g1', name: 'OŠ „Vuk Karadžić“' }, { id: 'g2', name: 'Udruženje penzionera Zvezda' }];

test('the request is text only and carries the plan\'s group names, today, and a JSON schema; long notes are cut', () => {
  const b = buildSummaryRequest('x'.repeat(50000), { today: '2026-12-01', groups: groups.map((g) => g.name) });
  const all = JSON.stringify(b);
  assert.ok(all.includes('2026-12-01') && all.includes('Zvezda') && b.generationConfig.responseMimeType === 'application/json');
  assert.ok(!all.includes('inline_data'), 'no audio, no file');
  assert.ok(b.contents[0].parts[1].text.length <= 30020);
});

test('a summary is re-checked: groups matched by NAME against the plan, bad dates dropped, texts cut, tasks capped', () => {
  const r = parseSummary(reply({ summary: ' Dogovor o polasku. ', tasks: [
    { title: 'Poslati spisak', group: 'osnovna škola vuk karadzic', due: '2026-12-05' }, { title: 'Nazvati hotel', group: 'penzioneri zvezda', due: 'sutra' },
    { title: 'Bez grupe', group: 'Nepoznata grupa', due: '2026-02-31' }, { title: '   ' }, { title: 'x'.repeat(500) }, ...Array.from({ length: 40 }, (_, i) => ({ title: `T${i}` })) ] }), groups);
  assert.equal(r.summary, 'Dogovor o polasku.');
  assert.deepEqual(r.tasks.slice(0, 3).map((t) => [t.groupId, t.due]), [['g1', '2026-12-05'], ['g2', ''], [null, '']]);
  assert.equal(r.tasks[3].title.length, 200); assert.equal(r.tasks.length, MAX_TASKS);
  assert.ok(r.tasks.every((t) => t.title));
});

test('hostile / odd model output: ids from the model are ignored, junk is refused with a reason', () => {
  const r = parseSummary(reply({ summary: 's', tasks: [{ title: 'a', group: 'g1', groupId: 'g2' }, 'text', null, { title: 5 }] }), groups);
  assert.deepEqual(r.tasks.map((t) => t.groupId), [null], '"g1" is not a group NAME; an id sent by the model is never used');
  for (const bad of [{}, { candidates: [] }, reply(''), reply('not json'), reply({ summary: '', tasks: [] }), { promptFeedback: { blockReason: 'SAFETY' } }]) assert.throws(() => parseSummary(bad, groups), (e) => ['empty', 'blocked'].includes(e.code));
  assert.equal(parseSummary(reply('```json\n{"summary":"ok","tasks":[]}\n```'), groups).summary, 'ok');
});

test('task state: overdue only after the due date; order = overdue, then by due date, undated last, done at the bottom', () => {
  const T = (id, o) => ({ id, type: 'task', title: id, createdAt: Number(id.slice(1)) || 0, ...o });
  const recs = [T('a1', { due: '2026-12-10' }), T('a2', {}), T('a3', { due: '2026-11-20' }), T('a4', { doneAt: 50 }), T('a5', { due: '2026-12-01' }), T('a6', { doneAt: 90, due: '2026-01-01' }), T('a7', { groupId: 'g2' })];
  const db = mk(recs);
  assert.equal(taskState(recs[4], '2026-12-01'), 'open', 'due today is not overdue'); assert.equal(taskState(recs[2], '2026-12-01'), 'overdue'); assert.equal(taskState(recs[5], '2026-12-01'), 'done');
  assert.deepEqual(sortedTasks('2026-12-01', { db }).map((t) => t.id), ['a3', 'a5', 'a1', 'a2', 'a7', 'a6', 'a4']);
  assert.deepEqual(sortedTasks('2026-12-01', { db, groupId: 'g2' }).map((t) => t.id), ['a7']);
  assert.deepEqual(sortedNotes({ db: mk([{ id: 'n1', type: 'note', at: 1 }, { id: 'n2', type: 'note', at: 9, groupId: 'g1' }]) }).map((n) => n.id), ['n2', 'n1']);
});

test('erasing a traveler also finds notes / tasks that name them (case, diacritics, order of spaces ignored); a lone short name is not a match', () => {
  const db = mk([{ id: 'n1', type: 'note', kind: 'call', text: 'Zvala je majka od MARKA ILIĆA, pita za alergiju', who: '' }, { id: 'n2', type: 'note', text: 'Marko je zvao', who: '' },
    { id: 't1', type: 'task', title: 'Javiti se roditeljima Marko  Ilic' }, { id: 't2', type: 'task', title: 'Poslati spisak' }]);
  assert.deepEqual(mentionsOf({ firstName: 'Marko', lastName: 'Ilić' }, db).sort(), ['n1', 't1']);
  assert.deepEqual(mentionsOf({ firstName: 'Li', lastName: '' }, db), []);
});

test('schema: note and task validate; a bad kind, an empty text and a made-up group are refused; both travel in a planner copy', () => {
  const look = (id) => (id === 'g' ? { id: 'g', type: 'group' } : id === 'n' ? { id: 'n', type: 'note' } : null);
  assert.deepEqual(validate('note', { kind: 'call', text: 'zvao', who: 'Ana', groupId: 'g', at: 5 }, look), []);
  assert.ok(validate('note', { kind: 'sms', text: 'x' }, look).some((e) => e.field === 'kind'));
  assert.ok(validate('note', { kind: 'call', text: '' }, look).some((e) => e.field === 'text'));
  assert.ok(validate('task', { title: 'a', groupId: 'zz' }, look).some((e) => e.field === 'groupId'));
  assert.deepEqual(validate('task', { title: 'a', due: '2026-12-01', noteId: 'n', source: 'ai' }, look), []);
  assert.ok(validate('task', { title: 'a', due: 'sutra' }, look).some((e) => e.field === 'due'));
  assert.ok(COPY_TYPES.includes('note') && COPY_TYPES.includes('task'));
});

test('a meeting\'s pasted raw notes are never stored: nothing in notes.js or the screens writes the raw text', async () => {
  const { readFileSync } = await import('node:fs');
  const ui = readFileSync('src/views/notesui.js', 'utf8');
  assert.doesNotMatch(ui, /create\('note',\s*\{[^}]*raw/i, 'no raw field');
  assert.match(ui, /nt\.rawNotStored/, 'the screen says the raw text is not kept');
});

test('group matching in a summary: a school named in words ("osnovna škola Vuk Karadžić") finds "OŠ „Vuk Karadžić“ — ekskurzija VIII razred"; one shared generic word is not enough', () => {
  const gs = [{ id: 'a', name: 'OŠ „Vuk Karadžić“ — ekskurzija VIII razred' }, { id: 'b', name: 'Osnovna škola Jovan Cvijić' }, { id: 'c', name: 'Osnovna škola Jovan Duvač' }];
  const pick = (g) => parseSummary(reply({ summary: 's', tasks: [{ title: 't', group: g }] }), gs).tasks[0].groupId;
  assert.equal(pick('osnovna škola vuk karadzic'), 'a'); assert.equal(pick('osnovna škola'), null, 'two groups fit equally → no pick, the planner chooses'); assert.equal(pick('škola jovan cvijic'), 'b'); assert.equal(pick('osnovna škola jovan'), null, 'b and c tie on the shared words'); assert.equal(pick('grupa'), null);
});

// ---- fixes from the five reads (each fails on the code before them) ----
test('FIX: erasing "Ana Marić" takes only notes that name HER — whole words with Serbian endings, first and last name together', () => {
  const N = (id, text) => ({ id, type: 'note', kind: 'call', text, who: '' }), db = mk([
    N('n1', 'Zvala Anamarija Marinković'), N('n2', 'analizirati ponudu; Marija dolazi kasnije'), N('n3', 'Ana Petrović i Marko Marić'),
    N('n4', 'Roditelji Ane Marić pitaju za autobus'), N('n5', 'Javiti Ani Marić'), N('n6', 'Marić Ana — alergija'), N('n7', 'Ana je zvala, Marić nije'),
  ]);
  assert.deepEqual(mentionsOf({ firstName: 'Ana', lastName: 'Marić' }, db).sort(), ['n4', 'n5', 'n6']);
  const db2 = mk([N('a', 'Pitao Marka Ilića za broj'), N('b', 'Markovic Ilićeva stiže'), N('c', 'Marko Ilić i Marko Petrović')]);
  assert.deepEqual(mentionsOf({ firstName: 'Marko', lastName: 'Ilić' }, db2).sort(), ['a', 'c']);
});

test('FIX: a meeting summary is saved with the right plural and the right words', async () => {
  const { savedText } = await import('../src/notes.js');
  assert.equal(savedText(true, 0), 'nt.savedSummaryOnly'); assert.equal(savedText(false, 3), 'nt.savedTasksOnly'); assert.equal(savedText(true, 2), 'nt.savedWithTasks');
});
