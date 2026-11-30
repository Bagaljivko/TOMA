// Guided tour — a short spotlight walk through every part of TOMA (phone, tablet, desktop).
// Each step opens its screen, waits for the real element, dims everything else and explains it in one or two lines.
// Started from Settings → O aplikaciji, the palette, or a one-time offer on the first launch. Esc / Preskoči end it.
import { t } from './i18n.js';
import { esc, icon, layout, closeTopSheet, sheetOpen } from './ui.js';
import { local } from './store.js';

// sel: first visible match wins (phone and desktop layouts differ)
const STEPS = [
  { hash: '#/pregled', sel: ['.dash-hero'], key: 'trip' },
  { hash: '#/pregled', sel: ['.dash-ready'], key: 'ready' },
  { hash: '#/pregled', sel: ['.dash-att'], key: 'attention' },
  { hash: '#/grupe', sel: ['.v-grupe .ov-head', '.v-grupe .tix'], key: 'groups' },
  { hash: '#/grupe', sel: ['.v-grupe .tix-row .tix-guide', '.v-grupe .gpc .tix-guide'], key: 'guide' },
  { hash: '#/rute', sel: ['.v-rute .vh [data-act=optimize]'], key: 'optimize' },
  { hash: '#/rute', sel: ['.v-rute .map-pane', '#routeMap'], key: 'map' },
  { hash: '#/sobe', sel: ['.v-sobe .vh [data-act=auto]'], key: 'rooms' },
  { hash: '#/podaci', sel: ['.v-podaci .ucard'], key: 'import' },
  { hash: '#/podesavanja', sel: ['.v-podesavanja .drive-card'], key: 'drive' },
  { hash: '#/podesavanja', sel: ['.v-podesavanja [data-seg=demo]'], key: 'demo', up: '.set-row' },
];

let state = null;
const visible = (el) => el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
const find = (step) => { for (const s of step.sel) { const el = [...document.querySelectorAll(s)].find(visible); if (el) return step.up ? el.closest(step.up) || el : el; } return null; };
const wait = (step, ms = 3000) => new Promise((res) => { const t0 = Date.now(); const tick = () => { const el = find(step); if (el || Date.now() - t0 > ms) res(el); else setTimeout(tick, 60); }; tick(); });

function place() {
  if (!state) return;
  const { el, root } = state, hole = root.querySelector('.tour-hole'), card = root.querySelector('.tour-card');
  const vw = innerWidth, vh = innerHeight, pad = 8;
  if (el && visible(el)) {
    const r = el.getBoundingClientRect();
    const top = Math.max(4, r.top - pad), left = Math.max(4, r.left - pad), h = Math.min(r.height + pad * 2, vh - top - 4), w = Math.min(r.width + pad * 2, vw - left - 4);
    Object.assign(hole.style, { display: 'block', top: top + 'px', left: left + 'px', width: w + 'px', height: h + 'px' });
    const cw = Math.min(360, vw - 24), ch = card.offsetHeight || 180;
    let cx, cy;
    if (layout() === 'phone') { cx = 12; cy = r.top + r.height / 2 > vh / 2 ? Math.max(12, top - ch - 12) : Math.min(vh - ch - 12, top + h + 12); if (cy < 12 || cy + ch > vh - 12) cy = vh - ch - 12 - 70; }
    else {
      cx = r.right + 16 + cw < vw ? r.right + 16 : r.left - 16 - cw > 0 ? r.left - 16 - cw : Math.min(vw - cw - 12, Math.max(12, r.left));
      cy = Math.min(vh - ch - 12, Math.max(12, r.right + 16 + cw < vw || r.left - 16 - cw > 0 ? r.top : r.bottom + 12 + ch < vh ? r.bottom + 12 : r.top - ch - 12));
    }
    Object.assign(card.style, { left: Math.round(cx) + 'px', top: Math.round(Math.max(12, cy)) + 'px', width: cw + 'px' });
  } else {
    hole.style.display = 'none';
    const cw = Math.min(380, vw - 24);
    Object.assign(card.style, { left: Math.round((vw - cw) / 2) + 'px', top: Math.round(vh / 2 - 100) + 'px', width: cw + 'px' });
  }
}

async function show(i) {
  if (!state) return;
  state.i = i;
  const step = STEPS[i];
  while (sheetOpen()) closeTopSheet();
  if (location.hash.split('?')[0] !== step.hash) state.go(step.hash);
  const card = state.root.querySelector('.tour-card');
  card.classList.add('busy');
  const el = await wait(step);
  if (!state || state.i !== i) return;
  el?.scrollIntoView({ block: 'center', behavior: 'instant' });
  state.el = el;
  card.innerHTML = `<div class="tour-top"><span class="tour-n">${i + 1}/${STEPS.length}</span><button type="button" class="icon-btn" data-tour="close" aria-label="${esc(t('tour.skip'))}">${icon('x')}</button></div>
    <h3>${esc(t(`tour.${step.key}.t`))}</h3><p>${esc(t(`tour.${step.key}.d`))}</p>
    <div class="tour-dots" aria-hidden="true">${STEPS.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
    <div class="tour-f"><button type="button" class="btn ghost" data-tour="skip">${esc(t('tour.skip'))}</button><span></span>${i ? `<button type="button" class="btn" data-tour="back">${esc(t('tour.back'))}</button>` : ''}<button type="button" class="btn primary" data-tour="next">${esc(i === STEPS.length - 1 ? t('tour.done') : t('tour.next'))}</button></div>`;
  card.classList.remove('busy');
  requestAnimationFrame(place);
  card.querySelector('[data-tour=next]').focus({ preventScroll: true });
}

export function endTour(done = false) {
  if (!state) return;
  const { root, onKey } = state;
  state = null;
  removeEventListener('keydown', onKey, true); removeEventListener('resize', place); removeEventListener('scroll', place, true);
  root.classList.add('out'); setTimeout(() => root.remove(), 200);
  local.set('tour-offered', true);
  if (done) local.set('tour-done', true);
}

/** Start the tour. go: the app's navigate(hash). */
export function startTour(go) {
  if (state) return;
  document.querySelector('.tour-offer')?.remove();
  const root = document.createElement('div');
  root.className = 'tour'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', t('tour.title'));
  root.innerHTML = '<div class="tour-hole"></div><div class="tour-card"></div>';
  document.body.append(root);
  const onKey = (e) => {
    if (!state) return;
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); endTour(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    else if (e.key === 'ArrowLeft' && state.i) { e.preventDefault(); show(state.i - 1); }
  };
  const next = () => (state.i >= STEPS.length - 1 ? endTour(true) : show(state.i + 1));
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tour]'); if (!b) return;
    const a = b.dataset.tour;
    if (a === 'next') next(); else if (a === 'back') show(state.i - 1); else endTour();
  });
  state = { root, go, i: 0, el: null, onKey };
  addEventListener('keydown', onKey, true); addEventListener('resize', place); addEventListener('scroll', place, { capture: true, passive: true });
  show(0);
}

/** First launch (real browsers only): a small one-time offer. */
export function offerTour(go) {
  if (local.get('tour-offered', false) || local.get('tour-done', false) || navigator.webdriver) return;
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
