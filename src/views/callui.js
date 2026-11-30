// MI.4 — 'Sažetak poziva' sheet: the planner's own words after a call (typed or pasted; dictation comes in the second release) →
// detailed summary, proposed tasks and a DRAFT follow-up letter. Nothing is recorded, nothing is sent: the letter is copied or opened in
// the planner's own e-mail. Nothing is saved before the planner confirms, and the text, the letter and the address are never stored —
// only the confirmed summary (note kind 'call') and the ticked tasks. Logic and checks: src/followup.js.
import { all, create, createMany } from '../store.js';
import { t, tn, getLang } from '../i18n.js';
import { esc, icon, sheet, toast, seg } from '../ui.js';
import { geminiKey, generate } from '../gemini.js';
import { matchGroup, savedText, MAX_TASKS } from '../notes.js';
import { buildCallRequest, parseCall, itemsOn, composeBody, buildSubject, placeholdersLeft, mailtoUrl, validEmail, GREETINGS, MAX_ITEMS } from '../followup.js';
import { gemErr } from './settings.js';
import { todayIso } from '../payments.js';
import { local } from '../store.js';

const KINDS = ['discussed', 'promised', 'toConfirm'];
const groupOptions = (sel) => `<option value="">${esc(t('nt.wholeTrip'))}</option>${all('group').map((g) => `<option value="${esc(g.id)}" ${g.id === sel ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}`;
const SIG = 'call-signature'; // the planner's signature — device-only convenience, never synced

export function callSummarySheet({ groupId = null } = {}) {
  const groups = all('group').map((g) => ({ id: g.id, name: g.name }));
  const plan = all('plan')[0] || {};
  let lang = getLang() === 'en' ? 'en' : 'sr', saving = false, notes = '', busy = false, gen = 0, step = 'input';
  let draft = { summary: '', tasks: [], items: [], ai: false, lang };
  const letter = { greeting: '', signature: local.get(SIG, '') || [plan.agency].filter(Boolean).join(''), notOffer: true, subject: '', body: '', edited: false, to: '' };
  const s = sheet({ title: t('cs.title'), sub: t('cs.sub'), size: 'md', className: 'nt-sheet nt-form cs-sheet', body: '<div data-step></div>', actions: [] });
  const host = s.body.querySelector('[data-step]'), ctl = new AbortController();
  s.el.querySelector('.sheet-f')?.remove();

  const setSub = (n) => { const p = s.el.querySelector('.sheet-ttl p'); if (p) p.textContent = n ? t(['', 'cs.step1', 'cs.step2', 'cs.step3'][n]) : t('cs.sub'); step = ['', 'input', 'review', 'letter'][n]; };
  /** After a step is drawn: back to the top and the cursor in the first field (a screen reader / keyboard user is not left on <body>). */
  const landed = (sel) => { for (const el of [s.body, s.body.parentElement, s.body.closest('.sheet')]) if (el && el.scrollTop) el.scrollTop = 0; host.querySelector(sel)?.focus({ preventScroll: true }); };
  const hasDraft = () => !!(draft.summary.trim() || draft.items.length || draft.tasks.some((x) => x.title.trim()));
  // ---------- step 1: the words ----------
  function input() {
    setSub(1);
    const key = !!geminiKey();
    host.innerHTML = `<label class="fld"><span>${esc(t('cs.paste'))}</span><textarea data-raw rows="9" maxlength="30000" placeholder="${esc(t('cs.pastePh'))}">${esc(notes)}</textarea></label>
      <p class="hint">${esc(t('cs.notStored'))}</p>
      <div class="fld"><span>${esc(t('cs.lang'))}</span>${seg('cslang', [['sr', 'Srpski'], ['en', 'English']], lang)}</div>
      ${key ? `<label class="nt-consent"><input type="checkbox" data-consent><span>${esc(t('nt.consent'))}</span></label><p class="hint">${esc(t('nt.freeKey'))}</p>
        <button type="button" class="btn primary wide" data-act="ai" ${busy ? 'disabled' : ''}>${icon('spark')}<span>${esc(t(busy ? 'cs.making' : 'cs.make'))}</span></button>`
        : `<p class="note">${icon('info')}<span>${esc(t('cs.noKey'))} <a href="#/podesavanja/gemini">${esc(t('gem.setUp'))}</a></span></p>`}
      ${hasDraft() ? `<button type="button" class="btn wide" data-act="toDraft">${icon('edit')}<span>${esc(t('cs.toDraft'))}</span></button>` : ''}
      <button type="button" class="btn wide" data-act="manual">${icon('edit')}<span>${esc(t(hasDraft() ? 'cs.keepDraft' : 'cs.manual'))}</span></button>`;
    landed('[data-raw]');
  }

  // ---------- step 2: summary + tasks ----------
  const taskRow = (x, i) => `<div class="nt-prop" data-i="${i}"><label class="nt-inc"><input type="checkbox" data-inc ${x.on !== false ? 'checked' : ''} aria-label="${esc(t('nt.include'))}"></label>
    <input data-title type="text" maxlength="200" value="${esc(x.title)}" aria-label="${esc(t('nt.taskTitle'))}"><select data-g aria-label="${esc(t('nt.group'))}">${groupOptions(x.groupId || groupId)}</select><input data-d type="date" value="${esc(x.due || '')}" aria-label="${esc(t('nt.dueL'))}">${x.check === 'proveri' ? `<small class="cs-why" data-why><b>${esc(t('cs.proveri'))}</b> · ${esc(t('cs.why.' + x.why))}</small>` : x.dueCheck ? `<small class="cs-why" data-why><b>${esc(t('cs.proveri'))}</b> · ${esc(t('cs.why.due'))}</small>` : ''}</div>`;
  function review() {
    setSub(2);
    host.innerHTML = `${draft.ai ? `<p class="note">${icon('spark')}<span>${esc(t('cs.checkAi'))}</span></p>` : ''}
      <label class="fld"><span>${esc(t('cs.summary'))}</span><textarea data-summary rows="8" maxlength="3000">${esc(draft.summary)}</textarea></label><p class="hint">${esc(t('cs.summaryHint'))}</p>
      <div class="sec-h"><h3>${esc(t('cs.tasks'))}</h3></div>
      <div data-tasks>${draft.tasks.map(taskRow).join('') || `<p class="hint">${esc(t('nt.noProposed'))}</p>`}</div>
      <button type="button" class="btn ghost wide" data-act="addTask">${icon('plus')}<span>${esc(t('nt.add'))}</span></button>
      <div class="nt-foot"><button type="button" class="btn ghost" data-act="back">${esc(t('cs.back'))}</button><button type="button" class="btn primary" data-act="toLetter">${esc(t('cs.next'))}</button></div>`;
    landed('[data-summary]');
  }
  const readReview = () => {
    if (!host.querySelector('[data-summary]')) return;
    draft.summary = host.querySelector('[data-summary]').value;
    draft.tasks = [...host.querySelectorAll('.nt-prop')].map((el, i) => ({ ...draft.tasks[i], on: el.querySelector('[data-inc]').checked, title: el.querySelector('[data-title]').value, groupId: el.querySelector('[data-g]').value || null, due: el.querySelector('[data-d]').value }));
  };

  // ---------- step 3: the letter ----------
  const on = (k) => itemsOn(draft.items, k);
  function compose() {
    letter.subject = letter.subjectEdited ? letter.subject : buildSubject(groups.find((g) => g.id === groupId)?.name || '', lang);
    if (!letter.edited) letter.body = composeBody({ greeting: letter.greeting, discussed: on('discussed'), promised: on('promised'), toConfirm: on('toConfirm'), signature: letter.signature, notOffer: letter.notOffer }, lang);
  }
  const itemRow = (x, i) => `<div class="cs-item ${x.check === 'proveri' && !x.on ? 'off' : ''}" data-ii="${i}"><label class="nt-inc"><input type="checkbox" data-iinc ${x.on ? 'checked' : ''} aria-label="${esc(t('cs.item'))}"></label>
    <input data-itext type="text" maxlength="240" value="${esc(x.text)}" placeholder="${esc(t('cs.itemPh'))}" aria-label="${esc(t('cs.item'))}">${x.check === 'proveri' ? `<small class="cs-why" data-why><b>${esc(t('cs.proveri'))}</b> · ${esc(t('cs.why.' + x.why))}</small>` : ''}</div>`;
  function letterStep() {
    setSub(3);
    compose();
    host.innerHTML = `<p class="hint">${esc(t('cs.byHand'))}</p>${draft.items.length && draft.lang !== lang ? `<p class="note">${icon('info')}<span>${esc(t('cs.langItems'))}</span></p>` : ''}
      <div class="fld"><span>${esc(t('cs.lang'))}</span>${seg('cslang', [['sr', 'Srpski'], ['en', 'English']], lang)}</div>
      ${KINDS.map((k) => `<div class="sec-h"><h3>${esc(t('cs.k.' + k))}</h3></div><div data-kind="${k}">${draft.items.map((x, i) => (x.kind === k ? itemRow(x, i) : '')).join('')}</div><button type="button" class="btn ghost" data-add="${k}">${icon('plus')}<span>${esc(t('cs.addItem'))}</span></button>`).join('')}
      <div class="sec-h"><h3>${esc(t('cs.letter'))}</h3></div>
      <label class="fld"><span>${esc(t('cs.greeting'))}</span><input data-greeting type="text" maxlength="120" autocomplete="off" value="${esc(letter.greeting)}" placeholder="${esc(GREETINGS[lang][0])}"></label>
      <div class="chips scroll-x">${GREETINGS[lang].map((g) => `<button type="button" class="chip" data-greet="${esc(g)}">${esc(g)}</button>`).join('')}</div>
      <label class="fld"><span>${esc(t('cs.signature'))}</span><input data-signature type="text" maxlength="120" autocomplete="off" value="${esc(letter.signature)}"></label>
      <label class="nt-consent"><input type="checkbox" data-notoffer ${letter.notOffer ? 'checked' : ''}><span>${esc(t('cs.notOffer'))}</span></label>
      <label class="fld"><span>${esc(t('cs.subject'))}</span><input data-subject type="text" maxlength="120" value="${esc(letter.subject)}"></label>
      <label class="fld"><span>${esc(t('cs.body'))}</span><textarea data-body rows="14" maxlength="6000">${esc(letter.body)}</textarea></label>
      <p class="hint cs-left" data-left hidden></p>
      <button type="button" class="link" data-act="regen" ${letter.edited ? '' : 'hidden'}>${esc(t('cs.regen'))}</button>
      <label class="fld"><span>${esc(t('cs.to'))}</span><input data-to type="email" autocomplete="off" inputmode="email" value="${esc(letter.to)}"></label>
      <div class="nt-acts"><button type="button" class="btn" data-act="copy">${icon('copy')}<span>${esc(t('cs.copy'))}</span></button><a class="btn" data-mailto href="#" role="button">${icon('mail')}<span>${esc(t('cs.mail'))}</span></a></div>
      <p class="hint" data-long hidden>${esc(t('cs.mailLong'))}</p>
      <div class="nt-foot"><button type="button" class="btn ghost" data-act="toReview">${esc(t('cs.back'))}</button><button type="button" class="btn primary" data-act="save">${esc(t('cs.save'))}</button></div>`;
    refresh();
    landed('[data-greeting]');
  }
  function refresh() {
    const body = host.querySelector('[data-body]'), subject = host.querySelector('[data-subject]');
    if (!body) return;
    const left = placeholdersLeft(body.value), L = host.querySelector('[data-left]');
    L.hidden = !left.length; L.textContent = left.length ? t('cs.left', { l: left.join(' ') }) : '';
    const to = host.querySelector('[data-to]').value.trim(), m = mailtoUrl({ to, subject: subject.value, body: body.value });
    const a = host.querySelector('[data-mailto]');
    a.hidden = m.tooLong; host.querySelector('[data-long]').hidden = !m.tooLong;
    a.setAttribute('href', m.tooLong ? '#' : m.url);
  }
  function readLetter() {
    const q = (x) => host.querySelector(x);
    if (!q('[data-body]')) return;
    draft.items = draft.items.map((x) => x); // item rows are applied on change (below)
    letter.greeting = q('[data-greeting]').value; letter.signature = q('[data-signature]').value; letter.notOffer = q('[data-notoffer]').checked; letter.to = q('[data-to]').value;
  }
  const recompose = () => { if (letter.edited) return refresh(); compose(); host.querySelector('[data-body]').value = letter.body; host.querySelector('[data-subject]').value = letter.subject; refresh(); };

  input();

  host.addEventListener('input', (e) => {
    const el = e.target;
    if (el.matches('[data-itext]')) { draft.items[Number(el.closest('[data-ii]').dataset.ii)].text = el.value; recompose(); }
    else if (el.matches('[data-greeting],[data-signature]')) { readLetter(); recompose(); }
    else if (el.matches('[data-body]')) { letter.edited = true; letter.body = el.value; host.querySelector('[data-act=regen]').hidden = false; refresh(); }
    else if (el.matches('[data-subject]')) { letter.subject = el.value; letter.subjectEdited = true; refresh(); }
    else if (el.matches('[data-to]')) { letter.to = el.value; refresh(); }
  });
  host.addEventListener('change', (e) => {
    const el = e.target;
    if (el.matches('[data-iinc]')) { draft.items[Number(el.closest('[data-ii]').dataset.ii)].on = el.checked; el.closest('.cs-item').classList.toggle('off', !el.checked && draft.items[Number(el.closest('[data-ii]').dataset.ii)].check === 'proveri'); recompose(); }
    else if (el.matches('[data-notoffer]')) { readLetter(); recompose(); }
  });
  host.addEventListener('click', async (e) => {
    const sg = e.target.closest('[data-seg=cslang] button');
    if (sg) {
      lang = sg.dataset.v;
      if (host.querySelector('[data-body]')) { readLetter(); if (letter.edited) toast(t('cs.langKept')); letterStep(); } else { notes = host.querySelector('[data-raw]')?.value ?? notes; input(); }
      return;
    }
    const g = e.target.closest('[data-greet]');
    if (g) { host.querySelector('[data-greeting]').value = g.dataset.greet; readLetter(); recompose(); return; }
    const add = e.target.closest('[data-add]');
    if (add) { if (draft.items.filter((x) => x.kind === add.dataset.add).length < MAX_ITEMS) { readLetter(); draft.items.push({ kind: add.dataset.add, text: '', quote: '', check: 'ok', on: true }); letterStep(); host.querySelector(`[data-kind=${add.dataset.add}] .cs-item:last-child [data-itext]`)?.focus(); } return; }
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    if (act === 'manual' || act === 'toDraft') {
      notes = host.querySelector('[data-raw]')?.value ?? ''; gen++;
      if (!hasDraft()) { draft = { summary: '', tasks: [{ title: '', groupId: groupId || null, due: '', on: true }], items: [], ai: false, lang }; letter.edited = false; letter.subjectEdited = false; letter.body = ''; }
      review(); return;
    }
    if (act === 'back') { readReview(); notes = host.querySelector('[data-raw]')?.value ?? notes; input(); return; }
    if (act === 'addTask') { readReview(); if (draft.tasks.length < MAX_TASKS) draft.tasks.push({ title: '', groupId: groupId || null, due: '', on: true }); review(); return; }
    if (act === 'toLetter') { readReview(); letterStep(); return; }
    if (act === 'toReview') { readLetter(); review(); return; }
    if (act === 'regen') { readLetter(); letter.edited = false; letter.subjectEdited = false; compose(); letterStep(); return; }
    if (act === 'copy') { await copy(); return; }
    if (act === 'save') { readReview(); save(); return; }
    if (act === 'ai') {
      const raw = host.querySelector('[data-raw]').value.trim(); notes = raw;
      if (raw.length < 10) { host.querySelector('[data-raw]').classList.add('bad'); toast(t('nt.err.short')); return; }
      if (!host.querySelector('[data-consent]').checked) { toast(t('nt.err.consent')); return; }
      a.disabled = true; a.querySelector('span').textContent = t('cs.making'); busy = true;
      const mine = ++gen, asked = lang;
      try {
        const { data } = await generate(buildCallRequest(raw, { today: todayIso(), groups: groups.map((x) => x.name), lang }), { signal: ctl.signal });
        const r = parseCall(data, raw);
        busy = false;
        if (mine !== gen || step !== 'input') return; // the planner went on by hand meanwhile — the late answer must not replace what they typed
        draft = { summary: r.summary, items: r.items, ai: true, lang: asked, tasks: r.tasks.map((x) => ({ ...x, groupId: matchGroup(x.group, groups)?.id || groupId || null })) };
        letter.edited = false; letter.subjectEdited = false; letter.body = '';
        review();
      } catch (err) { busy = false; if (step !== 'input') return; a.disabled = false; a.querySelector('span').textContent = t('cs.make'); if (err.code !== 'cancelled') toast(err.code === 'blocked' ? t('nt.err.blocked') : err.code === 'empty' ? t('nt.err.empty') : err.code ? gemErr(err) : t('nt.err.ai'), { kind: 'bad', ms: 6000 }); }
    }
  });

  async function copy() {
    readLetter();
    const body = host.querySelector('[data-body]').value, subject = host.querySelector('[data-subject]').value, text = `${subject}\n\n${body}`;
    try { await navigator.clipboard.writeText(text); toast(t('cs.copied')); } catch { host.querySelector('[data-body]').select(); toast(t('rem.selectCopy')); }
  }
  // a typed address that is not an address is said before the mail app opens
  host.addEventListener('click', (e) => {
    const m = e.target.closest('[data-mailto]');
    if (!m) return;
    const to = host.querySelector('[data-to]').value.trim();
    if (to && !validEmail(to)) { e.preventDefault(); host.querySelector('[data-to]').classList.add('bad'); toast(t('cs.badTo')); }
  });
  function save() {
    if (saving) return;
    readLetter();
    const summary = draft.summary.trim(), tasks = draft.tasks.filter((x) => x.on !== false && x.title.trim());
    if (!summary && !tasks.length) { toast(t('cs.nothing')); return; }
    saving = true;
    if (letter.signature.trim()) local.set(SIG, letter.signature.trim().slice(0, 120));
    let noteId;
    if (summary) noteId = create('note', { kind: 'call', text: summary.slice(0, 3000), who: '', groupId: groupId || undefined, at: Date.now() }).id;
    if (tasks.length) createMany(tasks.map((x) => ({ type: 'task', title: x.title.trim().slice(0, 200), due: x.due || undefined, groupId: x.groupId || undefined, noteId, source: draft.ai ? 'ai' : 'note' })));
    toast(tasks.length ? tn(savedText(!!summary, tasks.length), tasks.length) : t(savedText(!!summary, 0)));
    s.close();
  }
  s.result.then(() => ctl.abort());
  return s;
}
