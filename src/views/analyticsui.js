// Pregled poslovanja (N10) — the agency's trips in numbers. Computed on demand from what is on this device; read-only.
// RSD and EUR are separate blocks (never added), there are no costs so no margin, and no traveler is named anywhere.
import { markName } from '../demomark.js';
import { local, setTrip, currentTripId, demoMode } from '../store.js';
import { t, tn } from '../i18n.js';
import { busyRun, esc, icon, seg, onSeg, toast, fmtNum, fmtDate } from '../ui.js';
import { allFigures, totals, seasonOf, exportRows, EXPORT_COLUMNS } from '../analytics.js';
import { money, todayIso } from '../payments.js';
import { writeXlsx } from '../xlsxw.js';
import { fileName } from './docsui.js';

let root, app, season = 'all', status = 'all';

const when = (ts) => fmtDate(ts, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const day = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? `${+m[3]}.${+m[2]}.${m[1]}.` : ''; }; // 30.11.2026.

function selection(all) {
  return all.filter(({ plan }) => (season === 'all' || (season === 'none' ? !seasonOf(plan) : seasonOf(plan) === season)) && (status === 'all' || (status === 'archive') === !!plan.archived));
}
const k = (label, value, sub = '', cls = '') => `<div class="an-k ${cls}"><small>${esc(label)}</small><b>${value}</b>${sub ? `<small class="muted">${sub}</small>` : ''}</div>`;

/** Money leads (contracted, collected, left, late), the small counts follow; a currency with no amounts at all shows only the counts. */
function block(tt) {
  const cur = tt.cur, money$ = (n) => esc(money(n, cur)), hasMoney = tt.planned || tt.paid || tt.outstanding || tt.late || tt.refunded || tt.kept;
  return `<section class="an-cur" aria-label="${esc(cur)}"><h3 class="sec-h">${esc(t('an.in', { cur }))}</h3>
    ${hasMoney ? `<div class="an-grid an-money">${k(t('an.planned'), money$(tt.planned), '', 'lead')}${k(t('an.paid'), money$(tt.paid), tt.refunded ? `${money$(tt.refunded)} ${esc(t('an.refunded'))}` : '', 'lead')}${k(t('an.left'), money$(tt.outstanding), '', 'lead')}
      ${k(t('an.late'), tt.late ? esc(tn('an.paxN', tt.late)) : '0', tt.late ? money$(tt.overdue) : '')}</div>` : ''}
    <div class="an-grid an-counts">${k(t('an.trips'), fmtNum(tt.trips), '', 'small')}${k(t('an.pax'), fmtNum(tt.travelers), tt.gratis ? `${fmtNum(tt.gratis)} ${esc(t('an.gratis'))}` : '', 'small')}
      ${k(t('an.cancels'), fmtNum(tt.cancelled), tt.kept ? `${money$(tt.kept)} ${esc(t('an.kept'))}` : '', 'small')}${tt.seats ? k(t('an.empty'), fmtNum(tt.empty), `/ ${fmtNum(tt.seats)}`, 'small') : ''}</div>
    ${tt.noPriceTravelers ? `<p class="hint">${esc(`${tt.noPriceTravelers} ${tn('an.noPrice', tt.noPriceTravelers)}`)}</p>` : ''}</section>`;
}
function row({ plan, f }) {
  const dates = f.date ? `${day(f.date)}${f.back && f.back !== f.date ? ' – ' + day(f.back) : ''}` : t('an.noDatesTrip');
  const bits = [tn('an.paxN', f.travelers), f.gratis ? `${fmtNum(f.gratis)} ${t('an.gratis')}` : '', f.cancelled ? tn('an.cancelN', f.cancelled) : ''].filter(Boolean).join(' · ');
  const m = (label, n) => `<span><small>${esc(label)}</small><b>${esc(money(n, f.cur))}</b></span>`;
  return `<div class="set-row an-trip" data-trip="${esc(plan.id)}"><div class="set-t"><b>${esc(plan.name || t('tr.noName'))}</b><small>${esc(dates)}${f.archived ? ` · ${esc(t('tr.archivedTag'))}` : ''}</small><small>${esc(bits)}</small>
    <div class="an-nums">${m(t('an.planned'), f.planned)}${m(t('an.paid'), f.paid)}${m(t('an.left'), f.outstanding)}</div>
    ${f.late ? `<small class="an-late">${esc(t('an.late'))}: ${esc(tn('an.paxN', f.late))} · ${esc(money(f.overdue, f.cur))}</small>` : ''}
    ${f.snap ? `<small class="muted">${esc(t('an.snap', { d: day(f.asOf) }))}</small>` : ''}</div>
    <div class="trip-act">${plan.id === currentTripId() ? `<span class="tag">${esc(t('tr.openNow'))}</span>` : `<button type="button" class="btn small" data-act="open">${esc(t('an.open'))}</button>`}</div></div>`;
}

const view = {
  id: 'analitika',
  mount(el, ctx) {
    root = el; app = ctx;
    onSeg(el, 'season', (v) => { season = v; this.render(); });
    onSeg(el, 'status', (v) => { status = v; this.render(); });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'open') { const id = b.closest('[data-trip]').dataset.trip; if (setTrip(id)) app.go('#/pregled'); }
      else if (b.dataset.act === 'back') app.go('#/putovanja');
      else if (b.dataset.act === 'export') busyRun(b, saveXlsx);
    });
  },
  show() { this.render(); },
  layoutChanged() {},
  render() {
    if (!root) return;
    const all = allFigures(), years = [...new Set(all.map((x) => seasonOf(x.plan)).filter(Boolean))].sort().reverse();
    if (season !== 'all' && season !== 'none' && !years.includes(season)) season = 'all';
    const list = selection(all), sync = local.get(demoMode() ? 'demo-sync-at' : 'sync-at', 0);
    root.innerHTML = `<div class="pane-scroll trips an">
      <header class="dash-top"><div><b>${esc(t('an.title'))}</b><small>${esc(t('an.asOf', { d: day(todayIso()), sync: sync ? t('an.sync', { when: when(sync) }) : '' }))}</small></div><button type="button" class="btn" data-act="back">${icon('chevL')}<span>${esc(t('an.back'))}</span></button></header>
      <div class="an-filters"><div class="an-f"><small>${esc(t('an.season'))}</small>${seg('season', [['all', t('an.seasonAll')], ...years.map((y) => [y, y]), ...(all.some((x) => !seasonOf(x.plan)) ? [['none', t('an.noDate')]] : [])], season)}</div>
        <div class="an-f">${seg('status', [['all', t('an.stAll')], ['active', t('an.stActive')], ['archive', t('an.stArchive')]], status)}</div></div>
      ${list.length ? totals(list.map((x) => x.f)).map(block).join('') : `<p class="muted">${esc(t('an.none'))}</p>`}
      <p class="hint">${esc(t('an.noMix'))} ${esc(t('an.noCost'))}</p>
      ${list.length ? `<h3 class="sec-h">${esc(t('an.byTrip'))}</h3>${list.map(row).join('')}
      <div class="set-row"><div class="set-t"><b>${esc(t('an.export'))}</b><small>${esc(t('an.exportHint'))}</small></div><button type="button" class="btn small" data-act="export">${icon('download')}<span>Excel</span></button></div>` : ''}
    </div>`;
  },
};
export default view;

async function saveXlsx() {
  const list = selection(allFigures());
  if (!list.length) return;
  const labels = { active: t('an.x.active'), archived: t('an.x.archived') };
  const head = EXPORT_COLUMNS.map((c) => t(`an.x.${c}`));
  const sheets = exportRows(list.map((x) => x.f), labels).map(([cur, rows]) => ({ name: cur, rows: [head, ...rows] }));
  const bytes = await writeXlsx(sheets);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = fileName(markName(`${t('an.title')} ${todayIso()}`)) + '.xlsx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
