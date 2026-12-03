// Javljanja sa puta (plan N4, FA.2) — two sides of one idea:
//  • the driver's / guide's page: four buttons (Krenuli · Stigli · Kasnimo · Problem) → a sheet with a PREPARED message for the office,
//    opened in Viber / WhatsApp / SMS or copied. Nothing is sent from here and the page never says "sent".
//  • the planner's side: paste that message (it ends with a tag) and the status of the vehicle is recorded by itself, or enter it by hand.
// Logic: src/status.js. The status of a vehicle is current for 36 hours and is only a hint — never part of the readiness score.
import { all, get, create, events } from '../store.js';
import { t } from '../i18n.js';
import { esc, icon, sheet, toast, fmtAgo } from '../ui.js';
import { removeMany } from '../store.js';
import { KINDS, LATE_MIN, REASONS, PROBLEMS, buildStatus, parseStatus, matchWho, statusText, latestStatus, isDuplicate, reportedMs } from '../status.js';
import { sendLinks } from '../links.js';
import { go } from '../nav.js';
import { parseFieldNote } from '../fieldnotes.js';

const ICON = { left: 'play', arrived: 'pin', late: 'clock', problem: 'warn' };
const nowHm = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

// ---------------- the driver's / guide's page ----------------
/** The row of four buttons. */
export const statusRowHtml = () => `<section class="st-row" aria-label="${esc(t('st.title'))}"><h2 class="vw-lbl">${esc(t('st.title'))}</h2><div class="st-btns">${KINDS.map((k) => `<button type="button" class="btn st-b st-${k}" data-st="${k}">${icon(ICON[k])}<span>${esc(t('st.' + k))}</span></button>`).join('')}</div></section>`;

/** opts = { kind, who, label, trip, plannedEnd, place, ap, dir } — a sheet with the message ready. */
export function statusSheet(opts) {
  const mark = opts.mark || ((x) => x); // the caller decides (the viewer: from its PACKAGE) — this file must never read the device's own sample mode
  const { kind } = opts, at = nowHm();
  let min = 20, reason = kind === 'problem' ? 'breakdown' : 'traffic', edited = false;
  const text = () => buildStatus({ ...opts, dir: opts.dir === 'back' ? 'back' : 'out', at, min, reason: kind === 'late' || kind === 'problem' ? reason : '' });
  const chips = (list, cur, attr, label) => `<div class="st-sec"><small>${esc(label)}</small><div class="chips scroll-x">${list.map(([v, l]) => `<button type="button" class="chip ${String(v) === String(cur) ? 'on' : ''}" ${attr}="${esc(v)}">${esc(l)}</button>`).join('')}</div></div>`;
  const s = sheet({
    title: t('st.' + kind), sub: opts.label || '', size: 'md', className: 'st-sheet',
    body: `<div data-opts></div><label class="fld"><span>${esc(t('st.preview'))}</span><textarea class="rem-text" data-st-text rows="6"></textarea></label>
      <p class="hint">${esc(t(kind === 'problem' ? 'st.hintProblem' : 'st.hint'))}</p><button type="button" class="link" data-regen hidden>${esc(t('st.regen'))}</button>
      <div class="rem-apps">${[['viber', 'Viber', 'chat'], ['whatsapp', 'WhatsApp', 'chat'], ['sms', 'SMS', 'phone']].map(([k, l, ic]) => `<button type="button" class="btn" data-share="${k}">${icon(ic)}<span>${l}</span></button>`).join('')}</div>`,
    actions: [{ label: t('common.close'), kind: 'ghost' }, { label: t('rem.copy'), kind: 'primary', onClick: () => { copy(); return false; } }],
  });
  const B = s.body, ta = B.querySelector('[data-st-text]');
  const draw = () => {
    B.querySelector('[data-opts]').innerHTML = kind === 'late'
      ? chips([...LATE_MIN.map((m) => [m, m === 60 ? t('st.hour') : t('st.min', { n: m })])], min, 'data-min', t('st.lateFor')) + chips(REASONS.map((r) => [r, t('st.r.' + r)]), reason, 'data-why', t('st.why'))
      : kind === 'problem' ? chips(PROBLEMS.map((r) => [r, t('st.p.' + r)]), reason, 'data-why', t('st.what')) : '';
    if (!edited) ta.value = text();
    B.querySelector('[data-regen]').hidden = !edited; // your own words are never overwritten by a tap on a chip — say so and offer to rebuild
  };
  draw();
  ta.addEventListener('input', () => { edited = true; B.querySelector('[data-regen]').hidden = false; });
  B.addEventListener('click', (e) => {
    const m = e.target.closest('[data-min]'), w = e.target.closest('[data-why]'), b = e.target.closest('[data-share]');
    if (m) { min = Number(m.dataset.min); draw(); }
    else if (w) { reason = w.dataset.why; draw(); }
    else if (e.target.closest('[data-regen]')) { edited = false; draw(); }
    else if (b) go(sendLinks(mark(ta.value), opts.ap)[b.dataset.share]);
  });
  async function copy() { try { await navigator.clipboard.writeText(mark(ta.value)); toast(t('rem.copied')); } catch { ta.select(); toast(t('rem.selectCopy')); } }
  return s;
}

// ---------------- the planner's side ----------------
/** The calm tag on a vehicle (or group): the latest current status. '' when there is none. */
export function statusTagHtml(where) {
  const s = latestStatus(where); // where = { vehicleId | groupId, dir }
  return s ? `<span class="tag ${s.kind === 'late' || s.kind === 'problem' ? 'warn' : ''} st-tag">${esc(statusText(s))}</span>` : '';
}

/**
 * 'Javljanja sa puta' for one vehicle or one group (a guide's reports belong to the group): paste a message, or record by hand; the latest
 * reports. An unknown name is never put on whatever happens to be open — it is said to be unknown. dir = 'out' | 'back' (the day tab in Rute).
 */
export function statusPlannerSheet({ vehicleId = null, groupId = null, dir = 'out' } = {}) {
  const owner = () => get(vehicleId) || get(groupId);
  let parsed = null, target = null, fieldNote = null;
  const s = sheet({
    title: t('st.p.title'), sub: owner() ? owner().name : t('st.p.sub'), size: 'md', className: 'st-sheet st-planner',
    body: `<label class="fld"><span>${esc(t('st.p.paste'))}</span><textarea data-paste rows="3" placeholder="${esc(t('st.p.pastePh'))}"></textarea></label>
      <button type="button" class="btn wide" data-act="read">${icon('text')}<span>${esc(t('st.p.read'))}</span></button><div data-found></div>
      ${vehicleId ? `<div class="sec-h"><h3>${esc(t('st.p.manual'))}</h3></div><div class="st-btns" data-manual>${KINDS.filter((k) => k !== 'late').map((k) => `<button type="button" class="btn st-b st-${k}" data-man="${k}">${icon(ICON[k])}<span>${esc(t('st.' + k))}</span></button>`).join('')}</div>
        <div class="chips scroll-x st-late">${LATE_MIN.map((m) => `<button type="button" class="chip" data-late="${m}">${esc(t('st.v.late', { min: m }))}</button>`).join('')}</div>` : ''}
      <div class="sec-h"><h3>${esc(t('st.p.history'))}</h3></div><div data-hist></div><p class="hint">${esc(t('st.p.how'))}</p>`,
    actions: [{ label: t('common.close'), kind: 'primary' }],
    onClose: () => events.removeEventListener('change', hist),
  });
  const B = s.body;
  function hist() {
    const list = all('status', (x) => (vehicleId ? x.vehicleId === vehicleId : groupId ? x.groupId === groupId : true) && Date.now() - x.at < 36 * 3600e3).sort((a, b) => reportedMs(b) - reportedMs(a)).slice(0, 6);
    B.querySelector('[data-hist]').innerHTML = list.length ? `<ul class="com-log">${list.map((x) => `<li><span>${esc(statusText(x))}${x.dir === 'back' ? ` · ${esc(t('st.p.back'))}` : ''}</span><small>${esc(fmtAgo(x.at))}</small></li>`).join('')}</ul>` : `<p class="hint">${esc(t('st.p.none'))}</p>`;
  }
  hist(); events.addEventListener('change', hist);
  const record = (o, { undo = false } = {}) => {
    const rec = { at: Date.now(), reportedAt: nowHm(), ...o };
    if (isDuplicate(rec, all('status', (x) => Date.now() - x.at < 36 * 3600e3))) { toast(t('st.p.dup')); return; }
    const made = create('status', rec);
    toast(t('st.p.saved'), undo ? { action: t('common.undo'), ms: 6000, onAction: () => removeMany([made.id]) } : {});
  };
  const label = (id, gid) => (id ? get(id)?.name : gid ? get(gid)?.name : '') || '';
  B.addEventListener('click', (e) => {
    if (e.target.closest('[data-act=read]')) {
      const box = B.querySelector('[data-found]'), pastedText = B.querySelector('[data-paste]').value;
      const fn = parseFieldNote(pastedText); fieldNote = null; // V1b: a note from the guide's page (head count, incident, note)
      if (fn) {
        parsed = null; target = matchWho(fn.who);
        if (!target?.groupId) { target = null; box.innerHTML = `<p class="note">${icon('info')}<span>${esc(t('fn.p.unmatched', { who: fn.who }))}</span></p>`; return; }
        fieldNote = { ...fn, groupId: target.groupId };
        box.innerHTML = `<div class="st-found fn-found"><span><b>${esc(t('fn.p.found'))} · ${esc(get(target.groupId)?.name || '')}</b><small>${esc(fn.text)}${fn.at ? ` · ${esc(fn.at)}` : ''}</small><small class="muted">${esc(t('fn.p.unchecked'))}</small></span><button type="button" class="btn primary" data-act="applyNote">${esc(t('fn.p.save'))}</button></div>`;
        return;
      }
      parsed = parseStatus(pastedText); target = null;
      if (!parsed) { box.innerHTML = `<p class="note">${icon('info')}<span>${esc(t('st.p.unknown'))}</span></p>`; return; }
      target = matchWho(parsed.who); // never "whatever is open": an unknown name stays unknown
      const st = { ...parsed, reportedAt: parsed.at };
      box.innerHTML = target
        ? `<div class="st-found"><span><b>${esc(label(target.vehicleId, target.groupId))}</b><small>${esc(statusText(st))}${parsed.dir === 'back' ? ` · ${esc(t('st.p.back'))}` : ''}</small></span><button type="button" class="btn primary" data-act="apply">${esc(t('st.p.apply'))}</button></div>`
        : `<p class="note">${icon('info')}<span>${esc(t('st.p.unmatched', { who: parsed.who }))}</span></p>`;
      return;
    }
    if (e.target.closest('[data-act=applyNote]') && fieldNote) {
      const dup = all('note', (x) => x.kind === 'field' && x.groupId === fieldNote.groupId && x.text === fieldNote.text && Date.now() - (x.at || 0) < 36 * 3600e3);
      if (dup.length) { toast(t('st.p.dup')); return; }
      create('note', { kind: 'field', text: fieldNote.text.slice(0, 3000), who: '', groupId: fieldNote.groupId, at: Date.now() });
      toast(t('fn.p.saved')); B.querySelector('[data-found]').innerHTML = ''; B.querySelector('[data-paste]').value = ''; fieldNote = null; return;
    }
    if (e.target.closest('[data-act=apply]') && parsed && target) {
      record({ kind: parsed.kind, ...target, min: parsed.min ?? undefined, eta: parsed.eta || undefined, reportedAt: parsed.at || nowHm(), why: parsed.why || undefined, dir: parsed.dir, src: 'paste' });
      B.querySelector('[data-found]').innerHTML = ''; B.querySelector('[data-paste]').value = ''; parsed = null; target = null; return;
    }
    const man = e.target.closest('[data-man]'), late = e.target.closest('[data-late]');
    if (man && vehicleId) record({ kind: man.dataset.man, vehicleId, dir, src: 'manual' }, { undo: true }); // one tap records — and one tap on the toast takes it back
    else if (late && vehicleId) record({ kind: 'late', vehicleId, min: Number(late.dataset.late), dir, src: 'manual' }, { undo: true });
  });
  return s;
}
