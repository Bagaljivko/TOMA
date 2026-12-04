// N5 — "Prikupi podatke": the card on Podaci and the four-step sheet (make the form → connect it → send a link per group → import the answers).
// Everything stays on this device: the form's public fill-in address + two entry ids (no traveler data) are a device preference.
import { all, local } from '../store.js';
import { markOut } from '../demomark.js';
import { t } from '../i18n.js';
import { esc, icon, sheet, toast } from '../ui.js';
import { QUESTION_SETS, questionTitle, parsePrefill, buildLink, getForm, saveForm, clearForm, noticeText } from '../intake.js';
import { missingSummary } from './missingui.js';

const copy = async (text) => { try { await navigator.clipboard.writeText(/^https?:/.test(text) ? text : markOut(text)); toast(t('in.copied')); } catch { toast(t('rem.selectCopy')); } };
const questions = (set) => QUESTION_SETS[set].map(([f, req], i) => `${i + 1}. ${questionTitle(set, f)}${req ? ' *' : ''}${f === 'consent' ? `\n   ☐ ${t(`fq.${set}.consentOpt`)}` : ''}`).join('\n');
const days = () => String(local.get('intake-days', '') || '');
const notice = (set) => { const p = all('plan')[0] || {}; return noticeText(set, { agency: p.agency, phone: p.agencyPhone, email: '', trip: p.name, days: days() }); };

export function intakeCardHtml() {
  const m = missingSummary(), form = getForm();
  return `<section class="sec dx-card" data-intake>
    <div class="dx-row"><span class="dx-ic">${icon('file')}</span><div class="dx-t"><b>${esc(t('in.title'))}</b><small class="muted">${esc(t('in.card'))}</small></div>
      <div class="dx-a"><button type="button" class="btn small" data-act="intakeOpen">${icon('link')}<span>${esc(t('in.btn'))}</span></button></div></div>
    <div class="dx-row"><span class="dx-ic">${icon('warn')}</span><div class="dx-t"><b>${esc(t('mi.title'))}</b><small class="muted" data-mi-count>${esc(m.total ? t('mi.after', { n: m.total }) : t('mi.none'))}</small></div>
      <div class="dx-a"><button type="button" class="btn small" data-missing>${icon('list')}<span>${esc(t('mi.open'))}</span></button></div></div>
  </section>`;
}

export function intakeClick(e, { redraw, readFile }) {
  if (!e.target.closest('[data-act=intakeOpen]')) return false;
  intakeSheet({ redraw, readFile });
  return true;
}

function intakeSheet({ redraw, readFile }) {
  let set = 'minor';
  const body = document.createElement('div'); body.className = 'in-body';
  const draw = () => {
    const form = getForm(), groups = all('group');
    body.innerHTML = `
      <section class="in-step"><h3>${esc(t('in.s1'))}</h3><p class="muted">${esc(t('in.s1d'))}</p>
        <div class="seg" data-in-seg>${['minor', 'adult'].map((k) => `<button type="button" class="${set === k ? 'on' : ''}" data-set="${k}">${esc(t(`in.aud.${k}`))}</button>`).join('')}</div>
        <div class="in-a"><button type="button" class="btn small" data-in="copyQ">${icon('file')}<span>${esc(t('in.copyQ'))}</span></button><button type="button" class="btn small" data-in="copyN">${icon('file')}<span>${esc(t('in.copyN'))}</span></button></div>
        <label class="fld"><span>${esc(t('in.days'))}</span><input data-in-days type="text" maxlength="60" autocomplete="off" placeholder="${esc(t('in.daysPh'))}" value="${esc(days())}"></label>
        <p class="hint">${esc(t('fn.hint'))} ${esc(t('in.lawNote'))}</p><p class="hint caution">${esc(t('in.warnWs'))}</p></section>
      <section class="in-step"><h3>${esc(t('in.s2'))}</h3>
        ${form ? `<p class="in-ok" data-in-ok>${icon('check')} ${esc(t('in.connected'))} · <small class="muted">${esc(new URL(form.base).pathname.slice(0, 28))}…</small> <button type="button" class="link" data-in="off">${esc(t('in.disconnect'))}</button></p>`
          : `<p class="muted">${esc(t('in.s2d'))}</p><label class="fld"><span>${esc(t('in.paste'))}</span><input data-in-url type="url" inputmode="url" autocomplete="off" placeholder="https://docs.google.com/forms/d/e/…/viewform?…"></label><p class="hint warn" data-in-err hidden></p><button type="button" class="btn primary in-connect" data-in="connect">${icon('link')}<span>${esc(t('in.connect'))}</span></button>`}</section>
      <section class="in-step ${form ? '' : 'dim'}"><h3>${esc(t('in.s3'))}</h3>
        ${form ? `<p class="muted">${esc(t('in.s3d'))}</p><p class="hint caution">${esc(t('in.warnLink'))}</p><ul class="in-links">${groups.map((g) => `<li data-in-g="${esc(g.id)}"><b>${esc(g.name)}</b><button type="button" class="btn small" data-in="link:${esc(g.id)}">${icon('link')}<span>${esc(t('in.copyLink'))}</span></button></li>`).join('') || `<li class="muted">${esc(t('in.noGroups'))}</li>`}</ul>` : `<p class="hint">${esc(t('in.first'))}</p>`}</section>
      <section class="in-step"><h3>${esc(t('in.s4'))}</h3><p class="muted">${esc(t('in.s4d'))}</p>
        <label class="btn">${icon('upload')}<span>${esc(t('in.import'))}</span><input type="file" hidden accept=".csv,.xlsx,text/csv" data-in-file></label>
        <p class="hint">${esc(t('in.second'))}</p><p class="hint">${esc(t('in.after'))}</p></section>`;
  };
  const s = sheet({ title: t('in.title'), sub: t('in.sub'), size: 'lg', className: 'in-sheet', body, actions: [{ label: t('common.close') }] });
  draw();
  body.addEventListener('click', (e) => {
    const sb = e.target.closest('[data-set]'); if (sb) { set = sb.dataset.set; draw(); return; }
    const b = e.target.closest('[data-in]'); if (!b) return;
    const a = b.dataset.in;
    if (a === 'copyQ') copy(questions(set));
    else if (a === 'copyN') copy(notice(set));
    else if (a === 'off') { clearForm(); draw(); }
    else if (a === 'connect') {
      const r = parsePrefill(body.querySelector('[data-in-url]').value), err = body.querySelector('[data-in-err]');
      if (!r.ok) { err.hidden = false; err.textContent = r.error === 'tokens' ? t('in.e.tokens', { w: r.missing.map((w) => w.toUpperCase()).join(', ') }) : t(`in.e.${r.error}`); return; }
      saveForm({ base: r.base, entries: r.entries }); draw();
    } else if (a.startsWith('link:')) {
      const g = all('group').find((x) => x.id === a.slice(5)), p = all('plan')[0] || {};
      copy(buildLink(getForm(), { group: g?.name, trip: p.name }));
    }
  });
  body.addEventListener('input', (e) => { if (e.target.matches('[data-in-days]')) local.set('intake-days', e.target.value.slice(0, 60)); });
  body.addEventListener('change', (e) => { const f = e.target.closest('[data-in-file]'); if (f?.files?.[0]) { const file = f.files[0]; f.value = ''; s.close(); readFile('passengers', file); } });
  s.result.then(() => redraw?.());
  return s;
}
