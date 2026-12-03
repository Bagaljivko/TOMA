// Guided tour — a short spotlight walk through every part of TOMA (phone, tablet, desktop).
// Each step opens its screen, waits for the real element, dims everything else and explains it in one or two lines.
// Started from Settings → O aplikaciji, the palette, or a one-time offer on the first launch. Esc / Preskoči end it.
import { t } from './i18n.js';
import { esc, icon, layout, closeTopSheet, sheetOpen } from './ui.js';
import { local, all, demoMode, setTrip, currentTripId } from './store.js';
import { whoToTell } from './views/tellui.js';
import { openGuide } from './screenguide.js';

// Two tours: 'first' (7 steps — prepare a trip: people, money, transport, rooms, where the data lives; offered once on the first launch)
// and 'more' (8 steps — telling people, documents, several trips, analytics; started from About / the palette, never offered by itself).
// sel: first visible match wins (phone and desktop layouts differ). hash may be a function (a step on a group's own page).
const firstGroup = () => { const g = all('group')[0]; return g ? `#/grupe/${g.id}` : '#/grupe'; };
// 'primer': a walk over the sample agency (Isprobaj TOMA) — each step opens a real screen of one of its trips (`trip`), Esc, the top bar and the browser's Back leave.
const TOURS = {
  primer: [
    { hash: '#/pregled', sel: ['.dash-hero'], key: 'p1', g: 'pregled', trip: 'pln_zlatibor' },
    { hash: '#/rute', sel: ['.v-rute .vh [data-act=optimize]'], key: 'p2', g: 'rute', trip: 'pln_lipa' },
    { hash: '#/reci-tomi', sel: ['.v-reci-tomi', '.v-reci'], key: 'p3', g: 'reci' },
    { hash: '#/grupe/grp_lipa', sel: ['.v-grupe .gd-acts [data-act=remind]'], key: 'p4', g: 'grupe', trip: 'pln_lipa' },
    { hash: '#/grupe/grp_jelovac', sel: ['.v-grupe .gd-acts [data-act=pay]'], key: 'p5', g: 'uplate', trip: 'pln_jelovac' },
    { hash: '#/grupe/grp_lipa', sel: ['.v-grupe .gd-acts [data-act=parents]'], key: 'p6', trip: 'pln_lipa' },
    { hash: '#/podesavanja/povezivanja', sel: ['.v-podesavanja .cn-wrap', '.v-podesavanja .cn-li', '.v-podesavanja .cn-page'], key: 'p7' },
  ],
  first: [
    { hash: '#/pregled', sel: ['.dash-hero', '[data-e3]'], key: 'trip', g: 'pregled' },
    { hash: '#/pregled', sel: ['.dash-att', '.dash-ready', '[data-e3]'], key: 'attention' },
    { hash: '#/podaci', sel: ['.v-podaci .ucard'], key: 'import', g: 'podaci' },
    { hash: firstGroup, sel: ['.v-grupe .gd-acts [data-act=pay]'], key: 'pay', g: 'uplate', needs: 'group' },
    { hash: '#/rute', sel: ['.v-rute .vh [data-act=optimize]'], key: 'optimize', g: 'rute' },
    { hash: '#/sobe', sel: ['.v-sobe .vh [data-act=auto]'], key: 'rooms', g: 'sobe' },
    { hash: '#/podesavanja/napredno', sel: ['.v-podesavanja [data-seg=demo]'], key: 'demo', up: '.set-row', needs: 'demo' }, // what the sample is and how to switch it off (user, 2026-11-30)
    { hash: '#/podesavanja', sel: ['.v-podesavanja .drive-row'], key: 'drive' },
  ],
  more: [
    { hash: firstGroup, sel: ['.v-grupe .gd-acts [data-act=guideLink]'], key: 'links', g: 'roditelji', needs: 'group' },
    { hash: firstGroup, sel: ['.v-grupe .gd-acts [data-act=remind]'], key: 'msgs', needs: 'group' },
    { hash: '#/pregled', sel: ['.dash-att [data-go*="tell=1"]'], key: 'tell', needs: 'tell' }, // only when something is out of date (the row it points at exists only then)
    { hash: '#/rute', sel: ['.v-rute .map-pane', '#routeMap'], key: 'map' },
    { hash: '#/podaci', sel: ['.v-podaci [data-docs]'], key: 'docs', g: 'dokumenti' },
    { hash: '#/putovanja', sel: ['.v-putovanja .trip-card'], key: 'trips' },
    { hash: '#/analitika', sel: ['.v-analitika .an-cur', '.v-analitika .dash-top'], key: 'an' },
  ],
};
/** A step that needs something this plan does not have is left out (a group's page without a group, the sample switch once the sample is off, 'Koga obavestiti' when nothing is out of date), so the counter never skips a number. */
const stepsFor = (id) => TOURS[id].filter((s) => (s.trip ? true : s.needs === 'group' ? all('group').length > 0 : s.needs === 'demo' ? demoMode() : s.needs === 'tell' ? whoToTell().some((i) => i.kind !== 'parents') : true));
/** The selectors of every step of a tour (tests walk them: a step that finds nothing must fail loudly, not wait). */
export const tourSteps = (id) => stepsFor(id).map((s) => ({ sel: s.sel, up: s.up || '' }));
const stepsOf = () => state.steps;
/** The screen card a stop offers: only the FIRST stop of a screen in this tour (two stops on one screen would repeat the same example). */
const guideAt = (i) => { const st = stepsOf(), g = st[i]?.g; return g && !st.slice(0, i).some((x) => x.g === g) ? g : ''; };
const hashOf = (step) => (typeof step.hash === 'function' ? step.hash() : step.hash);

let state = null;
const visible = (el) => el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
const find = (step) => { for (const s of step.sel) { const el = [...document.querySelectorAll(s)].find(visible); if (el) return step.up ? el.closest(step.up) || el : el; } return null; };
const wait = (step, ms = 1500) => new Promise((res) => { const t0 = Date.now(); const tick = () => { const el = find(step); if (el || Date.now() - t0 > ms) res(el); else setTimeout(tick, 60); }; tick(); });

function place() {
  if (!state) return;
  if (state.had && !(state.el && state.el.isConnected && visible(state.el))) { // the screen was redrawn (a rotation, a resize): find the step's target again, a moment later if it is not there yet
    const step = stepsOf()[state.i], fresh = step && find(step);
    if (fresh) { state.el = fresh; state.retry = 0; } else if ((state.retry = (state.retry || 0) + 1) <= 12) { clearTimeout(state.rt); state.rt = setTimeout(() => place(), 120); }
  }
  const { el, root } = state, hole = root.querySelector('.tour-hole'), card = root.querySelector('.tour-card');
  const vw = innerWidth, vh = innerHeight, pad = 8, top0 = state.id === 'primer' ? 44 : 0; // the sample bar sits on top: nothing is lit or explained underneath it
  if (el && visible(el)) {
    const r = el.getBoundingClientRect();
    const top = Math.max(top0 + 4, r.top - pad), left = Math.max(4, r.left - pad), tall = r.height + pad * 2 > vh * 0.5, w = Math.min(r.width + pad * 2, vw - left - 4);
    const h = tall ? Math.round(vh * 0.4) : Math.min(r.height + pad * 2, vh - top - 4); // a tall element (a map, a long block): only its top is lit, the card sits below
    Object.assign(hole.style, { display: 'block', top: top + 'px', left: left + 'px', width: w + 'px', height: h + 'px' });
    const cw = Math.min(360, vw - 24), phone = layout() === 'phone';
    let ch = card.offsetHeight || 180, cx, cy;
    if (phone) {
      const where = () => { cx = 12; cy = tall ? vh - ch - 12 - 70 : r.top + r.height / 2 > vh / 2 ? Math.max(12, top - ch - 12) : Math.min(vh - ch - 12, top + h + 12); if (cy < 12 || cy + ch > vh - 12) cy = vh - ch - 12 - 70; };
      const covers = () => cy < top + h && cy + ch > top;
      for (const c of ['', 'c1', 'c2']) { // the screen guide's example and "Više" link never cost the spotlight: when the card would sit on the lit element, drop the example box first, then the link (both stay on the page "Kako agencija radi u TOMI")
        card.classList.remove('c1', 'c2'); if (c) card.classList.add(c === 'c2' ? 'c1' : c, c);
        ch = card.offsetHeight || 180; where(); if (!covers()) break;
      }
    }
    else {
      cx = r.right + 16 + cw < vw ? r.right + 16 : r.left - 16 - cw > 0 ? r.left - 16 - cw : Math.min(vw - cw - 12, Math.max(12, r.left));
      cy = Math.min(vh - ch - 12, Math.max(12, r.right + 16 + cw < vw || r.left - 16 - cw > 0 ? r.top : r.bottom + 12 + ch < vh ? r.bottom + 12 : r.top - ch - 12));
      const hits = (x, y) => x < left + w && x + cw > left && y < top + h && y + ch > top;
      if (hits(cx, cy)) { cx = vw - cw - 16; cy = vh - ch - 12; if (hits(cx, cy)) { cy = 12; if (hits(cx, cy)) cx = 12; } } // never on top of what is lit: bottom-right, then top-right, then top-left
    }
    Object.assign(card.style, { left: Math.round(cx) + 'px', top: Math.round(Math.max(top0 + 12, cy)) + 'px', width: cw + 'px' });
  } else {
    hole.style.display = 'none';
    const cw = Math.min(380, vw - 24);
    Object.assign(card.style, { left: Math.round((vw - cw) / 2) + 'px', top: Math.round(vh / 2 - 100) + 'px', width: cw + 'px' });
  }
}

async function show(i) {
  if (!state) return;
  state.i = i; state.busy = true; // Dalje / Nazad / arrows do nothing until this step is drawn (a second tap used to skip a step)
  const step = stepsOf()[i], want = hashOf(step);
  while (sheetOpen()) closeTopSheet();
  if (step.trip && currentTripId() !== step.trip) { setTrip(step.trip); await new Promise((r) => setTimeout(r, 120)); } // the walk follows the sample's own trips
  if (location.hash.split('?')[0] !== want) state.go(want);
  const card = state.root.querySelector('.tour-card');
  card.classList.remove('c1', 'c2'); card.classList.add('busy'); // the old card and its spotlight disappear AT ONCE: never stale text, never a hole on the wrong thing while the next screen is found
  state.root.querySelector('.tour-hole').style.display = 'none';
  const el = await wait(step);
  if (!state || state.i !== i) return;
  el?.scrollIntoView({ block: el.getBoundingClientRect().height > innerHeight * 0.5 ? 'start' : 'center', behavior: 'instant' }); // a tall list is shown from its top, not from its middle
  state.el = el; state.had = !!el; state.retry = 0;
  card.innerHTML = `<div class="tour-top"><span class="tour-n">${i + 1}/${stepsOf().length}</span><button type="button" class="icon-btn" data-tour="close" aria-label="${esc(t('tour.skip'))}">${icon('x')}</button></div>
    <h3>${esc(t(`tour.${step.key}.t`))}</h3><p>${esc(t(`tour.${step.key}.d`))}</p>${guideAt(i) ? `<div class="tour-ex"><small>${esc(t('how.exLabel'))}</small><span>${esc(t(`guide.${guideAt(i)}.tour`))}</span></div><button type="button" class="tour-ml" data-tour="guide" data-g="${guideAt(i)}">${esc(t(`how.more.${guideAt(i)}`))}${icon('chevR')}</button>` : ''}
    <div class="tour-dots" aria-hidden="true">${stepsOf().map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
    ${i === stepsOf().length - 1 ? `<button type="button" class="tour-ml" data-tour="howto">${esc(t('how.tourLink'))}${icon('chevR')}</button>` : ''}${i === stepsOf().length - 1 && state.id === 'first' ? `<button type="button" class="btn tour-more" data-tour="more">${esc(t('tour.moreGo'))}</button>` : ''}<div class="tour-f"><button type="button" class="btn ghost" data-tour="skip">${esc(t('tour.skip'))}</button><span></span>${i ? `<button type="button" class="btn" data-tour="back">${esc(t('tour.back'))}</button>` : ''}<button type="button" class="btn primary" data-tour="next">${esc(i === stepsOf().length - 1 ? t('tour.done') : t('tour.next'))}</button></div>`;
  card.classList.remove('busy'); state.busy = false;
  place(); card.classList.remove('in'); void card.offsetWidth; card.classList.add('in'); // measured first, then shown: opacity + a small slide only
  card.querySelector('[data-tour=next]').focus({ preventScroll: true });
}

export function endTour(done = false) {
  if (!state) return;
  const { root, onKey, id, onHash, go } = state;
  clearTimeout(state.rt); state = null; if (onHash) removeEventListener('hashchange', onHash);
  removeEventListener('keydown', onKey, true); removeEventListener('resize', place); removeEventListener('scroll', place, true);
  document.body.classList.remove('tour-bar');
  root.classList.add('out'); setTimeout(() => root.remove(), 200);
  if (id === 'primer') { if (currentTripId() !== 'pln_zlatibor') setTrip('pln_zlatibor'); go?.('#/pregled'); local.set('tour-offered', true); } // the walk ends where the sample starts — and the address says so too (it used to keep pointing at the last step's group)
  if (id !== 'more' && id !== 'primer') local.set('tour-offered', true); // the second tour never uses up the first launch's offer
  if (done && id !== 'primer') local.set(id === 'more' ? 'tour-more-done' : 'tour-done', true);
}

/** "Više": the screen's card opens above the walk (the walk hides, comes back when the card is closed; "Otvori" leaves the walk like any other link). */
function openCard(id) {
  const me = state, card = openGuide(id, { backLabel: t('tour.backTo') }); if (!card) return;
  me.root.hidden = true;
  card.result?.finally(() => { if (state === me) { me.root.hidden = false; place(); me.root.querySelector('[data-tour=next]')?.focus({ preventScroll: true }); } });
}

/** Start a tour: 'first' (the first launch / About) or 'more'. go: the app's navigate(hash). */
export function startTour(go, id = 'first') {
  if (state) return;
  document.querySelector('.tour-offer')?.remove();
  const root = document.createElement('div');
  if (id === 'primer') document.body.classList.add('tour-bar'); // the page starts below the top bar
  root.className = 'tour'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', t(id === 'more' ? 'tour.moreTitle' : id === 'primer' ? 'tour.pTitle' : 'tour.title'));
  root.innerHTML = `${id === 'primer' ? `<div class="tour-primer"><span>${esc(t('ex.demoRow'))}</span><button type="button" data-tour="leave" aria-label="${esc(t('ex.leaveDemo'))}" title="${esc(t('ex.leaveDemo'))}">${icon('x')}</button></div>` : ''}<div class="tour-hole"></div><div class="tour-card"></div>`;
  document.body.append(root);
  const onKey = (e) => {
    if (!state || state.root.hidden) return;
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); endTour(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); if (!state.busy) next(); }
    else if (e.key === 'ArrowLeft' && state.i) { e.preventDefault(); if (!state.busy) show(state.i - 1); }
  };
  const next = () => (state.i >= stepsOf().length - 1 ? endTour(true) : show(state.i + 1));
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tour]'); if (!b) return;
    const a = b.dataset.tour;
    if (a === 'next') { if (!state.busy) next(); } else if (a === 'back') { if (!state.busy) show(state.i - 1); } else if (a === 'leave') { endTour(); import('./primer.js').then((m) => m.leavePrimer({ ask: false })); } else if (a === 'guide') { if (!state.busy) openCard(b.dataset.g); } else if (a === 'howto') { if (!state.busy) { const g = state.go; endTour(true); g('#/kako-radi'); } } else if (a === 'more') { if (!state.busy) { const g = state.go; endTour(true); startTour(g, 'more'); } } else endTour();
  });
  const tid = TOURS[id] ? id : 'first';
  state = { root, go, id: tid, steps: stepsFor(tid), i: 0, busy: false, el: null, onKey };
  const onHash = () => { if (state && !state.busy && location.hash.split('?')[0] !== hashOf(stepsOf()[state.i])) endTour(); }; // Back / another link: the walk ends instead of pointing at a screen that is gone
  state.onHash = onHash; addEventListener('hashchange', onHash);
  addEventListener('keydown', onKey, true); addEventListener('resize', place); addEventListener('scroll', place, { capture: true, passive: true });
  show(0);
}

const demoWalkPending = () => { try { return !!local.get('primer-tour', 0); } catch { return false; } };
/** First launch (real browsers only): a small one-time offer. */
export function offerTour(go) {
  if (local.get('tour-offered', false) || local.get('tour-done', false) || navigator.webdriver || state || demoWalkPending()) return; // never over a walk that is running (or about to start)
  const el = document.createElement('div');
  el.className = 'tour-offer';
  el.innerHTML = `<span class="to-ic">${icon('spark')}</span><span class="to-t"><b>${esc(t('tour.offer'))}</b><small>${esc(t('tour.offerSub'))}</small></span><button type="button" class="btn small ghost" data-tour="later">${esc(t('tour.later'))}</button><button type="button" class="btn small primary" data-tour="go">${esc(t('tour.start'))}</button>`;
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tour]'); if (!b) return;
    local.set('tour-offered', true); el.remove();
    if (b.dataset.tour === 'go') startTour(go);
  });
  document.body.append(el);
}
