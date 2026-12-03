// Browser wiring for sync.js: the real store, Google Drive, sign-in, prompts and the Gemini key opt-in.
// Two spaces, never mixed: the real data syncs to the folder "TOMA", the sample plan to its own folder "TOMA – Primer". Everything this file keeps
// about a sync (folder id, file ids, what was seen, account, lease) is prefixed per space, so one space can never push into the other's folder.
import { takeSnapshot } from './restorepoints.js';
import { writeBlocked } from './minversion.js';
import * as store from './store.js';
import { local, deviceId, demoMode, events as storeEvents, onBeforeSpaceSwitch, resetAll } from './store.js';
import { seedAll } from './demo.js';
import { initSync, refreshSync, stopSync } from './sync.js';
import { createDrive } from './drive.js';
const space = () => (demoMode() ? 'demo' : 'real');
const SK = ['sync-folder', 'sync-file', 'sync-seen', 'sync-at', 'sync-account', 'sync-devices', 'sync-cool', 'sync-lease', 'sync-fail', 'sync-extra-ids', 'sync-others-at', 'sync-extra'];
export const spaceKey = (k, sp = space()) => (sp === 'demo' && k.startsWith('sync-') ? `demo-${k}` : k);
import { gzip, gunzip } from './gzip.js';
import { getToken, authState, onAuth } from './auth.js';
import { deviceLabel } from './feedback.js';
import { geminiKey, geminiSyncKey, setGemini, geminiModel } from './gemini.js';
import { getConsent, giveConsent, withdrawConsent, consentOut, consentIn } from './consent.js';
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
function geminiOut(explicit, change = '') {
  // (no sample-space exception: the planner who tries TOMA with the sample plan on a phone and a computer expects the key to follow — it lives in the sample's own folder, never the real one)
  const rec = store.get(GEMINI), key = geminiKey();
  const consent = geminiSyncKey() ? consentOut(rec?.consent, getConsent(), change) : undefined; // the consent travels with the key, same switch: given, withdrawn (null) or left as it is
  if (geminiSyncKey() && key && (rec?.key !== key || consent !== undefined)) {
    const patch = { ...(rec?.key !== key ? { key } : {}), ...(consent !== undefined ? { consent } : {}) };
    rec ? store.update(GEMINI, patch) : store.create('config', { id: GEMINI, ...patch });
  } else if (geminiSyncKey() && rec && consent !== undefined && change === 'withdraw') store.update(GEMINI, { consent }); // withdrawn here while no key is set: still withdrawn everywhere
  if (rec && ((!geminiSyncKey()) || (explicit && !key))) store.remove(GEMINI); // switch off, or key removed here → removed everywhere
}
function geminiIn() {
  const rec = store.get(GEMINI);
  if (!geminiSyncKey() || !rec) return;
  if (rec.key && rec.key !== geminiKey()) setGemini(rec.key, geminiModel());
  const act = consentIn(rec.consent, getConsent());
  if (act === 'give') giveConsent('', local, rec.consent.at); else if (act === 'withdraw') withdrawConsent(local); // the same text version only; a raised version asks once on this device
}

export function startSync({ onApplied } = {}) {
  const sp = space();
  // This round belongs to ONE space. Once the space is switched (or about to be) every store / Drive call of a round still in flight throws, so a round
  // started in the real space can never read the sample's records, clear the real outbox, or write into the other space's Drive folder (and the reverse).
  let dead = false;
  const bound = (fn) => (...a) => { if (dead || demoMode() !== (sp === 'demo')) throw Object.assign(new Error('space-changed'), { code: 'space-changed' }); return fn(...a); }; // thrown, not rejected: store.dump is synchronous (a rejected promise would be taken for the record list)
  const guardAll = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'function' ? bound(v) : v]));
  onBeforeSpaceSwitch(async () => { dead = true; await stopSync(); });
  const drive = guardAll(createDrive({ token: (force) => getToken({ force, silent: true }), space: sp }));
  const storeAdapter = guardAll({
    records: store.dump, mine: store.mine, outbox: store.outbox, clearOutbox: store.clearOutbox,
    applyRemote: store.applyRemote, touch: store.touch, purge: store.purge, reload: store.reload, reloadIds: store.reloadIds,
  });
  const state = { get: (k, d) => local.get(spaceKey(k, sp), d), set: (k, v) => local.set(spaceKey(k, sp), v), del: (k) => local.del(spaceKey(k, sp)) };
  initSync({
    engineDeps: {
      drive, store: storeAdapter, state, dev: deviceId(), gzip, gunzip, label: deviceLabel(), log, askDelete, writeBlocked: () => writeBlocked(), beforeBulk: async (info) => { const why = {}, m = await takeSnapshot('before-sync', { why }); log({ k: 'restore-point', n: info.changed, d: info.deletes, ok: !!m || why.skip === 'same', ...(why.skip ? { skip: why.skip } : {}) }); /* 'same' = the newest copy already holds this exact state: covered, not a failure */ },
      // The sample's Drive folder is gone while this device had synced it before: "Vrati primer" was pressed on another device. Start over with a fresh sample here too
      // (never re-create the folder with this device's old sample data). The real space is never touched: there a missing folder is simply made again.
      onFolderGone: async () => {
        if (sp !== 'demo' || !demoMode()) return 'recreate';
        dead = true; // nothing else of this round may touch the store or Drive
        for (const k of SK) local.del(spaceKey(k, 'demo'));
        await resetAll(seedAll);
        local.set('primer-reset-note', 1);
        try { new BroadcastChannel('toma-sync-demo').postMessage({ t: 'reset' }); } catch { /* single tab */ } // the other tabs of this device reload too
        setTimeout(() => location.reload(), 50);
        return 'reset';
      },
      account: () => { const a = authState(); return { id: a.userId || a.email, email: a.email }; },
      now: () => Date.now(),
    },
    state, auth: authState, onAuth, demo: () => false, space: sp, storeEvents, log,
    tab: Math.random().toString(36).slice(2, 8),
    noLocks: !!window.__tomaNoLocks, // tests: behave like an iPhone without Web Locks
    onApplied: (r) => { geminiIn(); onApplied?.(r); },
  });
  // forget which files were read when the account changes; keep the account marker (wrong-account guard)
  onAuth((a) => { if (!a.connected) for (const sp2 of ['real', 'demo']) { for (const k of ['sync-folder', 'sync-file', 'sync-seen', 'sync-extra-ids', 'sync-others-at', 'sync-extra']) local.del(spaceKey(k, sp2)); } });
  storeEvents.addEventListener('change', (e) => { if (e.detail?.remote && e.detail.ids.includes(GEMINI)) geminiIn(); });
  addEventListener('toma-gemini', () => geminiOut(true)); // settings.js fires this when the key or the switch changes
  addEventListener('toma-gemini-consent', (e) => geminiOut(false, e.detail?.change || '')); // consent.js: the consent was given / withdrawn on this device
  geminiIn(); geminiOut(false);
  refreshSync();
}

/** "Vrati primer" on a connected device: the sample's Drive folder is trashed too, and this device forgets it (a new sample starts a new folder). Never touches the real folder. */
export async function clearSampleFolder({ drive = createDrive({ token: (force) => getToken({ force, silent: true }), space: 'demo' }) } = {}) {
  let n = 0; try { n = await drive.trashSampleFolder(); } catch { /* offline / no access: the sample folder stays; the local reset still happens */ }
  for (const k of SK) local.del(spaceKey(k, 'demo'));
  return n;
}
