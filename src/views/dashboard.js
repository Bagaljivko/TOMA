// Pregled — the start screen: the trip at a glance and what needs attention, one tap from every action.
// Photo hero (trip, countdown, key numbers on frosted glass) · "Spremnost putovanja" (N1: score + every problem with its fix) · today's departures ·
// photo tiles to every part of the app (Podaci lives here instead of the tab bar). Light: no map, only data already in memory.
import { all, get, demoMode, isSample } from '../store.js';
import { t, tn } from '../i18n.js';
import { pimg, esc, icon, fmtNum, meBtn } from '../ui.js';
import { planSummary, groupStatus, roomChecks, occupancy, vehicleColor, hhmm, dateRange } from '../model.js';
import { geminiKey } from '../gemini.js';
import { tripSheet, tripIncomplete } from './trip.js';
import { overdueSummary, money } from '../payments.js';
import { tellTip, tellSheet } from './tellui.js';
import { notesCardHtml, notesCardClick } from './notesui.js';
import { healthInput, healthItems, healthScore } from '../health.js';
import * as M from '../model.js';
import { linkStale } from './groups.js';
import { programHtml } from './daysui.js';
import { tryPrimer } from '../primer.js';

let root, app;
const view = {
  id: 'pregled',
  mount(el, ctx) {
    root = el; app = ctx;
    el.addEventListener('click', (e) => {
      if (notesCardClick(e)) return;
      if (e.target.closest('[data-act=trip]')) { tripSheet(); return; }
      if (e.target.closest('[data-act=leaveDemo]')) { import('../primer.js').then((m) => m.leavePrimer({ ask: false })); return; }
      if (e.target.closest('[data-act=primer]')) { tryPrimer((h) => app.go(h)); return; }
      const b = e.target.closest('[data-go]');
      if (b) { e.preventDefault(); app.go(b.dataset.go); }
    });
  },
  show(params, query) { this.render(); if (query?.get('tell') === '1') requestAnimationFrame(() => tellSheet()); }, // Pregled → Koga obavestiti
  layoutChanged() {},
  render() {
    if (!root) return;
    const plan = all('plan')[0] || {}, sum = planSummary(), groups = all('group');
    const st = groups.map((g) => groupStatus(g, sum.routes));
    const occ = occupancy(), checks = roomChecks(occ);
    const noGuide = st.filter((s) => s.noGuide).length;
    const days = plan.date ? Math.ceil((new Date(plan.date + 'T00:00') - new Date(new Date().toDateString())) / 864e5) : null;
    const hotels = all('hotel'), beds = all('room').reduce((s, r) => s + r.beds, 0), taken = [...occ.byRoom.values()].reduce((s, l) => s + l.length, 0);
    const hx = healthInput({ all, get, M, linkStale }), items = healthItems(hx), score = healthScore(items);
    const tips = [ // hints, not problems: they don't count against readiness
      !geminiKey() && { ic: 'spark', sev: 'info', text: t('dash.a.gemini'), act: t('gem.setUp'), go: '#/podesavanja/gemini' },
      !sum.pax.length && { ic: 'upload', sev: 'warn', text: t('dash.a.empty'), act: t('dash.a.import'), go: '#/podaci' },
      !sum.pax.length && !demoMode() && { ic: 'star', sev: 'info', text: t('dash.a.demo'), act: t('dash.a.showDemo'), go: '#/podesavanja/napredno' },
      tellTip({ skipParents: true }), // an out-of-date parents' link already has its own (scored) readiness row
      payTip(),
    ].filter(Boolean);
    const deps = sum.routes.filter((r) => r.riders.length).sort((a, b) => a.start - b.start);
    const seated = sum.pax.length - sum.unserved.length, roomed = sum.pax.length - occ.unassigned.length, guided = groups.length - noGuide;
    const lvl = (n, of) => (n >= of ? '' : n / Math.max(of, 1) >= 0.9 ? 'warn' : 'bad');
    const ready = [ // readiness at a glance: transport, rooms, guides
      { label: t('dash.r.transport'), n: seated, of: sum.pax.length, go: '#/rute', cls: lvl(seated, sum.pax.length) },
      { label: t('dash.r.rooms'), n: roomed, of: sum.pax.length, go: '#/sobe', cls: lvl(roomed, sum.pax.length) },
      { label: t('dash.r.guides'), n: guided, of: groups.length, go: '#/grupe', cls: lvl(guided, groups.length) },
    ];
    const photo = (id) => get(id)?.photo || '';
    const tile = (go, label, sub, img, ic, cls = '') => `<a class="dt ${cls}" href="${go.replace(/\?.*/, '')}" data-go="${go}">${img ? `<img src="${esc(img)}" alt="" ${cls === 'big' ? '' : 'loading="lazy"'} decoding="async"><span class="dt-shade"></span>` : ''}<span class="dt-ic">${icon(ic)}</span><span class="dt-t"><b>${esc(label)}</b><small>${esc(sub)}</small></span></a>`;
    if (!sum.pax.length) { root.innerHTML = e3Html(plan, sum); return; } // an empty plan: three steps, nothing else (no zero tiles, no "100% ready")
    root.innerHTML = `
      <div class="pane-scroll dash">
        <header class="dash-top only-phone"><div><b>${esc(t('nav.home'))}</b><a class="brand-trip" href="#/putovanja" data-go="#/putovanja" title="${esc(t('trips.title'))}"><small>${esc(plan.name || 'TOMA')}</small>${icon('chevD')}</a></div>${meBtn()}</header>
        ${isSample(plan) ? `<div class="dm-frame" data-demo-row role="status"><b>${esc(t('ex.demoRow'))}</b><button type="button" class="icon-btn" data-act="leaveDemo" aria-label="${esc(t('ex.leaveDemo'))}" title="${esc(t('ex.leaveDemo'))}">${icon('x')}</button></div>` : ''}
        <section class="dash-hero">
          ${plan.photo ? `<img ${pimg(plan.photo, '100vw')} alt="" decoding="async">` : ''}<span class="th-shade"></span>
          <div class="dh-top">${plan.date ? `<span class="glass hpill"><i></i>${esc(dateRange(plan.date, plan.returnDate).replace(/ (\d{4})$/, ''))}<span class="hp-more">&nbsp;${esc((plan.returnDate || plan.date).slice(0, 4))}</span></span>` : '<span></span>'}${days != null && days >= 0 ? `<span class="glass hpill dh-count"><b>${days}</b>${esc(tn('dash.daysShort', days))}<span class="hp-more">&nbsp;${esc(t('dash.toGo'))}</span></span>` : ''}</div>
          <div class="dh-main">
            <p class="dh-agency"><span>${esc(plan.agency || '')}</span>${isSample(plan) ? `<span class="dh-demo">${esc(t('demo.badge'))}</span>` : ''}</p>
            <h1>${esc(plan.name || 'TOMA')}<button type="button" class="glass dh-edit" data-act="trip" title="${esc(t('trip.edit'))}" aria-label="${esc(t('trip.edit'))}">${icon('edit')}</button></h1>
            <div class="glass dh-kpis">
              <span><b>${sum.pax.length}</b><small>${esc(tn('groups.kpi.pax', sum.pax.length))}</small></span>
              <span><b>${groups.length}</b><small>${esc(tn('groups.kpi.groups', groups.length))}</small></span>
              <span><b>${sum.used}</b><small>${esc(tn('dash.vehicles', sum.used))}</small></span>
              <span><b>${fmtNum(Math.round(sum.km))}</b><small>km</small></span>
              <span><b>${taken}<i>/${beds}</i></b><small>${esc(t('dash.beds'))}</small></span>
            </div>
          </div>
        </section>

        ${tripIncomplete(plan) && plan.id ? `<button type="button" class="dash-trip" data-act="trip"><span class="dtr-ic">${icon('calendar')}</span><span class="dtr-t"><b>${esc(t('trip.add'))}</b><small>${esc(t('trip.addSub'))}</small></span>${icon('chevR', 'dim')}</button>` : ''}

        <section class="dash-ready" aria-label="${esc(t('dash.ready'))}">
          ${ready.map((r) => `<a href="${r.go}" data-go="${r.go}" class="${r.cls}"><span class="dr-t"><span>${esc(r.label)}</span><b>${r.n}<i>/${r.of}</i></b></span><span class="bar"><i style="width:${r.of ? Math.round((r.n / r.of) * 100) : 0}%"></i></span></a>`).join('')}
        </section>

        <div class="dash-grid">
          ${readinessHtml(hx, items, score, tips)}
          ${programHtml()}
          ${notesCardHtml()}

          <section class="dash-card dash-deps">
            <header><h2>${esc(t('dash.departures'))}</h2><span class="dash-n">${deps.length}</span></header>
            <ol>${deps.map((r) => { const first = r.stops[0]?.place, last = r.stops.at(-1)?.place; return `<li><a href="#/rute" data-go="#/rute"><span class="dd-dot ${r.riders.length >= r.vehicle.seats ? 'full' : ''}" title="${esc(r.riders.length >= r.vehicle.seats ? t('dash.full') : t('dash.ok'))}"></span><time>${hhmm(r.start)}</time><span class="vmini" style="--c:${vehicleColor(r.vehicle)}">V${r.vehicle.order + 1}</span><span class="dd-t"><b>${esc(first?.city || first?.name || '')} → ${esc((last?.name || '').replace(/^Hotel\s+/, ''))}</b><small>${esc(r.vehicle.name)} · ${fmtNum(Math.round(r.km))} km</small></span><span class="dd-load"><b>${r.riders.length}</b>/${r.vehicle.seats}</span></a></li>`; }).join('') || `<li class="muted">${esc(t('dash.noDeps'))}</li>`}</ol>
          </section>
        </div>

        <section class="dash-tiles">
          ${tile('#/grupe', t('nav.groupsShort'), `${groups.length} ${tn('groups.kpi.groups', groups.length)} · ${sum.pax.length} ${tn('groups.kpi.pax', sum.pax.length)}`, photo(groups[2]?.id) || photo(groups[0]?.id), 'users', 'big')}
          ${tile('#/rute', t('nav.routes'), `${sum.used} ${tn('dash.vehicles', sum.used)} · ${fmtNum(Math.round(sum.km))} km`, photo(groups[0]?.id), 'route', 'big')}
          ${tile('#/sobe', t('nav.rooms'), `${hotels.length} ${tn('dash.hotels', hotels.length)} · ${taken}/${beds}`, hotels[0]?.photo, 'bed', 'big')}
        </section>
        <section class="dash-acts">
          ${tile('#/rute?o=1', t('routes.optimize'), t('dash.t.optimize'), '', 'spark', 'act')}
          ${tile('#/sobe?a=1', t('rooms.auto'), t('dash.t.assign'), '', 'rules', 'act')}
          ${tile('#/podaci', t('nav.data'), t('dash.t.data'), '', 'data', 'act')}
          ${tile('#/podaci?paste=passengers', t('gem.paste'), t('dash.t.paste'), '', 'chat', 'act')}
          ${tile('#/podaci/profili/putnici', t('data.mode.profiles'), t('dash.t.profiles'), photo('stf_jelena'), 'user', 'act')}
        </section>
      </div>`;
  },
};
export default view;

// ---- Uplate (6.7): one calm, neutral row, last, only for what is overdue — it never lowers the readiness score ----
function payTip() {
  const o = overdueSummary();
  return o && { ic: 'wallet', sev: 'calm', text: `${tn('pay.pregled', o.late, { sum: money(o.amount, o.cur), g: o.groups.length === 1 ? (o.groups[0].name.length > 18 ? o.groups[0].name.slice(0, 17) + '…' : o.groups[0].name) : tn('pay.groupsN', o.groups.length) })}`, act: t('pay.open'), go: `#/grupe/${o.groups[0].id}?pay=1` };
}

// ---- Spremnost putovanja (N1) ----
const names = (list, n = 2) => { const xs = list.map((x) => x.name).filter(Boolean); return xs.length > n ? `${xs.slice(0, n).join(', ')} ${t('rd.more', { n: xs.length - n })}` : xs.join(', '); };
const issueText = (i) => t(`rule.${i.key}.issue`, i.vars);
function itemView(it, x) {
  const n = it.count, one = (list) => list?.[0] || {};
  switch (it.key) {
    case 'h.unserved': return { ic: 'bus', title: tn('dash.a.noBus', n), sub: `${names(x.unserved)} — ${t('rd.unserved.d')}`, act: t('routes.optimize'), go: '#/rute?o=1' };
    case 'h.roomError': case 'h.roomWarn': {
      const list = x.roomIssues.filter((i) => i.severity === (it.key === 'h.roomError' ? 'error' : 'warn')), f = one(list), h = get(get(f.roomIds?.[0])?.hotelId);
      return { ic: it.key === 'h.roomError' ? 'warn' : 'bed', title: n === 1 ? issueText(f) : tn(it.key === 'h.roomError' ? 'dash.a.roomErr' : 'rd.roomWarn', n),
        sub: n === 1 ? [h?.name, t(`rule.${f.key}.name`)].filter(Boolean).join(' · ') : list.slice(0, 2).map(issueText).join(' · '), act: t('rd.showRoom'), go: `#/sobe?room=${f.roomIds?.[0] || ''}` };
    }
    case 'h.driver': case 'h.driverLong': {
      const list = x.driver.filter((d) => (it.key === 'h.driver' ? d.sev !== 'warn' : d.sev === 'warn')), f = one(list);
      return { ic: 'clock', title: tn(it.key === 'h.driver' ? 'rd.driver' : 'rd.driverLong', n), sub: `${f.name || ''} — ${t('rd.' + f.key, { h: fmtHM(f.vars?.min), max: fmtHM(f.vars?.max) })}`, act: t('rd.showRoute'), go: '#/rute' };
    }
    case 'h.noRoom': return { ic: 'bed', title: tn('dash.a.noRoom', n), sub: t('rd.noRoom.d'), act: t('rooms.auto'), go: '#/sobe?a=1' };
    case 'h.unpinnedPlace': { const f = one(x.unpinnedPlaces); return { ic: 'pin', title: n === 1 ? t('rd.place1', { name: f.name }) : tn('rd.places', n), sub: n === 1 ? `${tn('pax.count', f.riders)} · ${t('rd.place.d')}` : names(x.unpinnedPlaces, 3), act: t('rd.setPin'), go: `#/podaci/profili/mesta/${f.id}` }; }
    case 'h.unpinnedHotel': { const f = one(x.unpinnedHotels); return { ic: 'hotel', title: n === 1 ? t('rd.hotel1', { name: f.name }) : tn('rd.hotels', n), sub: t('rd.hotel.d'), act: t('rd.setPin'), go: `#/podaci/profili/hoteli/${f.id}` }; }
    case 'h.noGuide': { const f = one(x.noGuide); return { ic: 'user', title: tn('dash.a.noGuide', n), sub: names(x.noGuide), act: t('dash.assign'), go: `#/grupe/${f.id}?guide=1` }; }
    case 'h.stale': { const f = one(x.stale); return { ic: 'link', title: tn('rd.stale', n), sub: `${names(x.stale)} — ${t('rd.stale.d')}`, act: t('rd.resend'), go: `#/grupe/${f.id}?parents=1` }; }
    case 'h.missingDocs': { const f = one(x.missingDocs); return { ic: 'file', title: tn('rd.docs', n), sub: t('rd.docs.d'), act: t('rd.fill'), go: `#/grupe/${f.groupId}?p=${f.id}` }; }
    case 'h.minorsNoParent': { const f = one(x.minorsNoParentPhone); const gs = [...new Set(x.minorsNoParentPhone.map((p) => get(p.groupId)?.name).filter(Boolean))]; return { ic: 'phone', title: tn('rd.parents', n), sub: gs.slice(0, 2).join(', '), act: t('rd.fill'), go: `#/grupe/${f.groupId}?p=${f.id}` }; }
    default: return { ic: 'warn', title: t(it.key), sub: '', act: t('dash.look'), go: it.go };
  }
}
const fmtHM = (m) => (Number.isFinite(m) ? `${Math.floor(m / 60)} h${m % 60 ? ` ${String(Math.round(m % 60)).padStart(2, '0')}` : ''}` : '');
function readinessHtml(x, items, score, tips) {
  const bad = items.filter((i) => i.sev === 'bad').length, warn = items.length - bad;
  const row = (v, sev, key = '') => `<li class="rd-item sev-${sev}" ${key ? `data-key="${key}"` : ''}><span class="da-ic">${icon(v.ic)}</span><span class="da-t"><b>${esc(v.title)}</b>${v.sub ? `<small>${esc(v.sub)}</small>` : ''}</span><a class="btn small da-act" href="${v.go.replace(/\?.*/, '')}" data-go="${esc(v.go)}">${esc(v.act)}${icon('chevR')}</a></li>`;
  return `<section class="dash-card dash-att dash-health" data-health aria-label="${esc(t('rd.title'))}">
    <header><h2>${esc(t('rd.title'))}</h2>${items.length ? `<span class="rd-sum ${bad ? 'bad' : 'warn'}">${esc([bad && tn('rd.bad', bad), warn && tn('rd.warn', warn)].filter(Boolean).join(' · '))}</span>` : ''}</header>
    <div class="rd-score"><p><b>${score}%</b><span>${esc(t('rd.ready'))}</span></p><span class="bar ${bad ? 'bad' : warn ? 'warn' : ''}"><i style="width:${score}%"></i></span></div>
    ${items.length ? `<ul>${items.map((it) => row(itemView(it, x), it.sev, it.key)).join('')}</ul>` : `<p class="dash-ok">${icon('check')}<span>${esc(t('rd.allSet'))}</span></p>`}
    ${tips.length ? `<ul class="rd-tips">${tips.map((a) => `<li class="rd-tip sev-${a.sev}"><span class="da-ic">${icon(a.ic)}</span><span class="da-t">${esc(a.text)}</span><a class="btn small da-act" href="${a.go.replace(/\?.*/, '')}" data-go="${a.go}">${esc(a.act)}${icon('chevR')}</a></li>`).join('')}</ul>` : ''}
  </section>`;
}

// ---- E3: the empty plan (user, 2026-12-01 "E3 go"): three steps; each ticks off as its data arrives; with travelers in it the normal Pregled takes over ----
function e3Html(plan, sum) {
  const done = [!tripIncomplete(plan) && !!plan.name, sum.pax.length > 0, all('vehicle').length > 0 && all('hotel').length > 0];
  const n = done.filter(Boolean).length;
  const step = (i, ttl, sub, action) => `<li class="e3-step ${done[i] ? 'done' : ''}"><span class="e3-n">${done[i] ? icon('check') : i + 1}</span><span class="e3-t"><b>${esc(ttl)}</b><small ${i === 0 && done[0] ? 'class="e3-name"' : ''}>${esc(sub)}</small></span>${done[i] ? '' : action}</li>`;
  return `<div class="pane-scroll dash e3">
    <header class="dash-top only-phone"><div><b>${esc(t('nav.home'))}</b><a class="brand-trip" href="#/putovanja" data-go="#/putovanja" title="${esc(t('trips.title'))}"><small>${esc(plan.name || 'TOMA')}</small>${icon('chevD')}</a></div>${meBtn()}</header>
    <section class="e3-card" data-e3 aria-label="${esc(t('e3.title'))}">
      <header><h2>${esc(t('e3.title'))}</h2><span class="e3-of">${esc(t('e3.of', { n }))}</span></header>
      <span class="bar e3-bar"><i style="width:${Math.round(n / 3 * 100)}%"></i></span>
      <ol>
        ${step(0, t('e3.s1'), done[0] ? [plan.name, dateRange(plan.date, plan.returnDate)].filter(Boolean).join(' · ') : t('e3.s1d'), `<button type="button" class="btn small" data-act="trip">${esc(t('e3.s1go'))}</button>`)}
        ${step(1, t('e3.s2'), t('e3.s2d'), `<span class="e3-acts"><a class="btn primary" href="#/podaci" data-go="#/podaci">${esc(t('e3.s2go'))}</a>${all('group').length ? '' : `<a class="btn ghost" href="#/grupe?new=1" data-go="#/grupe?new=1">${esc(t('e3.manual'))}</a>`}</span>`)}
        ${step(2, t('e3.s3'), t('e3.s3d'), `<a class="btn small" href="#/rute" data-go="#/rute">${esc(t('e3.s3go'))}</a>`)}
      </ol>
    </section>
    ${notesCardHtml()}
    <div class="set-group e3-more">
      <a class="set-row btnrow" href="#/reci-tomi" data-go="#/reci-tomi"><span class="set-ic">${icon('mic')}</span><div class="set-t"><b>${esc(t('rc.btn'))}</b><small>${esc(t('rt.say'))}</small></div>${icon('chevR', 'dim')}</a>
      <button type="button" class="set-row btnrow" data-act="primer"><span class="set-ic">${icon('star')}</span><div class="set-t"><b>${esc(t('ex.try'))}</b><small>${esc(t('ex.trySub'))}</small></div>${icon('chevR', 'dim')}</button>
    </div>
  </div>`;
}
