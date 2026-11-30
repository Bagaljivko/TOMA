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

// Two spaces on each device: the demo plan (for showing TOMA to someone) and the planner's real data. They never mix:
// switching only changes which database is open. The demo keeps the original database name (it always held the sample);
// real data has its own. Sync (step 11) only ever touches the real space.
export const demoMode = () => ls.get('demo', true) !== false;
const dbName = () => (demoMode() ? NS : `${NS}-data`);
const DB_VERSION = 2; // 2: 'mine' — ids of records this device ever changed (sync uploads them)
const cache = new Map();
export const events = new EventTarget();

// ---------------- device + user ----------------
const ls = {
  get: (k, d = null) => { try { const v = localStorage.getItem(`${NS}-${k}`); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(`${NS}-${k}`, JSON.stringify(v)); } catch {} },
  del: (k) => { try { localStorage.removeItem(`${NS}-${k}`); } catch {} },
  keys: (prefix = '') => { try { return Object.keys(localStorage).filter((k) => k.startsWith(`${NS}-${prefix}`)).map((k) => k.slice(NS.length + 1)); } catch { return []; } },
};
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
    for (const r of recs) { tx.objectStore('records').put(r); tx.objectStore('outbox').put(r.rev, r.id); tx.objectStore('mine').put(1, r.id); }
    await done(tx);
  }).catch((e) => { console.error('store write failed', e); events.dispatchEvent(new CustomEvent('error', { detail: e })); });
  return writing;
}
export const flushed = () => writing;

async function getMeta(key) { const db = await open(); return reqP(db.transaction('meta').objectStore('meta').get(key)); }
async function setMeta(key, val) { const db = await open(); const tx = db.transaction('meta', 'readwrite'); tx.objectStore('meta').put(val, key); await done(tx); }

// ---------------- public API ----------------
/** Load everything into memory. seed() → array of { type, ...fields } used once on a fresh device. */
let seedV = 1;
export async function initStore({ seed, seedVersion = seedV } = {}) {
  seedV = seedVersion;
  const db = await open();
  const all = await reqP(db.transaction('records').objectStore('records').getAll());
  cache.clear();
  for (const r of all) { cache.set(r.id, r); observe(r.rev); }
  if (!demoMode()) seed = null; // real data is never mixed with the sample
  if (!all.length && seed && !(await getMeta('seeded'))) {
    await insertMany(seed(), { by: 'seed' });
    await setMeta('seeded', Date.now());
    await setMeta('seedVersion', seedVersion);
  } else if (seed && all.length && (await getMeta('seeded')) && ((await getMeta('seedVersion')) || 0) < seedVersion) {
    // this device has an older sample plan → bring in the new sample (photos, guides…), keeping every edit
    const { replace, patch, insert } = upgradeSeed(cache, seed());
    const recs = [
      ...replace.map((r) => stamp(r, 'seed', false)),
      ...insert.map((r) => stamp({ ...r }, 'seed', true)),
      ...patch.map(([id, add, by]) => stamp({ ...cache.get(id), ...add }, by, false)),
    ];
    recs.forEach((r) => cache.set(r.id, r));
    if (recs.length) { persist(recs); await writing; }
    await setMeta('seedVersion', seedVersion);
  }
}

const PREFIX = { vehicle: 'veh', group: 'grp', passenger: 'pax', place: 'plc', route: 'rte', hotel: 'htl', roomType: 'rty', room: 'rm', rule: 'rul', payment: 'pay', note: 'not', task: 'tsk', comm: 'com', status: 'sta', import: 'imp', plan: 'pln' };
export function newId(type) { return `${PREFIX[type] || type.slice(0, 3)}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`; }

function stamp(rec, by, isNew) {
  const now = Date.now();
  if (isNew) { rec.createdAt = rec.createdAt || now; rec.createdBy = rec.createdBy || by; }
  rec.updatedAt = now; rec.updatedBy = by; rec.rev = tick(now);
  return rec;
}
function emit(recs, remote = false) {
  events.dispatchEvent(new CustomEvent('change', { detail: { ids: recs.map((r) => r.id), types: [...new Set(recs.map((r) => r.type))], remote } }));
}

export const get = (id) => { const r = cache.get(id); return r && !r.deleted ? r : null; };
export function all(type, filter) {
  const out = [];
  for (const r of cache.values()) if (r.type === type && !r.deleted && (!filter || filter(r))) out.push(r);
  return out.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || String(a.id).localeCompare(String(b.id)));
}

export function create(type, fields = {}) { return insertMany([{ ...fields, type }])[0]; }
/** Many new records as one write and one change event (opening a planner copy). Each keeps its id; the store stamps the rest. */
export function createMany(list) { return list.length ? insertMany(list.map((r) => { const { rev, createdAt, createdBy, updatedAt, updatedBy, deleted, ...f } = r; return f; })) : []; }
function insertMany(list, { by = currentUser().id } = {}) {
  const recs = list.map((f) => stamp({ ...f, id: f.id || newId(f.type) }, by, true));
  recs.forEach((r) => cache.set(r.id, r));
  persist(recs); emit(recs);
  return recs;
}
export function update(id, patch) { return updateMany([[id, patch]])[0]; }
/** Several changes as one write and one change event (e.g. drag & drop that touches two rooms). */
export function updateMany(pairs) {
  const by = currentUser().id;
  const recs = [];
  for (const [id, patch] of pairs) {
    const cur = cache.get(id);
    if (!cur) continue;
    const next = stamp({ ...cur, ...patch, id, type: cur.type }, by, false);
    cache.set(id, next); recs.push(next);
  }
  if (recs.length) { persist(recs); emit(recs); }
  return recs;
}
export function remove(id) {
  const cur = cache.get(id);
  if (!cur) return;
  const t = stamp({ id, type: cur.type, createdAt: cur.createdAt, createdBy: cur.createdBy, deleted: true }, currentUser().id, false);
  cache.set(id, t); persist([t]); emit([t]);
}

/** Delete several records as one write and one change event (a group with its travelers). Returns them for restore(). */
export function removeMany(ids) {
  const by = currentUser().id, gone = [], recs = [];
  for (const id of ids) {
    const cur = cache.get(id);
    if (!cur || cur.deleted) continue;
    gone.push(cur);
    const t = stamp({ id, type: cur.type, createdAt: cur.createdAt, createdBy: cur.createdBy, deleted: true }, by, false);
    cache.set(id, t); recs.push(t);
  }
  if (recs.length) { persist(recs); emit(recs); }
  return gone;
}
/** Undo for removeMany: the records come back as new versions, so the undo also wins on other devices. */
export function restore(list) {
  const by = currentUser().id;
  const recs = list.map(({ deleted, ...r }) => stamp({ ...r }, by, false));
  recs.forEach((r) => cache.set(r.id, r));
  if (recs.length) { persist(recs); emit(recs); }
  return recs;
}

/** Outbox as Map(id → rev): records changed here since the last upload (sync.js snapshots it before uploading…) */
export async function outbox() {
  await writing;
  const os = (await open()).transaction('outbox').objectStore('outbox');
  const [keys, vals] = await Promise.all([reqP(os.getAllKeys()), reqP(os.getAll())]);
  return new Map(keys.map((k, i) => [k, vals[i]]));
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
  return ids.map((id) => cache.get(id)).filter(Boolean);
}
/** Every record including tombstones (sync + backup). */
export const dump = () => [...cache.values()];
/** Apply records that came from another device (sync.js): newer rev wins, never re-queued for upload. One change event per batch. */
export async function applyRemote(recs) {
  const changed = [];
  for (const r of recs) {
    observe(r.rev); // every rev, applied or not: the local clock never falls behind another device
    const cur = cache.get(r.id);
    if (cur && cur.rev >= r.rev) continue;
    cache.set(r.id, r); changed.push(r);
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
  recs.forEach((r) => cache.set(r.id, r));
  if (recs.length) { persist(recs); emit(recs); }
  return writing;
}
/** Drop tombstones for good (sync: older than 60 days and every device has seen them). */
export async function purge(ids) {
  await writing;
  const db = await open(), tx = db.transaction(['records', 'outbox', 'mine'], 'readwrite');
  for (const id of ids) { if (!cache.get(id)?.deleted) continue; cache.delete(id); ['records', 'outbox', 'mine'].forEach((s) => tx.objectStore(s).delete(id)); }
  await done(tx);
}
/** Pick up what another tab wrote to the same database (newer revs win; one change event). */
export async function reload() {
  await writing;
  const recs = await reqP((await open()).transaction('records').objectStore('records').getAll());
  const changed = [];
  for (const r of recs) { observe(r.rev); const cur = cache.get(r.id); if (!cur || cur.rev < r.rev) { cache.set(r.id, r); changed.push(r); } }
  if (changed.length) emit(changed, true);
  return changed.length;
}

/** Demo switch. On: a fresh copy of the sample plan; real data stays untouched in its own database. The caller reloads. */
export async function setDemo(on, seed) {
  await writing;
  if (on) { ls.set('demo', true); dbp?.then((db) => db.close()); dbp = null; await resetAll(seed); }
  else { ls.set('demo', false); dbp?.then((db) => db.close()); dbp = null; }
}
/** Wipe the open space and start over with the sample plan. */
export async function resetAll(seed) {
  await writing;
  const db = await open();
  const tx = db.transaction(['records', 'outbox', 'meta', 'mine'], 'readwrite');
  ['records', 'outbox', 'meta', 'mine'].forEach((s) => tx.objectStore(s).clear());
  await done(tx);
  cache.clear();
  await initStore({ seed });
  events.dispatchEvent(new CustomEvent('change', { detail: { ids: [], types: ['*'] } }));
}
