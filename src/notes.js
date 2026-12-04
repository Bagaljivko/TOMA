// Beleške i zadaci (plan MI.1 / MI.2 / E1): call notes, meeting summaries and the tasks that come out of them — text only, no audio.
//   note  { kind: 'call' | 'meeting', text, who, groupId?, at }   a call note typed in seconds, or a meeting SUMMARY (the pasted raw notes are never stored)
//   task  { title, due?, groupId?, noteId?, doneAt?, source: 'manual' | 'note' | 'ai' | 'promise', contactId?, who? }
// Tasks live in their own list, never inside "Spremnost putovanja" (a score is computed, tasks are not). Nothing from an AI summary is
// saved before the planner confirms it. Pure functions over plain data — unit-tested; the screens are in views/notesui.js.
import { all, get, allTrips, getAny, tripOf, trips as allPlans } from './store.js';
import { GeminiError } from './gemini.js';
import { toLatin } from './translit.js';

export const MAX_TASKS = 20;
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const realDate = (d) => DATE.test(d) && new Date(d + 'T12:00:00Z').toISOString().slice(0, 10) === d; // 2026-02-31 is not a date
const s = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
export const fold = (x) => String(x ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'dj').replace(/\s+/g, ' ').trim();

const words = (x) => fold(x).split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
const closeTo = (a, b) => a === b || (a.length >= 5 && b.length >= 5 && a.slice(0, 5) === b.slice(0, 5)); // 'penzioneri' ~ 'penzionera'
/** Two names for the same group: the shorter one's significant words appear (loosely) in the other ('OŠ „Vuk Karadžić“' ~ 'osnovna škola Vuk Karadžić'). */
function sameName(a, b) {
  const x = words(a), y = words(b), [small, big] = x.length <= y.length ? [x, y] : [y, x];
  const shared = small.filter((w) => big.some((v) => closeTo(w, v))).length;
  return !!small.length && (shared === small.length || (shared >= 2 && shared * 2 >= Math.min(x.length, y.length))); // all of it, or at least two distinctive words ('vuk karadzic')
}

/**
 * The group a name points to: among the groups it fits, the one sharing the most DISTINCTIVE words (a word found in many group names —
 * 'osnovna', 'škola' — counts for little). A tie → null: the planner chooses.
 */
function bestGroup(name, groups) {
  const fits = groups.filter((y) => sameName(y.name, name));
  if (!fits.length) return null;
  const df = (w) => groups.filter((y) => words(y.name).some((v) => closeTo(w, v))).length || 1, nw = words(name);
  const score = (y) => words(y.name).filter((w) => nw.some((v) => closeTo(w, v))).reduce((x, w) => x + 1 / df(w), 0);
  const ranked = fits.map((y) => [y, score(y)]).sort((a, b) => b[1] - a[1]);
  return ranked.length === 1 || ranked[0][1] > ranked[1][1] + 1e-9 ? ranked[0][0] : null;
}

/** The plan's group a name points to (exact folded name, else the best distinctive match), or null — never an id from the model. */
export const matchGroup = (name, groups) => { const n = fold(s(name, 120)); return n ? groups.find((y) => fold(y.name) === n) || bestGroup(n, groups) : null; };

/** Request for generateContent: notes (typed or pasted) → { summary, tasks: [{ title, group, due }] }. Text only. */
export function buildSummaryRequest(text, { today = '', groups = [] } = {}) {
  const prompt = `Ovo su beleške sa sastanka u turističkoj agenciji (TOMA). Napravi: (1) sažetak u najviše 6 kratkih tačaka, srpskom latinicom (č ć š ž đ); (2) zadatke — samo ono što je u beleškama IZRIČITO dogovoreno da neko uradi, jedan red po zadatku, bez izmišljanja. Za svaki zadatak: "title" (kratko, glagolom), "group" (tačan naziv jedne od grupa ako je jasno o kojoj je reč, inače prazno), "due" (datum YYYY-MM-DD samo ako je rok izričito naveden; danas je ${today || 'nepoznato'}; inače prazno). Ne prepisuj lične podatke dece (JMBG, brojeve dokumenata, zdravstvene podatke). Grupe u planu: ${groups.length ? groups.join('; ') : '—'}.`;
  return {
    contents: [{ role: 'user', parts: [{ text: prompt }, { text: `Beleške:\n${String(text).slice(0, 30000)}` }] }],
    generationConfig: { temperature: 0, maxOutputTokens: 4096, responseMimeType: 'application/json',
      responseSchema: { type: 'OBJECT', properties: { summary: { type: 'STRING' }, tasks: { type: 'ARRAY', items: { type: 'OBJECT', properties: { title: { type: 'STRING' }, group: { type: 'STRING' }, due: { type: 'STRING' } }, required: ['title'] } } }, required: ['summary'] } },
  };
}

/**
 * generateContent response → { summary, tasks: [{ title, groupId | null, due }] }. Everything is re-checked here: a group is matched by
 * name against the plan's own groups (never an id from the model), a date must be a real date, texts are cut, at most MAX_TASKS.
 * Throws GeminiError('empty' | 'blocked') on anything unusable.
 */
export function parseSummary(json, groups = []) {
  const text = json?.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text || '').join('') || '';
  if (!text) throw new GeminiError(json?.promptFeedback?.blockReason ? 'blocked' : 'empty');
  let data;
  try { data = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { throw new GeminiError('empty'); }
  const summary = s(data?.summary, 3000);
  const tasks = (Array.isArray(data?.tasks) ? data.tasks : []).map((x) => {
    const title = s(x?.title, 200), name = fold(s(x?.group, 120));
    const g = name ? groups.find((y) => fold(y.name) === name) || bestGroup(name, groups) : null;
    return { title, groupId: g?.id ?? null, due: realDate(s(x?.due, 10)) ? s(x.due, 10) : '' };
  }).filter((x) => x.title).slice(0, MAX_TASKS);
  if (!summary && !tasks.length) throw new GeminiError('empty');
  return { summary, tasks };
}

/** 'done' | 'overdue' | 'open' — overdue only after the due date. */
export const taskState = (t, today) => (t.doneAt ? 'done' : t.due && today && t.due < today ? 'overdue' : 'open');

/** Open tasks first (overdue, then by due date, undated last, then oldest first), then the done ones, newest done first. groupId limits to one group. */
export function sortedTasks(today, { groupId = null, db = { all, get } } = {}) {
  const list = db.all('task', (x) => !groupId || x.groupId === groupId);
  const rank = { overdue: 0, open: 1, done: 2 };
  return list.slice().sort((a, b) => {
    const sa = taskState(a, today), sb = taskState(b, today);
    if (sa !== sb) return rank[sa] - rank[sb];
    if (sa === 'done') return (b.doneAt || 0) - (a.doneAt || 0);
    return (a.due || '9999').localeCompare(b.due || '9999') || (a.createdAt || 0) - (b.createdAt || 0);
  });
}

/** Notes newest first (optionally for one group). */
export const sortedNotes = ({ groupId = null, db = { all, get } } = {}) => db.all('note', (x) => !groupId || x.groupId === groupId).slice().sort((a, b) => (b.at || 0) - (a.at || 0));

/**
 * Notes and tasks whose free text names this traveler — "delete a traveler everywhere" only removes the traveler records, so a name
 * typed into a note would survive. Whole words only (ignoring case, diacritics and Serbian case endings), first and last name side by side;
 * a first or last name alone is not a match. The planner sees what is found before anything is deleted — a nickname or a typo is not found.
 */
export function namesPerson(text, p) { // does this free text name the person (first and last side by side, either order, Serbian endings)?
  const first = fold(p.firstName).replace(/\s+/g, ''), last = fold(p.lastName).replace(/\s+/g, '');
  if (!first || !last || first.length + last.length < 5) return false;
  const ws = fold(text).split(/[^a-z0-9]+/).filter(Boolean);
  return ws.some((w, i) => (caseForm(w, first) && caseForm(ws[i + 1], last)) || (caseForm(w, last) && caseForm(ws[i + 1], first)));
}
export function mentionsOf(p, db = { all, get }) {
  const has = (text) => namesPerson(text, p);
  return [...db.all('note').filter((n) => has(`${n.text} ${n.who} ${(n.important || []).map((p) => p.text).join(' ')}`)), ...db.all('task').filter((x) => has(x.title))].map((x) => x.id);
}

/**
 * "Who was it with", from what the planner said — matched ON THE DEVICE against people the app already knows ({ name, groupId?, kind }): first and last name
 * side by side (either order, Serbian endings ok). Only a unique person counts; a first name or a surname alone never does; two people → null. Nothing is sent anywhere.
 */
export function findWho(text, people = []) {
  const ws = fold(toLatin(text)).split(/[^a-z0-9]+/).filter(Boolean), found = new Map();
  for (const p of people) {
    const parts = fold(p.name).split(/\s+/).filter(Boolean);
    if (parts.length < 2) continue;
    const first = parts[0], last = parts.at(-1);
    if (ws.some((w, i) => (caseForm(w, first) && caseForm(ws[i + 1], last)) || (caseForm(w, last) && caseForm(ws[i + 1], first)))) { const k = fold(p.name); found.set(k, [...(found.get(k) || []), p]); }
  }
  if (found.size !== 1) return null;
  const entries = [...found.values()][0], groups = [...new Set(entries.map((p) => p.groupId).filter(Boolean))];
  return { name: entries[0].name, ...(groups.length === 1 ? { groupId: groups[0] } : {}) }; // a person who runs two groups gives no group guess
}

/** A whole word that is the name or the name in a Serbian case ('Ana' → Ane, Ani, Anu, Ano; 'Marić' → Marića, Mariću, Marićem). Never a longer name that merely starts with it. */
export function caseForm(word, name) {
  if (!word) return false;
  if (word === name) return true;
  const stem = /[aeo]$/.test(name) ? name.slice(0, -1) : name;
  return ['', 'a', 'e', 'i', 'o', 'u', 'om', 'em', 'im', 'ju', 'ov', 'ova'].some((suf) => word === stem + suf) && word.length >= Math.max(3, name.length - 1);
}

/** The key of the toast after saving a meeting summary: what was saved decides the words (the plural is chosen by tn() where there are tasks). */
export const savedText = (hasSummary, nTasks) => (nTasks ? (hasSummary ? 'nt.savedWithTasks' : 'nt.savedTasksOnly') : 'nt.savedSummaryOnly');

/**
 * Every call of every trip, newest first (MI.15): who it was with (the saved contact's name, else the name spoken), the trip it belongs to, the first line of the
 * summary. The contacts are shared by all trips, so one person's calls from several trips sit together. Meetings are not calls.
 */
export function allCalls({ db = { allTrips, getAny, tripOf, trips: allPlans }, kinds = ['call'] } = {}) {
  const plans = new Map(db.trips().map((p) => [p.id, p]));
  return db.allTrips('note', (x) => kinds.includes(x.kind)).map((n) => ({ n, tripId: db.tripOf(n.id) })).filter((x) => x.tripId).map(({ n, tripId }) => { // the trip comes from the store (older builds saved no planId); a call whose trip is gone or has not arrived is not listed
    const c = n.contactId ? db.getAny(n.contactId) : null, line = String(n.text || '').split('\n').map((l) => l.replace(/^[•\-\s]+/, '').trim()).find(Boolean) || '';
    const plan = plans.get(tripId);
    return { id: n.id, kind: n.kind, at: n.at || n.createdAt || 0, who: (c && !c.deleted ? c.name : '') || n.who || '', contactId: c && !c.deleted ? c.id : '', tripId, trip: plan?.name || '', archived: !!plan?.archived, gist: line.length > 110 ? line.slice(0, 109) + '…' : line, text: String(n.text || ''), important: (n.important || []).map((p) => p.text) };
  }).sort((a, b) => b.at - a.at);
}
