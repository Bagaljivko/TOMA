// TOMA storage layer — the ONLY module that reads or writes app data.
//
// Every record (vehicle, group, passenger, place, route, hotel, room type, room, rule, import…) is one object:
//   { id, type, createdAt, createdBy, updatedAt, updatedBy, rev, deleted?, ...fields }
//   • createdBy / updatedBy — user id of the team member (today: the single local planner; later: Google account)
//   • updatedAt — ms timestamp, for display ("changed 5 min ago by Ana")
//   • rev — hybrid logical clock "000001765000000000:0003:<device>": totally ordered across devices, used by sync
//   • deleted — tombstone (kept so a delete on one device wins over an old copy on another)
//
// Data lives on the device (IndexedDB "toma"), is loaded into memory at start (it is small: fleets, groups,
// passengers, rooms, plans) and every write is queued in the "outbox" for sync.js. Views never touch IndexedDB.
import { NS } from './config.js';
import { upgradeSeed } from './seedupgrade.js';
import { recordsToCopy, wasInSample, oldSyncKeys } from './samplemigrate.js';
import { UNSCOPED, REF_KEYS, STARTER_REV, tripsOf, nextOrder, ownerOf, refOwner, context, pickCurrent, allowedInArchive } from './trips.js';

// ONE space on each device (SM, "sample as data"): the planner's data. The sample agency ("Primer") is ordinary records of that space carrying `sample: true`:
// switched on = they are inserted through this file, switched off = exactly those records (and their kept audio / text) are deleted. They stay on THIS device:
// a sample record is never queued for upload (persist), never in `mine()` / `outbox()`, and the tombstone of one carries the flag. Every feature works on them as on any record.
/** Is the sample switched on (device preference `sample-on`)? A device that never chose follows the old `demo` choice (a new device starts in the sample). */
export const sampleOn = () => { const v = ls.get('sample-on', null); return v === null ? ls.get('demo', true) !== false : v === true; };
export const demoMode = sampleOn; // the old name: "the sample is on" (what the Primer strip, the tour and the settings switch ask)
export const isSample = (r) => !!(r && r.sample === true);
const dbName = () => `${NS}-data`;
const DB_VERSION = 2; // 2: 'mine' — ids of records this device ever changed (sync uploads them)
const cache = new Map();
// ---------------- trips (N9): which trip a record belongs to — rules in trips.js, nothing is rewritten on disk ----------------
let pref; // the trip this TAB looks at: read once from this device's choice, then only changed by setTrip (another tab switching does not move this one)
let memo = null; // { ctx, owner: Map(id → trip id), cur, plans } — rebuilt after any change to the cache
// Per-type index (speed): all(type) walks only that type's records, and keeps the sorted list until one of that type changes.
const byType = new Map(); // type → Map(id → record)
const sortedOf = new Map(); // type → records sorted by order, id (null after a change)
const put = (id, r) => {
  const old = cache.get(id);
  if (old && old.type !== r.type) { byType.get(old.type)?.delete(id); sortedOf.delete(old.type); }
  cache.set(id, r); memo = null; dataVer++;
  let m = byType.get(r.type); if (!m) byType.set(r.type, (m = new Map())); m.set(id, r); sortedOf.delete(r.type);
};
const unput = (id) => { const old = cache.get(id); if (old) { byType.get(old.type)?.delete(id); sortedOf.delete(old.type); } cache.delete(id); memo = null; dataVer++; };
const clearCache = () => { dataVer++; cache.clear(); byType.clear(); sortedOf.clear(); memo = null; };
const ofType = (type) => {
  let a = sortedOf.get(type);
  if (!a) { a = [...(byType.get(type)?.values() || [])].sort((x, y) => (x.order ?? 0) - (y.order ?? 0) || String(x.id).localeCompare(String(y.id))); sortedOf.set(type, a); }
  return a;
};
const M = () => {
  if (!memo) {
    const plans = [...(byType.get('plan')?.values() || [])];
    memo = { plans, ctx: context(plans, (id) => cache.get(id)), owner: new Map(), cur: pickCurrent(plans, (pref ??= ls.get('trip', '')))?.id || '' };
  }
  return memo;
};
const ownerId = (r) => { const m = M(); let o = m.owner.get(r.id); if (o === undefined) { o = ownerOf(r, m.ctx); m.owner.set(r.id, o); } return o; };
export const events = new EventTarget();
// Read log (speed): every record type read since the screen was opened. A store change that touches none of them cannot change what the screen shows,
// so the redraw is skipped. Over-approximate on purpose (event handlers add to it too); '*' = a read that cannot be narrowed.
export const readLog = new Set();
const saw = (t) => { readLog.add(t); };
const guess = (id) => { const k = String(id).split('_')[0], t = k === 'cfg' ? 'config' : Object.keys(PREFIX).find((x) => PREFIX[x] === k); return k === 'sta' ? '*' : t || '*'; }; // 'sta' is both status and staff: unknown. A record that does not exist (yet): its type from the id
const sawGet = (r, id) => { if (r) readLog.add(r.type); else if (id) readLog.add(guess(id)); };
export const resetReads = () => readLog.clear();
let dataVer = 0, prefVer = 0;
/** Changes whenever any record or device preference changes (a screen that was drawn at this stamp is still exactly right). */
export const stampNow = () => `${dataVer}.${prefVer}.${sampleOn()}`;

// ---------------- device + user ----------------
// Device preferences written by the app itself at start-up / in the background that no screen draws from: they do not count as a change (a tab keeps its drawing).
const QUIET = new Set(['device', 'primer-since', 'keep-text']);
const ls = {
  get: (k, d = null) => { try { const v = localStorage.getItem(`${NS}-${k}`); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { if (!QUIET.has(k)) prefVer++; try { localStorage.setItem(`${NS}-${k}`, JSON.stringify(v)); } catch {} },
  del: (k) => { if (!QUIET.has(k)) prefVer++; try { localStorage.removeItem(`${NS}-${k}`); } catch {} },
  keys: (prefix = '') => { try { return Object.keys(localStorage).filter((k) => k.startsWith(`${NS}-${prefix}`)).map((k) => k.slice(NS.length + 1)); } catch { return []; } },
};
/** The one space (kept for callers that name it: sync keys, hosted files). */
export const pageSpace = 'real';
export { ls as local }; // device-only preferences (language, theme, pane widths) — never synced

export function deviceId() {
  let d = ls.get('device');
  if (!d) { d = Math.random().toString(36).slice(2, 8); ls.set('device', d); }
  return d;
}
/** The signed-in team member. Stage 1: one local planner. Later: { id: Google permissionId, name, email, role }. */
export function currentUser() { return { photo: 'img/people/women-26.jpg', ...ls.get('user', { id: 'u-planer', name: 'Ana Jovanović', role: 'planner' }) }; }
export function setCurrentUser(u) { ls.set('user', u); }

// ---------------- hybrid logical clock ----------------
const pad = (n, w) => String(n).padStart(w, '0');
let clock = { l: 0, c: 0 };
export function tick(now = Date.now()) {
  if (now > clock.l) { clock.l = now; clock.c = 0; } else clock.c++;
  return `${pad(clock.l, 16)}:${pad(clock.c, 4)}:${deviceId()}`;
}
/** Receive a remote rev so the local clock never falls behind it. */
export function observe(rev) {
  const [l, c] = String(rev || '').split(':').map(Number);
  if (l > clock.l || (l === clock.l && c > clock.c)) { clock.l = l || 0; clock.c = c || 0; }
}

// ---------------- device-only audio (VB / VA) ----------------
// The planner's own recording of a take, kept on THIS device until it is processed (never synced, never in a link). A separate small IndexedDB so the main
// database's version and migrations are untouched; named with the app's `toma` prefix. Every call fails soft (resolves null / false): audio is an extra, never a requirement.
let audioDbp = null;
export const audioDbName = () => `${NS}-audio`; // v0.59: the sample's recordings never share a store with the real ones (a cut-off real call must not come back as a take inside the sample, or the reverse)
const audioDb = () => (audioDbp ||= new Promise((resolve, reject) => {
  const req = indexedDB.open(audioDbName(), 1);
  req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('clips')) req.result.createObjectStore('clips'); };
  req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
}));
const audioTx = async (mode, fn, read = false) => { try { const db = await audioDb(); return await new Promise((res, rej) => { const tx = db.transaction('clips', mode), r = fn(tx.objectStore('clips')); tx.oncomplete = () => res(read ? (r?.result ?? null) : true); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); }); } catch { return null; } };
export const audioPut = (id, blob) => audioTx('readwrite', (s) => s.put(blob, id));
export const audioGet = (id) => audioTx('readonly', (s) => s.get(id), true); // a missing clip is null, never true
export const audioDel = (id) => audioTx('readwrite', (s) => s.delete(id));
export const audioKeys = () => audioTx('readonly', (s) => s.getAllKeys(), true);

// ---------------- device-only call text (MI.15 release 3) ----------------
// The cleaned transcript of a call, kept on THIS device only (never synced, never in a copy / link / export), hidden behind "Ceo transkript" on the call card.
// Same pattern as the audio store: a separate small IndexedDB, every call fails soft. Key = the note's id; value = { t, at, trip }.
let textDbp = null;
export const textDbName = () => `${NS}-text`; // the sample plan and the real data never share a store (a sweep in one would see none of the other's notes)
const textDb = () => (textDbp ||= new Promise((resolve, reject) => {
  const req = indexedDB.open(textDbName(), 1);
  req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('tx')) req.result.createObjectStore('tx'); };
  req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
}));
const textTx = async (mode, fn, read = false) => { try { const db = await textDb(); return await new Promise((res, rej) => { const tx = db.transaction('tx', mode), r = fn(tx.objectStore('tx')); tx.oncomplete = () => res(read ? (r?.result ?? null) : true); tx.onerror = tx.onabort = () => rej(tx.error); }); } catch { return read ? null : false; } };
export const textPut = (id, rec) => textTx('readwrite', (s) => s.put(rec, id));
export const textGet = (id) => textTx('readonly', (s) => s.get(id), true);
export const textDel = (id) => textTx('readwrite', (s) => s.delete(id));
export const textClear = () => textTx('readwrite', (s) => s.clear());
export const textAll = async () => { const [keys, vals] = await Promise.all([textTx('readonly', (s) => s.getAllKeys(), true), textTx('readonly', (s) => s.getAll(), true)]); return (keys || []).map((id, i) => ({ id, ...(vals?.[i] || {}) })); };

// ---------------- restore points (N9l) ----------------
// Whole-plan snapshots kept on THIS device only (never synced, never in a link, never in Drive): a separate small IndexedDB like the audio and text stores, one per space,
// every call fails soft. Key = snapshot id; value = { id, at, reason, total, counts, sig, bytes, records }. The logic lives in restorepoints.js.
const snapDbs = new Map(); // one connection per space NAME, looked up on every call: a live switch between the sample and the real data can never read or clear the other space's restore points
export const snapDbName = () => `${NS}-snaps`; // one space (SM): the restore points hold the person's data; sample records are left out of them
const snapDb = () => {
  const name = snapDbName();
  if (!snapDbs.has(name)) snapDbs.set(name, new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('snaps')) req.result.createObjectStore('snaps'); };
    req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
  }));
  return snapDbs.get(name);
};
const snapTx = async (mode, fn, read = false) => { try { const db = await snapDb(); return await new Promise((res, rej) => { const tx = db.transaction('snaps', mode), r = fn(tx.objectStore('snaps')); tx.oncomplete = () => res(read ? (r?.result ?? null) : true); tx.onerror = tx.onabort = () => rej(tx.error); }); } catch { return read ? null : false; } };
export const snapPut = (id, rec) => snapTx('readwrite', (s) => s.put(rec, id));
export const snapGet = (id) => snapTx('readonly', (s) => s.get(id), true);
export const snapDel = (id) => snapTx('readwrite', (s) => s.delete(id));
export const snapAll = async () => (await snapTx('readonly', (s) => s.getAll(), true)) || [];
export const snapClear = () => snapTx('readwrite', (s) => s.clear());
/** Put the data back to a snapshot: records that differ are rewritten as NEW versions (so every device follows), records the snapshot does not have are deleted. → how many changed. */
export function restoreTo(records) {
  const by = currentUser().id, want = new Map(records.map((r) => [r.id, r])), out = [];
  const same = (a, b) => { const k = ({ rev, updatedAt, updatedBy, ...r }) => JSON.stringify(Object.keys(r).sort().map((x) => [x, r[x]])); return k(a) === k(b); };
  for (const [id, cur] of cache) {
    if (isSample(cur)) continue; // the sample is device-only and not part of a restore point
    const w = want.get(id);
    if (!w || w.deleted) { if (!cur.deleted) out.push(stamp({ id, type: cur.type, createdAt: cur.createdAt, createdBy: cur.createdBy, deleted: true }, by, false)); }
    else if (cur.deleted ? !cur.erased : !same(cur, w)) out.push(stamp({ ...w }, by, false)); // an ERASED record stays erased (an erase is not a mistake a restore may undo)
  }
  for (const [id, w] of want) if (!cache.has(id) && !w.deleted) out.push(stamp({ ...w }, by, false));
  out.forEach((r) => put(r.id, r));
  JR.steps.length = 0; JR.redo.length = 0; // the undo stack described the state that was just replaced
  if (out.length) { persist(out); emit(out); }
  return out.length;
}

// ---------------- IndexedDB ----------------
let dbp = null;
function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName(), DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('records')) db.createObjectStore('records', { keyPath: 'id' }).createIndex('type', 'type');
      if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox'); // id → rev waiting to be synced
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
      if (!db.objectStoreNames.contains('mine')) {
        const mine = db.createObjectStore('mine');
        // upgrade from v1: everything last written on this device counts as "changed here"
        if (req.transaction.objectStoreNames.contains('records')) {
          const dev = deviceId();
          req.transaction.objectStore('records').openCursor().onsuccess = (e) => { const c = e.target.result; if (!c) return; if (String(c.value.rev || '').endsWith(':' + dev)) mine.put(1, c.value.id); c.continue(); };
        }
      }
    };
    req.onsuccess = () => { const db = req.result; db.onversionchange = () => { db.close(); dbp = null; }; resolve(db); };
    req.onerror = () => reject(req.error);
  });
  return dbp;
}
const done = (tx) => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = tx.onabort = () => rej(tx.error); });
const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

let writing = Promise.resolve();
function persist(recs) {
  writing = writing.then(async () => {
    const db = await open();
    const tx = db.transaction(['records', 'outbox', 'mine'], 'readwrite');
    for (const r of recs) { tx.objectStore('records').put(r); if (isSample(r)) continue; tx.objectStore('outbox').put(r.rev, r.id); tx.objectStore('mine').put(1, r.id); } // a sample record (and the tombstone of one) stays on this device
    await done(tx);
  }).catch((e) => { console.error('store write failed', e); events.dispatchEvent(new CustomEvent('error', { detail: e })); });
  return writing;
}
export const flushed = () => writing;

async function getMeta(key) { const db = await open(); return reqP(db.transaction('meta').objectStore('meta').get(key)); }
async function setMeta(key, val) { const db = await open(); const tx = db.transaction('meta', 'readwrite'); tx.objectStore('meta').put(val, key); await done(tx); }

// ---------------- archive lock (one place: every write of the app comes through here) ----------------
/** Is this write refused because the record's trip is archived? `patch` only matters for the plan itself (restore); `del` = a delete. */
function isShut(type, tripId, patch, del = false) {
  const p = tripId && M().ctx.live.get(tripId);
  if (!p || !p.archived) return false;
  if (type === 'plan') return del || !allowedInArchive('plan', patch);
  return !allowedInArchive(type, null);
}
const f0 = (f) => f.type;
function readonly(type, trip) { events.dispatchEvent(new CustomEvent('readonly', { detail: { type, trip } })); }

// ---------------- public API ----------------
// ---------------- one-time move from the old sample space (SM) ----------------
const idbList = async () => { try { return indexedDB.databases ? (await indexedDB.databases()).map((d) => d.name) : null; } catch { return null; } };
/** Open an OLD database only if it exists (never creates one): by name list when the browser has it, else by opening and cancelling the upgrade a new database would need. */
async function openOld(name, list) {
  if (list && !list.includes(name)) return null;
  return new Promise((resolve) => {
    let fresh = false; const req = indexedDB.open(name);
    req.onupgradeneeded = () => { fresh = true; req.transaction.abort(); };
    req.onsuccess = () => resolve(fresh ? null : req.result); req.onerror = () => resolve(null); req.onblocked = () => resolve(null);
  });
}
const readOld = (db, store) => new Promise((resolve) => { try { const os = db.transaction(store).objectStore(store); const k = os.getAllKeys(), v = os.getAll(); v.onsuccess = () => resolve({ keys: k.result || [], vals: v.result || [] }); v.onerror = () => resolve({ keys: [], vals: [] }); } catch { resolve({ keys: [], vals: [] }); } });
/** Once per device: a device that was in the OLD sample space brings its sample (and what the person did in it) into the single space as `sample: true`; a device that was in real data just forgets the old sample. */
export async function migrateSampleSpace() {
  if (ls.get('sample-migrated', 0)) return 0;
  let copied = 0;
  try {
    const inSample = wasInSample(ls.get('demo', true)), list = await idbList();
    if (ls.get('sample-on', null) === null) { ls.set('sample-on', inSample); ls.set('sample-legacy', inSample); } // one decision, one baseline (the old `demo` preference is followed from here on)
    const old = await openOld(NS, list);
    if (old && inSample) {
      const { vals } = await readOld(old, 'records'), metaK = await readOld(old, 'meta');
      const db = await open(), have = new Set(await reqP(db.transaction('records').objectStore('records').getAllKeys()));
      const recs = recordsToCopy(vals, have);
      if (recs.length) { const tx = db.transaction('records', 'readwrite'); recs.forEach((r) => tx.objectStore('records').put(r)); await done(tx); copied = recs.length; }
      for (const [i, k] of metaK.keys.entries()) if ((k === 'seeded' || k === 'seedVersion') && !(await getMeta(k))) await setMeta(k, metaK.vals[i]);
      // kept recordings / call texts of the old sample: the rows move over (add-if-absent)
      const oa = await openOld(`${NS}-audio-demo`, list); if (oa) { const { keys, vals: bl } = await readOld(oa, 'clips'); for (const [i, k] of keys.entries()) if (!(await audioGet(k))) await audioPut(k, bl[i]); oa.close(); }
      const ot = await openOld(`${NS}-text-demo`, list); if (ot) { const { keys, vals: tx2 } = await readOld(ot, 'tx'); for (const [i, k] of keys.entries()) if (!(await textGet(k))) await textPut(k, tx2[i]); ot.close(); }
    }
    old?.close();
    for (const k of oldSyncKeys(ls.keys('demo-sync-'))) ls.del(k); // the old sample space's sync state (the Drive folder "TOMA – Primer" stays as it is)
    ls.set('sample-migrated', 1); // last: a run cut off half way starts over (every step is add-if-absent)
  } catch (e) { console.error('sample migration failed', e); }
  return copied;
}

/** Load everything into memory. seed() → array of { type, ...fields } used once on a fresh device. */
let seedV = 1;
export async function initStore({ seed, seedVersion = seedV } = {}) {
  seedV = seedVersion; JR.steps.length = 0; JR.redo.length = 0; JR.open = null; // a new store (first start, a reset) has nothing to undo
  await migrateSampleSpace(); // once per device: the old sample space becomes sample records of the one space
  const db = await open();
  const all = await reqP(db.transaction('records').objectStore('records').getAll());
  clearCache();
  for (const r of all) { put(r.id, r); observe(r.rev); }
  // The old switch: a tab still running an older build (or an old test) flips the `demo` preference. A CHANGE of it is followed: false removes the sample, true brings it back.
  const legacy = ls.get('demo', true) !== false, seen = ls.get('sample-legacy', null);
  if (seen === null) { ls.set('sample-legacy', legacy); if (ls.get('sample-on', null) === null) ls.set('sample-on', legacy); } // the first start remembers it
  else if (legacy !== seen) { // (remembered only AFTER it is done: a page cut off half way leaves it for the next start)
    if (!legacy) await removeSample(); else { ls.set('sample-on', true); if (seed) await seedSample(seed); }
    ls.set('sample-legacy', legacy);
  }
  if (!sampleOn() && sampleRecords().length) await removeSample(); // sample records with the sample switched off are strays (an older tab wrote them late): they go
  if (!sampleOn()) seed = null; // the sample is only made while it is switched on
  const sampleSeed = seed && (() => seed().map((r) => ({ ...r, sample: true }))); // every sample record carries the flag (device-only, removed by "Primer: off")
  if (seed && !cache.size && !(await getMeta('seeded'))) {
    await insertMany(sampleSeed(), { by: 'seed' });
    await setMeta('seeded', Date.now());
    await setMeta('seedVersion', seedVersion);
  } else if (seed && (await getMeta('seeded')) && ((await getMeta('seedVersion')) || 0) < seedVersion) {
    // this device has an older sample plan → bring in the new sample (photos, guides, tour…), keeping every edit; only the SAMPLE records are looked at
    const mineSample = new Map([...cache].filter(([, r]) => isSample(r)));
    const { replace, patch, insert } = upgradeSeed(mineSample, sampleSeed());
    const recs = [
      ...replace.map((r) => stamp(r, 'seed', false)),
      ...insert.map((r) => stamp({ ...r }, 'seed', true)),
      ...patch.map(([id, add, by]) => stamp({ ...cache.get(id), ...add }, by, false)),
    ];
    recs.forEach((r) => put(r.id, r));
    if (recs.length) { persist(recs); await writing; }
    await setMeta('seedVersion', seedVersion);
  }
}

/** "Primer: on": the sample agency as ordinary records of this space, each marked `sample: true` (device-only). A record whose id already exists is left alone (real data is never overwritten). */
export async function seedSample(seed, { version = seedV } = {}) {
  await writing;
  const list = seed().filter((r) => !cache.get(r.id)).map((r) => ({ ...r, sample: true }));
  if (list.length) insertMany(list, { by: 'seed' });
  await writing;
  await setMeta('seeded', Date.now()); await setMeta('seedVersion', version);
  ls.set('sample-on', true);
  return list.length;
}
/** The records of the sample (including tombstones of deleted sample records) and how many of them were made or edited by the person. */
export const sampleRecords = () => [...cache.values()].filter(isSample);
export const sampleEdits = () => sampleRecords().filter((r) => !r.deleted && r.updatedBy !== 'seed').length;
/** "Primer: off": delete exactly the records marked `sample: true` for good (no tombstone, so nothing is ever synced), with their kept audio and call text. Everything else is untouched. */
export async function removeSample() {
  await writing;
  const recs = sampleRecords(), ids = recs.map((r) => r.id);
  const kept = new Set(ids);
  if (ids.length) {
    const db = await open(), tx = db.transaction(['records', 'outbox', 'mine'], 'readwrite');
    for (const id of ids) ['records', 'outbox', 'mine'].forEach((st) => tx.objectStore(st).delete(id));
    await done(tx);
    ids.forEach((id) => unput(id));
  }
  // kept clips / call texts of a sample take or note: the records are gone, so are their rows (the keys are the take / note ids)
  try { for (const k of (await audioKeys()) || []) if (kept.has(k) || kept.has(String(k).replace(/^clip_/, ''))) await audioDel(k); } catch { /* audio is an extra */ }
  try { for (const x of (await textAll()) || []) if (kept.has(x.id) || (x.trip && kept.has(x.trip))) await textDel(x.id); } catch { /* text is an extra */ }
  JR.steps.length = 0; JR.redo.length = 0; JR.open = null; // the undo journal may name records that are gone
  await setMeta('seeded', 0); await setMeta('seedVersion', 0);
  ls.set('sample-on', false);
  events.dispatchEvent(new CustomEvent('change', { detail: { ids, types: ['*'] } }));
  return ids.length;
}

const PREFIX = { vehicle: 'veh', group: 'grp', passenger: 'pax', place: 'plc', route: 'rte', hotel: 'htl', roomType: 'rty', room: 'rm', rule: 'rul', payment: 'pay', note: 'not', task: 'tsk', comm: 'com', status: 'sta', import: 'imp', plan: 'pln' };
export function newId(type) { return `${PREFIX[type] || type.slice(0, 3)}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`; }

function stamp(rec, by, isNew) {
  const now = Date.now();
  if (isNew) { rec.createdAt = rec.createdAt || now; rec.createdBy = rec.createdBy || by; }
  rec.updatedAt = now; rec.updatedBy = by;
  rec.rev = by === 'seed' ? `${pad(1, 16)}:0000:seed` : tick(now); // v0.60: a sample record nobody touched is the OLDEST version of itself, so a device that seeds later can never overwrite another device's edit or deletion when the sample syncs
  return rec;
}
// ---- one undo stack for the whole app (desktop Ctrl+Z / Ctrl+Shift+Z): the planner's own edits of the open trip, grouped per turn of the event loop
const JR = { steps: [], redo: [], open: null, replay: false };
function jot(before) {
  if (JR.replay || !before.length) return;
  const trip = M().cur, mine = before.filter((b) => { const r = b.prev || cache.get(b.id); return r && r.type !== 'plan' && !UNSCOPED.includes(r.type); });
  if (!mine.length) return;
  if (!JR.open) { JR.open = { trip, list: [] }; JR.steps.push(JR.open); JR.redo.length = 0; if (JR.steps.length > 60) JR.steps.shift(); setTimeout(() => { JR.open = null; }, 0); }
  JR.open.list.push(...mine);
}
function replayStep(step, into) {
  JR.replay = true;
  try {
    const inverse = [];
    for (const { id, prev, keys } of [...step.list].reverse()) {
      const cur = cache.get(id), live = cur && !cur.deleted ? cur : null;
      inverse.push({ id, prev: live, keys });
      if (!prev) { if (live) remove(id); }
      else if (!live) restore([prev]);
      else { // only what this step changed goes back: a field that arrived from another device meanwhile stays
        const ks = keys || [...new Set([...Object.keys(prev), ...Object.keys(live)])], patch = {};
        for (const k of ks) patch[k] = k in prev ? prev[k] : undefined;
        updateMany([[id, patch]]);
      }
    }
    into.push({ trip: step.trip, list: inverse.reverse() });
  } finally { JR.replay = false; }
}
/** Undo / redo the last change of the open trip. Returns false when there is nothing to do. */
export function undoStep() { const s = JR.steps.pop(); if (!s) return false; if (s.trip !== M().cur) { JR.steps.length = 0; return false; } JR.open = null; replayStep(s, JR.redo); return true; }
export function redoStep() { const s = JR.redo.pop(); if (!s || s.trip !== M().cur) return false; JR.open = null; replayStep(s, JR.steps); return true; }
export const undoDepth = () => JR.steps.length;
/** Run changes that are not the planner's own (the orphan sweep after a remote change): they never become an undo step. */
export function quiet(fn) { const was = JR.replay; JR.replay = true; try { return fn(); } finally { JR.replay = was; } }
/** A toast's 'Poništi' for an action that was just made: takes the journal step back when it is the last one (so Ctrl+Z does not redo it), else returns false and the caller undoes by hand. */
export function undoTop(ids) { const s = JR.steps.at(-1); if (!s || !ids.every((id) => s.list.some((x) => x.id === id))) return false; return undoStep(); }
function emit(recs, remote = false) {
  events.dispatchEvent(new CustomEvent('change', { detail: { ids: recs.map((r) => r.id), types: [...new Set(recs.map((r) => r.type))], remote } }));
}

/** A record of the current trip (or an agency / device record). A record of another trip is "not found" here, so a stale link or Back never shows it. */
export const get = (id) => { const r = cache.get(id); sawGet(r, id); return r && !r.deleted && (UNSCOPED.includes(r.type) || ownerId(r) === M().cur) ? r : null; };
/** Any record of any trip (sweeps, sync-side checks). */
export const getAny = (id) => { const r = cache.get(id); sawGet(r, id); return r && !r.deleted ? r : null; };
/** Records of the CURRENT trip (agency / device types are shared). 'plan' answers with the current trip only, so every `all('plan')[0]` keeps meaning "this trip". */
export function all(type, filter) {
  const out = [], m = M(), shared = UNSCOPED.includes(type); saw(type); saw('plan');
  if (type === 'plan') { const c = m.cur && cache.get(m.cur); return c && !c.deleted && (!filter || filter(c)) ? [c] : []; }
  for (const r of ofType(type)) if (!r.deleted && (shared || ownerId(r) === m.cur) && (!filter || filter(r))) out.push(r);
  return out;
}

export function create(type, fields = {}) { return insertMany([{ ...fields, type }])[0]; }
/** Many new records as one write and one change event (opening a planner copy). Each keeps its id; the store stamps the rest. */
export function createMany(list) { return list.length ? insertMany(list.map((r) => { const { rev, createdAt, createdBy, updatedAt, updatedBy, deleted, ...f } = r; return f; })) : []; }
/** D1: a record made INSIDE a sample trip, group or traveler is part of the sample (Primer tag, removed with it, never synced). A new top-level trip or group stays real; agency / device records stay real. */
const inSample = (f, pid) => {
  if (f.sample === true || UNSCOPED.includes(f.type) || f.type === 'plan') return false;
  if (pid && isSample(cache.get(pid))) return true;
  return REF_KEYS.some((k) => f[k] && isSample(cache.get(f[k])));
};
function insertMany(list, { by = currentUser().id } = {}) {
  const cur = by === 'seed' ? '' : M().cur;
  // the trip of a new record: the one it names, else its parent's (Back after a switch, a second tab), else the open one
  const tripFor = (f) => (UNSCOPED.includes(f.type) ? '' : f.planId || refOwner(f, M().ctx) || cur);
  if (cur) { // a refused write (archived trip) gives back unsaved copies, so a caller never crashes on a missing record
    const shut = list.filter((f) => f.type !== 'plan' && isShut(f.type, tripFor(f), null));
    if (shut.length) { readonly(f0(shut[0]), cur); return list.map((f) => ({ ...f, id: f.id || newId(f.type) })); }
  }
  const recs = list.map((f) => { const pid = cur ? tripFor(f) : ''; return stamp({ ...f, id: f.id || newId(f.type), ...(pid && !f.planId ? { planId: pid } : {}), ...(inSample(f, pid) ? { sample: true } : {}) }, by, true); });
  recs.push(...adoptStarter(recs.filter((r) => r.type !== 'plan' && !UNSCOPED.includes(r.type)).map((r) => r.planId))); // the first thing put into a starter plan queues it (with its oldest revision) so it travels with that
  recs.forEach((r) => put(r.id, r));
  persist(recs); emit(recs); if (by !== 'seed') jot(recs.map((r) => ({ id: r.id, prev: null }))); // the sample plan is not the planner's edit
  return recs;
}
/** A refused change (archived trip) gives back the record as it is, so a caller never crashes on `undefined`. */
/**
 * A starter plan (see createStarter) that now holds something: it is queued for upload so the plan travels with what was put into it — but it KEEPS the
 * oldest revision, so a plan that already exists in Drive under the same id still wins the merge, and the new records simply join it. An explicit edit of the plan
 * itself (rename, dates, archive) stamps a normal revision: that is the planner's own newer intent.
 */
function adoptStarter(tripIds) {
  const out = [];
  for (const id of new Set(tripIds)) { const p = id && cache.get(id); if (p && !p.deleted && p.rev === STARTER_REV && !p.adopted) out.push({ ...p, adopted: 1 }); }
  return out;
}
/** Write records to this device's database only: not queued for upload, not in the 'changed here' list (a starter plan, its local tombstone). */
function persistQuiet(recs) {
  writing = writing.then(async () => { const db = await open(); const tx = db.transaction('records', 'readwrite'); recs.forEach((r) => tx.objectStore('records').put(r)); await done(tx); })
    .catch((e) => { console.error('store write failed', e); events.dispatchEvent(new CustomEvent('error', { detail: e })); });
}
/** Deleting a starter plan nobody has put anything into stays on this device: no tombstone travels, so it can never delete a real plan with the same id. */
const quietGone = (cur) => cur.rev === STARTER_REV && !cur.adopted;
/**
 * The empty plan a device makes for itself when it has none ('Moj plan'). It carries the oldest possible revision and is NOT queued for upload:
 * a plan that already exists in Drive (an older revision than a fresh device's, which is what used to wipe it on the first sync) always wins the merge,
 * and nothing empty is ever pushed. The first record put into it (or an edit of the plan itself) stamps it as a real, uploaded plan. (N9h)
 */
export function createStarter(fields = {}) {
  const rec = stamp({ ...fields, type: 'plan', id: fields.id || newId('plan') }, currentUser().id, true);
  rec.rev = STARTER_REV;
  put(rec.id, rec);
  persistQuiet([rec]);
  emit([rec]);
  return rec;
}
export function update(id, patch) { return updateMany([[id, patch]])[0] || cache.get(id); }
/** Several changes as one write and one change event (e.g. drag & drop that touches two rooms). */
export function updateMany(pairs) {
  const by = currentUser().id;
  const recs = [], before = [];
  const shut = pairs.find(([id, patch]) => { const c = cache.get(id); return c && !c.deleted && isShut(c.type, c.type === 'plan' ? c.id : ownerId(c), patch); });
  if (shut) { readonly(cache.get(shut[0]).type, ownerId(cache.get(shut[0]))); return []; } // the whole batch, never half of a drag
  for (const [id, patch] of pairs) {
    const cur = cache.get(id);
    if (!cur) continue;
    const next = stamp({ ...cur, ...patch, id, type: cur.type }, by, false);
    put(id, next); recs.push(next); before.push({ id, prev: cur, keys: Object.keys(patch) });
  }
  if (recs.length) { persist(recs); emit(recs); jot(before); }
  return recs;
}
export function remove(id) {
  const cur = cache.get(id);
  if (!cur) return;
  if (isShut(cur.type, cur.type === 'plan' ? cur.id : ownerId(cur), null, true)) return readonly(cur.type, ownerId(cur));
  const t = stamp({ id, type: cur.type, createdAt: cur.createdAt, createdBy: cur.createdBy, deleted: true, ...(isSample(cur) ? { sample: true } : {}) }, currentUser().id, false);
  if (quietGone(cur)) { t.rev = STARTER_REV; put(id, t); persistQuiet([t]); emit([t]); return; }
  put(id, t); persist([t]); emit([t]); jot([{ id, prev: cur }]);
}

/** Delete several records as one write and one change event (a group with its travelers). Returns them for restore(). */
export function removeMany(ids, { force = false, erased = false } = {}) {
  const by = currentUser().id, gone = [], recs = [], quiet = [];
  if (!force) { const shut = ids.map((id) => cache.get(id)).find((c) => c && !c.deleted && isShut(c.type, c.type === 'plan' ? c.id : ownerId(c), null, true)); if (shut) { readonly(shut.type, ownerId(shut)); return gone; } }
  for (const id of ids) {
    const cur = cache.get(id);
    if (!cur || cur.deleted) continue;
    gone.push(cur);
    const t = stamp({ id, type: cur.type, createdAt: cur.createdAt, createdBy: cur.createdBy, deleted: true, ...(isSample(cur) ? { sample: true } : {}), ...(erased ? { erased: true } : {}) }, by, false); // erased: a person's data erased on purpose — a restore point must never bring it back
    if (quietGone(cur)) { t.rev = STARTER_REV; quiet.push(t); } else recs.push(t);
    put(id, t);
  }
  if (quiet.length) persistQuiet(quiet);
  if (recs.length) persist(recs);
  if (recs.length || quiet.length) { emit([...recs, ...quiet]); jot(gone.map((g) => ({ id: g.id, prev: g }))); }
  return gone;
}
/** Undo for removeMany: the records come back as new versions, so the undo also wins on other devices. */
export function restore(list) {
  const by = currentUser().id;
  const shut = list.find((r) => isShut(r.type, r.type === 'plan' ? r.id : ownerOf(r, M().ctx), null, true));
  if (shut) { readonly(shut.type, ownerOf(shut, M().ctx)); return []; }
  const recs = list.map(({ deleted, ...r }) => stamp({ ...r }, by, false));
  recs.forEach((r) => put(r.id, r));
  if (recs.length) { persist(recs); emit(recs); }
  return recs;
}

/** Outbox as Map(id → rev): records changed here since the last upload (sync.js snapshots it before uploading…) */
export async function outbox() {
  await writing;
  const os = (await open()).transaction('outbox').objectStore('outbox');
  const [keys, vals] = await Promise.all([reqP(os.getAllKeys()), reqP(os.getAll())]);
  return new Map(keys.map((k, i) => [k, vals[i]]).filter(([k]) => !isSample(cache.get(k)))); // a sample record never travels, even if an older build queued it
}
/** …and clears exactly those entries afterwards: an edit made during the upload has a new rev and stays queued. */
export async function clearOutbox(snapshot) {
  await writing;
  const db = await open(), tx = db.transaction('outbox', 'readwrite'), os = tx.objectStore('outbox');
  const now = await reqP(os.getAll()), keys = await reqP(os.getAllKeys()), cur = new Map(keys.map((k, i) => [k, now[i]]));
  for (const [id, rev] of snapshot) if (cur.get(id) === rev) os.delete(id);
  await done(tx);
}
/** Every record this device ever changed (current version) — what sync writes to this device's own file. */
export async function mine() {
  await writing;
  const ids = await reqP((await open()).transaction('mine').objectStore('mine').getAllKeys());
  return ids.map((id) => cache.get(id)).filter((r) => r && !isSample(r)); // what sync writes to Drive: never a sample record
}
/** Every record including tombstones (sync + backup). */
export const dump = () => { saw('*'); return [...cache.values()]; };
/** Apply records that came from another device (sync.js): newer rev wins, never re-queued for upload. One change event per batch. */
export async function applyRemote(recs) {
  const changed = [];
  for (const r of recs) {
    observe(r.rev); // every rev, applied or not: the local clock never falls behind another device
    const cur = cache.get(r.id);
    if (cur && (cur.rev >= r.rev || isSample(cur))) continue; // a sample record is this device's own: nothing that arrives can change or delete it
    put(r.id, r); changed.push(r);
  }
  if (!changed.length) return 0;
  await writing;
  const db = await open();
  const tx = db.transaction('records', 'readwrite');
  changed.forEach((r) => tx.objectStore('records').put(r));
  await done(tx);
  emit(changed, true);
  return changed.length;
}
/** Re-save records as they are (sync: "keep" after a mass-delete prompt — they become newest and travel back). */
export function touch(ids) {
  const by = currentUser().id;
  const recs = ids.map((id) => cache.get(id)).filter((r) => r && !r.deleted).map((r) => stamp({ ...r }, by, false));
  recs.forEach((r) => put(r.id, r));
  if (recs.length) { persist(recs); emit(recs); }
  return writing;
}
/** Drop tombstones for good (sync: older than 60 days and every device has seen them). */
export async function purge(ids) {
  await writing;
  const db = await open(), tx = db.transaction(['records', 'outbox', 'mine'], 'readwrite');
  for (const id of ids) { if (!cache.get(id)?.deleted) continue; unput(id); ['records', 'outbox', 'mine'].forEach((s) => tx.objectStore(s).delete(id)); }
  await done(tx);
}
/** Pick up what another tab wrote to the same database (newer revs win; one change event). */
export async function reload() {
  await writing;
  const recs = await reqP((await open()).transaction('records').objectStore('records').getAll());
  const changed = [];
  const strayOk = (r) => !isSample(r) || sampleOn(); // a sample record another tab wrote late, after the sample was switched off, is not picked up
  for (const r of recs) { observe(r.rev); const cur = cache.get(r.id); if ((!cur || cur.rev < r.rev) && strayOk(r)) { put(r.id, r); changed.push(r); } }
  if (changed.length) emit(changed, true);
  return changed.length;
}

/** Like reload(), for the ids another tab says it wrote: reads just those records instead of the whole database. */
export async function reloadIds(ids) {
  await writing;
  const os = (await open()).transaction('records').objectStore('records');
  const recs = await Promise.all(ids.map((id) => reqP(os.get(id))));
  const changed = [];
  for (const r of recs) { if (!r) continue; observe(r.rev); const cur = cache.get(r.id); if ((!cur || cur.rev < r.rev) && (!isSample(r) || sampleOn())) { put(r.id, r); changed.push(r); } }
  if (changed.length) emit(changed, true);
  return changed.length;
}

/** Hooks that must stop before the sample is switched (kept for callers; the space no longer changes, so nothing runs a sync-space switch any more). */
const beforeSwitch = [];
export const onBeforeSpaceSwitch = (fn) => { beforeSwitch.push(fn); };
/** The "Primer" switch. on: a fresh sample (the old one is removed first: "Vrati primer"); off: the sample records go. Real records are never touched. The caller reloads. */
export async function setDemo(on, seed) {
  for (const f of beforeSwitch) { try { await f(); } catch { /* a stuck hook never blocks the switch */ } }
  await writing;
  if (on) { await removeSample(); await seedSample(seed); } else await removeSample();
}
/** Wipe the sample and start it over (the old `resetAll`): only sample records are ever removed. */
export async function resetAll(seed) { await setDemo(true, seed); }

// ---------------- trips (N9) ----------------
/** Every trip (active and archived), in order. */
export const trips = () => { saw('plan'); return tripsOf(M().plans); };
export const currentTrip = () => { saw('plan'); const c = M().cur && cache.get(M().cur); return c && !c.deleted ? c : null; };
export const currentTripId = () => { saw('plan'); return M().cur; };
/** Records of EVERY trip (sweeps, export, analytics). Never use for what a screen shows. */
export function allTrips(type, filter) {
  const out = []; saw(type); saw('plan');
  for (const r of ofType(type)) if (!r.deleted && (!filter || filter(r))) out.push(r);
  return out;
}
/** Every live record of every trip, bucketed in ONE pass: Map(tripId → Map(type → records)) — for analytics over many trips. */
export function tripBuckets() {
  saw('*');
  const out = new Map();
  for (const r of cache.values()) {
    if (r.deleted || r.type === 'plan' || UNSCOPED.includes(r.type)) continue;
    const id = ownerId(r); if (!id) continue;
    let m = out.get(id); if (!m) out.set(id, (m = new Map()));
    const l = m.get(r.type); if (l) l.push(r); else m.set(r.type, [r]);
  }
  return out;
}
/** The trip a record belongs to ('' = none). */
export const tripOf = (id) => { saw('*'); const r = cache.get(id); return r && !r.deleted ? (r.type === 'plan' ? r.id : ownerId(r)) : ''; };
/** Switch the trip this device looks at (device-only). */
export function setTrip(id) {
  if (!tripsOf(M().plans).some((p) => p.id === id)) return false;
  ls.set('trip', id); pref = id; memo = null;
  events.dispatchEvent(new CustomEvent('change', { detail: { ids: [], types: ['*'], trip: true } }));
  return true;
}
export const newTripOrder = () => nextOrder(M().plans);
/** A new, empty trip (marked, ordered after every plan so older builds keep showing the home trip) and switch to it. */
export function startTrip(fields = {}) {
  const p = insertMany([{ ...fields, type: 'plan', trip: 1, order: nextOrder(M().plans) }])[0];
  setTrip(p.id);
  return p;
}
/** Archive / restore. Archived trips are read-only except money, notes, tasks and logs. */
export function setArchived(id, on) { return update(id, { archived: !!on, archivedAt: on ? Date.now() : 0 }); }
/** Every live record of a trip (the plan itself included). */
export function tripRecords(id) {
  saw('*');
  const out = []; for (const r of cache.values()) if (!r.deleted && (r.id === id || (r.type !== 'plan' && ownerId(r) === id))) out.push(r);
  return out;
}
/** Delete a trip with everything in it, for good (tombstones). Returns what was removed (for no undo: the caller confirms first). */
export function deleteTrip(id) {
  const ids = tripRecords(id).map((r) => r.id);
  const gone = removeMany(ids, { force: true });
  memo = null;
  return gone;
}
