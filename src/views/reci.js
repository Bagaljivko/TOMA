// Reci Tomi — the voice tab (concept C3, user-approved 2026-11-30): a feed of calls like messages, a pinned 'Danas' chip, one orange glass pill to talk.
// The recording itself, the processing rows and the call card are F's (recui.js); this screen only lays them out. Voice only on the phone;
// on desktop the same screen has a quiet 'Reci Tomi' button in the header and the R key. Nothing here is synced; takes live on this device.
import { all, get } from '../store.js';
import { t, tn, getLang } from '../i18n.js';
import { esc, icon, menu, meBtn, layout, fmtDate, fullName } from '../ui.js';
import { takes, cardLines } from '../takes.js';
import { whoState } from './whoui.js';
import { recClick, startRecording, takeRowHtml } from './recui.js';
import { sortedTasks, taskState } from '../notes.js';
import { todayIso } from '../payments.js';
import { notesSheet, callNoteSheet, meetingSheet } from './notesui.js';
import { callSummarySheet } from './callui.js';
import { openPalette } from '../shell.js';
import { allCallsSheet, callsCount } from './callsui.js';

let root, app;
const clock = (ms) => new Date(ms).toLocaleTimeString(getLang() === 'en' ? 'en-GB' : 'sr-Latn', { hour: '2-digit', minute: '2-digit' });
const dayKey = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; }; // the planner's own calendar day, not UTC
const dayLabel = (ms) => {
  const d = new Date(ms), now = new Date(), diff = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  return diff <= 0 ? t('rt.today') : diff === 1 ? t('rt.yesterday') : d.toLocaleDateString(getLang() === 'en' ? 'en-GB' : 'sr-Latn', { weekday: 'long' }).replace(/^./, (c) => c.toUpperCase()) + (diff > 6 ? ' · ' + fmtDate(d.toISOString().slice(0, 10) + 'T12:00', { day: 'numeric', month: 'short' }) : '');
};
const initials = (s) => String(s || '').split(/\s+/).filter(Boolean).map((x) => x[0]).join('').slice(0, 2).toUpperCase() || '·';

/** What is open for today: tasks due today or earlier, and calls whose e-mail still waits. Counted from what is on this device. */
export function dueNumbers() {
  const today = todayIso();
  const tasks = sortedTasks(today).filter((x) => !x.doneAt && x.due && x.due <= today).length;
  const mails = takes().filter((x) => x.state === 'ready' && x.letter && !x.sent).length;
  return { tasks, mails };
}
function chipHtml() {
  const { tasks, mails } = dueNumbers();
  const text = !tasks && !mails ? t('rt.dueNone') : `${t('rt.dueHead')}: ${[tasks ? tn('rt.tasksN', tasks) : '', mails ? tn('rt.mailsN', mails) : ''].filter(Boolean).join(' · ')}`; // only the part that is not zero
  return `<button type="button" class="rt-chip" data-rt="due">${esc(text)}${icon('chevR', 'dim')}</button>`;
}
function cardHtml(x) {
  const w = whoState(x), contact = w.kind === 'matched' || w.kind === 'chosen' ? w.contact : null;
  const name = contact?.name || x.spoken?.name || x.who || t('rc.row.call'), org = contact?.org || '';
  const gist = cardLines(x).brief || '', when = clock(x.doneAt || x.at || Date.now()), check = x.letter?.nCheck || x.contra ? t('rc.row.checkShort') : '';
  const needs = x.letter && !x.sent ? (w.kind === 'several' ? ['who', t('rc.pick')] : w.kind === 'none' ? ['newContact', t('rc.mail')] : ['open', t('rc.mail')]) : null;
  return `<article class="rt-card ready" data-take-row="${esc(x.id)}">
    <span class="rt-av" aria-hidden="true">${esc(initials(name))}</span>
    <div class="rt-body">
      <header><button type="button" class="rt-name" data-take-act="card" data-take="${esc(x.id)}">${esc(name)}</button>${org ? `<span class="rt-org">${esc(org)}</span>` : ''}<time>${esc(when)}</time></header>
      ${gist ? `<p class="rt-gist">${esc(gist)}</p>` : ''}
      ${needs || x.sent || check ? `<footer>${check ? `<span class="rt-check">${esc(check)}</span>` : ''}${needs ? `<button type="button" class="rt-act" data-take-act="${needs[0]}" data-take="${esc(x.id)}">${esc(needs[1])}</button>` : x.sent ? `<span class="rt-done">${esc(t('rt.sent'))}</span>` : ''}</footer>` : ''}
    </div>
  </article>`;
}
function feedHtml() {
  const list = takes().slice().sort((a, b) => (a.doneAt || a.at || 0) - (b.doneAt || b.at || 0));
  if (!list.length) return `<div class="rt-empty"><span class="rt-empty-ic">${icon('rt')}</span><h2>${esc(t('rt.emptyT'))}</h2><p>${esc(t('rt.emptyD'))}</p></div>`;
  let day = '', out = '';
  for (const x of list) {
    const at = x.doneAt || x.at || Date.now(), k = dayKey(at);
    if (k !== day) { day = k; out += `<div class="rt-day">${esc(dayLabel(at))}</div>`; }
    out += x.state === 'ready' ? cardHtml(x) : `<div class="rt-row">${takeRowHtml(x)}</div>`;
  }
  return out;
}
const fab = () => `<div class="rt-fabwrap"><button type="button" class="rt-fab" data-rec data-rec-label="${esc(t('rt.btn'))}" aria-label="${esc(t('rt.btn'))}">${icon('mic')}<span>${esc(t('rt.btn'))}</span></button></div>`;

const view = {
  id: 'reci-tomi',
  mount(el, ctx) {
    root = el; app = ctx;
    el.addEventListener('click', (e) => {
      if (recClick(e)) return;
      const b = e.target.closest('[data-rt]'); if (!b) return;
      const k = b.dataset.rt;
      if (k === 'due') notesSheet({});
      else if (k === 'search') openPalette(app.go);
      else if (k === 'record') startRecording({});
      else if (k === 'more') menu([{ label: t('nt.call'), icon: 'phone', onClick: () => callNoteSheet({}) }, { label: t('nt.meeting'), icon: 'text', onClick: () => meetingSheet({}) }, { label: t('nt.callSum'), icon: 'mail', onClick: () => callSummarySheet({}) }, '-', { label: tn('cl.all', callsCount()), icon: 'list', onClick: () => allCallsSheet() }], { title: t('rt.manual') });
    });
    el.addEventListener('scroll', (e) => { const s = e.target; if (!s.classList?.contains('rt-feed')) return; const y = s.scrollTop, down = y > (s._y || 0) + 4; s._y = y; el.classList.toggle('rt-collapsed', down && y > 80); }, { capture: true, passive: true }); // the pill shrinks to a round mic while the feed scrolls
    addEventListener('toma-takes', () => { if (root?.isConnected && !root.hidden) this.render(true); });
    addEventListener('storage', (e) => { if (e.key === 'toma-takes') this.render(true); });
  },
  show() { this.render(); },
  layoutChanged() { this.render(true); },
  keys(e) { if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'r' || e.key === 'R') && layout() === 'desktop' && !document.activeElement?.matches?.('input, textarea, select')) { startRecording({}); return true; } return false; },
  render(keepScroll = false) {
    if (!root) return;
    const sc = root.querySelector('.rt-feed'), at = sc ? sc.scrollTop : 0, nearEnd = !sc || sc.scrollHeight - sc.scrollTop - sc.clientHeight < 120;
    root.innerHTML = `
      <header class="vh"><div class="vh-t"><h1>${esc(t('rt.title'))}</h1></div><div class="vh-a">
        <button type="button" class="btn rt-quiet" data-rec>${icon('mic')}<span>${esc(t('rt.btn'))}</span></button>
        <button type="button" class="icon-btn" data-rt="search" aria-label="${esc(t('rt.search'))}">${icon('search')}</button>
        <button type="button" class="icon-btn" data-rt="more" aria-label="${esc(t('common.actions'))}">${icon('more')}</button>${meBtn()}</div></header>
      <div class="pane-scroll rt-feed" data-rec-host>${chipHtml()}<div class="rt-list">${feedHtml()}</div></div>
      ${fab()}`;
    const f = root.querySelector('.rt-feed');
    if (keepScroll && !nearEnd) f.scrollTop = at; else f.scrollTop = f.scrollHeight;
    f._y = f.scrollTop; root.classList.remove('rt-collapsed'); // jumping to the newest call is not the planner scrolling: the pill opens with its label
  },
};
export default view;
