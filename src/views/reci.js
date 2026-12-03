// Reci Tomi — the voice tab (concept C3, user-approved 2026-11-30): a feed of calls like messages, a pinned 'Danas' chip, one orange glass pill to talk.
// The recording itself, the processing rows and the call card are F's (recui.js); this screen only lays them out. Voice only on the phone;
// on desktop the same screen has a quiet 'Reci Tomi' button in the header and the R key. Nothing here is synced; takes live on this device.
import { initials } from '../initials.js';
import { all, get, events as storeEvents } from '../store.js';
import { t, tn, getLang } from '../i18n.js';
import { esc, icon, menu, meBtn, layout, fmtDate, fullName, sheet, isTyping } from '../ui.js';
import { takes, cardLines, markOpened, markSent, getTake, wordCount } from '../takes.js';
import { whoState } from './whoui.js';
import { nudgeHtml, nudgeClick, nudgeKey, askEmailState } from './nudgeui.js';
import { askHtml, askClick, openAsk, closeAsk, asking } from './askui.js';
let pendingRender = false;
import { recClick, startRecording, takeRowHtml, pasteTake, cardParts, takeAct } from './recui.js';
import { sortedTasks, taskState } from '../notes.js';
import { todayIso } from '../payments.js';
import { callNoteSheet, meetingSheet } from './notesui.js';
import { tvojDanHtml, hideTvojDan, danasSheet, danasBody, tickTask, chipNumbers } from './danas.js';
import { callSummarySheet } from './callui.js';
import { openPalette } from '../shell.js';
import { allCallsSheet, callsCount } from './callsui.js';
import { addToCalendar } from './calui.js';

let root, app;
const clock = (ms) => new Date(ms).toLocaleTimeString(getLang() === 'en' ? 'en-GB' : 'sr-Latn', { hour: '2-digit', minute: '2-digit' });
const dayKey = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; }; // the planner's own calendar day, not UTC
const dayLabel = (ms) => {
  const d = new Date(ms), now = new Date(), diff = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  return diff <= 0 ? t('rt.today') : diff === 1 ? t('rt.yesterday') : d.toLocaleDateString(getLang() === 'en' ? 'en-GB' : 'sr-Latn', { weekday: 'long' }).replace(/^./, (c) => c.toUpperCase()) + (diff > 6 ? ' · ' + fmtDate(d.toISOString().slice(0, 10) + 'T12:00', { day: 'numeric', month: 'short' }) : '');
};

/** What is open for today: tasks due today or earlier, and calls whose e-mail still waits. Counted from what is on this device. */
export function dueNumbers() {
  const today = todayIso();
  const tasks = sortedTasks(today).filter((x) => !x.doneAt && x.due && x.due <= today).length;
  const mails = takes().filter((x) => x.state === 'ready' && x.letter && !x.sent).length;
  return { tasks, mails };
}
function chipHtml() {
  const { tasks, promises, waiting } = chipNumbers();
  const text = !tasks && !promises && !waiting ? t('rt.dueNone') : `${t('rt.dueHead')}: ${[tasks ? tn('rt.tasksN', tasks) : '', promises ? tn('rt.promisesN', promises) : '', waiting ? tn('rt.noReplyN', waiting) : ''].filter(Boolean).join(' · ')}`; // only the part that is not zero
  return `<button type="button" class="rt-chip" data-rt="due">${esc(text)}${icon('chevR', 'dim')}</button>`;
}
function cardHtml(x) {
  const w = whoState(x), contact = w.kind === 'matched' || w.kind === 'chosen' ? w.contact : null;
  const named = contact?.name || x.spoken?.name || x.who || '', name = named || t('rc.row.call'), org = contact?.org || '';
  const gist = cardLines(x).brief || '', when = clock(x.doneAt || x.at || Date.now()), check = x.letter?.nCheck || x.contra ? (x.letter?.nCheck ? t('rc.row.checkN', { n: x.letter.nCheck }) : t('rc.row.checkShort')) : '', tags = (x.checkItems || []).map((i) => i.text);
  const due = (x.taskIds || []).map((id) => get(id)).filter((k) => k && !k.doneAt && /^\d{4}-\d{2}-\d{2}$/.test(k.due || '')).sort((a, b) => a.due.localeCompare(b.due))[0];
  const asked = x.openedAt && !x.sent; // the mail app was opened but nobody said it went
  const askMail = askEmailState(x); // a phone but no e-mail address: the main button asks for the address
  const needs = x.letter && !x.sent && !asked ? (askMail && !x.askedEmailAt ? ['askEmail', t('mi5.askEmail')] : w.kind === 'several' ? ['who', t('rc.pick')] : w.kind === 'none' ? ['newContact', t('rc.mail')] : ['open', t('rc.mail')]) : null;
  return `<article class="rt-card ready" data-take-row="${esc(x.id)}">
    <span class="rt-av" aria-hidden="true">${named && initials(named) ? esc(initials(named)) : icon('user')}</span>
    <div class="rt-body">
      <header><button type="button" class="rt-name" data-take-act="card" data-take="${esc(x.id)}" aria-label="${esc(t('rt.cardLabel', { n: name }))}">${esc(name)}</button>${org ? `<span class="rt-org">${esc(org)}</span>` : ''}<time>${esc(when)}</time><span class="rt-go" aria-hidden="true">${icon('chevR', 'dim')}</span></header>
      ${gist ? `<p class="rt-gist">${esc(gist)}</p>` : ''}
      ${needs || check || due || asked ? `<footer>${check ? `<span class="rt-check">${esc(check)}</span>` : ''}${tags.length ? `<span class="rt-tags" aria-hidden="true">${tags.map((g) => `<span class="rt-tag">${esc(g)}</span>`).join('')}</span>` : ''}${needs ? `<button type="button" class="rt-act${needs[0] === 'who' ? '' : ' rt-mail'}" data-take-act="${needs[0]}" data-take="${esc(x.id)}">${needs[0] === 'who' ? '' : icon('mail')}<span>${esc(needs[1])}</span></button>` : ''}${asked ? `<span class="rt-ask">${esc(t('rt.asked'))}<button type="button" data-rt="sentYes" data-take="${esc(x.id)}">${esc(t('rt.yes'))}</button><button type="button" data-rt="sentNo" data-take="${esc(x.id)}">${esc(t('rt.notYet'))}</button></span>` : ''}${due ? `<button type="button" class="rt-act" data-rt="cal" data-task="${esc(due.id)}">${esc(t('rt.cal'))}</button>` : ''}</footer>` : ''}
      ${wide() && selId === x.id ? '' : nudgeHtml(x)}
      ${askHtml(x)}
    </div>
  </article>`;
}
function feedHtml() {
  const list = takes().slice().sort((a, b) => (a.doneAt || a.at || 0) - (b.doneAt || b.at || 0));
  const dayCard = tvojDanHtml(), todayK = dayKey(Date.now());
  if (!list.length) return (dayCard ? `<div class="rt-day">${esc(t('rt.today'))}</div>${dayCard}` : '') + `<div class="rt-empty"><span class="rt-empty-ic">${icon('rt')}</span><h2>${esc(t('rt.emptyT'))}</h2><p>${esc(t('rt.emptyD'))}</p></div>`;
  let day = '', out = '';
  for (const x of list) {
    const at = x.doneAt || x.at || Date.now(), k = dayKey(at);
    if (k !== day) { day = k; out += `<div class="rt-day">${esc(dayLabel(at))}</div>${k === todayK ? dayCard : ''}`; }
    out += x.state === 'ready' ? cardHtml(x) : x.state === 'processing' ? `<div class="rt-row rt-bubble"><span class="rt-sign">${esc(t('rt.sign'))}</span>${takeRowHtml(x)}</div>` : `<div class="rt-row">${takeRowHtml(x)}</div>`;
  }
  if (day !== todayK && dayCard) out += `<div class="rt-day">${esc(t('rt.today'))}</div>${dayCard}`; // nothing recorded yet today: the day still starts with Tomi
  return out;
}
/** 'Toma radi…' (variant B, the one-line board): the words flip in place letter by letter, three skeleton rows flip in once, then only a soft shimmer moves.
 *  Only transform and opacity animate; everything pauses off screen and while the page is hidden. The text itself never changes (tests and screen readers read it as before). */
const SK = ['rc.card.brief', 'rc.card.points', 'rc.card.next'];
function wrapLetters(el) {
  if (!el || el.querySelector('.ch')) return;
  const txt = el.textContent; if (!txt) return;
  el.setAttribute('aria-label', txt); el.innerHTML = [...txt].map((c, i) => `<span class="ch${c === ' ' ? ' sp' : ''}" style="--i:${i}" aria-hidden="true">${c === ' ' ? ' ' : esc(c)}</span>`).join('');
}
/** The recording sheet opened from this screen grows out of the pill (and folds back into it): the class gives it the glass panel and the motion. */
function morphNext() {
  const tag = (n) => { const s = n.matches?.('.sheet-back') ? n.querySelector('.rec-sheet') : null; if (s) { s.classList.add('rt-from-pill'); n.classList.add('rt-from-pill-back'); return true; } return false; };
  const mo2 = new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (tag(n)) { mo2.disconnect(); return; } });
  mo2.observe(document.body, { childList: true }); setTimeout(() => mo2.disconnect(), 4000);
}
let seen = null, io = null, mo = null;
const played = new Set(); // bubbles whose flip-in already ran: a feed redraw must not replay it
function enhance() {
  if (!root) return;
  const bubbles = [...root.querySelectorAll('.rt-bubble')];
  for (const b of bubbles) {
    const bid = b.querySelector('[data-take-row]')?.dataset.takeRow; if (bid) { if (played.has(bid)) b.classList.add('rt-played'); else setTimeout(() => played.add(bid), 2500); }
    wrapLetters(b.querySelector('[data-proc]'));
    if (!b.querySelector('.rt-skel')) { const sk = document.createElement('div'); sk.className = 'rt-skel'; sk.setAttribute('aria-hidden', 'true'); sk.innerHTML = SK.map((k, i) => `<div class="rt-sk" style="--k:${i}"><span class="rt-skl">${esc(t(k))}</span><i class="rt-skb"></i></div>`).join(''); b.append(sk); }
  }
  io?.disconnect(); io = typeof IntersectionObserver === 'function' ? new IntersectionObserver((list) => { for (const e of list) e.target.classList.toggle('rt-off', !e.isIntersecting); }) : null;
  for (const b of bubbles) io?.observe(b);
  mo?.disconnect(); mo = new MutationObserver((list) => { for (const m of list) { const el = m.target.closest?.('[data-proc]') || (m.target.matches?.('[data-proc]') ? m.target : null); if (el && !el.querySelector('.ch')) wrapLetters(el); } });
  for (const b of bubbles) { const p = b.querySelector('[data-proc]'); if (p) mo.observe(p, { childList: true, characterData: true, subtree: true }); }
  // a call that just became ready arrives like a message (the bubble turns into the card)
  const ids = new Set([...root.querySelectorAll('.rt-card')].map((c) => c.dataset.takeRow));
  if (seen) for (const c of root.querySelectorAll('.rt-card')) if (!seen.has(c.dataset.takeRow)) c.classList.add('rt-in');
  seen = ids;
}
document.addEventListener('visibilitychange', () => root?.classList.toggle('rt-hidden', document.hidden));
const fab = () => `<div class="rt-fabwrap"><button type="button" class="rt-fab" data-rec data-rec-label="${esc(t('rt.btn'))}" aria-label="${esc(t('rt.btn'))}">${icon('mic')}<span>${esc(t('rt.btn'))}</span></button></div>`;

// ---- wide desktop (>= 1440): list | the selected call | Danas — the call is the SAME card as the phone's sheet (cardParts), here as a pane
let selId = null; // the call open in the middle pane (this visit only)
const wide = () => layout() === 'desktop' && matchMedia('(min-width: 1440px)').matches;
const readyIds = () => [...(root?.querySelectorAll('.rt-card[data-take-row]') || [])].map((c) => c.dataset.takeRow);
function callPaneHtml() {
  const x = selId && wide() ? getTake(selId) : null;
  if (!x || x.state !== 'ready') { selId = null; return ''; }
  const p = cardParts(x), w = whoState(x), contact = w.kind === 'matched' || w.kind === 'chosen' ? w.contact : null, name = p.who;
  return `<section class="rt-call rec-card" aria-label="${esc(name)}" data-call="${esc(x.id)}">
    <header><span class="rt-av" aria-hidden="true">${initials(name) ? esc(initials(name)) : icon('user')}</span><div class="rt-call-t">${contact ? `<h3><button type="button" class="rt-name-edit" data-card-act="editContact" title="${esc(t('rc.contact.edit'))}" aria-label="${esc(name + ' — ' + t('rc.contact.edit'))}">${esc(name)}</button></h3>` : `<h3>${esc(name)}</h3>`}<small>${esc([contact?.org, p.sub].filter(Boolean).join(' · '))}</small></div><button type="button" class="icon-btn" data-rt="callClose" aria-label="${esc(t('common.close'))}">${icon('x')}</button></header>
    <div class="rt-call-body">${p.body}<div class="rt-slot" data-slot="nudge">${nudgeHtml(x)}</div></div>
    <footer><button type="button" class="btn primary" data-take-act="${esc(p.main)}" data-take="${esc(x.id)}">${esc(p.paneLabel)}<kbd>E</kbd></button><button type="button" class="btn ghost" data-rt="callMore" aria-expanded="false">${esc(t('rc.card.moreMenu'))}</button></footer>
    ${p.more.replace(' hidden', ' hidden id="rt-call-more"')}
  </section>`;
}
/** Desktop: type or paste the notes of a call (an e-mail, a message, a document) — it becomes a take like a recording and goes through the same steps. */
function pasteSheet(initial) {
  const s = sheet({ title: t('rt.pasteTitle'), size: 'md', className: 'rt-paste', body: `<p class="muted">${esc(t('rt.pasteHint'))}</p><textarea data-paste rows="10" maxlength="30000" placeholder="${esc(t('rt.pastePh'))}"></textarea>`,
    actions: [{ label: t('common.cancel'), kind: 'ghost' }, { label: t('rt.pasteGo'), kind: 'primary', onClick: () => { const v = s.body.querySelector('[data-paste]').value; if (wordCount(v) < 2) { s.body.querySelector('[data-paste]').focus(); return false; } pasteTake(v); } }] });
  const ta = s.body.querySelector('[data-paste]'); ta.value = initial; setTimeout(() => ta.focus(), 30);
  ta.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); s.el.querySelector('.btn.primary')?.click(); } });
}
const gDone = new Set(); const once = (k, f) => { if (!gDone.has(k)) { gDone.add(k); f(); } }; // global listeners are added once, not again on every language switch (the screen is mounted again)
const view = {
  id: 'reci-tomi',
  mount(el, ctx) {
    root = el; app = ctx;
    el.addEventListener('keydown', nudgeKey);
    el.addEventListener('focusout', () => { if (pendingRender) { pendingRender = false; setTimeout(() => { if (!document.activeElement?.closest?.('[data-askbox]')) this.render(true); }, 60); } });
    once('g139', () => {
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && asking() && root?.isConnected && !root.hidden) { closeAsk(); this.render(true); } }); // Escape closes the question
    });
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-rec]')) morphNext();
      const nm = e.target.closest('[data-take-act=card]'); if (nm && wide()) { e.preventDefault(); selId = nm.dataset.take; this.render(true); root.querySelector('.rt-call .btn.primary')?.focus({ preventScroll: true }); return; } // a call opens in the middle pane, not in a sheet
      const ca = e.target.closest('.rt-call [data-card-act]'); if (ca) { takeAct(ca.dataset.cardAct, selId); return; }
      { const ta = e.target.closest('.rt-card [data-take-act]'), x0 = ta && getTake(ta.dataset.take); // OP1.2: the two questions are asked ON the card, not in popups
        if (x0) { const k0 = ta.dataset.takeAct, w0 = whoState(x0), c0 = w0.kind === 'matched' || w0.kind === 'chosen' ? w0.contact : null;
          if (k0 === 'who' || k0 === 'newContact' || (k0 === 'open' && c0 && !c0.email)) { openAsk(x0.id, k0 === 'who' ? 'who' : 'email'); this.render(true); setTimeout(() => (root?.querySelector('[data-ask-email]') || root?.querySelector('[data-askbox] [data-rt=askPick]'))?.focus(), 60); return; } } }
      if (recClick(e)) return;
      const tk = e.target.closest('[data-tick]'); if (tk) { tickTask(tk.dataset.tick); return; }
      const b = e.target.closest('[data-rt]'); if (!b) return;
      const k = b.dataset.rt;
      if (k === 'due') danasSheet();
      else if (k === 'paste') pasteSheet('');
      else if (k === 'callClose') { selId = null; this.render(true); }
      else if (k === 'callMore') { const m = root.querySelector('#rt-call-more'); if (m) { m.hidden = !m.hidden; b.setAttribute('aria-expanded', String(!m.hidden)); } }
      else if (k === 'dayOff') { hideTvojDan(); this.render(true); }
      else if (k === 'askPick' || k === 'askOther' || k === 'askSend' || k === 'askNoAddr') { if (askClick(k, b, root, () => takeAct('open', b.dataset.take))) { document.activeElement?.blur?.(); this.render(true); if (k === 'askOther') setTimeout(() => root?.querySelector('[data-ask-email]')?.focus(), 60); } }
      else if (k === 'nudgeCh' || k === 'nudgeOpen' || k === 'replyYes' || k === 'replyNo') { nudgeClick(k, b).then((ok) => { if (ok) this.render(true); }); }
      else if (k === 'sentYes') markSent(b.dataset.take);
      else if (k === 'sentNo') markOpened(b.dataset.take, false);
      else if (k === 'cal') { const k2 = get(b.dataset.task); if (k2) addToCalendar({ uid: 'toma-task-' + k2.id, date: k2.due, startMin: 9 * 60, endMin: 9 * 60 + 30, title: k2.title, lines: [] }); }
      else if (k === 'search') openPalette(app.go);
      else if (k === 'record') startRecording({});
      else if (k === 'more') menu([{ label: t('nt.call'), icon: 'phone', onClick: () => callNoteSheet({}) }, { label: t('nt.meeting'), icon: 'text', onClick: () => meetingSheet({}) }, { label: t('nt.callSum'), icon: 'mail', onClick: () => callSummarySheet({}) }, '-', { label: tn('cl.all', callsCount()), icon: 'list', onClick: () => allCallsSheet() }], { title: t('rt.manual') });
    });
    el.addEventListener('scroll', (e) => { const s = e.target; if (!s.classList?.contains('rt-feed')) return; const y = s.scrollTop, down = y > (s._y || 0) + 4; s._y = y; el.classList.toggle('rt-collapsed', down && y > 80); }, { capture: true, passive: true }); // the pill shrinks to a round mic while the feed scrolls
    once('g166', () => {
    storeEvents.addEventListener('change', (e) => { if (root?.isConnected && !root.hidden && e.detail?.types?.includes('task')) this.render(true); }); // Danas follows the tasks
    });
    once('g167', () => {
    document.addEventListener('paste', (e) => { if (layout() !== 'desktop' || !root?.isConnected || root.hidden || isTyping(e)) return; const x = e.clipboardData?.getData('text/plain') || ''; if (wordCount(x) >= 2) { e.preventDefault(); pasteSheet(x); } }); // Ctrl+V on this screen
    });
    once('g168', () => {
    addEventListener('toma-takes', () => { if (root?.isConnected && !root.hidden) this.render(true); });
    });
    once('g169', () => {
    addEventListener('storage', (e) => { if (e.key === 'toma-takes') this.render(true); });
    });
  },
  show() { closeAsk(); this.render(); },
  layoutChanged() { this.render(true); },
  keys(e) {
    if (wide() && !e.ctrlKey && !e.metaKey && !e.altKey && !document.activeElement?.matches?.('input, textarea, select')) {
      if (e.key === 'Escape' && selId) { selId = null; this.render(true); return true; }
      if ((e.key === 'e' || e.key === 'E') && selId) { root.querySelector('.rt-call .btn.primary')?.click(); return true; }
      { const open = selId && root.querySelector('.rt-call .rt-open'), ch = { v: 'viber', w: 'whatsapp', s: 'sms' }[String(e.key).toLowerCase()]; // MI.5b: V / W / S pick the chat app for the nudge, Enter opens it (only when no button has focus)
        if (open && ch) { root.querySelector(`.rt-call .rt-ch[data-ch="${ch}"]`)?.click(); return true; }
        if (open && e.key === 'Enter' && !document.activeElement?.matches?.('button, a')) { open.click(); return true; } }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && selId && !document.activeElement?.closest?.('.rt-call-body') && readyIds().length) { /* only with a call open; otherwise the arrows scroll the feed */ const ids = readyIds(), i = ids.indexOf(selId), n = e.key === 'ArrowDown' ? Math.min(ids.length - 1, i + 1) : Math.max(0, i < 0 ? ids.length - 1 : i - 1); selId = ids[n]; this.render(true); root.querySelector('.rt-card.sel')?.scrollIntoView({ block: 'nearest' }); return true; }
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'r' || e.key === 'R') && layout() === 'desktop' && !document.activeElement?.matches?.('input, textarea, select')) { root?.querySelector('.rt-quiet[data-rec]')?.click(); return true; } return false; },
  render(keepScroll = false) {
    if (keepScroll && document.activeElement?.matches?.('input, textarea') && document.activeElement.closest('[data-askbox]')) { pendingRender = true; return; } // never redraw under the finger that is typing the address — but do it as soon as the field loses focus
    if (!root) return;
    const keepFocus = !!selId && !!root.contains(document.activeElement) && !!document.activeElement?.closest?.('.rt-call, .rt-feed');
    const pane = callPaneHtml(); // first: it forgets a call that is gone or a screen that is no longer wide
    const sc = root.querySelector('.rt-feed'), at = sc ? sc.scrollTop : 0, nearEnd = !sc || sc.scrollHeight - sc.scrollTop - sc.clientHeight < 120;
    root.innerHTML = `
      <header class="vh"><div class="vh-t"><h1>${esc(t('rt.title'))}</h1></div><div class="vh-a">
        <button type="button" class="btn rt-quiet ghost" data-rt="paste">${icon('text')}<span>${esc(t('rt.paste'))}</span></button>
        <button type="button" class="btn rt-quiet" data-rec>${icon('mic')}<span>${esc(t('rt.btn'))}</span></button>
        <button type="button" class="icon-btn" data-rt="search" aria-label="${esc(t('rt.search'))}">${icon('search')}</button>
        <button type="button" class="icon-btn" data-rt="more" aria-label="${esc(t('common.actions'))}">${icon('more')}</button>${meBtn()}</div></header>
      <div class="rt-cols ${pane ? 'has-call' : ''}"><div class="pane-scroll rt-feed" data-rec-host><div class="rt-list">${feedHtml()}</div>${chipHtml()}</div>
      ${pane}
      <aside class="rt-side pane-scroll" aria-label="${esc(t('rt.dueHead'))}"><h3>${esc(t('rt.dueHead'))}</h3><div data-danas>${danasBody()}</div><button type="button" class="rt-rail-btn" data-rt="due" aria-label="${esc(t('rt.dueHead'))}"><span>${esc(t('rt.dueHead'))}</span><b>${chipNumbers().tasks + chipNumbers().promises}</b></button></aside></div>
      ${fab()}`;
    if (pane) root.querySelector(`.rt-card[data-take-row="${selId}"]`)?.classList.add('sel');
    if (pane && keepFocus) root.querySelector('.rt-call .btn.primary')?.focus({ preventScroll: true }); // a redraw never drops the keyboard back to the page
    const f = root.querySelector('.rt-feed');
    if (keepScroll && !nearEnd) f.scrollTop = at; else f.scrollTop = f.scrollHeight;
    enhance();
    f._y = f.scrollTop; root.classList.remove('rt-collapsed'); // jumping to the newest call is not the planner scrolling: the pill opens with its label
  },
};
export default view;
