// v.html — the driver's sheet (plan 3a). Opened from the link the planner sends; nothing else of TOMA runs here
// (no intro, tour, sync or sample data). The package is kept on the phone (device-only `local`), so it opens offline,
// and wiped after its expiry (return date + 3 days).
import { local } from './store.js';
import { t, tn } from './i18n.js';
import { esc, icon, sheet, toast, menu } from './ui.js';
import { hhmm } from './model.js';
import { decodePkg, routeLinks, driverIcs } from './share.js';
import { go } from './nav.js';
import { navigate } from './views/navui.js';

const el = document.getElementById('vw');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }; // the phone's local date (Serbia), not UTC
const dark = () => matchMedia('(prefers-color-scheme: dark)').matches;
const theme = () => { document.documentElement.classList.toggle('is-dark', dark()); document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark() ? '#0A0A0B' : '#F7F7F5'); };
theme(); matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', theme);

// one storage slot per sheet: kind + its own id (vehicle/group + plan); older links without an id fall back to vehicle + date
const keyOf = (p) => `${p.k}-${(p.id || `${p.veh?.[0] || ''}-${p.date || ''}`).replace(/[^\w.-]/g, '_')}`;
const hasPin = (s) => Number.isFinite(s.lat) && Number.isFinite(s.lng);
const fmtDay = (d) => (d ? new Intl.DateTimeFormat('sr-Latn-RS', { weekday: 'short', day: 'numeric', month: 'long' }).format(new Date(d + 'T00:00')) : '');
const digits = (ph) => String(ph || '').replace(/[^\d+]/g, '');
const KIND = { p: 'pickup', r: 'rest', d: 'drop' };

const expired = (p) => !!p.exp && today() > p.exp;

/** Every open: delete every stored sheet whose trip is over (names never linger on the phone). */
async function sweep() {
  for (const k of local.keys('view-pkg-')) {
    const key = k.slice('view-pkg-'.length), rec = local.get(k, null), payload = typeof rec === 'string' ? rec : rec?.p;
    let p = null; try { p = payload && (await decodePkg(payload)); } catch {}
    if (!p || expired(p)) wipe(key);
  }
}
function wipe(key) { local.del('view-pkg-' + key); local.del('view-count-' + key); local.del('view-pack-' + key); if (local.get('view-last', '') === key) local.del('view-last'); }

async function load() {
  await sweep();
  const m = /[#&]d=([\w.-]+)/.exec(location.hash);
  let pkg = null;
  if (m) {
    try { pkg = await decodePkg(m[1]); } catch (e) { return fail(t(e.code === 'newer' ? 'vw.newer' : 'vw.bad')); }
    if (expired(pkg)) { wipe(keyOf(pkg)); return fail(t('vw.expired')); } // an old link never replaces a valid sheet
    local.set('view-pkg-' + keyOf(pkg), { p: m[1], at: Date.now() }); local.set('view-last', keyOf(pkg));
  } else {
    const keys = [local.get('view-last', ''), ...local.keys('view-pkg-').map((k) => k.slice('view-pkg-'.length))].filter(Boolean);
    for (const key of keys) { const rec = local.get('view-pkg-' + key, null); if (!rec) continue; try { pkg = await decodePkg(typeof rec === 'string' ? rec : rec.p); break; } catch {} }
    if (!pkg) return fail(t('vw.none'));
  }
  render(pkg);
}
function fail(msg) { el.innerHTML = `<div class="vw-empty">${icon('warn')}<p>${esc(msg)}</p></div>`; }

function render(pkg) {
  document.title = t(pkg.k === 'trv' ? (pkg.gk === 'school' ? 'vw.titleParents' : 'vw.titleTravelers') : 'vw.titleDriver');
  if (pkg.k === 'trv') return renderTrv(pkg);
  const stops = pkg.s.map(([k, name, city, address, lat, lng, min, board, drop], i) => ({ i, kind: KIND[k] || 'pickup', name, city, address, lat, lng, min, board: board || [], drop: drop || 0 }));
  const key = keyOf(pkg), counts = local.get('view-count-' + key, {});
  const seated = (s) => (counts[s.i] || []).filter((n) => s.board.includes(n)).length;
  const nPick = stops.filter((s) => s.kind === 'pickup').length;
  el.innerHTML = `
    <header class="vw-top"><img src="icons/icon.svg" alt="" width="26" height="26"><span>${esc(t('vw.for'))}</span><span class="tag">${esc(t('vw.offline'))}</span></header>
    <div class="vw-h"><h1>${esc(pkg.trip || 'TOMA')}</h1><p>${esc([fmtDay(pkg.date), pkg.veh.filter(Boolean).join(' · ')].filter(Boolean).join(' · '))}</p>${pkg.drv ? `<p class="vw-drv">${icon('user')} ${esc(pkg.drv)}</p>` : ''}</div>
    <button type="button" class="btn primary vw-go" data-act="route">${icon('play')}<span>${esc(t('vw.route'))}</span></button>
    <button type="button" class="btn vw-cal" data-act="cal">${icon('calendar')}<span>${esc(t('vw.cal'))}</span></button>
    <ol class="vw-stops">${stops.map((s) => {
      const n = s.kind === 'pickup' ? String(stops.filter((x) => x.kind === 'pickup').indexOf(s) + 1) : '';
      const sub = s.kind === 'rest' ? t('vw.rest') : s.kind === 'drop' ? t('vw.arrive') : [s.city, s.address].filter(Boolean).join(' · ');
      const cnt = s.kind === 'pickup' && s.board.length ? `<button type="button" class="vw-cnt ${seated(s) === s.board.length ? 'done' : ''}" data-count="${s.i}">${seated(s)}/${s.board.length}</button>` : s.kind === 'drop' && s.drop ? `<b class="vw-off">−${esc(String(+s.drop || 0))}</b>` : '<span></span>';
      return `<li class="vw-stop ${s.kind}"><span class="vw-n">${n || icon(s.kind === 'rest' ? 'coffee' : 'hotel')}</span>
        <span class="vw-m"><b>${esc(s.name)}</b><small>${esc(sub)}</small></span><b class="vw-t">${hhmm(s.min)}</b>${cnt}
        ${hasPin(s) ? `<button type="button" class="btn small vw-nav" data-nav="${s.i}" aria-label="${esc(t('nav.go'))}" title="${esc(t('nav.go'))}">${icon('map')}</button>` : '<span class="vw-nav-none"></span>'}</li>`;
    }).join('')}</ol>
    <div class="vw-calls">${(pkg.g || []).filter(([, ph]) => ph).map(([nm, ph]) => `<a class="btn" href="tel:${esc(digits(ph))}">${icon('phone')}<span>${esc(t('vw.guide', { name: nm.split(' ')[0] }))}</span></a>`).join('')}${pkg.ap ? `<a class="btn" href="tel:${esc(digits(pkg.ap))}">${icon('phone')}<span>${esc(t('vw.agency'))}</span></a>` : ''}</div>
    <p class="hint vw-foot">${esc(tn('vw.stops', nPick))} · ${esc(t('vw.until', { d: fmtDay(pkg.exp) }))}</p>`;

  el.onclick = (e) => {
    const b = e.target.closest('[data-act],[data-nav],[data-count]'); if (!b) return;
    if (b.dataset.nav) { const s = stops[+b.dataset.nav]; navigate({ lat: s.lat, lng: s.lng, name: s.name }); }
    else if (b.dataset.count) countSheet(stops[+b.dataset.count]);
    else if (b.dataset.act === 'route') {
      const links = routeLinks(stops);
      if (links.length === 1) go(links[0], true);
      else menu(links.map((u, i) => ({ label: t('vw.part', { n: i + 1, of: links.length }), icon: 'map', onClick: () => go(u, true) })), { title: t('vw.route') });
    } else if (b.dataset.act === 'cal') calendar();
  };

  function countSheet(s) {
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
      save(); sh.body.querySelector('[data-head]').innerHTML = head(); sh.body.querySelector('[data-list]').innerHTML = rows(); render(pkg);
    });
    function report() {
      const missing = s.board.filter((n) => !on.has(n));
      const text = t('vw.reportText', { veh: pkg.veh[0], stop: s.name, time: hhmm(s.min), n: on.size, of: s.board.length }) + (missing.length ? ' ' + t('vw.reportMissing', { names: missing.join(', ') }) : '');
      const q = encodeURIComponent(text), ph = digits(pkg.ap);
      menu([{ label: 'Viber', icon: 'chat', onClick: () => go(`viber://forward?text=${q}`) },
        { label: 'WhatsApp', icon: 'chat', onClick: () => go(`https://wa.me/${ph.replace(/^\+/, '')}?text=${q}`) },
        { label: 'SMS', icon: 'phone', onClick: () => go(`sms:${ph}?&body=${q}`) },
        { label: t('rem.copy'), icon: 'link', onClick: async () => { try { await navigator.clipboard.writeText(text); toast(t('rem.copied')); } catch { toast(text); } } }], { title: t('vw.report') });
    }
  }

  function calendar() {
    const first = stops.find((s) => s.kind === 'pickup') || stops[0], last = stops.at(-1);
    const lines = stops.map((s) => `${hhmm(s.min)} ${s.name}${s.city ? ', ' + s.city : ''}${s.kind === 'pickup' && s.board.length ? ` (+${s.board.length})` : ''}`);
    const extra = [...(pkg.g || []).map(([n, ph]) => `${t('vw.guideL')}: ${n} ${ph}`), pkg.ap ? `${t('vw.agency')}: ${pkg.ag ? pkg.ag + ' ' : ''}${pkg.ap}` : ''].filter(Boolean);
    const route = routeLinks(stops);
    const ics = driverIcs({ uid: `drv-${keyOf(pkg)}`, date: pkg.date || today(), title: t('vw.calTitle', { veh: pkg.veh[0], trip: pkg.trip }), location: [first.name, first.address, first.city].filter(Boolean).join(', '),
      description: [...lines, '', ...extra, '', `${t('vw.route')}: ${route.join(' ')}`, `${t('vw.sheet')}: ${location.href}`].join('\n'), startMin: first.min, endMin: last.min, alarmText: t('vw.calAlarm', { veh: pkg.veh[0], stop: first.name }), url: location.href });
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `polazak-${pkg.veh[0] || 'tura'}-${pkg.date || ''}.ics` });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(t('vw.calDone'));
  }
}

// ---------------- parents' / travelers' page (plan 3b) ----------------
function renderTrv(pkg) {
  const key = keyOf(pkg), ticks = new Set(local.get('view-pack-' + key, []));
  const adult = pkg.gk !== 'school';
  const stops = pkg.s.map(([name, city, address, lat, lng, min], i) => ({ i, name, city, address, lat, lng, min }));
  const h = pkg.h ? { name: pkg.h[0], address: pkg.h[1], city: pkg.h[2], lat: pkg.h[3], lng: pkg.h[4], checkIn: pkg.h[5] } : null;
  const when = (d, tm) => [fmtDay(d), tm].filter(Boolean).join(' · ');
  const first = stops[0];
  const lbl = (k) => `<h2 class="vw-lbl">${esc(t(k))}</h2>`;
  const packRows = () => pkg.pk.map((x, i) => `<button type="button" class="vw-pax ${ticks.has(i) ? 'on' : ''}" data-pk="${i}" role="checkbox" aria-checked="${ticks.has(i)}"><span class="vw-box">${ticks.has(i) ? icon('check') : ''}</span><span class="vw-pn">${esc(x)}</span></button>`).join('');
  el.innerHTML = `
    <header class="vw-top"><img src="icons/icon.svg" alt="" width="26" height="26"><span>${esc([pkg.ag || 'TOMA', t(adult ? 'vw.forTravelers' : 'vw.forParents')].join(' · '))}</span></header>
    ${pkg.ph ? `<div class="vw-hero"><img src="${esc(pkg.ph)}" alt=""><span class="th-shade"></span><div><small>${esc(pkg.grp)}</small><h1>${esc(pkg.trip || 'TOMA')}</h1></div></div>` : `<div class="vw-h"><p>${esc(pkg.grp)}</p><h1>${esc(pkg.trip || 'TOMA')}</h1></div>`}
    <div class="vw-card vw-dates"><div><small>${esc(t('trv.depart'))}</small><b>${esc(when(pkg.date, first ? hhmm(first.min) : ''))}</b></div><div><small>${esc(t('trv.return'))}</small><b>${esc(when(pkg.rd, pkg.rt && t('trv.approx', { t: pkg.rt })) || '—')}</b>${pkg.rp ? `<span>${esc(pkg.rp)}</span>` : ''}</div></div>
    ${lbl('trv.pickup')}
    <ol class="vw-stops">${stops.length ? stops.map((s) => `<li class="vw-stop pt"><b class="vw-t">${hhmm(s.min)}</b><span class="vw-m"><b>${esc(s.name)}</b><small>${esc([s.address, s.city].filter(Boolean).join(', '))}</small></span>${hasPin(s) ? `<button type="button" class="btn small vw-nav" data-nav="${s.i}" aria-label="${esc(t('nav.go'))}" title="${esc(t('nav.go'))}">${icon('map')}</button>` : ''}</li>`).join('') : `<li class="vw-stop"><span class="vw-m"><small>${esc(t('trv.tbd'))}</small></span></li>`}</ol>
    ${pkg.tbd && stops.length ? `<p class="hint">${esc(t('trv.tbdMore'))}</p>` : ''}
    ${pkg.early ? `<p class="vw-early">${icon('clock')}<span>${esc(t('trv.early', { n: pkg.early }))}</span></p>` : ''}
    ${pkg.date && first ? `<button type="button" class="btn vw-cal" data-act="cal">${icon('calendar')}<span>${esc(t('trv.cal'))}</span></button>` : ''}
    ${h ? `${lbl('trv.hotel')}<div class="vw-card vw-hotel"><span class="vw-m"><b>${esc(h.name)}</b><small>${esc([[h.address, h.city].filter(Boolean).join(', '), h.checkIn && t('trv.checkIn', { t: h.checkIn })].filter(Boolean).join(' · '))}</small></span>${hasPin(h) ? `<button type="button" class="btn small vw-nav" data-nav="h" aria-label="${esc(t('nav.go'))}">${icon('map')}</button>` : ''}</div>` : ''}
    ${pkg.pk.length ? `${lbl('trv.packing')}<div class="vw-card vw-pack" data-pack>${packRows()}</div>` : ''}
    ${pkg.nt ? `${lbl('trv.notes')}<div class="vw-card vw-notes">${esc(pkg.nt)}</div>` : ''}
    <div class="vw-calls">${pkg.gd?.[1] ? `<a class="btn" href="tel:${esc(digits(pkg.gd[1]))}">${icon('phone')}<span>${esc(t('trv.guide', { name: pkg.gd[0] }))}</span></a>` : ''}${pkg.ap ? `<a class="btn" href="tel:${esc(digits(pkg.ap))}">${icon('phone')}<span>${esc(t('vw.agency'))}</span></a>` : ''}</div>
    <p class="hint vw-priv">${esc(t(adult ? 'trv.privacyAdult' : 'trv.privacy'))}</p>
    <p class="hint vw-foot">${esc([pkg.lic && t('trv.licence', { l: pkg.lic }), pkg.at && t('trv.updated', { d: new Intl.DateTimeFormat('sr-Latn-RS', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(pkg.at)) }), pkg.exp && t('vw.until', { d: fmtDay(pkg.exp) })].filter(Boolean).join(' · '))}</p>`;
  el.onclick = (e) => {
    const b = e.target.closest('[data-act],[data-nav],[data-pk]'); if (!b) return;
    if (b.dataset.nav) { const p = b.dataset.nav === 'h' ? h : stops[+b.dataset.nav]; navigate({ lat: p.lat, lng: p.lng, name: p.name }); }
    else if (b.dataset.pk) { const i = +b.dataset.pk; if (ticks.has(i)) ticks.delete(i); else ticks.add(i); local.set('view-pack-' + key, [...ticks]); el.querySelector('[data-pack]').innerHTML = packRows(); }
    else if (b.dataset.act === 'cal') {
      const ics = driverIcs({ uid: `trv-${key}`, date: pkg.date, title: t('trv.calTitle', { trip: pkg.trip }), location: [first.name, first.address, first.city].filter(Boolean).join(', '),
        description: [...stops.map((s) => `${hhmm(s.min)} ${s.name}${s.city ? ', ' + s.city : ''}`), pkg.early ? t('trv.early', { n: pkg.early }) : '', pkg.rd ? `${t('trv.return')}: ${when(pkg.rd, pkg.rt)}${pkg.rp ? ', ' + pkg.rp : ''}` : '', '', `${t('vw.sheet')}: ${location.href}`].filter((x) => x !== undefined).join('\n'),
        startMin: first.min, endMin: first.min + 30, alarmText: t('trv.calAlarm', { stop: first.name, time: hhmm(first.min) }), url: location.href, alarms: [60, first.min + 240] });
      const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: `polazak-${pkg.date}.ics` });
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast(t('vw.calDone'));
    }
  };
}

addEventListener('hashchange', load);
// A photo that cannot load (a deleted sample photo, a web photo while offline) is hidden — never a broken-image mark.
document.addEventListener('error', (e) => { if (e.target?.tagName === 'IMG') e.target.style.display = 'none'; }, true);
load();
// the same service worker as the app keeps this page and the sheet on the phone, so the next open works without signal
if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
