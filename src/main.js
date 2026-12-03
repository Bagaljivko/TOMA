// TOMA — boot, navigation (hash router), layout classes, global keyboard, service worker + update bar.
import { live } from './cancel.js';
import { initStore, events as storeEvents, all, allTrips, create, createStarter, update, get, getAny, currentUser, currentTrip, setArchived, demoMode, local } from './store.js';
import { dateRange } from './model.js';
import { seedAll, SEED_VERSION } from './demo.js';
import { t, tn, onLang, initLang, getLang } from './i18n.js';
import { initEdgeFades, initPickers, esc, icon, layout, closeTopSheet, closeSheetsOffScreen, sheetOpen, closeMenu, isTyping, modKey, toast } from './ui.js';
import { applyTheme, showShortcuts, openPalette, installBanner } from './shell.js';
import { initAuth, onAuth, authState, getToken } from './auth.js';
import { syncStatus, onSync, syncNow, syncInfo } from './sync.js';
import { warmMap } from './map.js';
import * as storeApi from './store.js';
import { readLog, resetReads } from './store.js';
let shownAt = 0;
import { orphanPayments } from './payments.js';
import { orphanComms } from './comms.js';
import { orphanStatuses } from './status.js';
import { startSync, clearSampleFolder } from './syncwire.js';
import { migratePacking } from './packing.js';
import { startRecs } from './recs.js';
import { recoverRecording } from './recovery.js';
import { sweepTranscripts } from './transcripts.js';
import { updateBeforeSync } from './updategate.js';
import { addTake, attachAudio } from './takes.js';
import { createDrive } from './drive.js';
import { offerTour } from './tour.js';
import { initFeedback } from './feedback.js';
import { applyTextSize, stepTextSize, setTextSize, STEP_KEYS } from './textsize.js';
import dataView from './views/data.js';
import dashboardView from './views/dashboard.js';
import groupsView from './views/groups.js';
import routesView from './views/routes.js';
import roomsView from './views/rooms.js';
import settingsView, { installFlow } from './views/settings.js';
import { startTakes, reapplyRtDot } from './views/recui.js';
import tripsView from './views/tripsui.js';
import analyticsView from './views/analyticsui.js';
import howView from './views/howui.js';
import reciView from './views/reci.js';
import { armSampleGuard, sampleNudge } from './samplewarn.js';
import { forgetKeepSwitch } from './transcripts.js';
import { startNoAutofill } from './noautofill.js';
import { startPrimer } from './primer.js';
import { refreshSummaries, restoreTrip } from './analytics.js';

const NAV = [ // the tab bar / sidebar (keys 1–5)
  ['pregled', 'home', 'nav.home', dashboardView],
  ['grupe', 'users', 'nav.groups', groupsView],
  ['rute', 'route', 'nav.routes', routesView],
  ['sobe', 'bed', 'nav.rooms', roomsView],
  ['reci-tomi', 'rt', 'nav.rt', reciView],
  ['podaci', 'data', 'nav.data', dataView], // desktop sidebar (below a divider); on the phone Podaci is reached from Pregled, the palette and Podešavanja
];
// Settings: from the photo (phone) or the gear next to your name (sidebar) — not a tab
const ROUTES = [...NAV, ['podesavanja', 'settings', 'nav.settings', settingsView], ['putovanja', 'route', 'trips.title', tripsView], ['analitika', 'data', 'an.title', analyticsView], ['kako-radi', 'info', 'how.title', howView]];
const DEFAULT = 'pregled';
// Coming back to a main tab with nothing changed (no record, no preference, same link, language, day and window size) keeps what is drawn:
// show() asks for a render, and the wrapper below answers only when something is different. Other screens always render (they show live state).
const KEEP = new Set(['pregled', 'grupe', 'sobe', 'rute']);
const drawnKey = new Map(), viewReads = new Map(); let showing = null; // viewReads: the record types each screen had read when it was left (restored when it is shown again unchanged)
const keyNow = () => [storeApi.stampNow(), location.hash, getLang(), new Date().toDateString(), Math.floor(Date.now() / 60000), document.documentElement.classList.contains('is-dark'), innerWidth, innerHeight].join('|'); // minute: "pre 5 min" texts stay right; theme: line colours on the map
for (const [id, , , v] of ROUTES) {
  if (!KEEP.has(id) || !v.render) continue;
  const draw = v.render;
  v.render = function (...a) { if (showing === v && v.skipped) return; drawnKey.set(id, keyNow()); return draw.apply(this, a); };
}
const ALERT = ['error', 'reconnect', 'account', 'update']; // sync states that put a dot on Podešavanja
const viewsEl = document.getElementById('views');
const navEl = document.getElementById('nav');
const mounted = new Map(); // id → section
let active = null;

export const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };
const ctx = { go };

// ---------------- navigation ----------------
function renderNav() {
  const plan = all('plan')[0]?.name || 'TOMA';
  const s = syncStatus(), a = authState();
  navEl.innerHTML = `
    <div class="brand"><img src="icons/icon.svg" alt="" width="34" height="34"><div><b>TOMA</b><a class="brand-trip" href="#/putovanja" title="${esc(t('trips.title'))}"><small>${esc(plan)}</small>${icon('chevD')}</a></div></div>
    <button type="button" class="nav-search" data-act="palette">${icon('search')}<span>${esc(t('pal.short'))}</span><kbd>${modKey()} K</kbd></button>
    <div class="nav-items" role="tablist">${NAV.map(([id, ic, key], i) => `<a href="#/${id}" class="nav-it" data-nav="${id}" role="tab" aria-selected="false">${icon(ic)}<span>${esc(t(key + (key === 'nav.groups' ? 'Short' : '')))}</span><kbd>${i + 1}</kbd></a>${id === 'podaci' ? navSub() : ''}`).join('')}</div>
    ${navTrip()}
    <div class="nav-foot">
      <a href="#/podesavanja" class="sync-pill ${s}" data-sync-pill="${s}" title="${esc(t('sync.' + s))}">${icon({ off: 'lock', demo: 'star', syncing: 'refresh', synced: 'check', error: 'warn', reconnect: 'warn', account: 'warn', update: 'download' }[s] || 'cloud')}<span>${esc(t('sync.' + s))}</span></a>
      <a href="#/podesavanja" class="nav-set${ALERT.includes(s) ? ' alert' : ''}" data-nav-set title="${esc(t('nav.settings'))}" aria-label="${esc(t('nav.settings'))}">${icon('settings')}</a>
      <button type="button" class="nav-help" data-act="keys" title="${esc(t('set.shortcuts'))} (?)">${icon('keyboard')}</button>
    </div>`;
  markNav();
}
function navTrip() { // desktop sidebar: the open trip as a photo card + who is signed in
  const plan = all('plan')[0], me = currentUser(), a = authState();
  const pax = all('passenger', live()).length;
  return `<div class="nav-extra">${plan?.photo ? `<a href="#/pregled" class="nav-trip"><img src="${esc(plan.photo)}" alt="" loading="lazy" decoding="async"><span class="glass"><b>${esc(plan.destination || plan.name)}</b><small>${esc(dateRange(plan.date, plan.returnDate))} · ${esc(tn('pax.count', pax))}</small></span></a>` : ''}
    <a href="#/podesavanja" class="nav-me">${a.picture || me.photo ? `<img src="${esc(a.picture || me.photo)}" alt="" width="32" height="32" referrerpolicy="no-referrer">` : `<span class="avatar">${esc(me.name.split(' ').map((x) => x[0]).join('').slice(0, 2))}</span>`}<span><b>${esc(a.name || me.name)}</b><small>${esc(t('role.' + me.role))}</small></span></a></div>`;
}
// desktop sidebar: Podaci with its two parts underneath
const navSub = () => `<div class="nav-sub"><a href="#/podaci" data-sub="uvoz">${esc(t('data.mode.import'))}</a><a href="#/podaci/profili/putnici" data-sub="profili">${esc(t('data.mode.profiles'))}</a></div>`;
function markNav() {
  reapplyRtDot();
  const prof = /^#\/podaci\/profili/.test(location.hash);
  navEl.querySelectorAll('[data-sub]').forEach((a) => a.classList.toggle('on', active === 'podaci' && (a.dataset.sub === 'profili') === prof));
  document.body.dataset.sync = syncStatus(); navEl.querySelectorAll('[data-nav]').forEach((a) => { const on = a.dataset.nav === active; a.classList.toggle('on', on); a.setAttribute('aria-selected', String(on)); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }); }
navEl.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (b?.dataset.act === 'palette') openPalette(go);
  if (b?.dataset.act === 'keys') showShortcuts();
  const a = e.target.closest('[data-nav]');
  if (a && a.dataset.nav === active && a.getAttribute('href') !== location.hash) { e.preventDefault(); go(`#/${active}`); } // tap active tab → back to its top level
});

function parse() {
  const raw = (location.hash || '').replace(/^#\/?/, '');
  const [path, qs = ''] = raw.split('?');
  const [name, ...params] = path.split('/').filter(Boolean).map(decodeURIComponent);
  return { name: ROUTES.some(([id]) => id === name) ? name : DEFAULT, params, query: new URLSearchParams(qs) };
}
function route() {
  const { name, params, query } = parse(); const cameFrom = active; if (cameFrom) viewReads.set(cameFrom, new Set(readLog));
  const entry = ROUTES.find(([id]) => id === name);
  const v = entry[3];
  let sec = mounted.get(name);
  if (!sec) {
    sec = document.createElement('section');
    sec.className = `view v-${name}`;
    sec.dataset.view = name;
    viewsEl.append(sec);
    v.mount(sec, ctx);
    mounted.set(name, sec);
  }
  closeMenu();
  closeSheetsOffScreen();
  for (const [id, el] of mounted) el.hidden = id !== name;
  active = name;
  document.body.dataset.view = name; // e.g. the sidebar trip photo hides on Pregled, whose hero already shows it
  markNav();
  document.title = `${t(entry[2])} · TOMA`;
  const keep = cameFrom !== name && KEEP.has(name) && drawnKey.get(name) === keyNow(); // only a return from another screen: a link inside the same screen may change what show() derives (group, day)
  v.skipped = keep; // true: this visit keeps the drawing
  resetReads(); if (keep) for (const x of viewReads.get(name) || ['*']) readLog.add(x); shownAt = Date.now();
  showing = v; try { v.show(params, query); } finally { showing = null; }
}
addEventListener('hashchange', route);

// re-render the active screen after data changes (other screens render when shown)
let raf = 0;
// Payments never outlive their traveler: one deleted here or on another device (sync) takes the money records with it (plan 6.7)
let sweeping = false;
storeEvents.addEventListener('change', (e) => {
  if (sweeping || !(e.detail?.remote || e.detail?.types?.includes('passenger') || e.detail?.types?.includes('group') || e.detail?.types?.includes('vehicle'))) return;
  const every = { all: allTrips, get: getAny }, orphans = [...orphanPayments(every), ...orphanComms(every), ...orphanStatuses(every)]; // across every trip: a payment of another trip is not an orphan here // money records and the message log never outlive their traveler / group
  if (!orphans.length) return;
  sweeping = true; try { storeApi.quiet(() => storeApi.removeMany(orphans.map((x) => x.id))); } finally { sweeping = false; } // not the planner's own change: never an undo step
});
// A store change redraws the open screen once per frame. A screen may answer `changed(types)` with true when it already handled the change itself
// (the hotel catalogue redraws its own list; the whole Podaci screen — and the search field in it — stays as it is).
const seenTypes = new Set(); let seenAll = false;
// A background change (sync, another tab, a timer) redraws the open screen — but a person typing in one of its fields must keep the focus, the caret and the
// text they have typed (they are not saved yet). The field is found again after the redraw by what it is (tag, type, attributes) and its place.
const FIELD = 'input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=hidden]):not([type=button]):not([type=submit]), textarea';
const fieldSig = (e) => `${e.tagName}|${[...e.attributes].filter((a) => /^(id|name|type|placeholder|aria-label|data-(?!1p|bw|lp|form-type))/.test(a.name)).map((a) => `${a.name}=${a.value}`).sort().join(';')}`; // what the field is (the no-autofill attributes are added a moment after a redraw, so they are left out)
const typing = () => { const a = document.activeElement, sec = a?.matches?.(FIELD) && a.closest('.view'); if (!sec || sec.hidden || sec.dataset.view === 'reci-tomi') return null; /* Reci Tomi guards its own typing (askbox) */ const all = [...sec.querySelectorAll(FIELD)]; return { sec, sig: fieldSig(a), idx: all.indexOf(a), value: a.value, from: a.selectionStart ?? a.value.length, to: a.selectionEnd ?? a.value.length, scroll: sec.scrollTop }; };
const resumeTyping = (k) => {
  const all = [...k.sec.querySelectorAll(FIELD)].filter((e) => fieldSig(e) === k.sig); if (!all.length) return;
  const el = all.find((e) => [...k.sec.querySelectorAll(FIELD)].indexOf(e) === k.idx) || all[0];
  if (document.activeElement === el && el.value === k.value) return;
  if (el.value !== k.value) el.value = k.value;
  el.focus({ preventScroll: true }); try { el.setSelectionRange(k.from, k.to); } catch { const ty = el.type; try { el.type = 'text'; el.setSelectionRange(k.from ?? el.value.length, k.to ?? el.value.length); } catch { /* no caret to restore */ } finally { el.type = ty; } } // number / email fields have no caret API: borrow a text field's
};
storeEvents.addEventListener('change', (e) => {
  const ty = e.detail?.types; if (!ty || ty.includes('*') || e.detail?.trip) seenAll = true; else ty.forEach((x) => seenTypes.add(x));
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => { const v = ROUTES.find(([id]) => id === active)?.[3], types = [...seenTypes], all = seenAll; seenTypes.clear(); seenAll = false; if (!all && types.length) { if (v?.changed?.(types) === true) return; if (Date.now() - shownAt > 1500 && !readLog.has('*') && readLog.size && types.every((x) => !readLog.has(x))) return; } /* nothing this screen has read changed: no redraw */ const k = typing(); v?.render(); if (k) resumeTyping(k); });
});
onLang(() => {
  resetReads();
  document.documentElement.lang = t('html.lang');
  for (const [, el] of mounted) el.remove();
  mounted.clear();
  renderNav(); route();
});
onAuth(() => renderNav());

// ---------------- layout ----------------
let lastLayout = '';
function applyLayout() {
  const l = layout();
  if (l === lastLayout) return;
  document.body.classList.remove(`l-${lastLayout}`); document.body.classList.add(`l-${l}`);
  const first = !lastLayout;
  lastLayout = l;
  if (!first) for (const [id] of mounted) { const v = ROUTES.find(([x]) => x === id)[3]; if (id === active) v.layoutChanged?.(); }
}
addEventListener('resize', applyLayout);
addEventListener('storage', (e) => { if (e.key === 'toma-demo' || e.key === 'toma-sample-on') location.reload(); }); // another tab switched the sample on or off (its records were inserted / removed): this tab reloads them

// ---------------- keyboard ----------------
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeMenu(); if (closeTopSheet()) { e.preventDefault(); return; } }
  // text size: Ctrl/⌘ + / − / 0 (instead of page zoom, which would also shrink the layout)
  if ((e.ctrlKey || e.metaKey) && !e.altKey && ['+', '=', '-', '_', '0'].includes(e.key)) {
    e.preventDefault();
    if (e.key === '0') { setTextSize('system'); toast(t('set.ts.toast', { v: t('set.ts.system') })); }
    else { const i = stepTextSize(e.key === '-' || e.key === '_' ? -1 : 1); toast(t('set.ts.toast', { v: t(STEP_KEYS[i]) })); }
    ROUTES.find(([id]) => id === 'podesavanja')?.[3].render(); // Settings is a route, not a tab
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!sheetOpen()) openPalette(go); return; }
  if (sheetOpen()) return;
  const v = ROUTES.find(([id]) => id === active)?.[3];
  if (v?.keys?.(e)) { e.preventDefault(); return; }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'z' && !isTyping(e)) { // one undo stack for the whole app (the rooms screen keeps its own handling above)
    const did = e.shiftKey ? storeApi.redoStep() : storeApi.undoStep();
    if (did) toast(t(e.shiftKey ? 'undo.redone' : 'undo.undone')); else toast(t('undo.none'));
    e.preventDefault(); return;
  }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'y' && !isTyping(e)) { toast(t(storeApi.redoStep() ? 'undo.redone' : 'undo.none')); e.preventDefault(); return; }
  if (isTyping(e) || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^[1-6]$/.test(e.key)) { go(`#/${NAV[+e.key - 1][0]}`); e.preventDefault(); }
  else if (e.key === '?') { showShortcuts(); e.preventDefault(); }
});

// ---------------- online / offline ----------------
const offline = document.getElementById('offline');
const updateOnline = () => { offline.hidden = navigator.onLine !== false; };
addEventListener('online', updateOnline); addEventListener('offline', updateOnline);

// ---------------- service worker: offline + "new version" bar ----------------
let regResolve = () => {}, swApply = null; const regP = new Promise((r) => { regResolve = r; }); // the registration, for the update-before-sync gate (N9k)
function registerSW() {
  if (!('serviceWorker' in navigator)) { regResolve(null); return; }
  let updating = false, reg = null;
  let hadCtl = !!navigator.serviceWorker.controller; // first install claims the page too — that is not an update
  const typing = () => { const a = document.activeElement; return !!a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable); };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (updating) return location.reload();
    // ANOTHER tab switched to a newer version (e.g. its start-up gate): this page still runs the old code and must not keep syncing with it — reload now when that loses nothing, else the bar takes over
    if (!hadCtl) { hadCtl = true; return; } // the first claim of a page that had no worker yet is not an update — but every change after it is
    if (document.hidden || (!sheetOpen() && !typing() && !(Date.now() - (globalThis.__tomaSigningIn || 0) < 180000))) { updating = true; location.reload(); } else offer();
  });
  // Always ask the registration for the version waiting *now*: after several quick releases the one first offered may already
  // be replaced (posting to it does nothing — the bar used to stay with a greyed-out button). And never leave anyone stuck:
  // if the switch doesn't come within 3 s, reload anyway (the newest files are already in the cache).
  const apply = () => {
    if (updating) return;
    updating = true;
    const w = reg?.waiting;
    if (w) w.postMessage('SKIP_WAITING');
    setTimeout(() => location.reload(), w ? 3000 : 0);
  };
  swApply = apply;
  const bar = document.getElementById('updateBar');
  const offer = () => {
    if (!bar || !navigator.serviceWorker.controller || updating) return;
    bar.querySelector('span').textContent = t('update.ready');
    const btn = bar.querySelector('button');
    btn.textContent = t('update.reload');
    btn.disabled = false;
    btn.onclick = () => { btn.disabled = true; btn.textContent = t('update.loading'); apply(); };
    bar.hidden = false;
  };
  // in the background (user left the app), apply by itself — but never mid sign-in or with a sheet open (unsaved edits)
  document.addEventListener('visibilitychange', () => { if (document.hidden && bar && !bar.hidden && !updating && !sheetOpen() && !(Date.now() - (globalThis.__tomaSigningIn || 0) < 180000)) apply(); });
  const onLoad = (fn) => (document.readyState === 'complete' ? fn() : addEventListener('load', fn));
  onLoad(() => navigator.serviceWorker.register('sw.js').then((r) => {
    reg = r; regResolve(r);
    if (reg.waiting) offer();
    reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(); }); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    setInterval(() => { if (!document.hidden) reg.update().catch(() => {}); }, 30 * 60000);
  }).catch(() => { regResolve(null); }));
}

async function persistStorage() { try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch {} }

// Real space: one plan to fill. A device connected to Drive that has not synced yet waits for the first sync first
// (its plan may already be in Drive) — otherwise every new device would add its own empty "Moj plan".
function ensurePlan() {
  if (allTrips('plan').length) return; // (the sample's trips count: with the sample on there is something to fill, with it off an empty starter plan is made)
  if (authState().connected && !local.get('sync-at', 0) && navigator.onLine !== false && !ensurePlan.waited) { ensurePlan.waited = true; setTimeout(ensurePlan, 15000); return; }
  createStarter({ id: 'pln_main', name: t('plan.mine'), agency: '', date: '', returnDate: '' }); // never uploaded until used (N9h): an older real plan in Drive must win the first sync
}

// An archived trip is read-only except money, notes and logs: say so once, with the way back (the lock itself lives in store.js)
let roToast = 0;
storeEvents.addEventListener('readonly', () => { if (Date.now() - roToast > 4000) { roToast = Date.now(); toast(t('tr.readonly'), { kind: 'bad' }); } });
function tripBar() {
  let bar = document.getElementById('tripBar');
  const p = currentTrip();
  if (!p?.archived) { bar?.remove(); viewsEl.style.removeProperty('--bar-h'); return; }
  if (!bar) { bar = document.createElement('div'); bar.id = 'tripBar'; bar.className = 'trip-bar'; viewsEl.prepend(bar); bar.addEventListener('click', (e) => { if (e.target.closest('[data-restore]')) { if (restoreTrip(currentTrip().id)) toast(t('tr.restored')); } }); }
  bar.innerHTML = `<span>${esc(t('tr.archivedBar'))}</span><button type="button" class="btn small" data-restore>${esc(t('tr.restoreBar'))}</button>`;
  viewsEl.style.setProperty('--bar-h', bar.offsetHeight + 'px'); // the screens start under the bar
}
addEventListener('resize', () => { const bar = document.getElementById('tripBar'); if (bar) viewsEl.style.setProperty('--bar-h', bar.offsetHeight + 'px'); });
// an archived trip keeps its figures (plan.summary) up to date while payments are still being written in it — local changes only (a remote one must never start a rewrite between devices)
let sumTimer = 0;
storeEvents.addEventListener('change', (e) => { if (!e.detail?.remote && e.detail?.types?.some((ty) => ty === 'payment' || ty === 'passenger' || ty === 'group' || ty === 'vehicle')) { clearTimeout(sumTimer); sumTimer = setTimeout(refreshSummaries, 700); } });
storeEvents.addEventListener('change', (e) => { tripBar(); if (e.detail?.trip || e.detail?.types?.includes('plan') || e.detail?.types?.includes('*')) renderNav(); });

// ---------------- boot ----------------
async function boot() {
  applyTheme();
  applyTextSize();
  initLang();
  document.documentElement.lang = t('html.lang');
  applyLayout();
  await initStore({ seed: seedAll, seedVersion: SEED_VERSION });
  ensurePlan();
  migratePacking(allTrips('plan'), storeApi.updateMany); // the old default medicine line leaves the saved packing lists
  document.body.classList.toggle('is-demo', demoMode());
  document.documentElement.style.setProperty('--demo-label', JSON.stringify(t('demo.badge')));
  renderNav();
  tripBar();
  initEdgeFades();
  // A photo that cannot load (a deleted sample photo, a web photo while offline) is hidden — never a broken-image mark.
  document.addEventListener('error', (e) => { if (e.target?.tagName === 'IMG') e.target.style.display = 'none'; }, true);
  initPickers();
  if (!location.hash) history.replaceState(null, '', `#/${DEFAULT}`);
  route();
  window.__tomaBoot && (window.__tomaBoot.done = true);
  if (window.__tomaBoot?.hide) window.__tomaBoot.hide(); else document.getElementById('boot')?.remove();
  updateOnline();
  registerSW();
  warmMap(); // idle, after start-up: the map libraries are fetched and compiled before the first visit to Rute
  startPrimer(); // the sample agency: a small 'Primer' marker and, after 24 h, a calm way out
  startNoAutofill(); // the browser never offers to save a password, address or name from TOMA
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 800));
  // N9k: ask for a newer version FIRST and switch to it before anything is written to the shared Drive folder (an outdated device must never sync)
  const ss = (k, v) => { try { return v === undefined ? sessionStorage.getItem(k) : sessionStorage.setItem(k, v); } catch { return null; } };
  const gate = updateBeforeSync({ controller: !!navigator.serviceWorker?.controller, online: () => navigator.onLine !== false, getReg: () => regP, safe: () => !sheetOpen() && !(Date.now() - (globalThis.__tomaSigningIn || 0) < 180000), apply: () => swApply?.(), capMs: (location.hostname === '127.0.0.1' && Number(localStorage.getItem('toma-gate-cap'))) || undefined /* tests only: a loaded test machine needs longer than the phone's 8 s to install a new worker */, guard: { get: () => Number(ss('toma-upd-at') || 0), set: (v) => ss('toma-upd-at', String(v)) } });
  idle(() => { initAuth(); persistStorage(); initFeedback(); gate.then((reloading) => { if (location.hostname === '127.0.0.1') { globalThis.__tomaDoc ||= Math.random().toString(36).slice(2); ss('toma-gate-log', JSON.stringify([...JSON.parse(ss('toma-gate-log') || '[]'), [globalThis.__tomaDoc, reloading]])); } if (reloading) return; if (location.hostname === '127.0.0.1') { globalThis.__tomaDoc ||= Math.random().toString(36).slice(2); ss('toma-sync-docs', JSON.stringify([...JSON.parse(ss('toma-sync-docs') || '[]'), globalThis.__tomaDoc])); } /* tests only: which page started the sync */ startSync({ onApplied: () => { ensurePlan(); renderNav(); } }); startRecs({ acct: () => { const a = authState(); return a.userId || a.email || ''; }, makeDrive: () => createDrive({ token: (force) => getToken({ force, silent: true }) }), ready: () => { const a = authState(); return a.connected && !a.needsReconnect && navigator.onLine !== false; } }); }); sweepTranscripts().catch(() => {}); let swT = 0; storeEvents.addEventListener('change', (e) => { const ty = e.detail?.types || []; if (!(ty.includes('note') || ty.includes('plan') || ty.includes('*'))) return; clearTimeout(swT); swT = setTimeout(() => sweepTranscripts().catch(() => {}), globalThis.__tomaTextSweepMs ?? 12000); }); /* a deleted note or trip takes its kept call text with it — after the undo window */ const recoverCall = () => recoverRecording({ isLive: (sid) => !!globalThis.__tomaRecLive?.has(sid), addTake, attach: attachAudio }).then((r) => { if (r) toast(t('rc.recovered')); }).catch(() => {}); recoverCall(); setTimeout(recoverCall, 20000); document.addEventListener('visibilitychange', () => { if (!document.hidden) recoverCall(); }); });
  idle(() => { import('./restorepoints.js').then((m) => { const day = () => m.dailySnapshot().catch(() => {}); setTimeout(day, 20000); setInterval(day, 3600e3); }).catch(() => {}); }); // N9l: a restore point at least once a day (device-only)
  armSampleGuard(); // the first traveler or call recorded in the sample plan asks once (the PRIMER badge is gone)
  forgetKeepSwitch(); // the old on/off flag of the full recording text is gone: it is always kept
  startTakes(); // MI.11: what was recorded and not yet processed is processed now (the safeguard) — never lost
  if (local.get('primer-reset-note', 0)) { local.del('primer-reset-note'); setTimeout(() => toast(t('primer.remoteReset')), 900); } // this device's sample was reset from another device
  if (location.hostname === '127.0.0.1') window.__toma = { store: storeApi, syncNow, syncInfo, sampleNudge, clearSampleFolder, seedAll }; // tests only
  let lastSync = '';
  onSync((i) => { if (i.status === 'synced') ensurePlan(); const k = i.status + i.pending; if (k !== lastSync) { lastSync = k; renderNav(); } });
  setTimeout(() => installBanner(installFlow), 4000);
  setTimeout(() => offerTour(go), window.__tomaBoot?.intro ? 2600 : 1200); // first launch: a one-time offer of the guided tour
  storeEvents.addEventListener('error', () => toast(t('store.error'), { kind: 'bad' }));
}
boot().catch((e) => { console.error(e); window.__tomaBoot?.fail?.(); });
