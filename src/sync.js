// Sync between the planner's devices through their own Google Drive — no server (same safety model as Gitara/MARLI).
//
//  • A visible "TOMA" folder in My Drive, scope drive.file (TOMA sees only files it created itself).
//  • Each device writes ONLY its own file  dev-<deviceId>.json.gz = { app:'toma', v:2, dev, at, records }
//    with appProperties { app:'toma', dev, v }  (v = SYNC_V; the body has the same shape in v1 and v2). Two devices never write the same file, so a slow upload can never bring
//    back an older version of someone else's work.
//  • Merge: the higher rev (hybrid logical clock, store.js) wins per record; deletions are tombstones and win the same way.
//    Unknown fields are kept as they are (an older app never strips what a newer one added).
//  • Push: when the outbox is not empty, this device rewrites its file with EVERY record it ever changed; afterwards only
//    the outbox entries whose rev did not change meanwhile are cleared (an edit made during the upload stays queued).
//  • Pull: list the folder (id, name, modifiedTime, appProperties) and download only files whose modifiedTime changed.
//  • Guards: a file from a newer app version is not applied ("Ažuriraj aplikaciju"); a corrupt file is skipped; a pull that
//    would delete many records asks first (never on the first sync or a restore); a different Google account stops and asks.
//  • Tombstones are dropped after 60 days, but only once every device's file is newer than the deletion.
//
// What is NOT synced (device-only, stays in store.local): theme, language, text size, pane widths, intro, the Gemini key
// unless "key on all my devices" is on (that copy travels as its own record type, see gemini.js).
//
// This file holds the engine (pure: Drive, store and clock come in as dependencies → unit-tested with a fake Drive) and
// the browser wiring (when to sync, one job at a time across tabs, status for the UI).

// guard:sync-merge {
export const SYNC_V = 2; // 2 (N9g): the Drive folder now carries several trips — a build that knows one trip (v1) skips v2 files and says "update the app" instead of showing every trip mixed
export const FOLDER = 'TOMA';
const DAY = 864e5, TOMB_DAYS = 60, HEARTBEAT = 7 * DAY;
export const ownName = (dev) => `dev-${dev}.json.gz`;
const revTime = (rev) => Number(String(rev || '').split(':')[0]) || 0;
const revDev = (rev) => String(rev || '').split(':')[2] || '';

/** Merge record lists from several devices: newest rev per id wins (tombstones included). */
export function mergeRecords(...lists) {
  const out = new Map();
  for (const list of lists) for (const r of list || []) {
    if (!r || !r.id || !r.rev) continue;
    const cur = out.get(r.id);
    if (!cur || String(r.rev) > String(cur.rev)) out.set(r.id, r);
  }
  return [...out.values()];
}

/** How many live local records the incoming set would delete. */
export function deletions(local, incoming) {
  let n = 0;
  for (const r of incoming) {
    if (!r.deleted) continue;
    const cur = local.get(r.id);
    if (cur && !cur.deleted && String(r.rev) > String(cur.rev)) n++;
  }
  return n;
}
/** Ask before a pull deletes more than 10 records or more than 20 % of them (at least 2 — one delete never asks). */
export const massDelete = (n, total) => n > 10 || (n >= 2 && total > 0 && n / total > 0.2);
// } guard:sync-merge

/** Why a sync round failed, in the words of the Settings line (sync.r.<reason>). A 403 is a full Drive, a missing Drive permission (the message alone says "insufficient authentication scopes"), or something else. */
export const syncReason = (e) => e.code === 'rate' ? 'rate' : e.code === 'reconnect' || e.status === 401 ? 'auth' : e.status === 403 ? (/storageQuotaExceeded|quotaExceeded|dailyLimitExceeded|userStorage/i.test(`${e.reasons || e.reason || ''} ${e.message || ''}`) ? 'quota' : /insufficientPermissions|insufficientScope|SCOPE_INSUFFICIENT|insufficientFilePermissions|insufficient authentication scopes/i.test(`${e.reasons || e.reason || ''} ${e.message || ''}`) ? 'scope' : 'forbidden') : e.name === 'AbortError' || e.code === 'timeout' ? 'timeout' : e.status === 507 || /quota|storage/i.test(e.message || '') ? 'quota' : 'failed';

/**
 * The sync engine. deps:
 *   drive  — { folder(), list(folderId), findOwn(folderId, dev), download(id), create(folderId, name, blob, props), update(id, blob, props) }
 *   store  — { records(), mine(), outbox(), clearOutbox(snap), applyRemote(recs), touch(ids), purge(ids) }
 *   state  — { get(k, d), set(k, v), del(k) }  (device-only bookkeeping: folder/file ids, seen modifiedTimes, account)
 *   dev, account() → { id, email }, now(), gzip(obj) → blob, gunzip(blob) → obj, label (device name for the list)
 *   askDelete({ count, total }) → Promise<'apply' | 'keep'>, log(entry)
 */
export function createEngine(deps) {
  const { drive, store, state, dev } = deps;
  const now = deps.now || Date.now;
  const log = deps.log || (() => {});

  async function folderId() {
    let id = state.get('sync-folder', '');
    if (!id) { id = await drive.folder(); state.set('sync-folder', id); }
    return id;
  }
  async function ownFileId(fid, files) {
    const listed = files.find((f) => !f._extra && (f.appProperties?.dev === dev || f.name === ownName(dev)));
    if (listed) { state.set('sync-file', listed.id); return listed.id; }
    const remembered = state.get('sync-file', '');
    if (remembered) return remembered; // listing can lag behind a fresh upload
    const found = await drive.findOwn(fid, dev);
    if (found) state.set('sync-file', found);
    return found || '';
  }

  /** One full round: pull, then push. opts: { restore } (rebuilding a wiped device — never asks). */
  async function round(opts = {}) {
    const acct = deps.account ? deps.account() : null;
    const saved = state.get('sync-account', null);
    if (saved && acct?.id && saved.id !== acct.id && !opts.adoptAccount) return { status: 'account', saved, acct };
    const first = !state.get('sync-at', 0);
    if (opts.adoptAccount && saved && acct?.id && saved.id !== acct.id) { state.del('sync-folder'); state.del('sync-file'); state.set('sync-seen', {}); } // another Google account: its folder is another one — never mistaken for "the folder is gone"

    let fid = await folderId();
    let files;
    try { files = await drive.list(fid); }
    catch (e) {
      if (e.status !== 404) throw e;
      // the folder is gone (trashed / deleted). A device that had synced before may be told to start over instead of re-creating it with its old data (the sample: "Vrati primer" was pressed elsewhere)
      if (deps.onFolderGone && !opts.adoptAccount && state.get('sync-at', 0) > 0 && (await deps.onFolderGone()) === 'reset') return { status: 'reset' };
      state.del('sync-folder'); state.del('sync-file'); state.set('sync-seen', {}); fid = await folderId(); files = await drive.list(fid);
    }
    // Several folders with this name (two devices made one at the same moment, or an old build did): the OLDEST is the one everyone writes to; the others are only READ (their device files
    // are merged in, nothing is ever deleted or written there), so a record that only exists in a newer folder still reaches every device. Looked for on the first round and every 6 hours.
    let extraIds = state.get('sync-extra-ids', []);
    if (drive.siblings && (!state.get('sync-others-at', 0) || now() - state.get('sync-others-at', 0) > 6 * 36e5)) {
      try {
        const all = await drive.siblings();
        if (all.length) {
          if (all[0] !== fid) { state.set('sync-folder', all[0]); state.del('sync-file'); state.set('sync-seen', {}); fid = all[0]; files = await drive.list(fid); } // this device had remembered a newer one: it joins the oldest
          extraIds = all.slice(1); state.set('sync-extra-ids', extraIds); state.set('sync-extra', extraIds.length);
        }
        state.set('sync-others-at', now());
      } catch (e) { if (e && e.status && e.status !== 404) throw e; }
    }
    for (const xid of extraIds) { try { files = files.concat((await drive.list(xid)).map((f) => ({ ...f, _extra: true }))); } catch (e) { if (e && e.status === 404) { extraIds = extraIds.filter((i) => i !== xid); state.set('sync-extra-ids', extraIds); state.set('sync-extra', extraIds.length); } else throw e; } }

    // ---------- pull ----------
    const seen = { ...state.get('sync-seen', {}) };
    const incoming = [], applied = [];
    let newer = false, corrupt = 0;
    for (const f of files) {
      if (!f._extra && (f.appProperties?.dev === dev || f.name === ownName(dev))) continue;
      if (!/^dev-.+\.json\.gz$/.test(f.name || '') && f.appProperties?.app !== 'toma') continue;
      if (Number(f.appProperties?.v) > SYNC_V) { newer = true; continue; }
      if (seen[f.id] === f.modifiedTime) continue;
      let data;
      try { data = await deps.gunzip(await drive.download(f.id)); }
      catch (e) { if (e && e.status === 404) continue; /* deleted between listing and download */ if (e && e.status) throw e; corrupt++; log({ k: 'sync-corrupt', file: f.name }); seen[f.id] = f.modifiedTime; continue; }
      if (!data || data.app !== 'toma' || !Array.isArray(data.records)) { corrupt++; log({ k: 'sync-corrupt', file: f.name }); seen[f.id] = f.modifiedTime; continue; }
      if (Number(data.v) > SYNC_V) { newer = true; continue; }
      incoming.push(data.records);
      applied.push(f);
    }
    let pulled = 0, kept = 0;
    if (incoming.length) {
      let recs = mergeRecords(...incoming);
      const local = new Map(store.records().map((r) => [r.id, r]));
      const n = deletions(local, recs), total = [...local.values()].filter((r) => !r.deleted).length;
      const changedN = recs.filter((r) => { const c = local.get(r.id); return !c || String(r.rev) > String(c.rev); }).length;
      if (!first && !opts.restore && (changedN > 20 || (n && massDelete(n, total)))) { try { await deps.beforeBulk?.({ changed: changedN, deletes: n }); } catch { /* a snapshot that fails never blocks the sync */ } } // N9l: a restore point BEFORE a pull that changes many records
      if (n && !first && !opts.restore && massDelete(n, total)) {
        const answer = deps.askDelete ? await deps.askDelete({ count: n, total }) : 'keep';
        if (answer !== 'apply') {
          const keep = recs.filter((r) => r.deleted && local.get(r.id) && !local.get(r.id).deleted && String(r.rev) > String(local.get(r.id).rev)).map((r) => r.id);
          recs = recs.filter((r) => !keep.includes(r.id));
          // apply what is not a delete, then re-save the kept records here so they become newest and travel back
          pulled = await store.applyRemote(recs);
          await store.touch(keep);
          kept = keep.length;
          log({ k: 'sync-kept', n: kept });
        }
      }
      if (!kept) pulled = await store.applyRemote(recs);
      for (const f of applied) seen[f.id] = f.modifiedTime;
    }
    state.set('sync-seen', seen);

    // ---------- tombstone cleanup (60 days, and every device already has a newer file) ----------
    const devTimes = files.map((f) => Date.parse(f.modifiedTime) || 0);
    const oldest = devTimes.length ? Math.min(...devTimes) : 0;
    const purge = store.records().filter((r) => r.deleted && revTime(r.rev) < now() - TOMB_DAYS * DAY && revTime(r.rev) < oldest).map((r) => r.id);
    if (purge.length) { await store.purge(purge); log({ k: 'sync-purged', n: purge.length }); }

    // ---------- push ----------
    const snap = await store.outbox();
    let fileId = await ownFileId(fid, files), pushed = 0;
    const mineListed = files.find((f) => f.id === fileId) || files.find((f) => !f._extra && (f.appProperties?.dev === dev || f.name === ownName(dev)));
    const stale = mineListed && (Date.parse(mineListed.modifiedTime) || 0) < now() - HEARTBEAT; // weekly rewrite: "seen", lets old tombstones go
    const oldFormat = mineListed && Number(mineListed.appProperties?.v || 0) < SYNC_V; // after an app update: rewrite own file in the new format
    // SG: a device on a build older than the oldest one the data may be written by (a newer file format is in the folder, or the published minimum is above this build) READS but never writes:
    // its edits stay on the device (the outbox is kept) until it is updated, and the round ends with status 'update'.
    const blocked = newer || !!(await deps.writeBlocked?.().catch(() => false));
    if (blocked) log({ k: 'sync-write-blocked', newer });
    if (!blocked && (snap.size || !fileId || first || stale || !mineListed || oldFormat)) { // own file missing in Drive (deleted by someone) → write it again
      const records = (await store.mine()).filter((r) => !purge.includes(r.id));
      const at = now();
      // guard:sync-file {
      const blob = await deps.gzip({ app: 'toma', v: SYNC_V, dev, at, label: deps.label || '', records });
      const props = { app: 'toma', dev, v: String(SYNC_V), ...(deps.label ? { label: String(deps.label).slice(0, 60) } : {}) };
      // } guard:sync-file
      if (fileId) {
        try { await drive.update(fileId, blob, props); }
        catch (e) {
          if (e.status !== 404) throw e; // our file was removed in Drive → find it again by name/appProperties, else create
          state.del('sync-file');
          fileId = await drive.findOwn(fid, dev);
          if (fileId) await drive.update(fileId, blob, props);
        }
      }
      if (!fileId) fileId = await drive.create(fid, ownName(dev), blob, props);
      state.set('sync-file', fileId);
      await store.clearOutbox(snap);
      pushed = records.length;
    }

    const devices = files.filter((f) => f.appProperties?.dev || /^dev-/.test(f.name || '')).map((f) => ({ dev: f.appProperties?.dev || f.name.slice(4, -8), label: f.appProperties?.label || '', at: Date.parse(f.modifiedTime) || 0 }));
    if (!devices.some((d) => d.dev === dev)) devices.push({ dev, label: deps.label || '', at: now() });
    state.set('sync-devices', devices.map((d) => (d.dev === dev ? { ...d, at: now(), label: deps.label || d.label } : d)));
    state.set('sync-at', now());
    if (acct?.id) state.set('sync-account', { id: acct.id, email: acct.email || '' });
    return { status: newer || blocked ? 'update' : 'ok', first, pulled, pushed, kept, corrupt, purged: purge.length, folders: 1 + extraIds.length, ...(blocked ? { blocked: true } : {}) };
  }

  return { round };
}

export const _test = { revTime, revDev };

// =====================================================================================================================
// Browser wiring: when to sync, one job at a time (Web Lock / iOS fallback), status for the UI.
// Loaded lazily by main.js — the engine above stays importable in Node for unit tests.
// =====================================================================================================================
const BACKOFF = [2000, 8000, 30000, 120000];
const POLL = [120000, 240000, 480000, 600000]; // every 2 min while visible, slowing to 10 min while nothing changes
const LEASE_MS = 30000;

const ui = { status: 'off', reason: '', at: 0, busy: false, pending: 0, ask: null };
const listeners = new Set();
export const onSync = (f) => { listeners.add(f); return () => listeners.delete(f); };
const notify = () => listeners.forEach((f) => { try { f(syncInfo()); } catch {} });
/** { status, reason, at, busy, pending, devices } — status: off | demo | syncing | synced | pending | offline | error | reconnect | account | update */
export const syncInfo = () => ({ ...ui, devices: wiring?.state.get('sync-devices', []) || [], folders: 1 + (wiring?.state.get('sync-extra', 0) || 0) });
/** Short status for places that only need the word (diagnostics, nav). */
export const syncStatus = () => ui.status;

let wiring = null;
/** Start syncing in the browser. deps are injected by main.js (auth, store adapter, drive, prompts). */
export function initSync(w) {
  if (wiring) return;
  wiring = w;
  const engine = createEngine(w.engineDeps);
  let timer = 0, poll = 0, failures = 0, quiet = 0, running = null, tellT = 0; const tell = new Set();
  const ch = typeof BroadcastChannel === 'function' ? new BroadcastChannel(w.space === 'demo' ? 'toma-sync-demo' : 'toma-sync') : null;

  const set = (patch) => { Object.assign(ui, patch); notify(); };
  async function refreshStatus() {
    let pending; try { pending = (await w.engineDeps.store.outbox()).size; } catch (e) { if (e?.code === 'space-changed') return; throw e; } // the space was switched under us: this sync belongs to the old space, nothing to show
    const st = baseStatus();
    if (st) return set({ status: st, pending, busy: false });
    set({ pending, status: ui.busy ? 'syncing' : ['error', 'account', 'update', 'reconnect'].includes(ui.status) ? ui.status : pending ? 'pending' : ui.at || w.state.get('sync-at', 0) ? 'synced' : 'pending', at: w.state.get('sync-at', 0) });
  }
  function baseStatus() {
    const a = w.auth();
    if (!a.connected) return 'off';
        if (a.needsReconnect) return 'reconnect';
    if (navigator.onLine === false) return 'offline';
    return '';
  }

  // One job at a time across tabs: a Web Lock when the browser has it. Without (older iPhones): claim a lease in
  // localStorage, announce the claim to other tabs and wait a moment for an objection — localStorage alone can let two
  // tabs through at the same instant. The lease is renewed while held and expires by itself if a tab dies.
  let holding = false;
  ch?.addEventListener('message', (m) => { if (holding && m.data?.t === 'claim') ch.postMessage({ t: 'held', tab: w.tab }); });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function withLock(fn) {
    if (navigator.locks?.request && !w.noLocks) {
      return navigator.locks.request(w.space === 'demo' ? 'toma-sync-demo' : 'toma-sync', { ifAvailable: true }, (lock) => (lock ? fn() : 'busy'));
    }
    const me = w.tab, at = Date.now();
    const other = () => { const c = w.state.get('sync-lease', null); return c && c.tab !== me && c.until > Date.now(); };
    if (other()) return 'busy';
    let lost = false;
    const onMsg = (m) => { const x = m.data || {}; if (x.tab === me) return; if (x.t === 'held' || (x.t === 'claim' && (x.at < at || (x.at === at && x.tab < me)))) lost = true; };
    ch?.addEventListener('message', onMsg);
    try {
      ch?.postMessage({ t: 'claim', tab: me, at });
      w.state.set('sync-lease', { tab: me, until: at + LEASE_MS });
      await sleep(120 + Math.random() * 60);
      if (lost || other() || w.state.get('sync-lease', null)?.tab !== me) return 'busy';
      holding = true;
      const renew = setInterval(() => w.state.set('sync-lease', { tab: me, until: Date.now() + LEASE_MS }), LEASE_MS / 3);
      try { return await fn(); } finally { clearInterval(renew); holding = false; if (w.state.get('sync-lease', null)?.tab === me) w.state.del('sync-lease'); }
    } finally { ch?.removeEventListener('message', onMsg); }
  }

  async function run(opts = {}) {
    clearTimeout(timer);
    const base = baseStatus();
    if (base) { await refreshStatus(); return base; }
    const cool = w.state.get('sync-cool', 0); // Google asked to slow down: wait until then, even across reopening
    if (cool > Date.now()) { set({ busy: false, status: 'error', reason: 'rate', until: cool }); schedule(cool - Date.now() + 50); return 'cool'; }
    set({ busy: true, status: 'syncing' });
    const r = await withLock(async () => {
      await w.engineDeps.store.reload?.();
      return engine.round(opts);
    }).catch((e) => ({ status: 'error', error: e }));
    if (r === 'busy') { set({ busy: false }); await refreshStatus(); return 'busy'; }
    if (r?.error?.code === 'space-changed') { set({ busy: false }); return 'switched'; } // stopped on purpose by a space switch: no error, no retry
    if (r.status === 'reset') { set({ busy: false }); return 'reset'; } // the sample was reset from another device: this device starts over (page reloads)
    if (r.status === 'account') { set({ busy: false, status: 'account', reason: r.acct?.email || '', savedEmail: r.saved?.email || '' }); return 'account'; }
    if (r.status === 'error') {
      const e = r.error || {};
      const reason = syncReason(e); // Google answers a full Drive with 403 too, and a missing Drive permission (unticked on the consent screen) is a 403 as well: say which
      w.log?.({ k: 'sync-error', reason, status: e.status || 0, why: String(e.reason || '').slice(0, 60), msg: String(e.message || '').slice(0, 120) });
      failures++;
      const wait = Math.max(BACKOFF[Math.min(failures - 1, BACKOFF.length - 1)], reason === 'rate' ? (e.retryAfter || 30000) : 0);
      if (reason === 'rate') w.state.set('sync-cool', Date.now() + wait);
      const calm = (reason === 'timeout' || (reason === 'failed' && !e.status)) && failures < 3; // a flaky phone network: the first two failures are silent (data waits, no red dot); the third says so
      set({ busy: false, status: reason === 'auth' ? 'reconnect' : calm ? 'pending' : 'error', reason, detail: String(e.reason || '').slice(0, 60), until: Date.now() + wait });
      if (reason !== 'auth') schedule(wait);
      return 'error';
    }
    failures = 0; w.state.del('sync-cool');
    if (r.pulled || r.pushed) quiet = 0; else quiet = Math.min(quiet + 1, POLL.length - 1);
    if (r.pulled || r.kept) ch?.postMessage({ t: 'data' });
    set({ busy: false, status: r.status === 'update' ? 'update' : 'synced', reason: '', at: w.state.get('sync-at', 0) });
    await refreshStatus();
    if (r.pulled || r.kept) w.onApplied?.(r);
    return r.status;
  }
  const schedule = (ms) => { clearTimeout(timer); timer = setTimeout(() => sync(), ms); };
  const startPoll = () => { clearTimeout(poll); if (document.hidden) return; poll = setTimeout(async () => { await sync(); startPoll(); }, POLL[quiet]); };
  function sync(opts) { return running || (running = run(opts).finally(() => { running = null; })); }

  wiring.sync = sync;
  wiring.stop = async () => { clearTimeout(timer); clearTimeout(poll); await Promise.race([running?.catch(() => {}), new Promise((r) => setTimeout(r, 8000))]); }; // a space switch: no new round, wait (at most 8 s) for the one in flight
  wiring.refresh = refreshStatus;
  wiring.adoptAccount = () => sync({ adoptAccount: true });
  wiring.engine = engine;

  w.storeEvents.addEventListener('change', (e) => {
    if (e.detail?.remote) return;
    for (const id of e.detail?.ids || []) tell.add(id); clearTimeout(tellT); tellT = setTimeout(() => { const ids = [...tell]; tell.clear(); ch?.postMessage({ t: 'data', ids: ids.length > 400 ? null : ids }); }, 120); // other tabs reload only what this one wrote (one message per burst of edits)
    refreshStatus();
    if (!baseStatus()) schedule(3000);
  });
  ch?.addEventListener('message', async (m) => { if (m.data?.t === 'reset') { location.reload(); return; } /* the sample was reset in another tab of this device: every tab starts over */ if (m.data?.t === 'data') { try { await (m.data.ids && w.engineDeps.store.reloadIds ? w.engineDeps.store.reloadIds(m.data.ids) : w.engineDeps.store.reload?.()); } catch { return; } refreshStatus(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(poll); return; } quiet = 0; sync(); startPoll(); });
  addEventListener('online', () => { refreshStatus(); sync(); });
  addEventListener('offline', () => refreshStatus());
  w.onAuth(() => { refreshStatus(); if (!baseStatus()) schedule(300); });
  refreshStatus();
  if (!baseStatus()) schedule(1500);
  startPoll();
}

/** "Sync now" (Settings / status pill). */
/** Before the open space changes: stop scheduling and wait for the round in flight. */
export const stopSync = () => wiring?.stop?.() || Promise.resolve();
export const syncNow = () => wiring?.sync?.() || Promise.resolve('off');
/** Wrong-account prompt answered "use this account": merge with this account's Drive from now on. */
export const adoptAccount = () => wiring?.adoptAccount?.() || Promise.resolve('off');
export const refreshSync = () => wiring?.refresh?.();
