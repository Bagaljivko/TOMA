// 'Tvoj dan' and 'Danas' (UX spec, user-approved 2026-11-30): Toma's first bubble of the morning in Reci Tomi (at most 3 named items, on Mondays a line about last week),
// and the sheet behind the pinned chip: Rok danas · Obećao sam · the week in two numbers. Everything is counted from this device; nothing is sent anywhere.
import { all, update, local } from '../store.js';
import { t, tn } from '../i18n.js';
import { esc, icon, sheet, toast } from '../ui.js';
import { sortedTasks } from '../notes.js';
import { takes } from '../takes.js';
import { whoState } from './whoui.js';
import { todayIso } from '../payments.js';
import { notesSheet } from './notesui.js';

const KEY = 'rt-day-off'; // the local calendar day on which 'Tvoj dan' was hidden with the ×
const dayId = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const open = (x) => !x.doneAt;

/** Tasks due today or earlier (not promises), the promises still open, and the week in numbers. */
export function dayData(now = new Date()) {
  const today = todayIso(), tasks = sortedTasks(today).filter((x) => open(x) && x.due && x.due <= today && x.source !== 'promise');
  const promises = all('task').filter((x) => open(x) && x.source === 'promise').sort((a, b) => (a.due || '9').localeCompare(b.due || '9') || (a.createdAt || 0) - (b.createdAt || 0));
  const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)).getTime(), prev = mon - 7 * 864e5;
  const calls = (a, b) => takes().filter((x) => x.state === 'ready' && (x.doneAt || x.at) >= a && (x.doneAt || x.at) < b).length;
  const done = (a, b) => all('task').filter((x) => x.doneAt && x.doneAt >= a && x.doneAt < b).length;
  const end = now.getTime() + 1;
  return { noReply: noReplyCalls(now), tasks, promises, last: { calls: calls(prev, mon), done: done(prev, mon) }, week: { calls: calls(mon, end), done: done(mon, end) }, monday: now.getDay() === 1 };
}
/** MI.5b: an e-mail marked sent 3 or more days ago with no written reply marked → a gentle line "Pozovi {name} — nema odgovora na e-mail" (computed, not a stored task; at most 3, oldest first). */
export function noReplyCalls(now = new Date()) {
  const cut = now.getTime() - 3 * 864e5;
  return takes().filter((x) => x.state === 'ready' && x.sent && x.sentAt && x.sentAt <= cut && x.replied !== true).sort((a, b) => a.sentAt - b.sentAt).slice(0, 3)
    .map((x) => { const w = whoState(x), who = (w.kind === 'matched' || w.kind === 'chosen' ? w.contact.name : x.spoken?.name || x.who || '').trim(); return { id: x.id, title: t('mi5.noReply', { n: who || t('rc.row.call') }) }; });
}
const named = (x) => x.title + (x.who ? ` · ${x.who}` : '');
const weekLine = (w) => `${tn('rt.callsN', w.calls)} · ${tn('rt.doneN', w.done)}`;

/** The first bubble under today's divider: up to three named items; Mondays add last week. '' when hidden today or when there is nothing to say. */
export function tvojDanHtml(now = new Date()) {
  if (local.get(KEY, '') === dayId(now)) return '';
  const d = dayData(now), items = [...d.tasks, ...d.promises, ...d.noReply], show = items.slice(0, 3), more = items.length - show.length;
  const week = d.monday && (d.last.calls || d.last.done);
  if (!show.length && !week) return '';
  return `<div class="rt-row rt-day-card" data-rt-day><span class="rt-sign">${esc(t('rt.sign'))}</span>
    <button type="button" class="rt-x" data-rt="dayOff" aria-label="${esc(t('rt.dayOff'))}">${icon('x')}</button>
    <b class="rt-dh">${esc(t('rt.dayTitle'))}</b>
    ${show.length ? `<ul>${show.map((x) => `<li>${esc(named(x))}</li>`).join('')}</ul>${more > 0 ? `<small>${esc(tn('rt.dayMore', more))}</small>` : ''}` : ''}
    ${week ? `<small>${esc(t('rt.lastWeek'))}: ${esc(weekLine(d.last))}</small>` : ''}
    <button type="button" class="rt-link" data-rt="due">${esc(t('rt.dayOpen'))}</button></div>`;
}
export const hideTvojDan = () => local.set(KEY, dayId());

/** The chip's numbers: tasks that are due and promises that are open. */
export function chipNumbers() { const d = dayData(); return { tasks: d.tasks.length, promises: d.promises.length, waiting: d.noReply.length }; }

const tkRow = (x) => `<li class="rt-tk"><button type="button" class="rt-tick nt-check" data-tick="${esc(x.id)}" aria-label="${esc(t('nt.markDone'))}"></button><span>${esc(x.title)}${x.who ? `<small>${esc(x.who)}</small>` : ''}</span></li>`;
/** The body of Danas: Rok danas · Obećao sam · the week (a quiet week shows no zeros). Used by the sheet and by the side column on a wide desktop. */
export function danasBody() {
  const d = dayData(), sec = (h, list) => list.length ? `<h4>${esc(h)}</h4><ul class="rt-tks">${list.slice(0, 6).map(tkRow).join('')}</ul>${list.length > 6 ? `<small>${esc(tn('rt.dayMore', list.length - 6))}</small>` : ''}` : '';
  const waiting = d.noReply.length ? `<h4>${esc(t('mi5.waitingH'))}</h4><ul class="rt-tks">${d.noReply.map((x) => `<li class="rt-tk"><span>${esc(x.title)}</span></li>`).join('')}</ul>` : '';
  const body = sec(t('rt.dueToday'), d.tasks) + sec(t('rt.promised'), d.promises) + waiting || `<p class="muted">${esc(t('rt.nothingDue'))}</p>`;
  if (!d.week.calls && !d.week.done && !d.last.calls && !d.last.done) return body;
  return `${body}<h4>${esc(t('rt.week'))}</h4><dl class="rt-wk"><div><dt>${esc(t('rt.thisWeek'))}</dt><dd>${esc(weekLine(d.week))}</dd></div><div><dt>${esc(t('rt.lastWeek'))}</dt><dd>${esc(weekLine(d.last))}</dd></div></dl>`;
}
/** A tick finishes a task; 6 s to take it back. */
export function tickTask(id) { update(id, { doneAt: Date.now() }); toast(t('nt.doneToast'), { action: t('common.undo'), ms: 6000, onAction: () => update(id, { doneAt: null }) }); }
/** Danas as a sheet (the pinned chip). */
export function danasSheet() {
  const s = sheet({ title: t('rt.dueHead'), size: 'md', className: 'rt-danas', body: `<div data-danas>${danasBody()}</div>`, actions: [{ label: t('rt.allTasks'), onClick: () => { notesSheet({}); return false; } }] });
  s.el.addEventListener('click', (e) => { const b = e.target.closest('[data-tick]'); if (!b) return; tickTask(b.dataset.tick); s.el.querySelector('[data-danas]').innerHTML = danasBody(); });
  return s;
}
