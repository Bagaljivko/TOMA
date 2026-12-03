// VA — the planner's recordings are kept in the planner's OWN Google Drive (TOMA/Snimci, scope drive.file) until the trip is archived.
//  • After the notes exist, a clip is no longer deleted but queued here (device-only, localStorage via `local`; the audio itself stays in the audio store).
//  • uploadPending(): one clip at a time → resumable upload → only after Drive confirms, the phone copy is deleted. Failures are quiet and retried later.
//  • Drive is the record of what was kept: every file carries appProperties { trip, take }, so archiving a trip / erasing a take trashes them from ANY device.
//    A trash job that cannot run now (offline) waits in `rec-trash`.
//  • Never shared by link: nothing in this file (or the drive calls it makes) touches sharing — tests/recs.test.mjs checks that.
import { local, audioGet, audioDel, getAny, isSample } from './store.js';

const Q = 'rec-queue', T = 'rec-trash', FOLDER_KEY = 'rec-folder';
export const SNIMCI = 'Snimci';
export const keepOn = (store = local) => store.get('keep-rec', true) !== false; // ON by default, effective only with Drive connected
export const setKeep = (on, store = local) => store.set('keep-rec', !!on);

const read = (k, store = local) => { const v = store.get(k, []); return Array.isArray(v) ? v : []; };
const write = (k, v, store = local) => store.set(k, v);
export const queued = (store = local) => read(Q, store);
// Whose Drive this is: a clip or a trash job belongs to the account that was signed in when it was made (set once from main.js). A different account never receives it.
let acctFn = () => ''; export const setAccountFn = (f) => { acctFn = f || (() => ''); };
const tripIsDone = (id) => { const p = getAny(id); return !p || !!p.archived || isSample(p); }; // deleted (here or by sync), archived, or a SAMPLE trip (device-only): nothing is kept in Drive for it

/** Queue these clips (already in the audio store) for the upload. Returns how many were queued; 0 when keeping is off. */
export function keepClips(keys, { tripId, takeId, now = Date.now(), store = local, done = tripIsDone, acct = acctFn() } = {}) {
  if (!keepOn(store) || !keys?.length || !tripId || done(tripId)) return 0; // a late take of an archived trip keeps nothing
  const have = new Set(read(Q, store).map((x) => x.id)), add = keys.filter((k) => !have.has(k)).map((id, i) => ({ id, tripId, takeId: takeId || '', acct, at: now, n: i + 1, tries: 0 }));
  if (add.length) write(Q, [...read(Q, store), ...add], store);
  return add.length;
}

let running = false, liveDeps = null;
/** For the screens: the recording of a take through the live Drive connection (see recordingFor). */
export const fetchRecording = (takeId) => recordingFor(takeId, liveDeps || {});
const BACKOFF = [60e3, 5 * 60e3, 30 * 60e3]; // ms; after a real failure of that clip
const stampName = (e) => { const d = new Date(e.at), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}_${e.n || 1}.audio`; };

/**
 * deps: { drive, ready(): boolean (signed in, Drive connected, online, not demo), get = audioGet, del = audioDel, now, store }
 * Resolves { sent, left }. Never throws.
 */
export async function uploadPending(deps) {
  const store = deps.store || local, get = deps.get || audioGet, del = deps.del || audioDel, now = deps.now ? deps.now() : Date.now();
  let sent = 0;
  if (!deps.ready?.()) return { sent, left: read(Q, store).length };
  if (running) return { sent, left: read(Q, store).length }; // one run at a time in this tab (startRecs adds a lock across tabs)
  running = true;
  try {
    if (!keepOn(store)) { // switched off while clips were waiting: nothing goes to Drive, the phone copies are deleted
      const all = read(Q, store); write(Q, [], store); for (const x of all) { try { await del(x.id); } catch { /* swept later */ } }
      return { sent, left: 0 };
    }
    const me = (deps.acct || acctFn)(), done = deps.tripDone || tripIsDone;
    let fid = (store.get(FOLDER_KEY, null) || {}).acct === me ? store.get(FOLDER_KEY).id : '';
    const folder = async (fresh) => { if (fresh || !fid) { fid = await deps.drive.subfolder(await deps.drive.folder(), SNIMCI); store.set(FOLDER_KEY, { acct: me, id: fid }); } return fid; };
    for (const e of read(Q, store).slice()) {
      if (e.acct && me && e.acct !== me) continue; // made under another account: never goes to this one's Drive
      if (done(e.tripId)) { // the trip was archived or deleted meanwhile (here or on another device): do not keep it, and trash anything already kept
        write(Q, read(Q, store).filter((x) => x.id !== e.id), store); try { await del(e.id); } catch { /* swept later */ }
        const jobs = read(T, store); if (!jobs.some((j) => j.key === 'trip' && j.value === e.tripId)) write(T, [...jobs, { key: 'trip', value: e.tripId, acct: e.acct || me }], store);
        continue;
      }
      if (e.next && e.next > now) continue;
      let blob = null;
      try { blob = await get(e.id); } catch { blob = null; }
      if (!blob) { write(Q, read(Q, store).filter((x) => x.id !== e.id), store); continue; } // the clip is gone (erased or swept): nothing to send
      try {
        let id;
        try { id = await deps.drive.upload(await folder(false), stampName(e), blob, { trip: e.tripId, take: e.takeId }); }
        catch (err) { if (err?.status !== 404) throw err; id = await deps.drive.upload(await folder(true), stampName(e), blob, { trip: e.tripId, take: e.takeId }); } // the folder was deleted in Drive
        write(Q, read(Q, store).filter((x) => x.id !== e.id), store);
        try { await del(e.id); } catch { /* the queue entry is gone; a stray clip is swept later */ } // Drive has it: the phone copy goes
        sent++;
      } catch (err) {
        if (err?.code === 'network' || err?.code === 'timeout' || err?.status === 401 || err?.status === 403 || err?.code === 'rate') break; // not this clip's fault: stop quietly, try later
        const tries = (e.tries || 0) + 1;
        write(Q, read(Q, store).map((x) => (x.id === e.id ? { ...x, tries, next: now + BACKOFF[Math.min(tries - 1, BACKOFF.length - 1)] } : x)), store);
      }
    }
  } catch { /* folder lookup failed (offline / signed out): try later */ } finally { running = false; }
  return { sent, left: read(Q, store).length };
}

/** Trash the Drive copies of a trip ({ trip }) or a take ({ take }) and drop what still waits on this device. Safe to call anywhere; the Drive part runs when it can. */
export async function eraseRecs({ trip, take }, deps = {}) {
  const store = deps.store || local, del = deps.del || audioDel, key = trip ? 'trip' : 'take', value = trip || take;
  if (!value) return;
  const mine = read(Q, store).filter((x) => (trip ? x.tripId === trip : x.takeId === take));
  if (mine.length) { const gone = new Set(mine.map((x) => x.id)); write(Q, read(Q, store).filter((x) => !gone.has(x.id)), store); for (const x of mine) { try { await del(x.id); } catch { /* swept later */ } } }
  const jobs = read(T, store); if (!jobs.some((j) => j.key === key && j.value === value)) write(T, [...jobs, { key, value, acct: (deps.acct || acctFn)() }], store);
  if (deps.ready) await runTrash(deps); else nudgeRecs(); // no live Drive here (called from the app): the runner picks the job up now
}

/** Work off the waiting trash jobs (after an erase, on start, when the network is back). */
export async function runTrash(deps = {}) {
  const store = deps.store || local;
  if (!deps.ready?.() || !read(T, store).length) return 0;
  let done = 0;
  const me = (deps.acct || acctFn)();
  for (const j of read(T, store).slice()) {
    if (j.acct && me && j.acct !== me) continue; // that account's files are trashed when that account is signed in again
    try {
      for (const id of await deps.drive.findRecs(j.key, j.value)) await deps.drive.trash(id);
      write(T, read(T, store).filter((x) => !(x.key === j.key && x.value === j.value)), store); done++;
    } catch { break; } // try again later
  }
  return done;
}

const withLock = (fn) => (globalThis.navigator?.locks ? globalThis.navigator.locks.request('toma-recs', { ifAvailable: true }, (l) => (l ? fn() : null)) : fn()); // another tab already uploads: skip
/** The recording(s) of a take, for "Obradi ponovo iz snimka": the clips still waiting on this phone, else the copies in the planner's own Drive (found by their take id), in order. → [Blob…] (empty when there is none). */
export async function recordingFor(takeId, deps = {}) {
  const store = deps.store || local, get = deps.get || audioGet, queuedOf = read(Q, store).filter((x) => x.takeId === takeId).sort((a, b) => (a.n || 0) - (b.n || 0)), waiting = [], sent = [];
  for (const e of queuedOf) { try { const b = await get(e.id); if (b) waiting.push(b); } catch { /* next */ } }
  const live = !!(deps.ready?.() && deps.drive);
  if (live) { try { for (const id of await deps.drive.findRecs('take', takeId)) sent.push(await deps.drive.download(id)); } catch { return []; } } // the clips already sent come first, then the ones still waiting: a half-uploaded call is never rebuilt from a part
  else if (queuedOf.length && (queuedOf[0].n || 1) > 1) return []; // clips before these have gone to Drive and cannot be read now: not a part of the call
  return [...sent, ...waiting];
}

/** Wire the real thing: called once from main.js. Runs now, when the network returns, when the planner signs in, and after a clip is queued. */
export function startRecs({ makeDrive, ready, acct, ev = globalThis.addEventListener?.bind(globalThis), setTimer = globalThis.setTimeout }) {
  let busy = false, again = false;
  if (acct) setAccountFn(acct);
  const deps = { get drive() { return (deps._d ||= makeDrive()); }, ready };
  async function run() {
    if (busy) { again = true; return; }
    busy = true;
    try { await withLock(async () => { await runTrash(deps); await uploadPending(deps); }); } finally { busy = false; if (again) { again = false; setTimer(run, 1000); } }
  }
  ev?.('online', run); ev?.('toma-recs', run);
  setTimer(run, 8000);
  deps.run = run;
  liveDeps = deps;
  globalThis.__tomaRecs = deps;
  return run;
}
/** Ask the runner to look again (after a clip was queued). */
export const nudgeRecs = () => { try { globalThis.dispatchEvent?.(new Event('toma-recs')); } catch { /* no window */ } };
