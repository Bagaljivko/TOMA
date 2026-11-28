// Pregled — the start screen: the trip at a glance and what needs attention, one tap from every action.
// Photo hero (trip, countdown, key numbers on frosted glass) · "Šta traži pažnju" (each item fixes itself) · today's departures ·
// photo tiles to every part of the app (Podaci lives here instead of the tab bar). Light: no map, only data already in memory.
import { all, get, demoMode } from '../store.js';
import { t, tn } from '../i18n.js';
import { esc, icon, fmtNum, meBtn } from '../ui.js';
import { planSummary, groupStatus, roomChecks, occupancy, vehicleColor, hhmm, dateRange } from '../model.js';
import { geminiKey } from '../gemini.js';
import { tripSheet, tripIncomplete } from './trip.js';

let root, app;
const view = {
  id: 'pregled',
  mount(el, ctx) {
    root = el; app = ctx;
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-act=trip]')) { tripSheet(); return; }
      const b = e.target.closest('[data-go]');
      if (b) { e.preventDefault(); app.go(b.dataset.go); }
    });
  },
  show() { this.render(); },
  layoutChanged() {},
  render() {
    if (!root) return;
    const plan = all('plan')[0] || {}, sum = planSummary(), groups = all('group');
    const st = groups.map((g) => groupStatus(g, sum.routes));
    const occ = occupancy(), checks = roomChecks(occ);
    const errors = checks.issues.filter((i) => i.severity === 'error').length;
    const noGuide = st.filter((s) => s.noGuide).length;
    const days = plan.date ? Math.ceil((new Date(plan.date + 'T00:00') - new Date(new Date().toDateString())) / 864e5) : null;
    const hotels = all('hotel'), beds = all('room').reduce((s, r) => s + r.beds, 0), taken = [...occ.byRoom.values()].reduce((s, l) => s + l.length, 0);
    const attention = [
      sum.unserved.length && { ic: 'bus', sev: 'bad', text: tn('dash.a.noBus', sum.unserved.length), act: t('routes.optimize'), go: '#/rute?o=1' },
      occ.unassigned.length && { ic: 'bed', sev: 'warn', text: tn('dash.a.noRoom', occ.unassigned.length), act: t('rooms.auto'), go: '#/sobe?a=1' },
      errors && { ic: 'warn', sev: 'bad', text: tn('dash.a.roomErr', errors), act: t('dash.look'), go: '#/sobe' },
      noGuide && { ic: 'user', sev: 'warn', text: tn('dash.a.noGuide', noGuide), act: t('dash.assign'), go: `#/grupe/${groups[st.findIndex((x) => x.noGuide)].id}?guide=1` }, // straight to the group, picker open
      !geminiKey() && { ic: 'spark', sev: 'info', text: t('dash.a.gemini'), act: t('gem.setUp'), go: '#/podesavanja/gemini' },
      !sum.pax.length && { ic: 'upload', sev: 'warn', text: t('dash.a.empty'), act: t('dash.a.import'), go: '#/podaci' },
      !sum.pax.length && !demoMode() && { ic: 'star', sev: 'info', text: t('dash.a.demo'), act: t('dash.a.showDemo'), go: '#/podesavanja' },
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
    root.innerHTML = `
      <div class="pane-scroll dash">
        <header class="dash-top only-phone"><div><b>${esc(t('nav.home'))}</b><small>${esc(plan.name || 'TOMA')}</small></div>${meBtn()}</header>
        <section class="dash-hero">
          ${plan.photo ? `<img src="${esc(plan.photo)}" alt="" decoding="async">` : ''}<span class="th-shade"></span>
          <div class="dh-top">${plan.date ? `<span class="glass hpill"><i></i>${esc(dateRange(plan.date, plan.returnDate).replace(/ (\d{4})$/, ''))}<span class="hp-more">&nbsp;${esc((plan.returnDate || plan.date).slice(0, 4))}</span></span>` : '<span></span>'}${days != null && days >= 0 ? `<span class="glass hpill dh-count"><b>${days}</b>${esc(tn('dash.daysShort', days))}<span class="hp-more">&nbsp;${esc(t('dash.toGo'))}</span></span>` : ''}</div>
          <div class="dh-main">
            <p class="dh-agency"><span>${esc(plan.agency || '')}</span>${demoMode() ? `<span class="dh-demo">${esc(t('demo.badge'))}</span>` : ''}</p>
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
          <section class="dash-card dash-att">
            <header><h2>${esc(t('dash.attention'))}</h2>${attention.length ? `<span class="dash-n">${attention.length}</span>` : ''}</header>
            ${attention.length ? `<ul>${attention.map((a) => `<li class="sev-${a.sev}"><span class="da-ic">${icon(a.ic)}</span><span class="da-t">${esc(a.text)}</span><a class="btn small da-act" href="${a.go.replace(/\?.*/, '')}" data-go="${a.go}">${esc(a.act)}${icon('chevR')}</a></li>`).join('')}</ul>`
              : `<p class="dash-ok">${icon('check')}<span>${esc(t('dash.allGood'))}</span></p>`}
          </section>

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
