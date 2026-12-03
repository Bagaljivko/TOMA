// Poruke (plan N3) — the sheet on a group: pick what to say (day before, change, confirmation, return, urgent) and to whom (the
// parents / travelers, or the guide), edit the text, open it in Viber / WhatsApp / SMS or copy it. TOMA sends nothing; the
// planner's own app does. What was opened or copied is logged (kind, audience, channel, time — never the text). Logic: src/comms.js.
import { get, create, events } from '../store.js';
import { markOut } from '../demomark.js';
import { t, tn } from '../i18n.js';
import { esc, icon, sheet, toast, seg, onSeg, fmtAgo } from '../ui.js';
import { groupPax } from '../model.js';
import { buildMessage, commData, sendLinks, chatNumber, sentLog, KINDS, EMERGENCY_PLACEHOLDER } from '../comms.js';
import { go } from '../nav.js';
import { shareButton, nativeShare, copyForViber } from './sendhelp.js';

export function commsSheet(g0) {
  if (!g0) return;
  let kind = 'dayBefore', aud = 'parents', what = '';
  const drafts = new Map(); // text the planner edited, per kind + audience — switching away and back keeps it
  const g = () => get(g0.id) || g0;
  const guide = () => get(g().guideId);
  const key = () => `${kind}:${aud}`;
  const audName = (a) => (a === 'guide' ? t('com.a.guide') : t(g().kind === 'school' ? 'com.a.parents' : 'com.a.travelers'));
  const text = () => buildMessage(kind, aud, commData(g()), { what: what.trim() || EMERGENCY_PLACEHOLDER });
  const s = sheet({
    title: t('com.title'), sub: `${g0.name}`, size: 'md', className: 'rem-sheet com-sheet',
    body: `<div class="rem-body">${seg('remtype', KINDS.map((k) => [k, t('com.k.' + k)]), kind)}
      <div data-aud></div>
      <label class="fld" data-whatf hidden><span>${esc(t('com.what'))}</span><input data-what type="text" maxlength="300" autocomplete="off"></label>
      <textarea class="rem-text" data-rem rows="8" aria-label="${esc(t('com.title'))}"></textarea>
      <p class="hint" data-hint></p>
      <div class="rem-apps">${[['viber', 'Viber', 'chat'], ['whatsapp', 'WhatsApp', 'chat'], ['sms', 'SMS', 'phone']].map(([k, l, ic]) => `<button type="button" class="btn" data-share="${k}">${icon(ic)}<span>${l}</span></button>`).join('')}${shareButton()}</div>
      <div class="sec-h"><h3>${esc(t('com.log'))}</h3></div><div data-log></div>`,
    actions: [{ label: t('common.close'), kind: 'ghost' }, { label: t('rem.copy'), kind: 'primary', onClick: () => { copy(); return false; } }],
    onClose: () => events.removeEventListener('change', onChange),
  });
  const B = s.body, ta = B.querySelector('[data-rem]');
  const noPhone = () => aud === 'guide' && !chatNumber(guide()?.phone);
  function drawAud() {
    const has = !!guide();
    if (!has && aud === 'guide') aud = 'parents'; // the guide was unassigned while the sheet is open
    B.querySelector('[data-aud]').innerHTML = has ? `<div class="com-aud">${seg('remaud', [['parents', audName('parents')], ['guide', audName('guide')]], aud)}</div>` : '';
  }
  function fill() {
    ta.value = drafts.get(key()) ?? text();
    B.querySelector('[data-whatf]').hidden = kind !== 'emergency';
    const hint = kind === 'emergency' ? t('com.hint.emergency') : aud === 'guide' ? t(noPhone() ? 'com.noPhone' : 'com.hint.guide') : t(g().kind === 'school' ? 'com.hint.parents' : 'com.hint.travelers');
    B.querySelector('[data-hint]').textContent = hint;
    B.querySelectorAll('[data-share]').forEach((b) => { b.disabled = noPhone(); });
  }
  function drawLog() {
    const log = sentLog({ groupId: g0.id });
    B.querySelector('[data-log]').innerHTML = log.length
      ? `<ul class="com-log">${log.map((x) => `<li><span>${esc(t('com.log.row', { kind: t('com.k.' + x.kind), aud: audName(x.audience), ch: t('com.ch.' + x.channel) }))}</span><small>${esc(fmtAgo(x.at))}</small></li>`).join('')}</ul><p class="hint">${esc(t('com.log.hint'))}</p>`
      : `<p class="hint">${esc(t('com.log.none'))}</p>`;
  }
  // the guide can change while the sheet is open (another device): redraw the audience and the text only then, never under your caret
  const guideSig = () => `${aud}|${guide()?.id || ''}|${guide()?.name || ''}|${guide()?.phone || ''}|${g().kind}`;
  let sig = '';
  function onChange() { drawLog(); if (guideSig() !== sig) { drawAud(); bindAud(); fill(); sig = guideSig(); } }
  const bindAud = () => onSeg(B, 'remaud', (v) => { aud = v; fill(); });
  drawAud(); bindAud(); fill(); drawLog(); sig = guideSig();
  events.addEventListener('change', onChange);
  onSeg(B, 'remtype', (v) => { kind = v; fill(); });
  B.addEventListener('input', (e) => {
    if (e.target.matches('[data-what]')) { what = e.target.value; drafts.delete(`emergency:parents`); drafts.delete(`emergency:guide`); ta.value = text(); } // the line you type goes into the text, for either audience
    else if (e.target === ta) drafts.set(key(), ta.value); // your own edits are kept per kind and audience
  });

  // one tap at a time; a text that still holds the blank urgent line is never sent
  let last = 0;
  const ready = () => {
    if (Date.now() - last < 700) return false;
    if (ta.value.includes(EMERGENCY_PLACEHOLDER)) { toast(t('com.err.placeholder')); B.querySelector('[data-what]')?.focus(); return false; }
    last = Date.now();
    return true;
  };
  const log = (channel) => create('comm', { groupId: g0.id, kind, audience: aud, channel, at: Date.now() });
  async function copy() {
    if (!ready()) return;
    try { await navigator.clipboard.writeText(markOut(ta.value)); log('copy'); toast(t('rem.copied')); } catch { ta.select(); toast(t('rem.selectCopy')); }
  }
  B.addEventListener('click', (e) => {
    const b = e.target.closest('[data-share]'); if (!b || b.disabled || !ready()) return;
    const text = markOut(ta.value), phone = aud === 'guide' ? guide()?.phone : '';
    if (b.dataset.share === 'native') { nativeShare(text).then((r) => { if (r === true) log('copy'); else if (r === false) toast(t('rem.selectCopy')); }); return; }
    log(b.dataset.share);
    if (b.dataset.share === 'viber' && !chatNumber(phone || '')) copyForViber(text);
    go(sendLinks(text, phone)[b.dataset.share]); /* out:ok — text marked by markOut() on the line above (const text) */
  });
  return s;
}
