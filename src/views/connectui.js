// Settings → Povezivanja — danas i sutra (v2). Desktop (pane ≥ 1120 px): hub and spoke map — what works today on the LEFT (DANAS), on hold and ideas on the RIGHT (SUTRA),
// with a quiet animated loop (pulses travel along the solid lines in their data direction); below that: grouped lists. On a phone in portrait a teaser card
// ("rotate for the full map") opens a full-screen map overlay that also opens by itself in landscape. A tap on a system opens "Šta radi / Šta treba / Kuda idu podaci"
// + "Primer iz prakse / Kako radi sada / Gde još može". Honest labels only: nothing here sends or connects anything.
import { t, getLang } from '../i18n.js';
import { esc, icon, sheet, coarse, sheetOpen } from '../ui.js';
import { CONNECTIONS, byTier, WHERE, PHONE_FRAME, parseEx } from '../connect.js';
import { explainImg, W as EXW } from '../explainimg.js';
const EXH = 340; // the pictures are 472 × 340 (see scripts/connect-shots.mjs)
import { geom, stepPulses, PULSE } from '../connectgeom.js';

const ARROW = {
  in: '<path d="M20 12H6M11 7l-5 5 5 5"/>',
  out: '<path d="M4 12h14M13 7l5 5-5 5"/>',
  both: '<path d="M4 8.5h15M15.5 5l3.5 3.5-3.5 3.5M20 15.5H5M8.5 12 5 15.5 8.5 19"/>',
};
const dirIc = (d) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ARROW[d]}</svg>`;
const name = (c) => t(`cn.${c.id}.n`);
const aria = (c) => t('cn.aria', { n: name(c), tier: t(`cn.${c.tier}`), dir: t(`cn.${c.dir}`) });
const ln = (k) => `<svg class="ln ${k}" viewBox="0 0 34 10" aria-hidden="true"><line x1="2" y1="5" x2="32" y2="5"/></svg>`;
const tag = (tier) => `<span class="tag ${tier === 'on' ? 'good' : tier === 'wait' ? 'cn-wait' : 'cn-idea'}">${esc(t(`cn.${tier}`))}</span>`;
const dirKey = () => `<span class="cn-dirs">${['in', 'out', 'both'].map((d) => `<span>${dirIc(d)}${esc(t(`cn.${d}`))}</span>`).join('')}</span>`;

// ---- the map: one fixed 1120-wide drawing (numbers in connectgeom.js), scaled by the container it sits in (desktop: 1:1; phone teaser / overlay: scaled)
function mapHtml(cls = '') {
  const G = geom();
  const mk = (id) => `<marker id="cn-a-${id}${cls}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="9" markerHeight="9" orient="auto"><path d="M1.5 1.5 8.5 5 1.5 8.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></marker>`;
  let wires = `<defs>${['on', 'wait', 'idea'].map(mk).join('')}</defs>`;
  for (const c of CONNECTIONS) {
    const w = G.wires[c.id];
    // the arrowhead sits only at the node end (an outgoing or two-way link); the label inside each node tells the direction in words
    wires += `<path class="w ${c.tier}" data-w="${c.id}" d="${w.d}" ${c.dir !== 'in' ? `marker-end="url(#cn-a-${c.tier}${cls})"` : ''}/><path class="hit" d="${w.d}" data-cn="${c.id}" aria-hidden="true"/>`;
  }
  const pulses = CONNECTIONS.filter((c) => c.tier === 'on').flatMap((c) => (c.dir === 'both' ? ['out', 'in'] : [c.dir]).map((dir) => `<g class="cn-pulse" opacity="0" data-p="${c.id}:${dir}"><circle class="halo" r="${PULSE.halo}"/><circle class="dot" r="${PULSE.r}"/></g>`)).join('');
  const node = (c) => `<button type="button" class="cn-n ${c.tier}" data-cn="${c.id}" aria-label="${esc(aria(c))}" style="left:${G.pos[c.id].x.toFixed(0)}px;top:${(G.pos[c.id].y - G.CH / 2).toFixed(0)}px"><i class="cn-ring" aria-hidden="true"></i><span class="hic">${icon(c.icon)}</span><span class="tx"><b>${esc(name(c))}</b><small>${esc(t(`cn.${c.id}.s`))}</small></span><span class="cn-d">${dirIc(c.dir)}${esc(t(`cn.${c.dir}`))}</span></button>`;
  const nodes = [...byTier('on'), ...byTier('wait'), ...byTier('idea')].map(node).join(''); // focus order: today → on hold → ideas
  const nWait = byTier('wait').length, nIdea = byTier('idea').length;
  return `<div class="cn-map ${cls}" style="height:${G.H}px" data-anim>
    <div class="cn-tint" style="top:${G.tint.top}px;height:${G.tint.h}px" aria-hidden="true"></div>
    <div class="cn-cap" style="left:14px;top:6px">${esc(t('cn.day'))}</div><div class="cn-cap" style="left:${G.RX}px;top:6px">${esc(t('cn.tom'))}</div>
    <div class="cn-gh" style="left:14px;top:24px">${ln('on')}${tag('on')}<span>${byTier('on').length}</span></div>
    <div class="cn-gh" style="left:${G.RX}px;top:24px">${ln('wait')}${tag('wait')}<span>${nWait}</span><i class="cn-dot">·</i>${ln('idea')}${tag('idea')}<span>${nIdea}</span></div>
    <svg class="wires" viewBox="0 0 ${G.W} ${G.H}" aria-hidden="true">${wires}${pulses}</svg>
    <div class="cn-hub" style="top:${G.CY - 62}px"><i class="cn-br b1"></i><i class="cn-br b2"></i><img src="icons/icon.svg" alt="" width="46" height="46"><b>${esc(t('cn.hub'))}</b><small>${esc(t('cn.hubSub'))}</small></div>
    ${nodes}
    <div class="cn-keyrow" style="top:${G.H - 28}px">${dirKey()}</div></div>`;
}
// ---- the grouped list (phone, tablet, narrow desktop)
function listsHtml() {
  const group = (tier) => `<section class="cn-grp"><div class="cn-g">${ln(tier)}${tag(tier)}<em>${byTier(tier).length}</em></div><div class="cn-list ${tier}">${byTier(tier).map((c) => `<button type="button" class="cn-r ${tier}" data-cn="${c.id}" aria-label="${esc(aria(c))}"><span class="hic">${icon(c.icon)}</span><span class="tx"><b>${esc(name(c))}</b><small>${esc(t(`cn.${c.id}.s`))}</small></span><span class="cn-d">${dirIc(c.dir)}${esc(t(`cn.${c.dir}`))}</span></button>`).join('')}</div></section>`;
  return `<div class="cn-lists">${['on', 'wait', 'idea'].map(group).join('')}</div>`;
}
const teaser = () => `<div class="cn-tease" role="button" tabindex="0" data-cn-open aria-label="${esc(t('cn.mapTitle'))}">
  <span class="cn-tease-map" aria-hidden="true"></span>
  <span class="cn-tease-bar"><span class="cn-rot" aria-hidden="true">${icon('mobile')}</span><span class="tx"><b>${esc(t('cn.mapTitle'))}</b><small>${esc(t('cn.mapHint'))}</small></span><span class="cn-pill">${esc(t('cn.mapOpen'))}</span></span></div>`; // a div, not a button: the drawing inside holds buttons, and a button cannot hold a button (the parser would spill the nodes out)

export function connectPage() {
  return `<header class="vh"><a class="icon-btn back" href="#/podesavanja/o-aplikaciji" aria-label="${esc(t('about.title'))}">${icon('chevL')}</a><div class="vh-t"><h1>${esc(t('cn.title'))}</h1><p class="sub">${esc(t('cn.sub'))}</p></div></header>
    <div class="pane-scroll page cn-page"><div class="cn-wrap">
      ${teaser()}<div class="cn-mapslot"></div>${listsHtml()}
      <p class="note cn-foot cn-legend-line">${icon('info')}<span>${esc(t('cn.note'))}</span></p>
      <p class="note cn-foot">${icon('shield')}<span>${esc(t('cn.foot'))}${' '}<span class="cn-w">${esc(t('cn.hintMap'))}</span></span></p>
    </div></div>`;
}

// ---------------- animation: ONE requestAnimationFrame loop for every visible map ----------------
const loops = new Set(); // map elements being animated
let raf = 0, tick = 0;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const seen = new WeakMap(); // map → in view
let io = null;
function frame(now) {
  raf = 0;
  if (document.hidden || reduced() || !loops.size) return;
  const live = [...loops].filter((m) => seen.get(m) !== false && m.isConnected);
  if (!live.length) return;
  const slow = now - tick > 83; if (slow) tick = now; // dashes and twinkles move at ~12 fps, pulses every frame
  for (const m of live) stepPulses(m, now, slow);
  raf = requestAnimationFrame(frame);
}
function kick() { if (!raf && !document.hidden && !reduced()) raf = requestAnimationFrame(frame); }
function watch(map) {
  if (loops.has(map)) return;
  loops.add(map); map.classList.remove('paused');
  io ||= new IntersectionObserver((es) => { for (const e of es) { seen.set(e.target, e.isIntersecting); e.target.classList.toggle('paused', !e.isIntersecting); } kick(); });
  io.observe(map); kick();
}
function unwatch(map) { loops.delete(map); io?.unobserve(map); }
document.addEventListener('visibilitychange', () => { document.querySelectorAll('.cn-map').forEach((m) => m.classList.toggle('paused', document.hidden)); kick(); });
matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', () => { document.querySelectorAll('.cn-map').forEach((m) => m.classList.toggle('static', reduced())); kick(); });
/** Called by settings.js after the page is in the DOM (again after it is replaced): start the loops for the maps now on screen. */
export function connectStart(root) {
  for (const m of [...loops]) if (!m.isConnected) unwatch(m);
  bindOverlay(root);
  // The drawing is built only where it is shown (speed): the big map when the pane is wide enough, the teaser's glimpse on a phone in portrait — never both, never the one that is hidden.
  const page = root.querySelector('.cn-page'), slot = root.querySelector('.cn-mapslot'), tease = root.querySelector('.cn-tease'), tmap = root.querySelector('.cn-tease-map');
  const fill = () => {
    if (!page?.isConnected) return;
    if (page.clientWidth >= 1120 && !slot.firstChild) { slot.innerHTML = mapHtml(); const m = slot.firstChild; m.classList.toggle('static', reduced()); watch(m); }
    if (tease && getComputedStyle(tease).display !== 'none' && !tmap.firstChild) { tmap.innerHTML = mapHtml('cn-t'); const m = tmap.firstChild; m.classList.toggle('static', reduced()); watch(m); }
  };
  // in a task of its own, after the page has been drawn: the screen opens at once, the drawing follows (no long task at 4×)
  requestAnimationFrame(() => setTimeout(() => { fill(); if (page?.isConnected) new ResizeObserver(fill).observe(page); }, 0));
}

// ---------------- phone: full-screen map overlay (opens on the teaser, and by itself in landscape) ----------------
let ov = null;
const landscapePhone = () => coarse() && matchMedia('(orientation: landscape)').matches && innerHeight < 520;
function bindOverlay(root) {
  const page = root.querySelector('.cn-page'); if (!page || page.dataset.ovBound) return; page.dataset.ovBound = '1';
  page.addEventListener('click', (e) => { if (e.target.closest('[data-cn-open]')) openOverlay(); });
  page.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-cn-open]')) { e.preventDefault(); openOverlay(); } });
  const mq = matchMedia('(orientation: landscape)');
  const onRot = () => { if (!root.isConnected || root.hidden) return; if (landscapePhone()) openOverlay(); else if (ov) closeOverlay(); };
  mq.addEventListener?.('change', onRot);
  if (landscapePhone()) setTimeout(openOverlay, 0);
}
export function openOverlay() {
  if (ov) return;
  const el = document.createElement('div'); el.className = 'cn-ov'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', t('cn.ovTitle'));
  el.innerHTML = `<div class="cn-ov-view"><div class="cn-ov-pan">${mapHtml('cn-o')}</div></div>
    <span class="cn-pill cn-ov-t">${esc(t('cn.ovTitle'))}</span><button type="button" class="cn-ov-x" data-cn-close aria-label="${esc(t('cn.mapClose'))}">${icon('x')}</button><span class="cn-pill cn-ov-h">${esc(t('cn.ovHint'))}</span>`;
  document.body.append(el); ov = el;
  const view = el.querySelector('.cn-ov-view'), pan = el.querySelector('.cn-ov-pan'), map = el.querySelector('.cn-map');
  const W = 1120, H = parseFloat(map.style.height) || 812;
  let k = 1, x = 0, y = 0, fit = 1;
  const clamp = () => { const vw = view.clientWidth, vh = view.clientHeight, w = W * k, h = H * k; x = w <= vw ? (vw - w) / 2 : Math.min(0, Math.max(vw - w, x)); y = h <= vh ? (vh - h) / 2 : Math.min(0, Math.max(vh - h, y)); };
  const apply = () => { clamp(); pan.style.transform = `translate(${x}px, ${y}px) scale(${k})`; };
  const toFit = () => { fit = Math.min(view.clientWidth / W, view.clientHeight / H); k = fit; x = 0; y = 0; apply(); };
  toFit();
  const zoomAt = (cx, cy, nk) => { nk = Math.max(fit, Math.min(3, nk)); x = cx - (cx - x) * (nk / k); y = cy - (cy - y) * (nk / k); k = nk; apply(); };
  const pts = new Map(); let d0 = 0, k0 = 1, lastTap = 0, moved = false, sx = 0, sy = 0, ox = 0, oy = 0;
  view.addEventListener('pointerdown', (e) => { view.setPointerCapture?.(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = false; if (pts.size === 2) { const [a, b] = [...pts.values()]; d0 = Math.hypot(a.x - b.x, a.y - b.y); k0 = k; } else { sx = e.clientX; sy = e.clientY; ox = x; oy = y; } });
  view.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), r = view.getBoundingClientRect(); moved = true; zoomAt((a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, k0 * (d / (d0 || 1))); }
    else if (pts.size === 1 && k > fit + 0.01) { const dx = e.clientX - sx, dy = e.clientY - sy; if (Math.abs(dx) + Math.abs(dy) > 4) moved = true; x = ox + dx; y = oy + dy; apply(); }
  });
  view.addEventListener('pointerup', (e) => {
    pts.delete(e.pointerId);
    if (!moved && !pts.size && !e.target.closest('[data-cn]')) { const now = performance.now(); if (now - lastTap < 320) { const r = view.getBoundingClientRect(); if (k > fit + 0.05) toFit(); else zoomAt(e.clientX - r.left, e.clientY - r.top, Math.min(3, fit * 2.4)); lastTap = 0; } else lastTap = now; }
  });
  view.addEventListener('pointercancel', (e) => pts.delete(e.pointerId));
  view.addEventListener('wheel', (e) => { e.preventDefault(); const r = view.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, k * (e.deltaY < 0 ? 1.12 : 0.89)); }, { passive: false });
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-cn-close]')) { closeOverlay(); return; }
    const c = e.target.closest('[data-cn]'); if (c && !moved) connectSheet(c.dataset.cn);
  });
  addEventListener('resize', () => { if (ov === el) { const wasFit = k <= fit + 0.01; fit = Math.min(view.clientWidth / W, view.clientHeight / H); if (wasFit) toFit(); else apply(); } });
  el._esc = (e) => { if (e.key === 'Escape' && !sheetOpen()) closeOverlay(); }; // (a sheet opened from a node closes first)
  document.addEventListener('keydown', el._esc);
  watch(map);
  try { if (coarse()) fsPending = el.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {}); } catch { /* never fails: an iPhone just shows the fit view */ }
}
export function closeOverlay() {
  if (!ov) return; const el = ov; ov = null;
  document.removeEventListener('keydown', el._esc); const m = el.querySelector('.cn-map'); if (m) unwatch(m);
  try { screen.orientation?.unlock?.(); if (document.fullscreenElement === el) document.exitFullscreen?.(); } catch { /* ignore */ }
  el.remove();
}

// ---------------- the sheet of one connection ----------------
// Five blocks at most: Šta je to (+ a tiny example table) · Primer iz prakse · U TOMI / Šta bi TOMA radila · Šta TOMA ne radi (još) + Sledeći korak · Šta treba + Kuda idu podaci.
// A picture on the left on a wide screen (the real screen for what works, a drawing for what is on hold or an idea); a phone shows no picture.
const txt = (id, k) => { const v = t(`cn.${id}.${k}`); return v && !v.startsWith('cn.') ? v : ''; };
const block = (head, inner) => (inner ? `<section class="cn-b"><h3 class="cn-h">${esc(head)}</h3>${inner}</section>` : '');
const para = (v) => (v ? `<p class="cn-p txt-sel">${esc(v)}</p>` : '');
/** The small line under the bold "Nothing / A key / An account": never repeats it ("Ništa — samo fajl" shows only "samo fajl"). */
const needNote = (c) => { const head = t(`cn.need.${c.needs}`); let k = txt(c.id, 'k').trim(); if (k === head) return ''; if (k.startsWith(head + ' — ')) k = k.slice(head.length + 3); else if (k.startsWith(head)) k = k.slice(head.length).replace(/^[\s.,:;—-]+/, ''); return k ? `<small>${esc(k)}</small>` : ''; };
const exTable = (c) => { const ex = parseEx(txt(c.id, 'ex')); return ex ? `<div class="tbl-wrap cn-ex" aria-hidden="true"><table class="tbl compact"><thead><tr>${ex.head.map((x) => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${ex.rows.map((r) => `<tr>${r.map((x) => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''; };
/** A drawing for what is on hold (dashed frame) or only an idea (dotted frame): never a fake screenshot. */
const hintArt = (c) => `<svg class="cn-art ${c.tier}" viewBox="0 0 236 150" role="img" aria-label="${esc(name(c))}">
  <rect x="3" y="3" width="230" height="144" rx="14" fill="var(--surface-2)" stroke="var(--line-strong)" stroke-width="1.5" stroke-dasharray="${c.tier === 'idea' ? '1 6' : '7 5'}" stroke-linecap="round"/>
  <g transform="translate(98 34) scale(1.9)" fill="none" stroke="var(--text-2)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${icon(c.icon).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>
  <rect x="52" y="104" width="132" height="7" rx="3.5" fill="var(--line-strong)"/><rect x="72" y="119" width="92" height="7" rx="3.5" fill="var(--line)"/></svg>`;
const figCaption = (c) => t(c.tier === 'on' ? 'cn.figOn' : 'cn.figHint');
function figure(c) {
  const frame = PHONE_FRAME.has(c.id);
  const inner = c.tier === 'on' ? `<div class="cn-shot ${frame ? 'phone' : 'crop'}" data-shot="${c.id}">${hintArt({ ...c, tier: 'on' })}</div>` : `<div class="cn-shot hint">${hintArt(c)}</div>`;
  return `<aside class="cn-fig"><div class="cn-fig-in">${inner}<p class="cn-figcap">${esc(figCaption(c))}</p></div></aside>`;
}
async function fillShot(root, c) {
  const box = root.querySelector('[data-shot]'); if (!box) return;
  const dark = document.documentElement.classList.contains('is-dark'), url = await explainImg(c.id, dark, getLang());
  if (!url || !box.isConnected) return;
  const img = new Image(); img.width = EXW; img.height = EXH; img.loading = 'lazy'; img.decoding = 'async'; img.alt = ''; img.src = url;
  const art = box.firstElementChild; img.onerror = () => { if (box.isConnected && art) { box.replaceChildren(art); box.classList.remove('has-img'); } };
  box.replaceChildren(img); box.classList.add('has-img'); // (a detached lazy image never loads, so it goes in at once; the blob is local)
}
let fsPending = null; // the full-screen request of the map overlay, while it is still being granted
const leaveFullscreen = () => { const out = () => { try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch { /* ignore */ } }; if (fsPending) fsPending.finally(out); else out(); }; // a sheet lives on <body>: it cannot show above a full-screen map
export function connectSheet(id) {
  const c = CONNECTIONS.find((x) => x.id === id); if (!c) return; leaveFullscreen();
  if (c.id === 'live') { liveSheet(); return; }
  const need = { none: 'check', key: 'lock', acct: 'user' }[c.needs], working = c.tier === 'on', to = WHERE[c.id];
  const where = txt(c.id, 'path');
  const story = txt(c.id, 'pb') || txt(c.id, 'pt') ? `<div class="cn-story">${txt(c.id, 'pb') ? `<b>${esc(txt(c.id, 'pb'))}</b>` : ''}${para(txt(c.id, 'pt'))}</div>` : '';
  const no = para(txt(c.id, 'no')), nx = txt(c.id, 'nx') ? `<p class="cn-next txt-sel"><b>${esc(t('cn.hNext'))}</b> ${esc(txt(c.id, 'nx'))}</p>` : '';
  const dd = txt(c.id, 'd'), nn = needNote(c);
  const pathRow = working && where && to ? `<button type="button" class="set-row btnrow cn-pathrow" data-cn-go="${esc(to)}"><span class="set-ic">${icon('pin')}</span><div class="set-t"><b>${esc(where)}</b></div>${icon('chevR', 'dim')}</button>` : '';
  const s = sheet({
    title: name(c), sub: t(`cn.${c.id}.s`), className: 'cn-sh cn-wide', size: 'lg',
    actions: [{ label: t('common.close'), kind: 'ghost' }, ...(working && to && c.id !== 'gem' ? [{ label: t('cn.open'), icon: 'chevR', kind: 'primary', onClick: () => { leave(to); return false; } }] : []), ...(c.id === 'gem' ? [{ label: t('gem.setUp'), kind: 'primary', onClick: () => { leave('#/podesavanja/gemini'); return false; } }] : [])],
    body: `<div class="cn-x">${figure(c)}<div class="cn-col">
      <div class="cn-st">${tag(c.tier)}<span class="cn-dd">${dirIc(c.dir)}${esc(t(`cn.${c.dir}`))}</span>${working && where ? `<span class="cn-path">${esc(where)}</span>` : ''}</div>
      ${block(t('cn.hIs'), `${para(txt(c.id, 'is'))}${exTable(c)}`)}
      ${block(t('cn.hP'), story)}
      ${block(t(working ? 'cn.hTomi' : 'cn.hWould'), para(txt(c.id, 'tm')))}
      ${block(t('cn.hNot'), `${no}${nx}`)}
      ${!working ? `<div class="cn-warn">${icon('info')}<span>${esc(t(c.tier === 'wait' ? 'cn.warnWait' : 'cn.warnIdea'))}</span></div>` : ''}
      <div class="cn-two"><section class="cn-b"><h3 class="cn-h">${esc(t('cn.needs'))}</h3><div class="set-row cn-need"><span class="set-ic">${icon(need)}</span><div class="set-t"><b>${esc(t(`cn.need.${c.needs}`))}</b>${nn}</div></div></section>
      ${dd ? `<section class="cn-b"><h3 class="cn-h">${esc(t('cn.where'))}</h3><div class="set-row cn-need"><span class="set-ic">${icon(/Drive/i.test(dd) ? 'drive' : { in: 'download', out: 'upload', both: 'refresh' }[c.dir])}</span><div class="set-t"><b>${esc(t(`cn.dirB.${c.dir}`))}</b><small>${esc(dd)}</small></div></div></section>` : ''}</div>
      ${pathRow}
    </div></div>`,
  });
  sh = s; s.el.addEventListener('click', (e) => { const g = e.target.closest('[data-cn-go]'); if (g) leave(g.dataset.cnGo); });
  fillShot(s.el, c);
}
let sh = null; // the open explanation sheet
function go(to) { closeOverlay(); location.hash = to; }
/** Close the sheet first (it gives its history entry back), then go: one Back press returns to Povezivanja. */
function leave(to) { sh?.close(); setTimeout(() => go(to), 160); }

// ---------------- "Roditelji prate put uživo" — coming up (also opened from the Grupe screen's chip and from the map node "live") ----------------
const liveArt = () => `<svg class="lp-art" viewBox="0 0 320 120" role="img" aria-label="${esc(t('lp.title'))}">
  <path d="M30 86 C90 40, 150 100, 210 60 S290 34, 296 30" fill="none" stroke="var(--faint)" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 8"/>
  <circle cx="30" cy="86" r="7" fill="none" stroke="var(--text-2)" stroke-width="2"/><circle cx="296" cy="30" r="7" fill="var(--text-2)"/>
  <circle cx="158" cy="78" r="16" fill="var(--o-1)" opacity=".16"/><circle cx="158" cy="78" r="7" fill="var(--o-1)"/>
  <g><rect x="64" y="14" width="104" height="26" rx="13" fill="var(--surface)" stroke="var(--line-strong)"/><text x="116" y="31" text-anchor="middle" font-size="11" fill="var(--text)">${esc(t('lp.bubble1'))}</text></g>
  <g><rect x="190" y="88" width="100" height="26" rx="13" fill="var(--surface)" stroke="var(--line-strong)"/><text x="240" y="105" text-anchor="middle" font-size="11" fill="var(--text)">${esc(t('lp.bubble2'))}</text></g>
  <text x="30" y="108" text-anchor="middle" font-size="10" fill="var(--muted)">${esc(t('lp.from'))}</text><text x="296" y="54" text-anchor="middle" font-size="10" fill="var(--muted)">${esc(t('lp.to'))}</text></svg>`;
export function liveSheet() {
  leaveFullscreen();
  sheet({
    title: t('lp.title'), sub: t('lp.sub'), className: 'cn-sh lp-sh', size: 'md',
    actions: [{ label: t('common.close'), kind: 'primary' }],
    body: `${liveArt()}
      <h3 class="cn-h">${esc(t('lp.how'))}</h3><p class="cn-p txt-sel">${esc(t('lp.howT'))}</p>
      <h3 class="cn-h">${esc(t('lp.any'))}</h3><p class="cn-p txt-sel">${esc(t('lp.anyT'))}</p>
      <h3 class="cn-h">${esc(t('lp.need'))}</h3><ul class="lp-need">${['lp.n1', 'lp.n2', 'lp.n3', 'lp.n4'].map((k) => `<li>${icon('check')}<span>${esc(t(k))}</span></li>`).join('')}</ul>
      <div class="cn-warn">${icon('info')}<span>${esc(t('lp.note'))}</span></div>`,
  });
}
