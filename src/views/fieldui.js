// V1a — the guide's page: "Beleške sa puta" (head count, incident, note). The logic is src/fieldnotes.js; this is the card and its sheet.
// One sheet with views (list → new count / incident / note → the note with 'Javi kancelariji'), so the guide never stacks sheets on a moving bus.
import { t } from '../i18n.js';
import { esc, icon, sheet, toast } from '../ui.js';
import { createDictation, speechCtor, appendSpoken, flagsIn } from '../dictation.js';
import { notes, untold, addNote, setTold, removeNote, noteLine, buildNoteMessage, hhmmOf, TROUBLES, MAX_TEXT } from '../fieldnotes.js';

/** The card on the guide's page (below the checklists). */
export function fieldCardHtml(key) {
  const n = notes(key).length, u = untold(key);
  return `<div class="vw-card gd-list" data-fncard><button type="button" class="vw-pax gd-row ck-open" data-notes><span class="vw-pn">${esc(t('fn.title'))}<small>${esc(!n ? t('fn.empty') : u ? t('fn.untold', { n: u }) : t('fn.allTold'))}</small></span><b class="ck-n">${n}</b>${icon('chevR')}</button></div>`;
}

/** { key, pkg, total, stops: [names], send(text, title), redraw() } */
export function fieldSheet({ key, pkg, total = 0, stops = [], send, redraw }) {
  let view = 'list', openId = null;
  let f = { n: total, of: total, stop: '', why: 'other', text: '' };
  const s = sheet({ title: t('fn.title'), sub: pkg.grp || '', size: 'lg', className: 'vw-count fn-sheet', body: '', actions: [{ label: t('common.close'), kind: 'ghost' }], onClose: () => { stopDict(); redraw(); } });
  const B = s.body;
  const stat = (x) => `<span class="tag ${x.state === 'told' ? '' : 'warn'}">${esc(t(x.state === 'told' ? 'fn.told' : 'fn.notTold'))}</span>`;
  const btns = (back = 'fn.back', ok = 'fn.save') => `<div class="fn-actions"><button type="button" class="btn" data-fn="list">${esc(t(back))}</button><button type="button" class="btn primary" data-fn="save">${esc(t(ok))}</button></div>`;
  const stepper = (name, label, v) => `<div class="fn-step"><small>${esc(label)}</small><div><button type="button" class="btn" data-dec="${name}" aria-label="−">−</button><input type="number" inputmode="numeric" min="0" max="999" data-num="${name}" value="${v ?? ''}" aria-label="${esc(label)}"><button type="button" class="btn" data-inc="${name}" aria-label="+">+</button></div></div>`;
const dictHtml = () => (speechCtor() ? `<div class="fn-dict"><button type="button" class="btn" data-dict aria-pressed="false">${icon('mic')}<span data-dict-l>${esc(t('fn.dict.start'))}</span></button><span class="hint" data-dict-s role="status"></span></div><div class="chips wrap fn-check" data-check hidden></div><p class="hint">${esc(t('fn.dict.note'))}</p>` : '');
  const html = {
    list: () => {
      const l = notes(key);
      return `<div class="st-btns fn-new">${[['count', 'user'], ['incident', 'warn'], ['note', 'text']].map(([k, ic]) => `<button type="button" class="btn st-b" data-new="${k}">${icon(ic)}<span>${esc(t('fn.new.' + k))}</span></button>`).join('')}</div>
        ${l.length ? `<div class="vw-list fn-list">${l.map((x) => `<button type="button" class="vw-pax gd-row ck-open" data-open="${esc(x.id)}"><span class="vw-pn fn-pn">${esc(noteLine(x) || t('fn.new.' + x.kind))}<small>${esc(hhmmOf(x.at))} · ${esc(t('fn.kind.' + x.kind))}</small></span>${stat(x)}</button>`).join('')}</div>` : `<p class="hint">${esc(t('fn.none'))}</p>`}
        <p class="hint">${icon('lock')} ${esc(t('fn.local'))}</p>`;
    },
    count: () => `${stepper('n', t('fn.present'), f.n)}${stepper('of', t('fn.of'), f.of)}
      <button type="button" class="btn wide" data-all>${icon('check')}<span>${esc(t('fn.all'))}</span></button>
      ${stops.length ? `<div class="st-sec"><small>${esc(t('fn.atStop'))}</small><div class="chips wrap">${stops.map((n) => `<button type="button" class="chip ${f.stop === n ? 'on' : ''}" data-stop="${esc(n)}">${esc(n)}</button>`).join('')}</div></div>` : ''}${btns()}`,
    incident: () => `<div class="st-sec"><small>${esc(t('st.what'))}</small><div class="chips wrap">${TROUBLES.map((r) => `<button type="button" class="chip ${f.why === r ? 'on' : ''}" data-why="${r}">${esc(t('st.p.' + r))}</button>`).join('')}</div></div>
      <label class="fld"><span>${esc(t('fn.text'))}</span><textarea rows="4" maxlength="${MAX_TEXT}" data-text placeholder="${esc(t('fn.textPh'))}">${esc(f.text)}</textarea></label>${dictHtml()}${btns()}`,
    note: () => `<label class="fld"><span>${esc(t('fn.text'))}</span><textarea rows="5" maxlength="${MAX_TEXT}" data-text placeholder="${esc(t('fn.textPh'))}">${esc(f.text)}</textarea></label>${dictHtml()}${btns()}`,
    detail: () => {
      const x = notes(key).find((q) => q.id === openId); if (!x) return html.list();
      return `<div class="vw-card fn-detail"><small class="muted">${esc(hhmmOf(x.at))} · ${esc(t('fn.kind.' + x.kind))}</small><p>${esc(noteLine(x))}</p>${stat(x)}</div>
        <button type="button" class="btn primary wide" data-send>${icon('chat')}<span>${esc(t('st.title'))}</span></button>
        <button type="button" class="btn wide" data-toggle>${icon('check')}<span>${esc(t(x.state === 'told' ? 'fn.markUntold' : 'fn.markTold'))}</span></button>
        <div class="fn-actions"><button type="button" class="btn" data-fn="list">${esc(t('fn.back'))}</button><button type="button" class="btn" data-del>${esc(t('fn.del'))}</button></div><p class="hint">${esc(t('fn.hintSend'))}</p>`;
    },
  };
  let dict = null;
  const stopDict = (graceful = false) => { try { graceful ? dict?.stop() : dict?.abort(); } catch { /* ignore */ } dict = null; }; // the Stop button and Save let the engine deliver the phrase it is still recognising; closing the sheet drops it
  const draw = () => { stopDict(); B.innerHTML = html[view](); redraw(); };
  const num = (name) => { const raw = (B.querySelector(`[data-num=${name}]`)?.value ?? '').trim(), v = Number(raw); return raw !== '' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null; }; // empty stays empty (refused on save), never 0
  const keepForm = () => { if (view === 'count') { f.n = num('n'); f.of = num('of'); } else if (view === 'incident' || view === 'note') f.text = B.querySelector('[data-text]')?.value || ''; };
  const showChecks = () => { const box = B.querySelector('[data-check]'); if (!box) return; const fl = flagsIn(B.querySelector('[data-text]')?.value || ''); box.hidden = !fl.length; box.innerHTML = fl.length ? `<small>${esc(t('fn.dict.check'))}</small>${fl.map((x) => `<span class="chip">${esc(x.text)}</span>`).join('')}` : ''; };
  const dictToggle = () => {
    const btn = B.querySelector('[data-dict]'), ta = B.querySelector('[data-text]'), st = B.querySelector('[data-dict-s]'), lab = B.querySelector('[data-dict-l]');
    if (!btn || !ta) return;
    if (dict) { stopDict(true); btn.setAttribute('aria-pressed', 'false'); lab.textContent = t('fn.dict.start'); st.textContent = ''; return; }
    const msg = { denied: 'fn.dict.denied', nomic: 'fn.dict.denied', network: 'fn.dict.offline' };
    dict = createDictation({
      onFinal: (x) => { ta.value = appendSpoken(ta.value, x).slice(0, MAX_TEXT); keepForm(); showChecks(); },
      onInterim: (x) => { if (st.dataset.err || (!x && !dict)) return; st.textContent = x || t('fn.dict.listening'); }, // never over-write an error line (the engine's onend fires after it)
      onState: (s2) => { btn.setAttribute('aria-pressed', s2 === 'listening' ? 'true' : 'false'); lab.textContent = t(s2 === 'listening' ? 'fn.dict.stop' : 'fn.dict.start'); if (s2 === 'idle' && !st.dataset.err) st.textContent = ''; },
      onError: (c) => { st.dataset.err = '1'; st.textContent = t(msg[c] || 'fn.dict.failed'); const btn2 = B.querySelector('[data-dict]'); btn2?.setAttribute('aria-pressed', 'false'); dict = null; },
    });
    if (!dict) return;
    delete st.dataset.err; st.textContent = t('fn.dict.listening'); dict.start();
  };
  B.addEventListener('input', () => { keepForm(); showChecks(); });
  B.addEventListener('click', (e) => {
    const g = (sel) => e.target.closest(sel);
    let b;
    if (g('[data-dict]')) { dictToggle(); return; }
    if ((b = g('[data-new]'))) { view = b.dataset.new; f = { n: total, of: total, stop: '', why: 'other', text: '' }; draw(); }
    else if ((b = g('[data-open]'))) { openId = b.dataset.open; view = 'detail'; draw(); }
    else if (g('[data-fn=list]')) { view = 'list'; draw(); }
    else if (g('[data-fn=save]')) {
      keepForm(); // (draw() below drops the engine; what it still says after Save is not added: Save is final)
      const x = addNote(key, view === 'count' ? { kind: 'count', n: f.n, of: f.of, stop: f.stop } : view === 'incident' ? { kind: 'incident', why: f.why, text: f.text } : { kind: 'note', text: f.text });
      if (!x) { toast(t(view === 'count' ? 'fn.badCount' : 'fn.needText')); return; }
      openId = x.id; view = 'detail'; draw(); toast(t('fn.saved'));
    }
    else if ((b = g('[data-dec],[data-inc]'))) { keepForm(); const nm = b.dataset.dec || b.dataset.inc; f[nm] = Math.max(0, Math.min(999, (f[nm] ?? 0) + (b.dataset.inc ? 1 : -1))); draw(); }
    else if (g('[data-all]')) { keepForm(); f.n = f.of; draw(); }
    else if ((b = g('[data-stop]'))) { keepForm(); f.stop = f.stop === b.dataset.stop ? '' : b.dataset.stop; draw(); }
    else if ((b = g('[data-why]'))) { keepForm(); f.why = b.dataset.why; B.querySelectorAll('[data-why]').forEach((c) => c.classList.toggle('on', c === b)); } // no redraw: a dictation in progress goes on
    else if (g('[data-send]')) { const x = notes(key).find((q) => q.id === openId); if (x) send(buildNoteMessage(x, { grp: pkg.grp, trip: pkg.trip }), t('st.title')); }
    else if (g('[data-toggle]')) { const x = notes(key).find((q) => q.id === openId); if (x) { setTold(key, openId, x.state !== 'told'); draw(); } }
    else if (g('[data-del]')) { removeNote(key, openId); view = 'list'; draw(); toast(t('fn.deleted')); }
  });
  draw();
  return s;
}
