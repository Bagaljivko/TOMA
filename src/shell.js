// Shell helpers shared by main.js and the views: theme, keyboard shortcuts sheet, command palette, install banner.
import { GUIDE, openGuide } from './screenguide.js';
import { all, local, undoStep, redoStep, undoDepth, demoMode } from './store.js';
import { resetPrimer, leavePrimer, tryPrimer } from './primer.js';
import { faqSheet } from './views/faqui.js';
import { t, setLang, getLang } from './i18n.js';
import { esc, icon, sheet, layout, modKey, fullName, toast } from './ui.js';
import { isStandalone, inAppBrowser } from './install.js';
import { startTour } from './tour.js';

export function applyTheme() {
  const v = local.get('theme', 'system');
  const html = document.documentElement;
  if (v === 'system') html.removeAttribute('data-theme'); else html.dataset.theme = v;
  const dark = v === 'dark' || (v === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  html.classList.toggle('is-dark', dark);
  if (window.__tomaBar) window.__tomaBar(); else document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0A0A0B' : '#F7F7F5');
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

export function showShortcuts() {
  const k = (s) => s.split('+').map((x) => `<kbd>${esc(x)}</kbd>`).join('<span>+</span>');
  const groups = [
    [t('kbd.general'), [['1 … 6', t('kbd.screens')], ['R', t('rt.btn')], [`${modKey()}+K`, t('kbd.palette')], ['?', t('kbd.help')], ['Esc', t('kbd.esc')], [`${modKey()}+Z  /  ${modKey()}+Shift+Z`, t('kbd.undoAll')], [`${modKey()}+ +  −  0`, t('set.ts')]]],
    [t('nav.routes'), [['[  ]', t('kbd.vehicle')], ['F', t('kbd.fit')], ['O', t('kbd.optimize')], ['Alt+↑ / Alt+↓', t('kbd.moveStop')]]],
    [t('nav.rooms'), [['H', t('kbd.hotel')], ['M', t('kbd.move')], ['Del', t('kbd.unassign')], [`${modKey()}+Z`, t('kbd.undo')], [t('kbd.rightClick'), t('kbd.menu')]]],
    [t('nav.groups'), [['N', t('kbd.newGroup')], ['/', t('kbd.search')], ['↑ ↓  Enter', t('kbd.rows')], [`${modKey()}+A`, t('kbd.selectAll')], ['M', t('kbd.moveSel')], ['Del', t('kbd.deleteSel')]]],
    [t('nav.data'), [[`${modKey()}+Enter`, t('kbd.import')]]],
  ];
  sheet({ title: t('set.shortcuts'), size: 'md', body: `<div class="kbd-grid">${groups.map(([title, rows]) => `<section><h3>${esc(title)}</h3>${rows.map(([key, d]) => `<div class="kbd-row"><span>${esc(d)}</span><span class="keys">${key.includes('+') ? k(key) : `<kbd>${esc(key)}</kbd>`}</span></div>`).join('')}</section>`).join('')}</div>`, actions: [{ label: t('fq.menu'), kind: 'ghost', onClick: () => { setTimeout(faqSheet, 0); } }, { label: t('common.close'), kind: 'primary' }] });
}

/** Command palette: screens, groups, passengers, quick actions. */
export function openPalette(go) {
  const screens = [['#/pregled', 'home', t('nav.home')], ['#/grupe', 'users', t('nav.groups')], ['#/rute', 'route', t('nav.routes')], ['#/sobe', 'bed', t('nav.rooms')], ['#/reci-tomi', 'rt', t('nav.rt')], ['#/podaci', 'data', t('nav.data')], ['#/podesavanja', 'settings', t('nav.settings')]];
  const actions = [
    { ic: 'globe', label: getLang() === 'sr' ? 'Switch to English' : 'Prebaci na srpski', run: () => setLang(getLang() === 'sr' ? 'en' : 'sr') },
    { ic: 'moon', label: t('pal.theme'), run: () => { const order = ['system', 'light', 'dark']; local.set('theme', order[(order.indexOf(local.get('theme', 'system')) + 1) % 3]); applyTheme(); } },
    { ic: 'keyboard', label: t('set.shortcuts'), run: showShortcuts },
    { ic: 'star', label: t('ex.try'), run: () => tryPrimer() },
    { ic: 'link', label: t('cn.title'), run: () => go('#/podesavanja/povezivanja') },
    { ic: 'info', label: t('fq.menu'), run: faqSheet },
    ...(demoMode() ? [{ ic: 'undo', label: t('ex.reset'), run: resetPrimer }, { ic: 'back', label: t('ex.leave'), run: leavePrimer }] : []),
    { ic: 'play', label: t('tour.title'), run: () => startTour(go) },
    { ic: 'play', label: t('tour.moreTitle'), run: () => startTour(go, 'more') },
  ];
  // actions of the screen you are on (desktop, Ctrl+K): they press the very buttons of that screen, so a command never does something the screen cannot
  const hash = location.hash, press = (sel) => () => setTimeout(() => document.querySelector(sel)?.click(), 60);
  const here = [
    /^#\/rute/.test(hash) && { ic: 'spark', label: t('routes.optimize'), run: press('.v-rute [data-act=optimize]') },
    /^#\/sobe/.test(hash) && { ic: 'spark', label: t('rooms.auto'), run: press('.v-sobe [data-act=auto]') },
    /^#\/grupe\/[^/]+/.test(hash) && { ic: 'plus', label: t('groups.newPax'), run: press('.v-grupe [data-act=newPax]') },
    /^#\/grupe/.test(hash) && { ic: 'plus', label: t('groups.new'), run: press('.v-grupe [data-act=newGroup]') },
    /^#\/reci-tomi/.test(hash) && { ic: 'mic', label: t('rt.btn'), run: press('.v-reci-tomi .rt-quiet[data-rec]') },
    undoDepth() > 0 && { ic: 'undo', label: t('kbd.undoAll').split(' / ')[0], run: () => { if (undoStep()) toast(t('undo.undone')); } },
  ].filter(Boolean).map((a) => ({ ...a, sub: t('pal.action'), sec: t('pal.s.here') }));
  const s = sheet({ title: t('pal.title'), size: 'palette', className: 'palette', body: `<label class="search big">${icon('search')}<input data-pal placeholder="${esc(t('pal.ph'))}" autocomplete="off" autofocus></label><div class="pal-list" role="listbox"></div>` });
  const input = s.body.querySelector('[data-pal]'), list = s.body.querySelector('.pal-list');
  let items = [], idx = 0;
  const draw = () => {
    const plain = (x) => String(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'dj'); // č / ć / š / ž / đ found by c / s / z / dj too
    const q = plain(input.value.trim());
    const m = (x) => !q || plain(x).includes(q);
    items = [
      ...here.filter((a) => m(a.label)),
      ...screens.filter(([, , l]) => m(l)).map(([href, ic, l]) => ({ ic, label: l, sub: t('pal.screen'), sec: t('pal.s.screens'), run: () => go(href) })),
      ...((m(t('how.title')) || m(t('how.kw'))) ? [{ ic: 'list', label: t('how.title'), sub: t('pal.action'), sec: t('how.title'), run: () => go('#/kako-radi') }] : []), // the page itself first ("kako agencija radi" + Enter opens the page, not one card)
      // a card whose NAME matches comes before one that only has the word among its keywords ("vozač" → Link za vozača, not Profili)
      ...(q.length > 1 ? GUIDE.filter((g) => m(t(`guide.${g.id}.n`)) || m(t(`how.kw.${g.id}`))).sort((a, b) => (m(t(`guide.${b.id}.n`)) ? 1 : 0) - (m(t(`guide.${a.id}.n`)) ? 1 : 0)).map((g) => ({ ic: g.icon, label: t(`guide.${g.id}.n`), sub: t('how.title'), sec: t('how.title'), run: () => openGuide(g.id) })) : []),
      ...all('group').filter((g) => m(g.name)).slice(0, 5).map((g) => ({ ic: 'users', label: g.name, sub: t('pal.group'), sec: t('pal.s.groups'), run: () => go(`#/grupe/${g.id}`) })),
      ...(q.length > 1 ? all('passenger').filter((p) => m(fullName(p))).slice(0, 8).map((p) => ({ ic: 'user', label: fullName(p), sub: all('group').find((g) => g.id === p.groupId)?.name || '', sec: t('pal.s.pax'), run: () => go(`#/grupe/${p.groupId}?p=${p.id}`) })) : []),
      ...actions.filter((a) => m(a.label) || (a.kw && m(a.kw))).map((a) => ({ ...a, sub: t('pal.action'), sec: t('pal.s.actions') })),
    ];
    idx = Math.min(idx, Math.max(0, items.length - 1));
    list.innerHTML = items.map((it, i) => `${it.sec !== items[i - 1]?.sec ? `<div class="pal-sec" role="presentation">${esc(it.sec)}</div>` : ''}<button type="button" role="option" class="pal-it ${i === idx ? 'on' : ''}" data-i="${i}" aria-selected="${i === idx}">${icon(it.ic)}<span><b>${esc(it.label)}</b><small>${esc(it.sub)}</small></span></button>`).join('') || `<p class="hint">${esc(t('common.noResults'))}</p>`;
    list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  };
  const run = (i) => { const it = items[i]; if (!it) return; s.close(); it.run(); };
  input.addEventListener('input', () => { idx = 0; draw(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { idx = Math.min(items.length - 1, idx + 1); draw(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { idx = Math.max(0, idx - 1); draw(); e.preventDefault(); }
    if (e.key === 'Enter') { run(idx); e.preventDefault(); }
  });
  list.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) run(+b.dataset.i); });
  draw();
  setTimeout(() => { if (!s.el.closest('.out')) input.focus(); }, 30);
}

/** Slim "install TOMA" banner on phones/tablets in the browser (dismiss = 14 days quiet). */
export function installBanner(onInstall) {
  if (isStandalone() || layout() === 'desktop' || navigator.webdriver) return;
  const st = local.get('inst', {});
  if (st.until && Date.now() < st.until) return;
  local.set('inst', { ...st, visits: (st.visits || 0) + 1 });
  if ((st.visits || 0) < 1 && !inAppBrowser()) return; // from the second visit on
  const el = document.createElement('div');
  el.className = 'install-bar';
  el.innerHTML = `<img src="icons/icon-192.png" alt="" width="36" height="36"><span><b>${esc(t('install.bar'))}</b><small>${esc(inAppBrowser() ? t('install.inApp') : t('install.barSub'))}</small></span><button type="button" class="btn small primary" data-i>${esc(t('install.btn'))}</button><button type="button" class="icon-btn" data-x aria-label="${esc(t('common.close'))}">${icon('x')}</button>`;
  el.querySelector('[data-i]').onclick = () => { el.remove(); onInstall(); };
  el.querySelector('[data-x]').onclick = () => { el.remove(); local.set('inst', { ...local.get('inst', {}), until: Date.now() + 14 * 864e5 }); };
  document.body.append(el);
}
