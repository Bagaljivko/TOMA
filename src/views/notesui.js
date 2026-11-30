// Zadaci i beleške (plan E1 / MI.1 / MI.2) — the screens: the list (tasks + notes, for the trip or one group), 'Beleška o pozivu'
// (a note typed in seconds, optionally with a follow-up task) and 'Sažetak sastanka' (notes typed or pasted → summary + tasks,
// by Gemini with the planner's own key — or by hand — and NOTHING is saved before the planner confirms). Text only, no audio.
// The raw pasted notes are never stored; only the confirmed summary and tasks are. Logic: src/notes.js.
import { all, get, create, createMany, update, removeMany, restore, events } from '../store.js';
import { t, tn } from '../i18n.js';
import { esc, icon, sheet, toast, fmtDate, fmtAgo } from '../ui.js';
import { geminiKey, generate } from '../gemini.js';
import { buildSummaryRequest, parseSummary, sortedTasks, sortedNotes, taskState, savedText, MAX_TASKS } from '../notes.js';
import { gemErr } from './settings.js';
import { todayIso } from '../payments.js';
import { callSummarySheet } from './callui.js';
import { recBlockHtml, recClick } from './recui.js';

const groupName = (id) => get(id)?.name || '';
const short = (x, n = 70) => { const l = String(x || '').split('\n')[0].trim(); return l.length > n ? l.slice(0, n - 1) + '…' : l; };
const groupOptions = (sel) => `<option value="">${esc(t('nt.wholeTrip'))}</option>${all('group').map((g) => `<option value="${esc(g.id)}" ${g.id === sel ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}`;
const dueTag = (x, today) => (x.due ? `<span class="${taskState(x, today) === 'overdue' ? 'nt-over' : ''}">${esc(t('nt.due', { d: fmtDate(x.due + 'T12:00', { day: 'numeric', month: 'short' }) }))}</span>` : '');

/** The calm card on Pregled: open tasks (a few), and the two ways in. Not part of the readiness score. */
export function notesCardHtml() {
  const today = todayIso(), list = sortedTasks(today).filter((x) => !x.doneAt), shown = list.slice(0, 4), overdue = list.filter((x) => taskState(x, today) === 'overdue').length;
  return `<section class="dash-card dash-notes" data-notes-card aria-label="${esc(t('nt.title'))}">
    <header><h2>${esc(t('nt.tasks'))}</h2>${list.length ? `<span class="dash-n">${list.length}</span>` : ''}${overdue ? `<span class="nt-overN">${esc(tn('nt.overdueN', overdue))}</span>` : ''}<button type="button" class="link nt-allLink" data-nt-act="all">${esc(t('nt.all'))}</button></header>
    ${recBlockHtml({})}
    ${shown.length ? `<ul class="nt-mini">${shown.map((x) => `<li class="${taskState(x, today)}"><button type="button" class="nt-check" data-nt-done="${esc(x.id)}" aria-label="${esc(t('nt.markDone'))}"></button><span class="nt-t"><b>${esc(x.title)}</b><small>${[x.groupId ? esc(groupName(x.groupId)) : '', dueTag(x, today)].filter(Boolean).join(' · ')}</small></span></li>`).join('')}</ul>${list.length > shown.length ? `<p class="hint">${esc(t('nt.more', { n: list.length - shown.length }))}</p>` : ''}`
      : `<p class="hint">${esc(t('nt.none'))}</p>`}
    <div class="nt-acts"><button type="button" class="btn" data-nt-act="call">${icon('phone')}<span>${esc(t('nt.call'))}</span></button><button type="button" class="btn" data-nt-act="meeting">${icon('text')}<span>${esc(t('nt.meeting'))}</span></button><button type="button" class="btn" data-nt-act="callsum">${icon('mail')}<span>${esc(t('nt.callSum'))}</span></button></div>
  </section>`;
}
/** Clicks on the card (called from Pregled). → true when handled. */
export function notesCardClick(e) {
  if (recClick(e)) return true;
  const d = e.target.closest('[data-nt-done]');
  if (d) { toggleDone(d.dataset.ntDone); return true; }
  const a = e.target.closest('[data-nt-act]');
  if (!a) return false;
  ({ call: callNoteSheet, meeting: meetingSheet, callsum: callSummarySheet, all: notesSheet })[a.dataset.ntAct]?.({});
  return true;
}
export function toggleDone(id) {
  const x = get(id);
  if (!x) return;
  const was = x.doneAt || null;
  update(id, { doneAt: was ? null : Date.now() });
  if (!was) toast(t('nt.doneToast'), { action: t('common.undo'), ms: 6000, onAction: () => update(id, { doneAt: null }) }); // ticked by mistake? one tap back
}

// ---------------- the list ----------------
export function notesSheet({ groupId = null } = {}) {
  let showDone = false;
  const s = sheet({
    title: t('nt.title'), sub: groupId ? groupName(groupId) : t('nt.subTrip'), size: 'md', className: 'nt-sheet', body: `<div data-nt>${recBlockHtml({ groupId })}<form class="nt-add" data-add><input type="text" maxlength="200" autocomplete="off" placeholder="${esc(t('nt.addPh'))}" aria-label="${esc(t('nt.addPh'))}"><button type="submit" class="btn">${icon('plus')}<span>${esc(t('nt.add'))}</span></button></form><div data-lists></div></div>`,
    actions: [{ label: t('nt.meeting'), onClick: () => { meetingSheet({ groupId }); return false; } }, { label: t('nt.call'), kind: 'primary', onClick: () => { callNoteSheet({ groupId }); return false; } }],
    onClose: () => events.removeEventListener('change', draw),
  });
  const B = s.body;
  function draw() {
    const today = todayIso(), tasks = sortedTasks(today, { groupId }), open = tasks.filter((x) => !x.doneAt), done = tasks.filter((x) => x.doneAt), notes = sortedNotes({ groupId });
    const row = (x) => `<li class="nt-row ${taskState(x, today)}"><button type="button" class="nt-check ${x.doneAt ? 'on' : ''}" data-done="${esc(x.id)}" aria-label="${esc(t(x.doneAt ? 'nt.markOpen' : 'nt.markDone'))}">${x.doneAt ? icon('check') : ''}</button><span class="nt-t"><b>${esc(x.title)}</b><small>${[!groupId && x.groupId ? esc(groupName(x.groupId)) : '', dueTag(x, today), x.source === 'ai' ? esc(t('nt.fromAi')) : ''].filter(Boolean).join(' · ')}</small></span><button type="button" class="icon-btn" data-del="${esc(x.id)}" aria-label="${esc(t('common.delete'))}" title="${esc(t('common.delete'))}">${icon('trash')}</button></li>`;
    B.querySelector('[data-lists]').innerHTML = `
      ${open.length ? `<ul class="nt-list">${open.map(row).join('')}</ul>` : `<p class="hint">${esc(t('nt.none'))}</p>`}
      ${done.length ? `<button type="button" class="link nt-doneT" data-act="done">${icon(showDone ? 'chevD' : 'chevR')} ${esc(tn('nt.doneN', done.length))}</button>${showDone ? `<ul class="nt-list">${done.map(row).join('')}</ul>` : ''}` : ''}
      <div class="sec-h"><h3>${esc(t('nt.notes'))}</h3></div>
      ${notes.length ? `<ul class="nt-list">${notes.map((n) => `<li><button type="button" class="nt-note" data-note="${esc(n.id)}"><span class="set-ic">${icon(n.kind === 'meeting' ? 'text' : 'phone')}</span><span class="nt-t"><b>${esc(short(n.text))}</b><small>${esc([n.who, !groupId && n.groupId ? groupName(n.groupId) : '', n.at ? fmtAgo(n.at) : ''].filter(Boolean).join(' · '))}</small></span>${icon('chevR', 'dim')}</button></li>`).join('')}</ul>` : `<p class="hint">${esc(t('nt.noNotes'))}</p>`}
      <p class="hint">${esc(t('nt.where'))}</p>`;
  }
  draw();
  events.addEventListener('change', draw);
  B.addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = e.target.querySelector('input'), title = inp.value.trim();
    if (!title) { inp.focus(); return; }
    create('task', { title: title.slice(0, 200), groupId: groupId || undefined, source: 'manual' }); inp.value = '';
  });
  B.addEventListener('click', (e) => {
    if (recClick(e)) return;
    const d = e.target.closest('[data-done]'); if (d) { toggleDone(d.dataset.done); return; }
    const del = e.target.closest('[data-del]'); if (del) { const gone = removeMany([del.dataset.del]); toast(t('nt.deleted'), { action: t('common.undo'), ms: 8000, onAction: () => restore(gone) }); return; }
    if (e.target.closest('[data-act=done]')) { showDone = !showDone; draw(); return; }
    const n = e.target.closest('[data-note]'); if (n) noteViewSheet(n.dataset.note);
  });
  return s;
}

function noteViewSheet(id) {
  const n = get(id);
  if (!n) return;
  const s = sheet({
    title: t(n.kind === 'meeting' ? 'nt.k.meeting' : 'nt.k.call'), sub: [n.who, n.groupId && groupName(n.groupId), n.at && fmtDate(new Date(n.at).toISOString().slice(0, 10) + 'T12:00', { day: 'numeric', month: 'long' })].filter(Boolean).join(' · '), size: 'md', className: 'nt-sheet',
    body: `<p class="nt-text">${esc(n.text)}</p>`,
    actions: [{ label: t('common.delete'), kind: 'ghost', onClick: () => { const gone = removeMany([id]); toast(t('nt.deleted'), { action: t('common.undo'), ms: 8000, onAction: () => restore(gone) }); } }, { label: t('common.close'), kind: 'primary' }],
  });
  return s;
}

/** 'Sutra' / 'Petak' / 'Sledeće nedelje' (Monday) as YYYY-MM-DD — so a deadline takes one tap, not a date picker. */
export function quickDate(kind, now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12), dow = d.getDay(); // 0 = Sunday
  d.setDate(d.getDate() + (kind === 'tomorrow' ? 1 : kind === 'friday' ? ((5 - dow + 7) % 7 || 7) : ((8 - dow) % 7 || 7)));
  return todayIso(d);
}

// ---------------- Beleška o pozivu ----------------
export function callNoteSheet({ groupId = null } = {}) {
  const s = sheet({
    title: t('nt.call'), sub: t('nt.callSub'), size: 'md', className: 'nt-sheet nt-form',
    body: `<label class="fld"><span>${esc(t('nt.who'))}</span><input data-who type="text" maxlength="80" autocomplete="off" placeholder="${esc(t('nt.whoPh'))}"></label>
      <label class="fld"><span>${esc(t('nt.group'))}</span><select data-group>${groupOptions(groupId)}</select></label>
      <label class="fld"><span>${esc(t('nt.text'))}</span><textarea data-text rows="4" maxlength="3000" placeholder="${esc(t('nt.textPh'))}"></textarea></label>
      <div class="sec-h"><h3>${esc(t('nt.follow'))}</h3></div>
      <div class="nt-fu"><input data-fu type="text" maxlength="200" autocomplete="off" placeholder="${esc(t('nt.followPh'))}" aria-label="${esc(t('nt.follow'))}"><input data-due type="date" aria-label="${esc(t('nt.dueL'))}"></div>
      <div class="chips scroll-x nt-quick">${[['tomorrow', 'nt.q.tomorrow'], ['friday', 'nt.q.friday'], ['nextweek', 'nt.q.nextweek']].map(([k, key]) => `<button type="button" class="chip" data-quick="${k}">${esc(t(key))}</button>`).join('')}</div>
      <p class="hint">${esc(t('nt.callHint'))}</p>`,
    actions: [{ label: t('common.cancel'), kind: 'ghost' }, { label: t('common.save'), kind: 'primary', onClick: save }],
  });
  const B = s.body;
  B.addEventListener('click', (e) => { const q = e.target.closest('[data-quick]'); if (q) B.querySelector('[data-due]').value = quickDate(q.dataset.quick); });
  function save() {
    const text = B.querySelector('[data-text]').value.trim();
    if (text.length < 2) { B.querySelector('[data-text]').classList.add('bad'); toast(t('nt.err.text')); return false; }
    const gid = B.querySelector('[data-group]').value || undefined, fu = B.querySelector('[data-fu]').value.trim(), due = B.querySelector('[data-due]').value;
    if (due && !fu) { B.querySelector('[data-fu]').classList.add('bad'); toast(t('nt.err.followTitle')); return false; }
    const note = create('note', { kind: 'call', text: text.slice(0, 3000), who: B.querySelector('[data-who]').value.trim().slice(0, 80), groupId: gid, at: Date.now() });
    if (fu) create('task', { title: fu.slice(0, 200), due: due || undefined, groupId: gid, noteId: note.id, source: 'note' });
    toast(t(fu ? 'nt.savedBoth' : 'nt.saved'));
  }
  return s;
}

// ---------------- Sažetak sastanka ----------------
export function meetingSheet({ groupId = null } = {}) {
  const groups = all('group').map((g) => ({ id: g.id, name: g.name }));
  let step = 'input', saving = false, draft = { summary: '', tasks: [], ai: false };
  const s = sheet({ title: t('nt.meeting'), sub: t('nt.meetingSub'), size: 'md', className: 'nt-sheet nt-form', body: '<div data-step></div>', actions: [] });
  const B = s.body, host = B.querySelector('[data-step]'), ctl = new AbortController();
  const foot = () => { s.el.querySelector('.sheet-f')?.remove(); };
  function input() {
    step = 'input';
    const key = !!geminiKey();
    host.innerHTML = `<label class="fld"><span>${esc(t('nt.paste'))}</span><textarea data-raw rows="9" maxlength="30000" placeholder="${esc(t('nt.pastePh'))}"></textarea></label>
      <p class="hint">${esc(t('nt.rawNotStored'))}</p>
      ${key ? `<label class="nt-consent"><input type="checkbox" data-consent><span>${esc(t('nt.consent'))}</span></label><p class="hint">${esc(t('nt.freeKey'))}</p>
        <button type="button" class="btn primary wide" data-act="ai">${icon('spark')}<span>${esc(t('nt.makeSummary'))}</span></button>`
        : `<p class="note">${icon('info')}<span>${esc(t('nt.noKey'))} <a href="#/podesavanja/gemini">${esc(t('gem.setUp'))}</a></span></p>`}
      <button type="button" class="btn wide" data-act="manual">${icon('edit')}<span>${esc(t('nt.manual'))}</span></button>`;
  }
  function review() {
    step = 'review';
    const today = todayIso();
    host.innerHTML = `${draft.ai ? `<p class="note">${icon('spark')}<span>${esc(t('nt.checkAi'))}</span></p>` : ''}
      <label class="fld"><span>${esc(t('nt.summary'))}</span><textarea data-summary rows="6" maxlength="3000" placeholder="${esc(t('nt.summaryPh'))}">${esc(draft.summary)}</textarea></label>
      <div class="sec-h"><h3>${esc(t('nt.proposed'))}</h3></div>
      <div data-tasks>${draft.tasks.map((x, i) => `<div class="nt-prop" data-i="${i}"><label class="nt-inc"><input type="checkbox" data-inc ${x.on !== false ? 'checked' : ''} aria-label="${esc(t('nt.include'))}"></label>
        <input data-title type="text" maxlength="200" value="${esc(x.title)}" aria-label="${esc(t('nt.taskTitle'))}"><select data-g aria-label="${esc(t('nt.group'))}">${groupOptions(x.groupId || groupId)}</select><input data-d type="date" value="${esc(x.due || '')}" aria-label="${esc(t('nt.dueL'))}" ></div>`).join('') || `<p class="hint">${esc(t('nt.noProposed'))}</p>`}</div>
      <button type="button" class="btn wide" data-act="addTask">${icon('plus')}<span>${esc(t('nt.add'))}</span></button>
      <p class="hint">${esc(t('nt.confirmHint'))}</p>
      <div class="nt-foot"><button type="button" class="btn ghost" data-act="back">${esc(t('nt.back'))}</button><button type="button" class="btn primary" data-act="save">${esc(t('nt.saveAll'))}</button></div>`;
  }
  const readReview = () => {
    draft.summary = host.querySelector('[data-summary]')?.value ?? draft.summary;
    draft.tasks = [...host.querySelectorAll('.nt-prop')].map((el) => ({ on: el.querySelector('[data-inc]').checked, title: el.querySelector('[data-title]').value, groupId: el.querySelector('[data-g]').value || null, due: el.querySelector('[data-d]').value }));
  };
  input();
  host.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]'); if (!a) return;
    const act = a.dataset.act;
    if (act === 'manual') { draft = { summary: '', tasks: [{ title: '', groupId: groupId || null, due: '' }], ai: false }; review(); return; }
    if (act === 'addTask') { readReview(); if (draft.tasks.length < MAX_TASKS) draft.tasks.push({ title: '', groupId: groupId || null, due: '' }); review(); return; }
    if (act === 'back') { input(); return; }
    if (act === 'save') { readReview(); save(); return; }
    if (act === 'ai') {
      const raw = host.querySelector('[data-raw]').value.trim();
      if (raw.length < 10) { host.querySelector('[data-raw]').classList.add('bad'); toast(t('nt.err.short')); return; }
      if (!host.querySelector('[data-consent]').checked) { toast(t('nt.err.consent')); return; }
      a.disabled = true; a.querySelector('span').textContent = t('nt.making');
      try {
        const { data } = await generate(buildSummaryRequest(raw, { today: todayIso(), groups: groups.map((g) => g.name) }), { signal: ctl.signal });
        const r = parseSummary(data, groups);
        draft = { summary: r.summary, tasks: r.tasks.map((x) => ({ ...x, groupId: x.groupId || groupId || null })), ai: true }; review();
      } catch (err) { a.disabled = false; a.querySelector('span').textContent = t('nt.makeSummary'); if (err.code !== 'cancelled') toast(err.code === 'blocked' ? t('nt.err.blocked') : err.code === 'empty' ? t('nt.err.empty') : err.code ? gemErr(err) : t('nt.err.ai'), { kind: 'bad', ms: 6000 }); }
    }
  });
  function save() {
    if (saving) return;
    const summary = draft.summary.trim(), tasks = draft.tasks.filter((x) => x.on !== false && x.title.trim());
    if (!summary && !tasks.length) { toast(t('nt.err.nothing')); return; }
    saving = true;
    let noteId;
    if (summary) noteId = create('note', { kind: 'meeting', text: summary.slice(0, 3000), who: '', groupId: groupId || undefined, at: Date.now() }).id;
    if (tasks.length) createMany(tasks.map((x) => ({ type: 'task', title: x.title.trim().slice(0, 200), due: x.due || undefined, groupId: x.groupId || undefined, noteId, source: draft.ai ? 'ai' : 'note' })));
    toast(tasks.length ? tn(savedText(!!summary, tasks.length), tasks.length) : t(savedText(!!summary, 0)));
    s.close();
  }
  s.result.then(() => ctl.abort());
  foot();
  return s;
}
