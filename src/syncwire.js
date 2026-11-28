// Browser wiring for sync.js: the real store, Google Drive, sign-in, prompts and the Gemini key opt-in.
// Sync only ever touches the planner's real data — the sample plan (demo switch) is never uploaded.
import * as store from './store.js';
import { local, deviceId, demoMode, events as storeEvents } from './store.js';
import { initSync, refreshSync } from './sync.js';
import { createDrive } from './drive.js';
import { gzip, gunzip } from './gzip.js';
import { getToken, authState, onAuth } from './auth.js';
import { deviceLabel } from './feedback.js';
import { geminiKey, geminiSyncKey, setGemini, geminiModel } from './gemini.js';
import { sheet, sheetOpen, esc } from './ui.js';
import { t } from './i18n.js';

const GEMINI = 'cfg_gemini'; // the Gemini key travels only when "key on all my devices" is on

function log(e) { const l = local.get('diag', []); l.push({ t: Date.now(), k: e.k, m: JSON.stringify(e).slice(0, 300) }); local.set('diag', l.slice(-40)); }

/** Mass-delete prompt. While any sheet/menu is open the answer is "keep" (never interrupt someone mid-task). */
async function askDelete({ count, total }) {
  if (sheetOpen() || document.querySelector('.menu, .ctx')) return 'keep';
  const r = await sheet({
    title: t('sync.del.title'), size: 'sm',
    body: `<p class="muted">${esc(t('sync.del.text', { n: count, total }))}</p>`,
    actions: [{ label: t('sync.del.keep'), kind: 'ghost', value: 'keep' }, { label: t('sync.del.apply'), kind: 'danger', value: 'apply' }],
  }).result;
  return r === 'apply' ? 'apply' : 'keep';
}

/** Gemini key opt-in: keep the synced copy in line with this device (and take one that came from another device). */
function geminiOut(explicit) {
  if (demoMode()) return;
  const rec = store.get(GEMINI), key = geminiKey();
  if (geminiSyncKey() && key && rec?.key !== key) rec ? store.update(GEMINI, { key }) : store.create('config', { id: GEMINI, key });
  if (rec && ((!geminiSyncKey()) || (explicit && !key))) store.remove(GEMINI); // switch off, or key removed here → removed everywhere
}
function geminiIn() {
  const rec = store.get(GEMINI);
  if (geminiSyncKey() && rec?.key && rec.key !== geminiKey()) setGemini(rec.key, geminiModel());
}

export function startSync({ onApplied } = {}) {
  const drive = createDrive({ token: (force) => getToken({ force, silent: true }) });
  const storeAdapter = {
    records: store.dump, mine: store.mine, outbox: store.outbox, clearOutbox: store.clearOutbox,
    applyRemote: store.applyRemote, touch: store.touch, purge: store.purge, reload: store.reload,
  };
  const state = { get: (k, d) => local.get(k, d), set: (k, v) => local.set(k, v), del: (k) => local.del(k) };
  initSync({
    engineDeps: {
      drive, store: storeAdapter, state, dev: deviceId(), gzip, gunzip, label: deviceLabel(), log, askDelete,
      account: () => { const a = authState(); return { id: a.userId || a.email, email: a.email }; },
      now: () => Date.now(),
    },
    state, auth: authState, onAuth, demo: demoMode, storeEvents, log,
    tab: Math.random().toString(36).slice(2, 8),
    noLocks: !!window.__tomaNoLocks, // tests: behave like an iPhone without Web Locks
    onApplied: (r) => { geminiIn(); onApplied?.(r); },
  });
  // forget which files were read when the account changes; keep the account marker (wrong-account guard)
  onAuth((a) => { if (!a.connected) { local.del('sync-folder'); local.del('sync-file'); local.del('sync-seen'); } });
  storeEvents.addEventListener('change', (e) => { if (e.detail?.remote && e.detail.ids.includes(GEMINI)) geminiIn(); });
  addEventListener('toma-gemini', () => geminiOut(true)); // settings.js fires this when the key or the switch changes
  geminiIn(); geminiOut(false);
  refreshSync();
}
