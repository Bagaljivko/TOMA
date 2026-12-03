// v.html — the driver's sheet (plan 3a). Opened from the link the planner sends; nothing else of TOMA runs here
// (no intro, tour, sync or sample data). The package is kept on the phone (device-only `local`), so it opens offline,
// and wiped after its expiry (return date + 3 days).
import { local as real } from './store.js';
import { markOutText } from './outmark.js';
import { t, tn } from './i18n.js';
import { esc, icon, sheet, toast, menu } from './ui.js';
import { startNoAutofill } from './noautofill.js';
import { hhmm } from './model.js';
import { decodePkg, encodePkg, routeLinks, parseGuideHash, parseHostedHash, fetchShared, openPkg } from './share.js';
import { driverEvent, travelerEvent } from './calendar.js';
import { windowState, cached, loadForecast, tripDays, adviceKeys, sweepForecasts, SOURCE_URL, LICENCE_URL } from './weather.js';
import { addToCalendar } from './views/calui.js';
import { GOOGLE_API_KEY } from './config.js';
import { taxBand } from './docs.js';
import { bindMenu, closeTopSheet, coarse } from './ui.js';
import { go } from './nav.js';
import { navigate } from './views/navui.js';
import { brandColors, initials, brandName } from './brand.js';
import { statusRowHtml, statusSheet } from './views/statusui.js';
import { fieldCardHtml, fieldSheet } from './views/fieldui.js';
import { NOTES_PREFIX } from './fieldnotes.js';

// Preview (the planner looking at what parents / the driver see): nothing is kept on this device — an in-memory copy stands in for the
// phone's storage, so a preview never replaces a real sheet. A package made from the sample (demo) is treated the same way.
const PV = () => /[#&]pv=1\b/.test(location.hash), BACK = () => /[#&]back=1\b/.test(location.hash), WAS = () => (/[#&]was=(\d+)\b/.exec(location.hash) || [])[1]; // read at each load: the hash can change under an open page
const IN_FRAME = (() => { try { return window.top !== window; } catch { return true; } })();
let volatile = PV();
const memo = new Map();
const local = {
  get: (k, d) => (volatile ? (memo.has(k) ? memo.get(k) : d) : real.get(k, d)),
  set: (k, v) => (volatile ? void memo.set(k, v) : real.set(k, v)),
  del: (k) => (volatile ? void memo.delete(k) : real.del(k)),
  keys: (pre = '') => (volatile ? [...memo.keys()].filter((k) => k.startsWith(pre)) : real.keys(pre)),
};
const el = document.getElementById('vw');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }; // the phone's local date (Serbia), not UTC
const dark = () => matchMedia('(prefers-color-scheme: dark)').matches;
const theme = () => { document.documentElement.classList.toggle('is-dark', dark()); paintBrand(); document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark() ? '#0A0A0B' : '#F7F7F5'); };
// Branding (N8): the agency colour only ever reaches the page through two custom properties, picked for the light or the dark page
var brandId = '';
function paintBrand() { const c = brandColors(brandId, dark()); el.classList.toggle('branded', !!c); if (c) { el.style.setProperty('--b-fill', c.fill); el.style.setProperty('--b-on', c.on); } else { el.style.removeProperty('--b-fill'); el.style.removeProperty('--b-on'); } }
/** The top strip. Unbranded pages keep the plain TOMA strip; with a colour or a logo: tile (logo on a white plate, else the agency's initials) + name + what the page is for. */
function strip(pkg, role, plain, tag = true) {
  const off = tag ? `<span class="tag">${esc(t('vw.offline'))}</span>` : '';
  if (!pkg.ac && !pkg.lg) return `<header class="vw-top"><img src="icons/icon.svg" alt="" width="26" height="26"><span>${esc(plain)}</span>${off}</header>`;
  const tile = pkg.lg ? `<span class="vw-logo"><img src="${esc(pkg.lg)}" alt=""></span>` : initials(brandName(pkg.ag) || pkg.ag) ? `<span class="vw-logo mono" aria-hidden="true">${esc(initials(brandName(pkg.ag) || pkg.ag))}</span>` : '<img src="icons/icon.svg" alt="" width="28" height="28">';
  return `<header class="vw-top brand">${tile}<span class="vw-who"><b>${esc(brandName(pkg.ag) || 'TOMA')}</b><small>${esc(role.replace(/^TOMA · /, ''))}</small></span>${off}</header>`;
}
// A logo with light lettering (white on transparent) is invisible on the white tile: such a logo gets the agency colour behind it.
const lightLogo = (img) => { try { const c = document.createElement('canvas'); c.width = c.height = 12; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, 12, 12); const d = x.getImageData(0, 0, 12, 12).data; let sum = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; n++; } return n > 8 && sum / n / 255 > 0.62; } catch { return false; } };
const tileLogos = (root = document) => root.querySelectorAll('.vw-logo:not(.mono) img').forEach((im) => { const go = () => im.parentElement.classList.toggle('on-brand', lightLogo(im)); im.complete ? go() : im.addEventListener('load', go, { once: true }); });
new MutationObserver((m) => { if (m.some((r) => r.addedNodes.length)) tileLogos(); }).observe(document.documentElement, { childList: true, subtree: true });
theme(); matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', theme);

// one storage slot per sheet: kind + its own id (vehicle/group + plan); older links without an id fall back to vehicle + date
const keyOf = (p) => `${p.k}-${(p.id || `${p.veh?.[0] || ''}-${p.date || ''}`).replace(/[^\w.-]/g, '_')}`;
const hasPin = (s) => Number.isFinite(s.lat) && Number.isFinite(s.lng);
const fmtDay = (d) => (d ? new Intl.DateTimeFormat('sr-Latn-RS', { weekday: 'short', day: 'numeric', month: 'long' }).format(new Date(d + 'T00:00')) : '');
const digits = (ph) => String(ph || '').replace(/[^\d+]/g, '');
const KIND = { p: 'pickup', r: 'rest', d: 'drop' };

let shownKey = ''; // the page on screen
let wxNow = {}; // the forecast answer of this visit (loaded on a tap)
let staleNow = null; // the newer package kept on this phone while an older link is shown
let movedNow = null; // [old, new] first departure minute, when the link brings a changed time (a newer link, or the planner's preview)
const firstMin = (p) => (p.k === 'trv' ? p.s?.[0]?.[5] : p.s?.[0]?.[6]);
/** The first stop whose time changed between two versions of the same page (stops matched by name) → [old, new], else null. */
const timeOf = (p, x) => (p.k === 'trv' ? x[5] : x[6]), nameOf = (p, x) => (p.k === 'trv' ? x[0] : x[1]);
function movedOf(a, b) { for (const x of b.s || []) { const y = (a.s || []).find((z) => nameOf(a, z) === nameOf(b, x)); if (y && Number.isFinite(timeOf(a, y)) && Number.isFinite(timeOf(b, x)) && timeOf(a, y) !== timeOf(b, x)) return [timeOf(a, y), timeOf(b, x)]; } return null; }
function banner() {
  if (movedNow) {
    const m = document.createElement('div'); m.className = 'vw-stale vw-moved'; m.setAttribute('role', 'status');
    m.innerHTML = `<span>${icon('warn')} ${esc(t('trv.moved', { a: hhmm(movedNow[0]), b: hhmm(movedNow[1]) }))}</span>`;
    el.prepend(m);
  }
  if (!staleNow) return;
  const b = document.createElement('div'); b.className = 'vw-stale'; b.setAttribute('role', 'status');
  b.innerHTML = `<span>${icon('warn')} ${esc(t('trv.staleVer', { t: hhmm(firstMin(staleNow)) }))}</span><button type="button" class="btn small">${esc(t('trv.staleOpen'))}</button>`;
  b.querySelector('button').onclick = () => { const n = staleNow; staleNow = null; history.replaceState(null, '', location.pathname + location.search); render(n); };
  el.prepend(b);
}
const expired = (p) => !!p.exp && today() > p.exp;

/** Every open: delete every stored sheet whose trip is over (names never linger on the phone). */
async function sweep() {
  for (const k of local.keys('view-pkg-')) {
    const key = k.slice('view-pkg-'.length), rec = local.get(k, null), payload = typeof rec === 'string' ? rec : rec?.p;
    let p = null; try { p = payload && (await decodePkg(payload)); } catch {}
    if (!p || expired(p)) wipe(key);
  }
  for (const k of local.keys(NOTES_PREFIX)) if (!local.get('view-pkg-' + k.slice(NOTES_PREFIX.length), null)) local.del(k); // notes whose list is gone (revoked while a sheet was open, an old copy) never linger
  sweepForecasts(local, Date.now(), local.keys('view-pkg-').length > 0); // kept forecasts leave with the trip they were for
}
function wipe(key) { local.del('view-pkg-' + key); local.del('view-count-' + key); local.del('view-pack-' + key); local.del('view-chk-' + key); local.del('view-cal-' + key); local.del('view-stop-' + key); local.del(NOTES_PREFIX + key); if (local.get('view-last', '') === key) local.del('view-last'); }

async function load() {
  volatile = PV(); // a preview or a sample link keeps nothing; a real link after it keeps as usual
  await sweep();
  const gh = parseGuideHash(location.hash);
  if (gh) return loadGuide(gh);
  const th = parseHostedHash(location.hash);
  if (th) return loadGuide(th, 'trv'); // the parents' page kept on the planner's Drive
  const m = /[#&]d=([\w.-]+)/.exec(location.hash);
  let pkg = null;
  if (m) {
    try { pkg = await decodePkg(m[1]); } catch (e) { return fail(t(e.code === 'newer' ? 'vw.newer' : 'vw.bad')); }
    if (pkg.demo) volatile = true; // a sample link keeps nothing on this device
    if (expired(pkg)) { wipe(keyOf(pkg)); return fail(t('vw.expired')); } // an old link never replaces a valid sheet
    movedNow = null; { const wv = WAS(), was = wv !== undefined ? +wv : null, now = firstMin(pkg); if (was !== null && Number.isFinite(now) && was !== now) movedNow = [was, now]; }
    const have = local.get('view-pkg-' + keyOf(pkg), null); let newer = null;
    if (have?.g && pkg.k === 'trv') return loadGuide({ id: have.g[0], key: have.g[1] }, 'trv'); // this phone already has the LIVE page of this group: an older long link from the chat never replaces it
    if (have && !have.g) { try { const cur = await decodePkg(typeof have === 'string' ? have : have.p); if ((cur.at || 0) > (pkg.at || 0)) newer = cur; } catch { /* the kept copy is unreadable: the link wins */ } }
    if (!newer && have && !have.g && !volatile) { try { const cur = await decodePkg(typeof have === 'string' ? have : have.p); if (cur.k === pkg.k && (pkg.at || 0) > (cur.at || 0)) movedNow = movedOf(cur, pkg); } catch { /* unreadable kept copy */ } }
    if (newer) { staleNow = newer; return render(pkg); } // an OLDER link never overwrites the newer page kept on this phone: it is shown with a notice and a way to the latest
    staleNow = null;
    local.set('view-pkg-' + keyOf(pkg), { p: m[1], at: Date.now() }); local.set('view-last', keyOf(pkg));
  } else {
    const keys = [local.get('view-last', ''), ...local.keys('view-pkg-').map((k) => k.slice('view-pkg-'.length))].filter(Boolean);
    for (const key of keys) { const rec = local.get('view-pkg-' + key, null); if (!rec) continue; if (rec.g) return loadGuide({ id: rec.g[0], key: rec.g[1] }, key.startsWith('trv-') ? 'trv' : 'gd'); try { pkg = await decodePkg(typeof rec === 'string' ? rec : rec.p); break; } catch {} }
    if (!pkg) return fail(t('vw.none'));
  }
  render(pkg);
}
/**
 * The guide's list (plan 3c): an encrypted file on the planner's Drive; the key is the last part of the link. The copy kept
 * on this phone is shown at once (works without signal), then refreshed. A deleted file = the planner revoked the link:
 * the copy is wiped.
 */
async function loadGuide({ id, key }, want = 'gd') {
  const slots = () => local.keys('view-pkg-').map((k) => k.slice('view-pkg-'.length)).filter((k) => local.get('view-pkg-' + k, null)?.g?.[0] === id);
  const mine = slots().find((k) => local.get('view-pkg-' + k, null).g[1] === key);
  let shown = null;
  if (mine) { try { shown = await decodePkg(local.get('view-pkg-' + mine).p); render(shown); } catch {} }
  if (!shown) el.innerHTML = `<div class="vw-empty">${icon('refresh')}<p>${esc(t('gl.v.loading'))}</p></div>`;
  let pkg;
  try { pkg = await openPkg(await fetchShared(id, GOOGLE_API_KEY), key); }
  catch (e) {
    if (e.code === 'gone') { slots().forEach(wipe); closeTopSheet(); return fail(t('gl.v.revoked')); }
    if (!shown) fail(t(e.code === 'newer' ? 'vw.newer' : e.code === 'bad' ? 'gl.v.bad' : 'gl.v.offline'));
    return; // no signal / Drive busy: the copy on the phone stays
  }
  if (pkg.k !== want) return fail(t('gl.v.bad')); // a parents' file opened as a guide list (or the reverse) is refused
  if (expired(pkg)) { wipe(keyOf(pkg)); return fail(t('vw.expired')); }
  if (!pkg.demo) { local.set('view-pkg-' + keyOf(pkg), { p: await encodePkg(pkg), at: Date.now(), g: [id, key] }); local.set('view-last', keyOf(pkg)); } // a link made from the sample keeps nothing on the phone
  if (!shown || JSON.stringify(shown) !== JSON.stringify(pkg)) render(pkg);
}
function fail(msg) { el.innerHTML = `<div class="vw-empty">${icon('warn')}<p>${esc(msg)}</p></div>`; }

function backBar(pkg) {
  if (IN_FRAME || !(BACK() || pkg.demo)) return;
  const b = document.createElement('div'); b.className = 'vw-backbar';
  b.innerHTML = `<a href="./" data-back>${icon('chevL')}<span>${esc(t(pkg.demo ? 'pv.bar' : 'pv.barReal'))}</span></a>`;
  b.querySelector('a').onclick = (e) => { e.preventDefault(); if (history.length > 1 && document.referrer) history.back(); else location.href = './'; };
  el.prepend(b);
}
function render(pkg) { paintPkg(pkg); banner(); backBar(pkg); }
// What leaves this page is marked PRIMER only when the PACKAGE says it was made from the sample — never because of this phone's own sample mode (a real driver on a fresh phone would send PRIMER).
let pkgDemo = false;
const markOut = (text) => markOutText(text, pkgDemo, t('ex.markPrefix'));
function paintPkg(pkg) {
  pkgDemo = !!pkg.demo;
  brandId = pkg.ac || ''; paintBrand();
  document.title = t(pkg.k === 'gd' ? 'gl.v.title' : pkg.k === 'trv' ? (pkg.gk === 'school' ? 'vw.titleParents' : 'vw.titleTravelers') : 'vw.titleDriver');
  if (pkg.k === 'trv') return renderTrv(pkg);
  if (pkg.k === 'gd') return renderGd(pkg);
  const stops = pkg.s.map(([k, name, city, address, lat, lng, min, board, drop], i) => ({ i, kind: KIND[k] || 'pickup', name, city, address, lat, lng, min, board: board || [], drop: drop || 0 }));
  const key = keyOf(pkg), counts = local.get('view-count-' + key, {});
  const seated = (s) => (counts[s.i] || []).filter((n) => s.board.includes(n)).length;
  const back = /\.b$/.test(pkg.id); // the way home (plan 6.4): boarding is at the hotel, the numbered stops are the drop-offs
  const numbered = stops.filter((s) => s.kind === (back ? 'drop' : 'pickup'));
  const nPick = numbered.length;
  el.innerHTML = `
    ${strip(pkg, t('vw.for'), [brandName(pkg.ag) || 'TOMA', t('vw.for').replace(/^TOMA · /, '')].join(' · '))}
    <div class="vw-h"><h1>${esc(pkg.trip || 'TOMA')}</h1><p>${[fmtDay(pkg.date), ...pkg.veh.filter(Boolean)].filter(Boolean).map((x) => `<span class="nw">${esc(x)}</span>`).join(' · ')}</p>${pkg.drv ? `<p class="vw-drv">${icon('user')} ${esc(pkg.drv)}</p>` : ''}</div>
    <button type="button" class="btn primary vw-go" data-act="route">${icon('play')}<span>${esc(t('vw.route'))}</span></button>
    ${staleNow ? '' : `<button type="button" class="btn vw-cal" data-act="cal">${icon('calendar')}<span>${esc(t('vw.cal'))}</span></button>`}
    ${statusRowHtml()}
    <ol class="vw-stops">${stops.map((s) => {
      const n = numbered.includes(s) ? String(numbered.indexOf(s) + 1) : '';
      const where = [s.city, s.address].filter(Boolean).join(' · ');
      const sub = s.kind === 'rest' ? t('vw.rest') : s.kind === 'drop' ? (back ? [s === stops.at(-1) ? t('vw.arrive') : '', where].filter(Boolean).join(' · ') : t('vw.arrive')) : where;
      const cnt = s.kind === 'pickup' && s.board.length ? `<button type="button" class="vw-cnt ${seated(s) === s.board.length ? 'done' : ''}" data-count="${s.i}">${seated(s) === s.board.length ? icon('check') : ''}${seated(s)}/${s.board.length}</button>` : s.kind === 'drop' && s.drop ? `<b class="vw-off">−${esc(String(+s.drop || 0))}</b>` : '<span></span>';
      return `<li class="vw-stop ${s.kind}"><span class="vw-n">${n || icon(s.kind === 'rest' ? 'coffee' : 'hotel')}</span>
        <span class="vw-m"><b>${esc(s.name)}</b><small><span class="vw-t">${hhmm(s.min)}</span>${sub ? ` · ${esc(sub)}` : ''}</small></span>${cnt}
        ${hasPin(s) ? `<button type="button" class="btn small vw-nav" data-nav="${s.i}" aria-label="${esc(t('nav.go'))}" title="${esc(t('nav.go'))}">${icon('map')}</button>` : '<span class="vw-nav-none"></span>'}</li>`;
    }).join('')}</ol>
    <div class="vw-calls">${(pkg.g || []).filter(([, ph]) => ph).map(([nm, ph]) => `<a class="btn" href="tel:${esc(digits(ph))}">${icon('phone')}<span>${esc(t('vw.guide', { name: nm.split(' ')[0] }))}</span></a>`).join('')}${pkg.ap ? `<a class="btn" href="tel:${esc(digits(pkg.ap))}">${icon('phone')}<span>${esc(t('vw.agency'))}</span></a>` : ''}</div>
    <p class="hint vw-foot">${esc(tn('vw.stops', nPick))} · ${esc(t('vw.until', { d: fmtDay(pkg.exp) }))}</p>`;

  el.onclick = (e) => {
    const b = e.target.closest('[data-act],[data-nav],[data-count],[data-st]'); if (!b) return;
    if (b.dataset.st) { const last = stops.at(-1); statusSheet({ mark: markOut, kind: b.dataset.st, who: pkg.veh[0], label: pkg.veh.filter(Boolean).join(' · '), trip: pkg.trip, plannedEnd: last ? hhmm(last.min) : '', place: last?.name || '', ap: pkg.ap, dir: back ? 'back' : 'out' }); }
    else if (b.dataset.nav) { const s = stops[+b.dataset.nav]; navigate({ lat: s.lat, lng: s.lng, name: s.name }); }
    else if (b.dataset.count) countSheet(stops[+b.dataset.count], { key, counts, who: pkg.veh[0], ap: pkg.ap, redraw: () => render(pkg) });
    else if (b.dataset.act === 'route') {
      const links = routeLinks(stops); /* out:ok — map route URLs, no message text */
      if (links.length === 1) go(links[0], true);
      else menu(links.map((u, i) => ({ label: t('vw.part', { n: i + 1, of: links.length }), icon: 'map', onClick: () => go(u, true) })), { title: t('vw.route') });
    } else if (b.dataset.act === 'cal') calendar();
  };

  function calendar() { addToCalendar(driverEvent(pkg, stops, t, { today: today() })); } // opens the calendar app (views/calui.js); the entry never carries this page's link (it holds the boarding names)
}

/** Head count at one stop: a tick list kept on the phone, with 'Javi kancelariji'. Used by the driver's and the guide's page. */
function countSheet(s, { key, counts, who, ap, redraw }) {
  const on = new Set((counts[s.i] || []).filter((n) => s.board.includes(n)));
  const save = () => { counts[s.i] = [...on]; local.set('view-count-' + key, counts); };
  const head = () => `<div class="vw-cnt-h"><b>${on.size}</b><span>/ ${s.board.length} ${esc(t('vw.inVehicle'))}</span>${on.size < s.board.length ? `<span class="tag warn">${esc(t('vw.missingN', { n: s.board.length - on.size }))}</span>` : `<span class="tag">${esc(t('vw.all'))}</span>`}</div>`;
  const rows = () => s.board.map((n, i) => `<button type="button" class="vw-pax ${on.has(n) ? 'on' : ''}" data-p="${i}" role="checkbox" aria-checked="${on.has(n)}"><span class="vw-box">${on.has(n) ? icon('check') : ''}</span><span class="vw-pn">${esc(n)}</span>${on.has(n) ? '' : `<span class="tag warn">${esc(t('vw.notIn'))}</span>`}</button>`).join('');
  const sh = sheet({ title: `${s.name} · ${hhmm(s.min)}`, sub: t('vw.tapRow'), size: 'lg', className: 'vw-count',
    body: `<div data-head>${head()}</div><div class="vw-list" data-list>${rows()}</div>`,
    actions: [{ label: t('common.close'), kind: 'ghost' }, { label: t('vw.report'), kind: 'primary', onClick: () => { report(); return false; } }] });
  sh.body.addEventListener('click', (e) => {
    const r = e.target.closest('[data-p]'); if (!r) return;
    const n = s.board[+r.dataset.p]; if (on.has(n)) on.delete(n); else on.add(n);
    save(); sh.body.querySelector('[data-head]').innerHTML = head(); sh.body.querySelector('[data-list]').innerHTML = rows(); redraw();
  });
  function report() {
    const missing = s.board.filter((n) => !on.has(n));
    const text = markOut(t('vw.reportText', { veh: who, stop: s.name, time: hhmm(s.min), n: on.size, of: s.board.length }) + (missing.length ? ' ' + t('vw.reportMissing', { names: missing.join(', ') }) : ''));
    const q = encodeURIComponent(text), ph = digits(ap);
    menu([{ label: 'Viber', icon: 'chat', onClick: () => go(`viber://forward?text=${q}`) }, /* out:ok — text marked where built / not message text */
      { label: 'WhatsApp', icon: 'chat', onClick: () => go(`https://wa.me/${ph.replace(/^\+/, '')}?text=${q}`) }, /* out:ok — text marked where built / not message text */
      { label: 'SMS', icon: 'phone', onClick: () => go(`sms:${ph}?&body=${q}`) }, /* out:ok — text marked where built / not message text */
      { label: t('rem.copy'), icon: 'link', onClick: async () => { try { await navigator.clipboard.writeText(text); toast(t('rem.copied')); } catch { toast(text); } } }], { title: t('vw.report') }); /* out:ok — text marked where built / not message text */
  }
}

// ---------------- the guide's page (plan 3c) ----------------
function renderGd(pkg) {
  pkgDemo = !!pkg.demo;
  const key = keyOf(pkg), counts = local.get('view-count-' + key, {});
  const stops = pkg.s.map(([k, name, city, address, lat, lng, min, board, drop, veh], i) => ({ i, kind: KIND[k] || 'pickup', name, city, address, lat, lng, min, board: board || [], drop: drop || 0, veh }));
  const pax = pkg.p.map(([name, age, room, pickup, health, gName, gPhone, flag], i) => ({ i, name, age, room, pickup, health, gName, gPhone, flag }));
  const h = pkg.h ? { name: pkg.h[0], address: pkg.h[1], city: pkg.h[2], lat: pkg.h[3], lng: pkg.h[4], checkIn: pkg.h[5], phone: pkg.h[6] } : null;
  const multi = new Set(stops.map((s) => s.veh).filter(Boolean)).size > 1;
  const seated = (s) => (counts[s.i] || []).filter((n) => s.board.includes(n)).length;
  const lbl = (txt) => `<h2 class="vw-lbl">${esc(txt)}</h2>`;
  const flagTag = (p) => (p.flag === 'a' ? `<span class="tag warn">${esc(t('gl.v.allergy'))}</span>` : p.flag === 'd' ? `<span class="tag">${esc(t('gl.v.diet'))}</span>` : '');
  const row = (p) => `<button type="button" class="vw-pax gd-row" data-pax="${p.i}"><span class="vw-pn">${esc(p.name)} ${flagTag(p)}</span>${p.room ? `<small class="muted">${esc(t('gl.v.room', { n: p.room }))}</small>` : ''}${icon('chevR')}</button>`;
  const flagged = pax.filter((p) => p.flag); // everyone with an allergy or a diet is always on the first screen
  const top = [...flagged, ...pax.filter((p) => !p.flag).slice(0, Math.max(0, 5 - flagged.length))], more = pax.length - top.length;
  // ---- Provere (FA.3): hotel check-in tasks + handing children over on return. Ticks live only on this phone.
  const chk = { hotel: [], ret: {}, ...local.get('view-chk-' + key, {}) };
  const saveChk = () => local.set('view-chk-' + key, chk);
  const seen = new Map();
  const kids = (pkg.gk === 'school' ? pax.filter((p) => !p.age || p.age < 18) : []).map((p) => { const n = (seen.get(p.name) || 0) + 1; seen.set(p.name, n); return { ...p, id: n > 1 ? `${p.name}#${n}` : p.name }; }); // namesakes stay apart
  const rooms = new Set(pax.map((p) => p.room).filter(Boolean)).size;
  const nights = pkg.date && pkg.rd ? Math.max(1, Math.round((new Date(pkg.rd + 'T12:00') - new Date(pkg.date + 'T12:00')) / 864e5)) : 0;
  const band = { free: 0, half: 0, full: 0 }; pax.forEach((p) => { const b = p.age ? taxBand(p.age) : ''; if (b) band[b]++; });
  const allergic = pax.filter((p) => p.flag === 'a').map((p) => p.name);
  const tasks = h ? [
    { k: 'rooming', title: t('ck.t.rooming') }, { k: 'guests', title: t('ck.t.guests') },
    { k: 'keys', title: t('ck.t.keys'), sub: rooms ? tn('ck.rooms', rooms) : '' },
    { k: 'tax', title: t('ck.t.tax'), sub: [band.free && t('ck.tax.free', { n: band.free }), band.half && t('ck.tax.half', { n: band.half }), band.full && t('ck.tax.full', { n: band.full }), nights && tn('dx.nights', nights)].filter(Boolean).join(' · ') },
    allergic.length && { k: 'allergy', title: t('ck.t.allergy'), sub: allergic.join(', ') },
    { k: 'meals', title: t('ck.t.meals') },
  ].filter(Boolean) : [];
  const doneTasks = () => tasks.filter((x) => chk.hotel.includes(x.k)).length;
  const handed = () => kids.filter((k) => chk.ret[k.id]).length;
  const checkRow = (id, title, sub, n, of) => `<button type="button" class="vw-pax gd-row ck-open" data-check="${id}"><span class="vw-pn">${esc(title)}<small>${esc(sub)}</small></span><b class="ck-n">${n}/${of}</b>${icon('chevR')}</button>`;
  const checksHtml = () => (tasks.length || kids.length ? `<div class="vw-card gd-list" data-checks>${tasks.length ? checkRow('hotel', t('ck.hotel'), [h.name, h.checkIn && t('ck.from', { t: h.checkIn })].filter(Boolean).join(' · '), doneTasks(), tasks.length) : ''}${kids.length ? checkRow('return', t('ck.return'), [fmtDay(pkg.rd), pkg.rp].filter(Boolean).join(' · '), handed(), kids.length) : ''}</div>` : '');
  const drawChecks = () => { const c = el.querySelector('[data-checks]'); if (c) c.outerHTML = checksHtml(); };
  const sendMenu = (text, title) => { text = markOut(text); const q = encodeURIComponent(text), ph = digits(pkg.ap); menu([{ label: 'Viber', icon: 'chat', onClick: () => go(`viber://forward?text=${q}`) }, { label: 'WhatsApp', icon: 'chat', onClick: () => go(`https://wa.me/${ph.replace(/^\+/, '')}?text=${q}`) }, { label: 'SMS', icon: 'phone', onClick: () => go(`sms:${ph}?&body=${q}`) }, { label: t('rem.copy'), icon: 'link', onClick: async () => { try { await navigator.clipboard.writeText(text); toast(t('rem.copied')); } catch { toast(text); } } }], { title }); };

  function hotelSheet() {
    const head = () => { const n = doneTasks(); return `<div class="vw-cnt-h"><b>${n}</b><span>/ ${tasks.length} ${esc(t('ck.done'))}</span><span class="tag">${esc(n === tasks.length ? t('ck.allDone') : t('ck.left', { n: tasks.length - n }))}</span></div>`; };
    const rows = () => tasks.map((x) => { const on = chk.hotel.includes(x.k); return `<button type="button" class="vw-pax ck-row ${on ? 'on' : ''}" data-task="${x.k}" role="checkbox" aria-checked="${on}"><span class="vw-box">${on ? icon('check') : ''}</span><span class="vw-pn">${esc(x.title)}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span></button>`; }).join('');
    const sh = sheet({ title: t('ck.hotel'), sub: [h.name, tn('dx.guests', pax.length), rooms && tn('ck.rooms', rooms)].filter(Boolean).join(' · '), size: 'lg', className: 'vw-count ck-hotel',
      body: `<div data-head>${head()}</div><div class="vw-list" data-list>${rows()}</div><p class="hint">${esc(t('ck.local'))}</p>`,
      actions: [{ label: t('common.close'), kind: 'ghost' }, { label: t('vw.report'), kind: 'primary', onClick: () => { const open = tasks.filter((x) => !chk.hotel.includes(x.k)).map((x) => x.title); sendMenu(t('ck.hotelMsg', { grp: pkg.grp, hotel: h.name, n: doneTasks(), of: tasks.length }) + (open.length ? ' ' + t('ck.openMsg', { list: open.join(', ') }) : ''), t('vw.report')); return false; } }] });
    sh.body.addEventListener('click', (e) => {
      const r = e.target.closest('[data-task]'); if (!r) return;
      const k = r.dataset.task; chk.hotel = chk.hotel.includes(k) ? chk.hotel.filter((x) => x !== k) : [...chk.hotel, k];
      saveChk(); sh.body.querySelector('[data-head]').innerHTML = head(); sh.body.querySelector('[data-list]').innerHTML = rows(); drawChecks();
    });
  }

  function returnSheet() {
    const WHO = { parent: (k) => k.gName || t('ck.w.parent'), other: () => t('ck.w.other'), grand: () => t('ck.w.grand'), else: () => t('ck.w.else') };
    const fold = (x) => String(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'dj');
    let q = '';
    const head = () => { const n = handed(), left = kids.length - n; return `<div class="vw-cnt-h"><b>${n}</b><span>/ ${kids.length} ${esc(t('ck.handed'))}</span><span class="tag ${n && left ? 'warn' : ''}">${esc(left ? t('ck.waiting', { n: left }) : t('ck.allHanded'))}</span></div>`; };
    const rows = () => kids.filter((k) => !q || fold(k.name).includes(q)).map((k) => {
      const who = chk.ret[k.id], line = who ? t('ck.handedTo', { who: (WHO[who] || WHO.parent)(k) }) : k.gName ? t('ck.waitsFor', { who: k.gName }) : t('ck.noParent');
      return `<div class="ck-row ${who ? 'on' : ''}"><button type="button" class="vw-pax ck-tick" data-kid="${esc(k.id)}" role="checkbox" aria-checked="${!!who}"><span class="vw-box">${who ? icon('check') : ''}</span><span class="vw-pn">${esc(k.name)}<small>${esc(line)}</small></span></button>${!who && digits(k.gPhone) ? `<a class="btn small vw-nav ck-call" href="tel:${esc(digits(k.gPhone))}" aria-label="${esc(t('ck.callParent', { name: k.name }))}">${icon('phone')}</a>` : ''}</div>`;
    }).join('') || `<p class="hint">${esc(t('gl.v.none'))}</p>`;
    const sh = sheet({ title: t('ck.return'), sub: [fmtDay(pkg.rd), pkg.rt && t('trv.approx', { t: pkg.rt }), pkg.rp].filter(Boolean).join(' · '), size: 'lg', className: 'vw-count ck-return',
      body: `<div data-head>${head()}</div><label class="search big gd-search">${icon('search')}<input type="search" data-q placeholder="${esc(t('ck.findKid'))}" aria-label="${esc(t('ck.findKid'))}" autocomplete="off"></label><p class="hint ck-tip" data-tip>${esc(t(coarse() ? 'ck.tipTouch' : 'ck.tipMouse'))}</p><div class="vw-list" data-list>${rows()}</div><p class="hint">${esc(t('ck.local'))}</p>`,
      actions: [{ label: t('common.close'), kind: 'ghost' }, { label: t('vw.report'), kind: 'primary', onClick: () => { const wait = kids.filter((k) => !chk.ret[k.id]).map((k) => k.name); sendMenu(t('ck.retMsg', { grp: pkg.grp, n: handed(), of: kids.length }) + (wait.length && wait.length <= 12 ? ' ' + t('ck.waitMsg', { names: wait.join(', ') }) : ''), t('vw.report')); return false; } }] });
    const redraw = () => { sh.body.querySelector('[data-head]').innerHTML = head(); sh.body.querySelector('[data-list]').innerHTML = rows(); drawChecks(); };
    const set = (id, who) => { if (who) chk.ret[id] = who; else delete chk.ret[id]; saveChk(); redraw(); };
    let closeUndo = null; // one undo toast at a time: a pile of them would cover the rows being tapped
    sh.body.addEventListener('input', (e) => { if (e.target.matches('[data-q]')) { q = fold(e.target.value.trim()); sh.body.querySelector('[data-list]').innerHTML = rows(); } });
    sh.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-kid]'); if (!b) return;
      const k = kids.find((x) => x.id === b.dataset.kid); if (!k) return;
      if (chk.ret[k.id]) { set(k.id, ''); return; }
      set(k.id, 'parent'); closeUndo?.(); closeUndo = toast(t('ck.toast', { name: k.name }), { action: t('common.undo'), onAction: () => set(k.id, ''), ms: 6000 });
    });
    // an exception (someone else collected the child): hold the row on a phone, right-click with a mouse
    bindMenu(sh.body, '[data-kid]', (b) => { const id = b.dataset.kid; return [{ label: t('ck.w.other'), icon: 'user', onClick: () => set(id, 'other') }, { label: t('ck.w.grand'), icon: 'family', onClick: () => set(id, 'grand') }, { label: t('ck.w.else'), icon: 'users', onClick: () => set(id, 'else') }, chk.ret[id] && '-', chk.ret[id] && { label: t('ck.notYet'), icon: 'undo', onClick: () => set(id, '') }]; }, (b) => b.dataset.kid.replace(/#\d+$/, ''));
  }

  let nPick = 0;
  el.innerHTML = `
    ${strip(pkg, t('gl.v.for'), [brandName(pkg.ag) || 'TOMA', t('gl.v.for')].join(' · '))}
    <div class="vw-h"><p>${esc([pkg.grp, tn('pax.count', pax.length)].filter(Boolean).join(' · '))}</p><h1>${esc(pkg.trip || 'TOMA')}</h1>${pkg.gn ? `<p class="vw-drv">${icon('user')} ${esc(t('gl.v.guide', { name: pkg.gn }))}</p>` : ''}</div>
    ${statusRowHtml()}
    ${lbl([t('trv.depart'), fmtDay(pkg.date)].filter(Boolean).join(' · '))}
    ${stops.length ? `<ol class="vw-stops">${stops.map((s) => {
      const n = s.kind === 'pickup' ? String(++nPick) : '';
      const sub = s.kind === 'rest' ? t('vw.rest') : s.kind === 'drop' ? t('vw.arrive') : [s.city, s.address].filter(Boolean).join(' · ');
      const cnt = s.kind === 'pickup' && s.board.length ? `<button type="button" class="vw-cnt ${seated(s) === s.board.length ? 'done' : ''}" data-count="${s.i}">${seated(s) === s.board.length ? icon('check') : ''}${seated(s)}/${s.board.length}</button>` : s.kind === 'drop' && s.drop ? `<b class="vw-off">−${esc(String(+s.drop || 0))}</b>` : '<span></span>';
      return `<li class="vw-stop ${s.kind}"><span class="vw-n">${n || icon(s.kind === 'rest' ? 'coffee' : 'hotel')}</span>
        <span class="vw-m"><b>${esc(s.name)}</b><small><span class="vw-t">${hhmm(s.min)}</span>${[multi && s.veh, sub].filter(Boolean).map((x) => ` · ${esc(x)}`).join('')}</small></span>${cnt}
        ${hasPin(s) ? `<button type="button" class="btn small vw-nav" data-nav="${s.i}" aria-label="${esc(t('nav.go'))}" title="${esc(t('nav.go'))}">${icon('map')}</button>` : '<span class="vw-nav-none"></span>'}</li>`;
    }).join('')}</ol>` : `<p class="hint">${esc(t('gl.v.noRoute'))}</p>`}
    ${tasks.length || kids.length ? lbl(t('ck.title')) + checksHtml() : ''}
    ${lbl(t('fn.title'))}<div data-fnwrap>${fieldCardHtml(key)}</div>
    ${lbl(t('gl.v.pax'))}
    <div class="vw-card gd-list">${top.map(row).join('')}<button type="button" class="vw-pax gd-more" data-act="allPax"><span class="vw-pn">${esc(more > 0 ? t('gl.v.more', { n: more }) : t('gl.v.search'))}</span>${icon('search')}</button></div>
    ${h ? `${lbl(t('trv.hotel'))}<div class="vw-card vw-hotel"><span class="vw-m"><b>${esc(h.name)}</b><small>${esc([[h.address, h.city].filter(Boolean).join(', '), h.checkIn && t('trv.checkIn', { t: h.checkIn })].filter(Boolean).join(' · '))}</small></span>${hasPin(h) ? `<button type="button" class="btn small vw-nav" data-nav="h" aria-label="${esc(t('nav.go'))}">${icon('map')}</button>` : ''}</div>` : ''}
    <div class="vw-calls">${(pkg.d || []).filter(([, ph]) => ph).map(([nm, ph]) => `<a class="btn" href="tel:${esc(digits(ph))}">${icon('phone')}<span>${esc(t('gl.v.driver', { name: nm.split(' ')[0] }))}</span></a>`).join('')}${h?.phone ? `<a class="btn" href="tel:${esc(digits(h.phone))}">${icon('phone')}<span>${esc(t('trv.hotel'))}</span></a>` : ''}${pkg.ap ? `<a class="btn" href="tel:${esc(digits(pkg.ap))}">${icon('phone')}<span>${esc(t('vw.agency'))}</span></a>` : ''}</div>
    <p class="hint vw-priv">${icon('lock')} ${esc(t('gl.v.private'))}</p>
    <p class="hint vw-foot">${esc([pkg.at && t('trv.updated', { d: new Intl.DateTimeFormat('sr-Latn-RS', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(pkg.at)) }), pkg.exp && t('vw.until', { d: fmtDay(pkg.exp) })].filter(Boolean).join(' · '))}</p>`;

  function paxSheet(p) {
    const mates = p.room ? pax.filter((x) => x.room === p.room && x.i !== p.i).map((x) => x.name) : [];
    sheet({ title: p.name, sub: [p.age ? t('gl.v.age', { n: p.age }) : '', p.room && t('gl.v.room', { n: p.room }), p.pickup && t('gl.v.boards', { place: p.pickup })].filter(Boolean).join(' · '), size: 'sm', className: 'gd-pax',
      body: `${p.health ? `<p class="note warn">${icon('warn')} ${esc(p.health)}</p>` : ''}
        ${p.gName || p.gPhone ? `<div class="vw-card gd-card"><small class="muted">${esc(t('pax.guardian'))}</small><div class="gd-call"><b>${esc(p.gName || '—')}</b>${digits(p.gPhone) ? `<a class="btn small" href="tel:${esc(digits(p.gPhone))}">${icon('phone')}<span>${esc(t('gl.v.call'))}</span></a>` : ''}</div></div>` : ''}
        ${mates.length ? `<div class="vw-card gd-card"><small class="muted">${esc(t('gl.v.mates'))}</small><div><b>${esc(mates.join(', '))}</b></div></div>` : ''}
        <p class="hint">${icon('lock')} ${esc(t(digits(p.gPhone) ? 'gl.v.only' : 'gl.v.onlyYou'))}</p>`,
      actions: [{ label: t('common.close'), kind: 'ghost' }] });
  }
  function allSheet() {
    const fold = (x) => String(x).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'dj');
    const s = sheet({ title: t('gl.v.pax'), sub: tn('pax.count', pax.length), size: 'lg', className: 'gd-all',
      body: `<label class="search gd-search">${icon('search')}<input type="search" data-q placeholder="${esc(t('gl.v.find'))}" aria-label="${esc(t('gl.v.find'))}" autocomplete="off"></label><div class="vw-list" data-list>${pax.map(row).join('')}</div>`,
      actions: [{ label: t('common.close'), kind: 'ghost' }] });
    s.body.addEventListener('input', (e) => { if (!e.target.matches('[data-q]')) return; const q = fold(e.target.value.trim()); s.body.querySelector('[data-list]').innerHTML = pax.filter((p) => !q || fold(p.name).includes(q) || p.room === q).map(row).join('') || `<p class="hint">${esc(t('gl.v.none'))}</p>`; });
    s.body.addEventListener('click', (e) => { const r = e.target.closest('[data-pax]'); if (r) paxSheet(pax[+r.dataset.pax]); });
  }
  el.onclick = (e) => {
    const b = e.target.closest('[data-act],[data-nav],[data-count],[data-pax],[data-check],[data-st],[data-notes]'); if (!b) return;
    if (b.dataset.notes !== undefined) fieldSheet({ key, pkg, total: pax.length, stops: stops.filter((x) => x.kind === 'pickup').map((x) => x.name), send: sendMenu, redraw: () => { const w = el.querySelector('[data-fnwrap]'); if (w) w.innerHTML = fieldCardHtml(key); } });
    else if (b.dataset.st) { const last = stops.at(-1); statusSheet({ mark: markOut, kind: b.dataset.st, who: pkg.grp, label: pkg.grp, trip: pkg.trip, plannedEnd: last ? hhmm(last.min) : '', place: h?.name || last?.name || '', ap: pkg.ap }); }
    else if (b.dataset.check) { if (b.dataset.check === 'hotel') hotelSheet(); else returnSheet(); }
    else if (b.dataset.nav) { const p = b.dataset.nav === 'h' ? h : stops[+b.dataset.nav]; navigate({ lat: p.lat, lng: p.lng, name: p.name }); }
    else if (b.dataset.count) { const s = stops[+b.dataset.count]; countSheet(s, { key, counts, who: [s.veh, pkg.grp].filter(Boolean).join(' · '), ap: pkg.ap, redraw: () => render(pkg) }); }
    else if (b.dataset.pax) paxSheet(pax[+b.dataset.pax]);
    else if (b.dataset.act === 'allPax') allSheet();
  };
}

// ---------------- parents' / travelers' page (plan 3b) ----------------
function renderTrv(pkg) {
  pkgDemo = !!pkg.demo;
  const key = keyOf(pkg), adult = pkg.gk !== 'school'; shownKey = key;
  const ticks = new Set(local.get('view-pack-' + key, []).map((x) => (typeof x === 'number' ? pkg.pk[x] : x)).filter(Boolean)); // ticks are kept by the item's text, so a changed list keeps the right ones
  const stops = pkg.s.map(([name, city, address, lat, lng, min], i) => ({ i, name, city, address, lat, lng, min }));
  const mineKey = 'view-stop-' + key, saved = local.get(mineKey, null), at = saved && typeof saved === 'object' ? stops.find((s) => s.name === saved.n && s.city === saved.c) : null; // the boarding place is remembered by the PLACE, not its position: a newer list with other stops asks again
  const asked = stops.length > 1 && !at; // several places: ask once where the person boards
  const mine = at || stops[0];
  const h = pkg.h ? { name: pkg.h[0], address: pkg.h[1], city: pkg.h[2], lat: pkg.h[3], lng: pkg.h[4], checkIn: pkg.h[5] } : null;
  const when = (d, tm) => [fmtDay(d), tm].filter(Boolean).join(' · ');
  const first = mine, early = Number(pkg.early) || 0, startMin = first ? first.min - early : 0, sig = `${pkg.date}|${startMin}`;
  const calRec = local.get('view-cal-' + key, null), dayName = (d, m) => `${new Intl.DateTimeFormat('sr-Latn-RS', { weekday: 'short' }).format(new Date(d + 'T12:00'))} ${hhmm(m)}`;
  const lbl = (k) => `<h2 class="vw-lbl">${esc(t(k))}</h2>`;
  // The weather card (VW): only with a pinned hotel and within 9 days of departure; loaded on a tap (a kept answer shows without any request)
  const wxOk = !!(h && hasPin(h) && pkg.date), wxWin = wxOk ? windowState(pkg.date, pkg.rd, today()) : 'over', place = h ? (h.city || h.name) : '';
  const wxRes = wxOk && wxWin === 'now' ? (wxNow.key === key ? wxNow.res : (() => { const c = cached(local, h.lat, h.lng); return c ? { days: c.days, at: c.at } : null; })()) : null;
  const wxHtml = () => {
    if (!wxOk || wxWin === 'over') return '';
    if (wxWin === 'later') return `<p class="hint vw-wx-later">${icon('cloud')} ${esc(t('wx.later'))}</p>`;
    if (!wxRes) return `<div class="vw-wx"><button type="button" class="btn vw-cal" data-act="wx" ${wxNow.key === key && wxNow.busy ? 'disabled' : ''}>${icon('cloud')}<span>${esc(t(wxNow.key === key && wxNow.busy ? 'wx.loading' : 'wx.show'))}</span></button>${wxNow.key === key && wxNow.err ? `<p class="hint">${esc(t('wx.err'))}</p>` : ''}<p class="hint">${esc(t('wx.priv'))}</p></div>`;
    const days = tripDays(wxRes.days, pkg.date, pkg.rd), adv = adviceKeys(days);
    const dn = (d) => new Intl.DateTimeFormat('sr-Latn-RS', { weekday: 'short', day: 'numeric', month: 'numeric' }).format(new Date(d + 'T12:00'));
    const ic = { clear: 'sun', part: 'cloud', cloud: 'cloud', fog: 'cloud', rain: 'rain', sleet: 'rain', snow: 'snow' };
    const credit = esc(t('wx.credit')).replace('MET Norway', `<a href="${esc(SOURCE_URL)}" target="_blank" rel="noopener noreferrer">MET Norway</a>`).replace('CC BY 4.0', `<a href="${esc(LICENCE_URL)}" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>`);
    return `${lbl('wx.titleLbl')}<div class="vw-card vw-wx-card" data-wx>
      <b class="vw-wx-t">${esc(t('wx.title', { place }))}</b>
      ${days.length ? `<ul class="vw-wx-days">${days.map((d) => `<li><span class="wx-d">${esc(dn(d.date))}</span><span class="wx-i">${icon(ic[d.kind] || 'cloud')}</span><span class="wx-k">${esc(t('wx.k.' + d.kind))}${d.rain >= 1 ? ` · ${esc(t('wx.rain', { n: String(d.rain).replace('.', ',') }))}` : ''}</span><span class="wx-t">${d.min}° / ${d.max}°</span></li>`).join('')}</ul>
      ${[...adv.map((k) => t(k)), t('wx.change')].map((x) => `<p class="wx-a">${esc(x)}</p>`).join('')}` : `<p class="hint">${esc(t('wx.none'))}</p>`}
      ${wxRes.old ? `<p class="hint">${esc(t('wx.old'))}</p>` : ''}
      <p class="hint wx-credit">${credit}</p><p class="hint">${esc(t('wx.priv'))}</p></div>`;
  };
  const calHtml = () => {
    const back = pkg.rd && pkg.rt ? `<button type="button" class="linkbtn" data-act="calBack">${esc(t('cal.back'))}</button>` : '';
    if (calRec && calRec.sig === sig) return `<div class="vw-calrow"><span>${esc(t('cal.in', { when: calRec.when }))}</span><button type="button" class="linkbtn" data-act="calAgain">${esc(t('cal.again'))}</button>${back}</div>`;
    const moved = calRec ? `<p class="note warn">${icon('warn')} ${esc(t('cal.moved', { a: calRec.when.replace(/^\S+\s/, ''), b: hhmm(startMin) }))}</p>` : '';
    return `${moved}<button type="button" class="btn vw-cal" data-act="cal">${icon('calendar')}<span>${esc(t(calRec ? 'cal.addAgain' : 'trv.cal'))}</span></button>`;
  };
  const packRows = () => pkg.pk.map((x, i) => `<button type="button" class="vw-pax ${ticks.has(x) ? 'on' : ''}" data-pk="${i}" role="checkbox" aria-checked="${ticks.has(x)}"><span class="vw-box">${ticks.has(x) ? icon('check') : ''}</span><span class="vw-pn">${esc(x)}</span></button>`).join('');
  el.innerHTML = `
    ${strip(pkg, t(adult ? 'vw.forTravelers' : 'vw.forParents'), [brandName(pkg.ag) || 'TOMA', t(adult ? 'vw.forTravelers' : 'vw.forParents')].join(' · '), false)}
    ${pkg.ph ? `<div class="vw-hero"><img src="${esc(pkg.ph)}" alt=""><span class="th-shade"></span><div><small>${esc(pkg.grp)}</small><h1>${esc(pkg.trip || 'TOMA')}</h1></div></div>` : `<div class="vw-h"><p>${esc(pkg.grp)}</p><h1>${esc(pkg.trip || 'TOMA')}</h1></div>`}
    ${asked ? `<div class="vw-card vw-where" data-where><b>${esc(t('trv.where'))}</b><small>${esc(t('trv.whereHint'))}</small><div class="vw-chips">${stops.map((s) => `<button type="button" class="btn small" data-mine="${s.i}">${esc(hhmm(s.min))} · ${esc(s.name)}</button>`).join('')}</div></div>` : ''}
    <div class="vw-card vw-dates"><div><small>${esc(t('trv.depart'))}</small><b>${esc(when(pkg.date, first && !asked ? hhmm(first.min) : ''))}</b>${stops.length > 1 && !asked ? `<button type="button" class="linkbtn" data-mine="-1">${esc(first.name)} · ${esc(t('trv.change'))}</button>` : ''}</div><div><small>${esc(t('trv.return'))}</small><b>${esc(when(pkg.rd, pkg.rt && t('trv.approx', { t: pkg.rt })) || '—')}</b>${pkg.rp ? `<span>${esc(pkg.rp)}</span>` : ''}</div></div>
    ${lbl('trv.pickup')}
    <ol class="vw-stops">${stops.length ? stops.map((s) => `<li class="vw-stop pt"><b class="vw-t">${hhmm(s.min)}</b><span class="vw-m"><b>${esc(s.name)}</b><small>${esc([s.address, s.city].filter(Boolean).join(', '))}</small></span>${hasPin(s) ? `<button type="button" class="btn small vw-nav" data-nav="${s.i}" aria-label="${esc(t('nav.go'))}" title="${esc(t('nav.go'))}">${icon('map')}</button>` : ''}</li>`).join('') : `<li class="vw-stop"><span class="vw-m"><small>${esc(t('trv.tbd'))}</small></span></li>`}</ol>
    ${pkg.tbd && stops.length ? `<p class="hint">${esc(t('trv.tbdMore'))}</p>` : ''}
    ${pkg.early ? `<p class="vw-early">${icon('clock')}<span>${esc(t('trv.early', { n: pkg.early }))}</span></p>` : ''}
    ${pkg.date && first && !asked && !staleNow ? calHtml() : ''}
    ${h ? `${lbl('trv.hotel')}<div class="vw-card vw-hotel"><span class="vw-m"><b>${esc(h.name)}</b><small>${esc([[h.address, h.city].filter(Boolean).join(', '), h.checkIn && t('trv.checkIn', { t: h.checkIn })].filter(Boolean).join(' · '))}</small></span>${hasPin(h) ? `<button type="button" class="btn small vw-nav" data-nav="h" aria-label="${esc(t('nav.go'))}">${icon('map')}</button>` : ''}</div>` : ''}
    ${wxHtml()}
    ${pkg.pk.length ? `${lbl('trv.packing')}<div class="vw-card vw-pack" data-pack>${packRows()}</div>` : ''}
    <p class="hint vw-med">${icon('info')} ${esc(t('trv.medNote'))}</p>
    ${pkg.nt ? `${lbl('trv.notes')}<div class="vw-card vw-notes">${esc(pkg.nt)}</div>` : ''}
    <div class="vw-calls">${pkg.gd?.[1] ? `<a class="btn" href="tel:${esc(digits(pkg.gd[1]))}">${icon('phone')}<span>${esc(t('trv.guide', { name: pkg.gd[0] }))}</span></a>` : ''}${pkg.ap ? `<a class="btn" href="tel:${esc(digits(pkg.ap))}">${icon('phone')}<span>${esc(t('vw.agency'))}</span></a>` : ''}</div>
    <p class="hint vw-priv">${esc(t(adult ? 'trv.privacyAdult' : 'trv.privacy'))} ${esc(t('cal.priv'))}</p>
    <p class="hint vw-foot">${esc([pkg.lic && t('trv.licence', { l: pkg.lic }), pkg.at && t('trv.updated', { d: new Intl.DateTimeFormat('sr-Latn-RS', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(pkg.at)) }), pkg.exp && t('trv.until', { d: fmtDay(pkg.exp) })].filter(Boolean).join(' · '))}</p>`;
  const saveCal = (id, extra = {}) => { if (id) { local.set('view-cal-' + key, { sig, when: dayName(pkg.date, startMin), ...extra }); render(pkg); } };
  el.onclick = (e) => {
    const b = e.target.closest('[data-act],[data-nav],[data-pk],[data-mine]'); if (!b) return;
    if (b.dataset.mine != null) { if (+b.dataset.mine < 0) local.del(mineKey); else local.set(mineKey, { n: stops[+b.dataset.mine].name, c: stops[+b.dataset.mine].city }); local.del('view-cal-' + key); render(pkg); }
    else if (b.dataset.nav) { const p = b.dataset.nav === 'h' ? h : stops[+b.dataset.nav]; navigate({ lat: p.lat, lng: p.lng, name: p.name }); }
    else if (b.dataset.pk) { const x = pkg.pk[+b.dataset.pk]; if (ticks.has(x)) ticks.delete(x); else ticks.add(x); local.set('view-pack-' + key, [...ticks]); el.querySelector('[data-pack]').innerHTML = packRows(); }
    else if (b.dataset.act === 'wx') { wxNow = { key, busy: true }; render(pkg); loadForecast({ lat: h.lat, lng: h.lng, store: local }).then((res) => { wxNow = res.error ? { key, err: true } : { key, res }; if (shownKey === key) render(pkg); }); /* never paint trip A's answer over trip B opened meanwhile */ }
    else if (b.dataset.act === 'cal') addToCalendar(travelerEvent(pkg, first, t)).then(saveCal);
    else if (b.dataset.act === 'calAgain') addToCalendar(travelerEvent(pkg, first, t), { again: true });
    else if (b.dataset.act === 'calBack') addToCalendar(travelerEvent(pkg, first, t, { part: 'return' }));
  };
}

addEventListener('hashchange', load);
addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (closeTopSheet()) e.preventDefault(); else if (IN_FRAME) { try { parent.postMessage({ tomaPv: 'close' }, location.origin); } catch {} } } }); // on a laptop: Esc closes the open sheet, as in the app
// A photo that cannot load (a deleted sample photo, a web photo while offline) is hidden — never a broken-image mark.
document.addEventListener('error', (e) => { if (e.target?.tagName === 'IMG') e.target.style.display = 'none'; }, true);
startNoAutofill(); // the traveler / driver / guide page never invites the browser to save anything either
load();
// the same service worker as the app keeps this page and the sheet on the phone, so the next open works without signal
if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
