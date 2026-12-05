// MI.11 — the one-button flow, the queue behind it. A "take" is what the planner said after a call: recorded → (processing) → ready, or failed.
// Rules that make it safe, and are tested:
//  • a take is NEVER LOST: it is written to this device before anything else happens; a failure, no key, no network, a closed tab or a phone that
//    suspended the request only leave it waiting; the raw words are deleted only when the result exists;
//  • a take is NEVER PROCESSED TWICE: a claim with a lease (a second tab, a resume, a double tap cannot take it); the note is created once even if the
//    run is interrupted between steps (the note id is written down at once);
//  • nothing is processed before the planner taps 'Obradi' — except by the safeguard: the next time the app is opened, or after SAFEGUARD_MS;
//  • the notes (summary + tasks) are saved automatically, with an undo that removes exactly what this take made;
//  • the letter is composed from the verified items only (src/followup.js); it is kept on the device, without any address, until the planner opens
//    or dismisses it; TOMA opens the mail app only on a tap and never sends anything.
// Device-only (`local`): never synced, in no planner copy, no link, no template. Pure logic over injected dependencies — unit-tested.
import { safeHook, hasHook } from './fuhook.js';
import { local, currentTripId, audioDel, audioKeys } from './store.js';
import { eraseRecs, queued } from './recs.js';
import { MAX_AUDIO_BYTES } from './audio.js';
let trip = () => currentTripId() || null; // the trip open now (N9): a take belongs to the trip it was recorded in
export const _useTrip = (f) => { trip = f || (() => currentTripId() || null); };
let L = local; // tests swap in a memory store (node has no localStorage)
export const _useStore = (x) => { L = x || local; };
import { importantOf } from './important.js';
import { buildCallRequest, parseCall, tasksFromItems, similarTitle, eMail, itemsOn, composeBody, buildSubject, FU_SUBJECT_MAX, placeholdersLeft, mailtoUrl, fold } from './followup.js';
import { DICTS } from './i18n.js';
import { matchGroup, mentionsOf, findWho, MAX_TASKS } from './notes.js';
import { GeminiError, logRoute } from './gemini.js';

export const SAFEGUARD_MS = 10 * 60 * 1000; // a take nobody tapped 'Obradi' for is processed after this (or when the app is next opened)
export const LEASE_MS = 5 * 60 * 1000;      // a 'processing' take whose run vanished (tab closed, phone asleep) can be taken again after this
export const MAX_TAKES = 20;
const KEY = 'takes';

const read = () => { const l = L.get(KEY, []); return Array.isArray(l) ? l : []; };
/** More than MAX_TAKES: only FINISHED takes (ready) make room, oldest first — a take that was not processed is never dropped. */
function trim(list) {
  const out = list.slice();
  while (out.length > MAX_TAKES) { const i = out.findIndex((x) => x.state === 'ready'); if (i < 0) break; out.splice(i, 1); }
  return out;
}
const write = (list) => { L.set(KEY, trim(list)); try { globalThis.dispatchEvent?.(new Event('toma-takes')); } catch { /* no window */ } };
const patch = (id, o) => { const l = read(), i = l.findIndex((x) => x.id === id); if (i < 0) return null; l[i] = { ...l[i], ...o }; write(l); return l[i]; };
const uid = () => `tk_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const mine = (x) => !x.tripId || x.tripId === trip(); // a take from before trips existed (no tripId) belongs to whatever trip is open
export const takes = (groupId) => read().filter((x) => mine(x) && !x.trashed && (!groupId || x.groupId === groupId)); // a trashed take (the '×' of the recording panel) is gone from every list while its 5 s undo runs
export const getTake = (id) => read().find((x) => x.id === id) || null;
export const wordCount = (x) => String(x || '').trim().split(/\s+/).filter(Boolean).length;

/** A new take from what was said — written to the device at once. Empty speech makes no take. */
let eraseRec = eraseRecs; export const _useEraseRecs = (f) => { eraseRec = f || eraseRecs; };
let delClip = audioDel; export const _useAudioDel = (f) => { delClip = f || audioDel; };
const clipsOf = (x) => x?.audioIds || (x?.audioId ? [x.audioId] : []); // a take may hold several recordings, in order
export function addTake({ text, groupId = null, parentId = null, audioId = null, tripId = null, replaces = null, fromTranscript = false, now = Date.now() }) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (wordCount(t) < 2 && !audioId) return null; // a take with a recording is real even when the live dictation heard nothing
  const take = { id: uid(), state: 'recorded', text: t.slice(0, 30000), groupId: groupId || null, ...(parentId ? { parentId } : {}), ...(replaces ? { replaces } : {}), ...(fromTranscript ? { fromTranscript: true } : {}), ...(audioId ? { audioIds: [audioId] } : {}), tripId: tripId || trip(), at: now };
  write([...read(), take]);
  return take;
}
/** 'Dodaj još' before processing: the new part joins the SAME take. After processing there is no raw text left — that is a new take (R2). */
export function appendToTake(id, text) {
  const x = getTake(id), t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!x || x.state !== 'recorded' || !t) return null;
  return patch(id, { text: `${x.text} ${t}`.trim().slice(0, 30000), at: Date.now() });
}
export const dismissTake = (id) => { const a = clipsOf(getTake(id)); write(read().filter((x) => x.id !== id)); a.forEach((k) => delClip(k)); eraseRec({ take: id }); }; // the recording of a removed take goes with it
/** The recording of a take (VB): attached to a take that is still waiting; an older clip of the same take is deleted. */
export function attachAudio(id, key) { const x = getTake(id); if (!x) return null; const l = clipsOf(x); return patch(id, { audioIds: l.includes(key) ? l : [...l, key], audioId: undefined }); }
/** The words of a take that is still waiting, replaced by the longer text said so far — written as they are said, so a reload or a closed tab keeps them. */
export function setTakeText(id, text) {
  const x = getTake(id), t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!x || x.state !== 'recorded' || !t) return null;
  return patch(id, { text: t.slice(0, 30000), at: Date.now() });
}
/**
 * The planner chose who the call was with (a stored contact) or said 'Bez kontakta'. The note learns it too (contactId + the name as text) — one tap, editable later.
 * contact = { id, name } | null (null + none:true = 'Bez kontakta').
 */
export function setContact(id, contact, { update, getNote, none = false } = {}) {
  const x = getTake(id);
  if (!x || x.state !== 'ready') return null;
  if (contact && x.noteId && (!getNote || getNote(x.noteId))) update?.( // a note the planner has since deleted gets nothing written back
    x.noteId, { contactId: contact.id, who: String(contact.name || '').slice(0, 80) });
  if (contact && x.noteId && (!getNote || getNote(x.noteId))) for (const tid of x.taskIds || []) { const tk = getNote?.(tid); if (tk && tk.source === 'promise') update?.(tid, { contactId: contact.id, who: String(contact.name || '').slice(0, 80) }); } // the promises made in this call are for him
  return patch(id, { contactId: contact?.id, noContact: !contact && none ? true : undefined });
}
/** Put a take row back (the undo of an undo). */
export function restoreTake(x) { if (x && !getTake(x.id)) write([...read(), x]); return x ? getTake(x.id) : null; }
/** Takes whose waiting words, summary or letter name this traveler (first + last name side by side) — erased with the traveler. */
export function takesMentioning(p) {
  const asNotes = read().filter(mine).map((x) => ({ id: x.id, text: `${x.text || ''} ${x.summary || ''} ${x.letter?.body || ''} ${(x.important || []).map((p) => p.text).join(' ')} ${(x.checkItems || []).map((p) => p.text).join(' ')} ${x.card ? [x.card.brief, ...(x.card.obstacles || []), x.card.budget, ...(x.card.dates || [])].join(' ') : ''}`, who: '' }));
  return mentionsOf(p, { all: (type) => (type === 'note' ? asNotes : []) });
}
export const eraseTakesOf = (p) => { const ids = new Set(takesMentioning(p)); if (ids.size) { const clips = read().filter((x) => ids.has(x.id)).flatMap(clipsOf); write(read().filter((x) => !ids.has(x.id))); clips.forEach((k) => delClip(k)); ids.forEach((tk) => eraseRec({ take: tk })); } return ids.size; };
/** 'Označi kao poslato' — a tap (TOMA cannot see the mail app). Remembers how many items had gone out, so a later dopuna holds only what the client has not received. */
/** The '×' of the recording panel: the take is hidden and held back at once; 'Vrati' brings it back, otherwise it is deleted for good after 5 s (and at the next start). */
export const trashTake = (id, on = true) => (getTake(id) ? patch(id, { trashed: on || undefined, held: on || undefined }) : null);
export function sweepTrashed() { for (const x of read().filter((y) => y.trashed)) dismissTake(x.id); }
/** Device-only: the mail app was opened from this take (drives the soft 'Poslato? Da / Još ne'). Never synced, never in a link. */
export const markOpened = (id, on = true) => (getTake(id) ? patch(id, { openedAt: on ? Date.now() : undefined }) : null);
export function markSent(id, sent = true) {
  const x = getTake(id);
  if (!x) return null;
  return sent ? patch(id, { sent: true, sentAt: Date.now(), sentAny: true, sentUpTo: (x.items || []).length, nudge: undefined, replied: undefined }) : patch(id, { sent: false, nudge: undefined, replied: undefined }); // a new e-mail starts the three steps again
}
/** MI.5: the chat app was OPENED with the short nudge (never "sent" — TOMA cannot know), and how the written reply went. All device-only. */
export const markNudge = (id, ch, at = Date.now()) => (getTake(id) ? patch(id, { nudge: { ch, at } }) : null);
export const markReply = (id, yes) => (getTake(id) ? patch(id, { replied: yes ? true : 'no', ...(yes ? {} : { replyNoAt: Date.now() }) }) : null);
export const markAskEmail = (id, at = Date.now()) => (getTake(id) ? patch(id, { askedEmailAt: at }) : null);

/** The one who may process it: recorded / failed (retry) / a processing take with an expired lease. Returns the take or null. Atomic per tab (synchronous storage). */
export function claim(id, now = Date.now()) {
  const x = getTake(id);
  if (!x || !['recorded', 'failed', 'processing'].includes(x.state)) return null;
  if (x.state === 'processing' && (x.lease || 0) > now) return null;
  return patch(id, { state: 'processing', lease: now + LEASE_MS, run: uid(), attempts: (x.attempts || 0) + 1, err: undefined, errMsg: undefined, errAt: undefined, errModel: undefined });
}


/**
 * Process one take. deps: { generate, groups, plan, today, create, createMany, lang }.
 * → the take in its new state. Never throws: a failure leaves the take 'failed' (raw words kept); no key → it stays 'recorded' with err 'nokey'.
 */
const aborts = new Map(), steps = new Map();
/** What the running take is doing right now (Šaljem… / Gemini čita… / Probam drugi model… / Čekam N s) — for its row. */
export const stepOf = (id) => steps.get(id) || null;
export async function processTake(id, deps) {
  try { return await runTake(id, deps); }
  catch (e) { // whatever happens, a take is never left in 'processing'
    if (getTake(id)?.state === 'processing') return patch(id, { state: 'failed', lease: undefined, err: 'ai', errMsg: String(e?.message || e).slice(0, 120) });
    return getTake(id);
  } finally { aborts.delete(id); steps.delete(id); }
}
/** The audio route: the clip from the device store → one request to Gemini (audio + glossary) → the notes from the transcript it returned. A refused container is retried once as 16 kHz WAV. */
async function viaAudio(x, deps) {
  const A = deps.audio, { groups = [], today = '', lang = 'sr' } = deps, ids = clipsOf(x), blobs = [];
  for (const k of ids) { const b = await A.get(k); if (!b || b === true) throw new Error('noaudio'); blobs.push(b); }
  if (!blobs.length) throw new Error('noaudio');
  if (blobs.reduce((n, b) => n + b.size, 0) > MAX_AUDIO_BYTES) throw new Error('toobig');
  const mimeOf = (b) => String(b.type || 'audio/webm').split(';')[0];
  const once = async (bs) => {
    const audio = []; for (const b of bs) audio.push({ mime: mimeOf(b), base64: await A.b64(b) });
    const { data } = await deps.generate(buildCallRequest('', { today, groups: groups.map((g) => g.name), lang, glossary: deps.glossary || [], audio }), { timing: audioTiming(bs.reduce((n, b) => n + b.size, 0)), keepCut: true }); /* hearing the clip: 75 s per model (more for a long clip), one model at a time; a cut answer is repaired, never asked again */
    return { r: parseCall(data, '', { fromAudio: true, live: x.text }), bytes: bs.reduce((n, b) => n + b.size, 0), mime: mimeOf(bs[0]) };
  };
  try { return await once(blobs); }
  catch (e) { // only a refused container (not a payload or other 400) is worth a conversion
    if (e?.code === 'bad' && A.wav && /mime|format|codec|unsupported|audio/i.test(String(e.msg || ''))) { const w = []; for (const b of blobs) { const c = await A.wav(b); if (!c) throw e; w.push(c); } if (w.reduce((n, b) => n + b.size, 0) <= MAX_AUDIO_BYTES) return await once(w); }
    throw e;
  }
}
async function runTake(id, deps) {
  const own = getTake(id);
  if (!deps.auto && own?.held) patch(id, { held: undefined });
  if (!deps.auto && own?.state === 'failed' && own.retries) patch(id, { retries: 0, retryAt: undefined }); // a tap starts the count again
  if (own && !mine(own)) return own; // another trip is open: nothing is written into the wrong trip; the take waits for its own
  const x = claim(id, deps.now?.());
  if (!x) return getTake(id);
  // every Gemini request of this take can be aborted at once ('Prekini') and reports what it is doing (Šaljem… / Gemini čita… / Probam drugi model… / Čekam N s)
  const ctl = new AbortController(), base = deps.generate; aborts.set(id, ctl);
  const answered = { model: '', calls: 0 }; /* which model gave the answer and how many requests the read cost — shown on the card and in Detalji */
  deps = { ...deps, generate: async (req, o = {}) => { try { const res = await base(req, { ...o, signal: ctl.signal, onStatus: (step, arg) => { steps.set(id, { step, arg, at: Date.now() }); try { deps.onStep?.(id, step, arg); } catch { /* a status line never breaks a read */ } } }); if (res?.model) answered.model = res.model; answered.calls += res?.requests ?? 1; return res; } catch (e) { answered.calls += e?.requests ?? 0; throw e; } } };
  const { generate, groups = [], plan = {}, today = '', create, createMany, lang = 'sr' } = deps;
  const parent = x.parentId ? getTake(x.parentId) : null;
  if (parent && parent.state === 'ready' && parent.noteId && !clipsOf(x).length) return processAddition(x, parent, deps); // a 'Dopuni' with a recording is processed as its own call (the clip is used)
  const hasClips = clipsOf(x).length > 0, useAudio = !!(hasClips && (deps.audio?.on?.() || x.replaces)); // a reprocess has no live words: it always uses the recording
  if (!useAudio && wordCount(x.text) < MIN_WORDS) return patch(id, { state: 'failed', lease: undefined, err: 'short' }); // almost nothing was heard: nothing is sent to Gemini, the planner records again
  try {
    // VB: first the recording (Gemini hears it); if that fails for any reason but "no key" / cancelled, the live dictation text is used at once
    const t0 = Date.now(); let r = null, route = 'text', why = '', bytes = 0, mime = '';
    if (useAudio) {
      try { ({ r, bytes, mime } = await viaAudio(x, deps)); route = 'audio'; }
      catch (e) {
        if (e?.code === 'nokey' || e?.code === 'cancelled') throw e;
        if (['overload', 'minute', 'daily'].includes(e?.code)) throw e; /* Google is busy or the quota is spent: a second request with the live words right away hits the same wall and burns more quota — the clip stays and the take is retried calmly (one request per memo) */
        why = e?.code || e?.message || 'failed';
        if (wordCount(x.text) < MIN_WORDS) throw e; // nothing to fall back on: the real reason is shown, the clip stays for the retry
      }
    }
    if (!r) {
      const { data } = await generate(buildCallRequest(x.text, { today, groups: groups.map((g) => g.name), lang, glossary: deps.glossary || [] }), why ? { timing: FALLBACK_TIMING, keepCut: true } : { keepCut: true }); // after a failed clip the words get the rest of the ~90 s
      r = parseCall(data, x.text);
    }
    { const c0 = getTake(id); if (c0?.dead?.includes(x.run)) return c0; } // this run was stopped by the planner ('Prekini'): whatever it returns later is never written — a slow run that merely outlived its lease is NOT thrown away
    if (useAudio) deps.audio.log?.({ route, fellBack: route === 'text', ...(why ? { why } : {}), ms: Date.now() - t0, bytes, ...(mime ? { mime } : {}), ...(answered.model ? { model: answered.model } : {}), ...(r.transcript ? { txWords: wordCount(r.transcript), lang: 'sr' } : {}) }); // diagnostics only — no label in the UI; of the hidden text only its length (words), its language and the model, never the text
    // nothing the planner said could be confirmed (every line failed its check or the model returned none): NO letter is made — plainly "nothing confirmed", the words and the clip stay for a retry or an addition
    if (!hasLetterLines(r.items) && r.keyPoints?.length) r.items = [...r.items, ...r.keyPoints.map((text) => ({ kind: 'discussed', text, quote: '', check: 'ok', on: true, fromSummary: true }))]; /* every checked item failed but the card has key points the words support: they go into the letter under "discussed" — never the bare frame */
    if (!hasLetterLines(r.items)) { { const c1 = getTake(id); if (!c1 || c1.state !== 'processing') return c1; } if (useAudio) deps.audio.log?.({ route, fellBack: route === 'text', ...(why ? { why } : {}), ms: Date.now() - t0, bytes, ...(mime ? { mime } : {}), ...(answered.model ? { model: answered.model } : {}), empty: true }); return patch(id, { state: 'failed', lease: undefined, err: 'nothing', calls: (getTake(id)?.calls || 0) + answered.calls, errMsg: answered.model ? String(answered.model).slice(0, 60) : undefined, errModel: undefined, retryAt: undefined }); }
    // the note first, and its id written down at once: an interrupted run must not make a second note
    let cur = getTake(id);
    if (!cur) return null; // dismissed meanwhile
    if (cur.state === 'ready') return cur; // another run finished it first
    let noteId = cur.noteId;
    const who = findWho(x.text, deps.people || []); // matched on the device; never sent anywhere
    const gid = x.groupId || (who?.groupId && groups.some((g) => g.id === who.groupId) ? who.groupId : null);
    if (!noteId && (r.summary.trim() || importantOf(r.items).length)) { noteId = create('note', { kind: 'call', text: eMail(r.summary.trim() || importantOf(r.items).map((p) => `• ${p.text}`).join('\n')).slice(0, 3000), who: who?.name || '', groupId: gid || undefined, at: Date.now(), ...(importantOf(r.items).length ? { important: importantOf(r.items) } : {}) }).id; patch(id, { noteId }); }
    cur = getTake(id);
    let taskIds = cur?.taskIds, madeTitles = null;
    if (!taskIds) {
      let picked = r.tasks.filter((t) => t.on && t.title.trim()).slice(0, MAX_TASKS);
      // every VERIFIED promise is a task ("Obećao sam"): the model's own task for the same promise is upgraded, an unmatched promise becomes a task of its own
      const promises = r.items.filter((i) => i.on && i.kind === 'promised' && i.text.trim());
      picked = picked.map((t) => ({ ...t, promise: promises.some((p) => similarTitle(p.text, t.title)) }));
      for (const p of promises) if (picked.length < MAX_TASKS && !picked.some((t) => t.promise && similarTitle(p.text, t.title)) && !picked.some((t) => similarTitle(p.text, t.title))) picked.push({ title: String(p.text).replace(/[.!]+$/, '').trim(), promise: true });
      if (!picked.length) picked = tasksFromItems(r.items, Math.min(3, MAX_TASKS), lang, ['toConfirm']); // a thing to confirm that was said is never left as only a line in the mejl
      const forWho = String(r.spoken?.name || who?.name || '').slice(0, 80);
      madeTitles = picked.map((t) => t.title.trim());
      taskIds = picked.length ? createMany(picked.map((t) => ({ type: 'task', title: t.title.trim().slice(0, 200), due: t.due || undefined, groupId: matchGroup(t.group, groups)?.id || gid || undefined, noteId, source: t.promise ? 'promise' : 'ai', ...(t.promise && forWho ? { who: forWho } : {}) }))).map((t) => t.id) : [];
      patch(id, { taskIds });
    }
    const hook = safeHook(r.hook, { names: [...(deps.people || []).map((p) => p.name), ...(deps.guardNames?.() || [])], block: r.items.filter((i) => i.kind === 'important').map((i) => i.text) }); /* FU.2: what the planner said the call was about / the one thing to confirm — only what the privacy guard lets through */
    const letter = makeLetter(r.items, { lang, topic: groups.find((g) => g.id === gid)?.name || '', hook }); // the subject names the call's topic (or the school / group when it is known)
    if (getTake(id)?.state === 'ready') return getTake(id);
    const done = patch(id, { replaces: undefined, ...(hasHook(hook) ? { hook } : {}), ...(answered.model ? { model: answered.model } : {}), calls: (getTake(id)?.calls || 0) + answered.calls, run: undefined, dead: undefined, state: 'ready', audioIds: undefined, audioId: undefined, text: '', lease: undefined, err: undefined, errMsg: undefined, errAt: undefined, errModel: undefined, letter, summary: r.summary.slice(0, 3000), doneAt: Date.now(), nTasks: taskIds.length, checkItems: r.items.filter((i) => !i.on && i.kind !== 'important').slice(0, 8).map((i) => ({ kind: i.kind, text: String(i.text).slice(0, 140) })), ...(importantOf(r.items).length ? { important: importantOf(r.items) } : {}), who: who?.name || '', spoken: r.spoken?.name ? r.spoken : undefined, card: { brief: r.brief, obstacles: r.obstacles, budget: r.budget, dates: r.dates }, taskTitles: madeTitles ?? cur?.taskTitles ?? r.tasks.filter((t) => t.on && t.title.trim()).map((t) => t.title.trim()), items: r.items.filter((i) => i.on).map((i) => ({ kind: i.kind, text: i.text, on: true })), nOff: r.items.filter((i) => !i.on).length + r.tasks.filter((t) => !t.on).length });
    { const tx = r.transcript || (x.fromTranscript ? x.text : ''); if (noteId && tx && deps.text?.on?.()) Promise.resolve(deps.text.keep(noteId, tx, { trip: x.tripId })).catch(() => {}); } /* a read from the hidden text keeps that text for the new note too */ // MI.15 r3: the cleaned text of the call, on this phone only (audio route only; policy in transcripts.js)
    const clips = clipsOf(x); // the notes exist: the clips go to the planner's own Drive (VA) when that is on and connected, else they are no longer needed on this device
    if (!clips.length || !deps.audio?.keep?.(clips, { tripId: x.tripId, takeId: x.id })) clips.forEach((k) => deps.audio?.del?.(k));
    else patch(id, { kept: true }); // the recording is kept in the planner's Drive: "Obradi ponovo iz snimka" is offered
    // "Obradi ponovo iz snimka": this take REPLACES an earlier call — only now that the new one is ready do the old note, its tasks, the old take and its recording go
    const old = x.replaces ? getTake(x.replaces) : null;
    if (old && old.state === 'ready') {
      const oldNote = old.noteId ? deps.getNote?.(old.noteId) : null, gone = [old.noteId, ...(old.taskIds || [])].filter(Boolean); if (gone.length) deps.removeMany?.(gone); if (old.noteId) Promise.resolve(deps.text?.drop?.(old.noteId)).catch(() => {}); /* the replaced note's hidden text goes with it */
      const carry = { ...(old.contactId ? { contactId: old.contactId } : {}), ...(old.noContact ? { noContact: true } : {}), ...(old.sentAny ? { sent: old.sent, sentAny: true, sentUpTo: old.sentUpTo } : {}) }; // who it was with and what already went out stay known
      const nid = getTake(id)?.noteId; if (old.contactId && nid) deps.update?.(nid, { contactId: old.contactId, who: String(oldNote?.who || old.who || '').slice(0, 80) });
      if (Object.keys(carry).length) patch(id, { ...carry, ...(old.who && !getTake(id)?.who ? { who: old.who } : {}) });
      if (getTake(id)?.kept) dismissTake(old.id); else write(read().filter((y) => y.id !== old.id)); // the old recording goes only when the new one is kept; else it stays (it may be the only copy)
    }
    return getTake(id) || done;
  } catch (e) {
    if (getTake(id)?.state !== 'processing') return getTake(id); // a late run must never overwrite a take that finished or was dismissed
    if (e?.code === 'nokey') return patch(id, { state: 'recorded', lease: undefined, err: 'nokey' });
    if (e?.code === 'cancelled') return patch(id, { state: 'recorded', lease: undefined });
    const code = e instanceof GeminiError ? e.code : 'ai', n = (getTake(id)?.retries || 0) + 1;
    const dropped = code === 'network' && !e.offline, sched = dropped ? BACKOFF_DROP_MIN : BACKOFF_MIN;
    const nowT = deps.now?.() ?? Date.now();
    /* automatic retries are capped per take per day (a stuck memo must not spend the free quota all day): every automatic run counts, a tap on "Pokušaj ponovo" does not and starts the day's count over */
    const dayK = new Date(nowT).toDateString(), prevAuto = getTake(id)?.autoDay?.d === dayK ? getTake(id).autoDay.n : 0, autoDay = deps.auto ? { d: dayK, n: prevAuto + 1 } : undefined, capped = (autoDay?.n ?? 0) >= AUTO_PER_DAY;
    const retryAt = capped ? undefined : code === 'minute' && e.retryMs && n <= 3 ? nowT + Math.min(Math.max(e.retryMs + 5000, 30_000), 600_000) // quota: after the delay Google named
      : TRANSIENT.includes(code) && n <= sched.length ? nowT + sched[n - 1] * 60_000 : undefined;
    return patch(id, { state: 'failed', lease: undefined, retries: n, ...(autoDay ? { autoDay } : deps.auto ? {} : { autoDay: undefined }), calls: (getTake(id)?.calls || 0) + answered.calls, retryAt, err: code, errAt: e?.resetAt || undefined, errModel: e?.model || undefined, offline: dropped ? false : (code === 'network' ? true : undefined), errMsg: e instanceof GeminiError ? (e.detail ? String(e.detail).slice(0, 120) : undefined) : String(e?.message || e).slice(0, 120) });
  }
}

/**
 * 'Dodaj još' AFTER processing: the later take is merged into the same note. The model gets the earlier summary and task titles and returns only what is
 * NEW or CONTRADICTS; the device checks quotes, drops tasks that already exist (folded title), appends the addition to the note marked 'Dodato', and
 * marks a contradiction 'proveri'. The earlier summary is never deleted. Letter: not sent yet → a NEW letter with everything REPLACES the old draft;
 * already marked sent → a short 'dopuna' with only the new items.
 */
async function processAddition(x, parent0, deps) {
  const { generate, groups = [], today = '', createMany, update, getNote, plan = {}, lang = 'sr' } = deps, id = x.id;
  const standalone = (extra = {}) => patch(id, { state: 'recorded', lease: undefined, parentId: undefined, queued: undefined, ...extra }); // the words stay as an ordinary take
  const busy = (p) => p.merging && p.merging !== id && (p.mergeLease || 0) > Date.now();
  if (busy(parent0)) return patch(id, { state: 'recorded', lease: undefined, queued: true }); // another addition is being merged — this one waits its turn (never lost)
  patch(parent0.id, { merging: id, mergeLease: Date.now() + LEASE_MS });
  const release = () => { if (getTake(parent0.id)?.merging === id) patch(parent0.id, { merging: undefined, mergeLease: undefined }); };
  try {
    const { data } = await generate(buildCallRequest(x.text, { today, groups: groups.map((g) => g.name), lang, glossary: deps.glossary || [], before: { summary: parent0.summary, tasks: parent0.taskTitles || [] } }), { keepCut: true });
    { const c0 = getTake(id); if (c0?.state === 'failed' && c0.err === 'interrupted') return c0; } // 'Prekini' during the wait: the late answer changes nothing
    const r = parseCall(data, x.text);
    if (!getTake(id)) return null;
    const parent = getTake(parent0.id); // read again AFTER the wait: it may have been undone, dismissed or marked sent meanwhile
    if (!parent || parent.state !== 'ready' || !getNote?.(parent.noteId)) return standalone();
    const T = DICTS[lang] || DICTS.sr;
    const have = new Set((parent.taskTitles || []).map((t) => fold(t)));
    const room = Math.max(0, 2 * MAX_TASKS - (parent.taskIds || []).length);
    const fresh = r.tasks.filter((t) => t.on && t.title.trim() && !have.has(fold(t.title))).slice(0, room);
    const lines = [...r.summary.split('\n').map((l) => l.trim()).filter(Boolean), ...r.contradicts.map((c) => `• ${T['rc.check']} ${c.text}`)];
    const note = getNote(parent.noteId);
    if (lines.length && !(parent.mergedFrom || []).includes(id)) { // the new block always fits: the EARLIER text makes room, not the addition
      const block = `\n\n— ${T['rc.added']} ${today || ''}:\n${lines.join('\n')}`.slice(0, 1500), base = note.text.length > 3000 - block.length ? `${note.text.slice(0, 3000 - block.length - 1)}…` : note.text;
      update(parent.noteId, { text: base + block });
    }
    const newImp = importantOf(r.items), oldImp = note.important || []; // the addition's important points join the note's and the take's
    const mergedImp = [...oldImp, ...newImp.filter((p) => !oldImp.some((q) => fold(q.text) === fold(p.text)))];
    if (newImp.length) update(parent.noteId, { important: mergedImp });
    const made = fresh.length ? createMany(fresh.map((t) => ({ type: 'task', title: t.title.trim().slice(0, 200), due: t.due || undefined, groupId: matchGroup(t.group, groups)?.id || x.groupId || undefined, noteId: parent.noteId, source: 'ai' }))).map((t) => t.id) : [];
    const fresher = getTake(parent.id) || parent; // and once more right before writing (a tap on 'Označi kao poslato' during the model call counts)
    const items = [...(fresher.items || []), ...r.items.filter((i) => i.on).map((i) => ({ kind: i.kind, text: i.text, on: true }))].slice(-60);
    const sentAny = !!(fresher.sentAny || fresher.sent), kind = sentAny ? 'dopuna' : 'replace';
        const from = fresher.sentUpTo ?? (fresher.items || []).length;
    const newLines = kind === 'dopuna' ? items.slice(from) : items; /* an addition with no verified line of its own keeps the letter that is there: never a bare frame */
    const keep = !hasLetterLines(newLines), letter = keep ? fresher.letter : (kind === 'dopuna' ? makeLetter(newLines, { lang, intro: true, subjectKind: 'dopuna' }) : makeLetter(items, { lang }));
    if (letter && !keep) letter.nCheck += r.contradicts.length;
    const out = patch(parent.id, { summary: String(getNote(parent.noteId)?.text || parent.summary || '').slice(0, 3000), taskIds: [...(fresher.taskIds || []), ...made], taskTitles: [...(fresher.taskTitles || []), ...fresh.map((t) => t.title.trim())], items, ...(keep ? {} : { letter, letterKind: kind }), ...(newImp.length ? { important: mergedImp } : {}), ...(keep ? {} : { sent: false, nudge: undefined, replied: undefined, sentAny, sentUpTo: sentAny ? from : undefined }), added: (fresher.added || 0) + 1, contra: (fresher.contra || 0) + r.contradicts.length, nTasks: (fresher.taskIds || []).length + made.length, mergedFrom: [...(fresher.mergedFrom || []), id], who: fresher.who });
    dismissTake(id);
    return out;
  } catch (e) {
    if (getTake(id)?.state !== 'processing') return getTake(id);
    if (e?.code === 'nokey') return patch(id, { state: 'recorded', lease: undefined, err: 'nokey' });
    if (e?.code === 'cancelled') return patch(id, { state: 'recorded', lease: undefined });
    return patch(id, { state: 'failed', lease: undefined, err: e instanceof GeminiError ? e.code : 'ai' });
  } finally {
    release();
    // an addition that waited behind this one goes next
    const next = read().find((c) => c.parentId === parent0.id && c.state === 'recorded' && c.queued);
    if (next && getTake(parent0.id)?.state === 'ready' && (!deps.canSend || deps.canSend())) await processTake(next.id, deps);
  }
}

/** True when at least one verified line (discussed / important / promised / toConfirm) exists: without one a letter would be the bare frame ("potvrdite da je ovo…" pointing at nothing). */
export const hasLetterLines = (items) => ['discussed', 'important', 'promised', 'toConfirm'].some((k) => itemsOn(items, k).length > 0);

/** The letter from the verified items only. Greeting stays neutral (no guessed vocative); the address is never part of it. */
export function makeLetter(items, { lang = 'sr', greeting = '', notOffer = true, topic = '', intro = false, subjectKind = '', hook = null } = {}) {
  const body = composeBody({ greeting, discussed: itemsOn(items, 'discussed'), promised: itemsOn(items, 'promised'), toConfirm: itemsOn(items, 'toConfirm'), important: itemsOn(items, 'important'), notOffer, intro: intro ? (DICTS[lang]?.['fu.dopuna.intro'] || DICTS.sr['fu.dopuna.intro']) : '', topic: hook?.topic || '', ask: hook?.ask || '' }, lang);
  const subject = hook?.topic && subjectKind !== 'dopuna' ? (DICTS[lang]?.['fu.subjectAbout'] || DICTS.sr['fu.subjectAbout']).replace('{topic}', hook.topic).slice(0, FU_SUBJECT_MAX) : buildSubject(topic, lang, subjectKind);
  return { subject, body, lang, nCheck: items.filter((i) => !i.on).length, left: placeholdersLeft(body).length };
}

/** Undo: remove exactly the note and tasks this take made. → { removed } or null. The row goes with it. */
export function undoTake(id, { removeMany }) {
  const x = getTake(id);
  if (!x || x.state !== 'ready') return null;
  const ids = [x.noteId, ...(x.taskIds || [])].filter(Boolean);
  const gone = ids.length ? removeMany(ids) : [];
  dismissTake(id);
  return { removed: gone, noteId: x.noteId, taskIds: x.taskIds || [], take: x };
}

export const MIN_WORDS = 5;
/** The "talk freely" hint of the recording panel is shown for the first 10 recordings of this device only (user decision 2026-12-01), then hidden. n = finished recordings so far. */
export const HINT_RECORDINGS = 10;
export const showLiveHint = (n) => (Number(n) || 0) < HINT_RECORDINGS;
/** 'Obriši sve kontakte': what was said about the people (name, firm) and the chosen contact leave the device-only takes queue too. The mejl and the summary stay. */
export function eraseTakeContacts() { const l = read(); if (l.some((x) => x.spoken || x.contactId || x.noContact)) write(l.map((x) => ({ ...x, spoken: undefined, contactId: undefined, noContact: undefined }))); }
/* A recording is read by ONE model at a time (user, 2026-12-05, MARLI's rule): no first text within 25 s = stuck → the next model; 30 s without a new chunk = stalled; 75 s per model and ~120 s for the job — and a long clip gets more
   (+15 s per recorded minute beyond the first, at most 150 s per model): the length is estimated from the size (~700 KB a minute of the phone's Opus). No parallel hedge. The live words stay the short fallback. */
export const AUDIO_TIMING = { attempt: 75000, total: 120000, first: 25000, idle: 30000, hedge: 0 }, FALLBACK_TIMING = { attempt: 30000, total: 45000 };
export const audioTiming = (bytes = 0) => { const minutes = Math.max(0, (Number(bytes) || 0) / 700000), attempt = Math.min(150000, Math.max(75000, Math.round(60000 + 15000 * minutes))); return { ...AUDIO_TIMING, attempt, total: Math.max(AUDIO_TIMING.total, attempt + 30000) }; };
export const AUTO_PER_DAY = 6; /* automatic runs of one take per day */
const TRANSIENT = ['timeout', 'overload', 'server', 'minute', 'network'], MAX_NET_TRIES = 8, BACKOFF_MIN = [5, 15, 30], BACKOFF_DROP_MIN = [0.25, 2, 10]; // a request that was cut while the phone is ONLINE (screen locked, tab asleep) is tried again within seconds, not after 5 minutes // slow / busy / offline Gemini: the app retries by itself (about 5, 15 and 30 min; an offline phone also at once when the connection returns), then leaves it to the planner
/** At app start: a clip no take points to (older than an hour — the gap between storing the clip and making the take) is deleted; a take unprocessed for a week gives its clip up (its words stay). */
export async function sweepClips(keys = audioKeys, now = Date.now(), queue = queued) {
  const list = (await keys()) || [], used = new Set([...read().flatMap(clipsOf), ...queue().map((x) => x.id)]); // a clip waiting for its upload to Drive (VA) is still in use
  for (const k of list) { const m = /^clip_([0-9a-z]+?)[0-9a-z]{5}$/.exec(k), ts = m ? parseInt(m[1], 36) : 0; if (!used.has(k) && ts && now - ts > 3600e3) delClip(k); }
  const stale = read().filter((x) => (x.state === 'recorded' || x.state === 'failed') && clipsOf(x).length && now - (x.at || now) > 7 * 864e5);
  if (stale.length) { stale.flatMap(clipsOf).forEach((k) => delClip(k)); write(read().map((x) => (stale.some((s) => s.id === x.id) ? { ...x, audioIds: undefined, audioId: undefined } : x))); }
}
/** What the card and the row may show: the brief and the key points, never a health line (the summary is unchecked text). */
export function cardLines(x) {
  const lines = eMail(String(x?.summary || '')).split('\n').map((l) => l.replace(/^[•\-\s]+/, '').trim()).filter(Boolean);
  const c = x?.card || {}, brief = c.brief ? eMail(c.brief) : lines[0] || '';
  return { brief, points: c.brief ? lines : lines.slice(1) };
}
/** 'Prekini': a running take ends at once as 'failed / interrupted' (its words are kept); a late answer is ignored. */
export const cancelTake = (id) => (getTake(id)?.state === 'processing' ? (() => { const r = patch(id, { state: 'failed', lease: undefined, err: 'interrupted', dead: [...(getTake(id).dead || []), getTake(id).run].filter(Boolean) }) ; aborts.get(id)?.abort(); return r; })() : getTake(id)); // the request itself is aborted too, at once
/** 'Snimi ponovo' on a failed take: it becomes a waiting take again, so the new words are added to the old ones. */
export function reopenTake(id) { const x = getTake(id); return x && x.state === 'failed' ? patch(id, { state: 'recorded', err: undefined, errMsg: undefined, errAt: undefined, errModel: undefined }) : x; }
/** The i18n key of the short reason label for an error code (Detalji): never the raw English code. */
export const codeLabelKey = (c) => (DICTS.sr['rc.code.' + c] ? 'rc.code.' + c : 'rc.code.other');
/** The i18n key and values for the reason a take failed — the real reason, in plain words (limit with its reset time, retired model, overload, bad key…). */
export function failReason(x) {
  const c = x?.err || '';
  if (c === 'short') return { key: 'rc.err.short' };
  if (c === 'nothing') return { key: 'rc.err.nothing' };
  if (c === 'ai') return { key: 'rc.err.ai' };
  if (c === 'interrupted') return { key: 'rc.err.interrupted' };
  if (c === 'network') return x?.offline === false ? (x?.retryAt ? { key: 'rc.err.dropped', min: Math.max(1, Math.round((x.retryAt - Date.now()) / 60000)) } : { key: 'rc.err.droppedEnd' }) : { key: 'rc.err.offline' }; // online but the request was cut: say so, never 'no internet'
  if (c === 'overload') return x?.retryAt ? { key: 'rc.err.overload', min: Math.max(1, Math.round((x.retryAt - Date.now()) / 60000)) } : { key: 'rc.err.overloadEnd' }; // Google said so itself: not the planner's fault, and the text says when it tries again
  if (c === 'minute') return x?.retryAt ? { key: 'rc.err.quota', min: Math.max(1, Math.round((x.retryAt - Date.now()) / 60000)) } : { key: 'rc.err.quotaEnd' };
  if (['timeout', 'server'].includes(c)) return { key: x?.retryAt ? 'rc.err.slow' : 'rc.err.slowEnd' }; // the text only promises a retry that is really scheduled
  return { key: DICTS.sr['gem.e.' + c] ? 'gem.e.' + c : 'gem.e.server', time: x?.errAt, model: x?.errModel };
}
/** The mail link for a ready take: subject + body, and the address only when the planner chose a contact who has one (never from the model). → { url, tooLong }. */
export const takeMail = (x, to = '') => mailtoUrl({ to, subject: x.letter.subject, body: x.letter.body }); /* out:ok — pure builder, every caller passes markLetter() */

/**
 * App opened / came back to the foreground / a timer: process what was waiting. `opened` = the app was just opened → every recorded take goes
 * (the safeguard); otherwise only the ones older than SAFEGUARD_MS. Takes in 'processing' with an expired lease are taken again.
 * → the ids it started (processed one after another, not in parallel).
 */
export async function resumeTakes(deps, { opened = false, online = false, now: at } = {}) {
  const started = [];
  for (const x of read().filter(mine)) {
    const now = at ?? Date.now(); // each take is judged AND claimed on the real clock: a later take in a slow loop never starts with an expired lease
    const stale = x.state === 'processing' && (x.lease || 0) <= now;
    if (deps.canSend && !deps.canSend()) break; // consent withdrawn (or the key removed) while a batch was running: nothing more is sent
    const due = x.state === 'recorded' && !x.held && !deps.busy?.(x.id) && (opened || now - (x.at || 0) >= SAFEGUARD_MS) && !(x.err === 'nokey' && !deps.hasKey?.());
    const dayUsed = x.autoDay?.d === new Date(now).toDateString() ? x.autoDay.n : 0, netBack = online && x.err === 'network' && (x.attempts || 0) < MAX_NET_TRIES && dayUsed < AUTO_PER_DAY, retryDue = x.state === 'failed' && (netBack || (x.retryAt && x.retryAt <= now)); // one owner of the retries: the schedule (5/15/30 min) or 'online' — opening the app, hiding and showing the page never start another run while one is waiting; // coming back online retries the offline ones at once, even after the timed retries ran out
    if (retryDue) { started.push(x.id); try { (deps.log || logRoute)({ auto: true, retry: x.retries || 1, attempt: (x.attempts || 0) + 1, take: String(x.id).slice(-4), why: x.err || '', net: !!netBack }); } catch { /* diagnostics only */ } await processTake(x.id, { ...deps, auto: true, now: () => at ?? Date.now() }); continue; }
    if (stale && !opened) { patch(x.id, { state: 'failed', lease: undefined, err: 'interrupted' }); continue; } // the app has been open the whole time: that run is gone — say so, never an endless 'Obrađujem…'
    if (stale || due) { started.push(x.id); await processTake(x.id, { ...deps, auto: true, now: () => at ?? Date.now() }); }
  }
  return started;
}
