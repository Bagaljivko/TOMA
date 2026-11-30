// Putovanja (N9) — every trip of the agency: open one, start one, archive finished ones. The open trip is device-only.
import { live } from '../cancel.js';
import { all, allTrips, trips, tripOf, currentTripId, setTrip, deleteTrip, currentUser } from '../store.js';
import { archiveTrip, restoreTrip } from '../analytics.js';
import { t, tn } from '../i18n.js';
import { esc, icon, sheet, toast, menu, fmtDate } from '../ui.js';
import { buildTemplate, readCopy } from '../plancopy.js';
import { blockedByOldDevices, openAsNewTrip, blankTrip } from '../tripnew.js';

const SUGGEST_DAYS = 14;
let root, app;
const day = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? new Date(d + 'T12:00') : null);
const today = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate(), 12); };

/** Where the trip stands: { key, n } — over / going / today / in N days / undated. */
export function stage(plan, now = today()) {
  const a = day(plan.date), b = day(plan.returnDate) || a;
  if (!a) return { key: 'undated' };
  const toStart = Math.round((a - now) / 864e5), toEnd = Math.round((b - now) / 864e5);
  if (toEnd < 0) return { key: 'over', since: -toEnd };
  if (toStart > 0) return { key: 'in', n: toStart };
  return toStart === 0 ? { key: 'today' } : { key: 'going' };
}

function counts() {
  const g = new Map(), p = new Map();
  for (const r of allTrips('group')) { const id = tripOf(r.id); g.set(id, (g.get(id) || 0) + 1); }
  for (const r of allTrips('passenger', live())) { const id = tripOf(r.id); p.set(id, (p.get(id) || 0) + 1); }
  return { g, p };
}
function card(plan, c, cur) {
  const st = stage(plan), name = plan.name || t('tr.noName');
  const when = [plan.date && fmtDate(plan.date, { day: 'numeric', month: 'short', year: 'numeric' }), plan.returnDate && plan.returnDate !== plan.date && '–' + fmtDate(plan.returnDate, { day: 'numeric', month: 'short' })].filter(Boolean).join(' ');
  const stTxt = st.key === 'in' ? tn('tr.inDays', st.n) : t('tr.' + st.key);
  const g = c.g.get(plan.id) || 0, p = c.p.get(plan.id) || 0;
  const suggest = !plan.archived && st.key === 'over' && st.since > SUGGEST_DAYS;
  return `<div class="set-row trip-card${plan.id === cur ? ' on' : ''}" data-trip="${esc(plan.id)}">
    <div class="set-t"><b>${esc(name)}</b><small>${esc([plan.destination, when].filter(Boolean).join(' · '))}</small>
      <small>${esc(t('tr.counts', { g: `${g} ${tn('tr.groups', g).replace(/^\d+ /, '')}`, p: `${p} ${tn('tr.pax', p).replace(/^\d+ /, '')}` }))} · ${esc(stTxt)}</small>
      ${suggest ? `<small class="trip-suggest">${esc(t('tr.suggest', { n: SUGGEST_DAYS }))} <button type="button" class="linkbtn" data-act="archive">${esc(t('tr.archiveAct'))}</button></small>` : ''}</div>
    <div class="trip-act">${plan.id === cur ? `<span class="tag">${esc(t('tr.openNow'))}</span>` : `<button type="button" class="btn small" data-act="open">${esc(t('tr.open'))}</button>`}
      <button type="button" class="icon-btn" data-act="more" aria-label="${esc(t('common.actions'))}">${icon('more')}</button></div>
  </div>`;
}

const view = {
  id: 'putovanja',
  mount(el, ctx) {
    root = el; app = ctx;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]'), row = e.target.closest('[data-trip]'), id = row?.dataset.trip;
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'new') newSheet();
      else if (a === 'open') openTrip(id);
      else if (a === 'archive') { if (archiveTrip(id)) toast(t('tr.archived')); }
      else if (a === 'restore') { if (restoreTrip(id)) toast(t('tr.restored')); }
      else if (a === 'more') {
        const p = trips().find((x) => x.id === id), r = b.getBoundingClientRect();
        menu([p.id !== currentTripId() && { label: t('tr.open'), icon: 'route', onClick: () => openTrip(id) },
          p.archived ? { label: t('tr.restore'), icon: 'undo', onClick: () => { if (restoreTrip(id)) toast(t('tr.restored')); } } : { label: t('tr.archiveAct'), icon: 'download', onClick: () => { if (archiveTrip(id)) toast(t('tr.archived')); } },
          '-', { label: t('tr.delete'), icon: 'trash', danger: true, onClick: () => deleteSheet(p) }], { x: r.right, y: r.bottom, title: p.name });
      }
    });
  },
  show() { this.render(); },
  layoutChanged() {},
  render() {
    if (!root) return;
    const list = trips(), c = counts(), cur = currentTripId();
    const act = list.filter((p) => !p.archived), arc = list.filter((p) => p.archived);
    root.innerHTML = `<div class="pane-scroll trips">
      <header class="dash-top"><div><b>${esc(t('tr.title'))}</b><small>${esc(t('tr.sub'))}</small></div><div class="trip-head-act"><a class="btn" href="#/analitika" data-go="#/analitika">${esc(t('an.link'))}</a><button type="button" class="btn primary" data-act="new">${icon('plus')}<span>${esc(t('tr.new'))}</span></button></div></header>
      <h3 class="sec-h">${esc(t('tr.active'))}</h3>
      ${act.length ? act.map((p) => card(p, c, cur)).join('') : `<p class="muted">${esc(t('tr.none'))}</p>`}
      ${arc.length ? `<h3 class="sec-h">${esc(t('tr.archive'))}</h3><p class="hint">${esc(t('tr.archiveHint'))}</p>${arc.map((p) => card(p, c, cur)).join('')}` : ''}
    </div>`;
  },
};
export default view;

function openTrip(id) {
  if (!setTrip(id)) return;
  toast(t('tr.switched', { name: all('plan')[0]?.name || '' }));
  app.go('#/pregled');
}

function oldSheet(list) {
  sheet({ title: t('tr.oldT'), size: 'sm', body: `<p class="muted">${esc(t('tr.oldText', { list: list.map((d) => d.label).join(', ') }))}</p>`, actions: [{ label: t('common.close'), kind: 'primary' }] });
}

function newSheet() {
  const old = blockedByOldDevices();
  if (old.length) return oldSheet(old);
  const row = (act, ic, ttl, sub) => `<button type="button" class="set-row btnrow" data-new="${act}"><span class="set-ic">${icon(ic)}</span><span class="set-t"><b>${esc(ttl)}</b><small>${esc(sub)}</small></span></button>`;
  const s = sheet({
    title: t('tr.newTitle'), size: 'md',
    body: `<label class="fld"><span>${esc(t('tr.newName'))}</span><input type="text" data-n="name" maxlength="80" placeholder="${esc(t('tr.newNameHint'))}" autocomplete="off"></label>
      <div class="fld-row"><label class="fld"><span>${esc(t('tr.newDate'))}</span><input type="date" data-n="date"></label><label class="fld"><span>${esc(t('tr.newBack'))}</span><input type="date" data-n="back"></label></div>
      <h3 class="sec-h">${esc(t('tr.startFrom'))}</h3>${row('blank', 'plus', t('tr.fromBlank'), t('tr.fromBlankSub'))}${row('this', 'users', t('tr.fromThis'), t('tr.fromThisSub'))}
      <label class="set-row btnrow"><span class="set-ic">${icon('download')}</span><span class="set-t"><b>${esc(t('tr.fromFile'))}</b><small>${esc(t('tr.fromFileSub'))}</small></span><input type="file" hidden accept=".toma,application/octet-stream,application/gzip" data-new="file"></label>`,
  });
  const val = (k) => s.body.querySelector(`[data-n=${k}]`).value.trim();
  const done = (p) => { s.close(); toast(t('tr.created', { name: p.name || t('tr.noName') })); app.go('#/pregled'); };
  s.body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-new]');
    if (!b || b.dataset.new === 'file') return;
    const name = val('name');
    if (!name) { s.body.querySelector('[data-n=name]').focus(); return; }
    if (b.dataset.new === 'blank') return done(blankTrip({ name, date: val('date'), back: val('back') }));
    const copy = buildTemplate({ from: currentUser().name });
    done(openAsNewTrip(copy.records, { name, date: val('date'), back: val('back') }));
  });
  s.body.addEventListener('change', async (e) => {
    const inp = e.target.closest('input[data-new=file]');
    if (!inp) return;
    const f = inp.files?.[0]; inp.value = '';
    if (!f) return;
    try { const copy = await readCopy(new Uint8Array(await f.arrayBuffer())); done(openAsNewTrip(copy.records, { name: val('name'), date: val('date'), back: val('back') })); }
    catch (err) { toast(t(err.code === 'newer' ? 'cp.e.newer' : 'cp.e.bad'), { kind: 'bad' }); }
  });
}

function deleteSheet(p) {
  const name = p.name || t('tr.noName'); // an unnamed trip is confirmed by typing the words shown, never by an empty box
  const s = sheet({
    title: t('tr.deleteT', { name }), size: 'sm',
    body: `<p class="muted">${esc(t('tr.deleteText'))}</p><label class="fld"><span>${esc(t('tr.deleteType'))}</span><input type="text" data-del autocomplete="off"></label>`,
    actions: [{ label: t('common.cancel'), kind: 'ghost' }, { label: t('tr.deleteLabel'), kind: 'danger', onClick: () => {
      if (s.body.querySelector('[data-del]').value.trim() !== name.trim()) { toast(t('tr.deleteWrong'), { kind: 'bad' }); return false; }
      const wasCur = p.id === currentTripId();
      deleteTrip(p.id);
      if (wasCur) { const next = trips().find((x) => !x.archived) || trips()[0]; if (next) setTrip(next.id); }
      toast(t('tr.deleted'));
    } }],
  });
}
