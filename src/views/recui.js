// MI.11 / MI.15 / VB — the one-button flow: ONE record button (Pregled and the group's notes). Tap, talk, tap 'Gotovo' → the notes and tasks are made right away
// (undo stays) and one calm row per call waits with ONE action ('Mejl'); the mail app opens only on a TAP; TOMA never sends anything. Logic and rules: src/takes.js,
// src/followup.js, src/dictation.js, src/audio.js. While the planner talks, the browser's speech recognition makes the live text AND (setting 'Bolje prepoznavanje govora')
// the planner's own voice is recorded on this phone; on 'Gotovo' the recording goes to Gemini (one consent, given at key setup), the live text is the automatic fallback,
// and the clip is deleted once the notes exist. Nothing here is synced or put in any link.
import { openAsk } from './askui.js';
import { markLetter, markOut } from '../demomark.js';
import { nudgeHtml, nudgeClick } from './nudgeui.js';
import { all, get, create, createMany, update, removeMany, restore } from '../store.js';
import { t, tn, getLang } from '../i18n.js';
import { esc, icon, sheet, toast, confirmSheet, fmtAgo } from '../ui.js';
import { glossaryOf } from '../followup.js';
import { geminiKey, generate as gemGenerate, VOICE_TIMING, logRoute } from '../gemini.js';
const generate = (body, o = {}) => gemGenerate(body, { timing: VOICE_TIMING, ...o }); /* the full flash model first (a lite model first gave empty call summaries, user report 2026-12-03); lite only after a 429 on flash, by the engine's one-model-of-the-other-family rule */
import { hasConsent } from '../consent.js';
import { geminiConsentSheet } from './gemconsent.js';
import { todayIso } from '../payments.js';
import { local, audioPut, audioGet, audioDel, currentTripId } from '../store.js';
import { createDictation, speechCtor, appendSpoken } from '../dictation.js';
import { createRecorder, audioSupported, betterSpeechOn, blobToBase64, toWav16k } from '../audio.js';
import { createWakeLock } from '../wakelock.js';
import { keepClips, nudgeRecs, fetchRecording } from '../recs.js';
import { keepTranscript, keepFullText, transcriptOf } from '../transcripts.js';
import { textDel } from '../store.js';
import { createSilenceWatch } from '../silence.js';
import { live } from '../cancel.js';
import { authState } from '../auth.js';
import { demoMode } from '../store.js';
import { whoState, candidates, pickSheet, contactSheet } from './whoui.js';
import { markOpened, sweepTrashed, addTake, setTakeText, setContact, restoreTake, getTake, takes, dismissTake, processTake, undoTake, resumeTakes, markSent, takeMail, wordCount, failReason, codeLabelKey, stepOf, reopenTake, cancelTake, cardLines, attachAudio, sweepClips, showLiveHint, LEASE_MS } from '../takes.js';
import { callSummarySheet } from './callui.js';

const SLOW_S = 25; // after this the row says 'a little longer than usual' (calm: nothing about mejl or sending)
const STUCK_S = 45; // a read never runs past 90 s: from 45 s the row says Google is slow and offers 'Prekini'
const LANG = 'sr-RS'; // always Serbian — the planner is never asked (the transcript and summary are tolerant of Croatian / Bosnian speech)
/** People the app already knows — for 'who was it with', matched on this device only (never sent to the model). */
const people = () => [...all('group').filter((g) => g.contact).map((g) => ({ name: g.contact, groupId: g.id, kind: 'group' })), ...all('hotel').filter((h) => h.contact).map((h) => ({ name: h.contact, kind: 'hotel' })), ...all('staff').map((p) => ({ name: p.name, kind: 'staff' }))];
/** VM2: the silence rules (20 s question, 60 s end, 9:00 warning, 10:00 cap); a local-only override lets the browser tests use seconds instead of minutes. */
const silenceTiming = () => (typeof location !== 'undefined' && location.hostname === '127.0.0.1' ? local.get('rec-silence-ms', null) : null) || {};
const deps = () => ({ guardNames: () => all('passenger', live(() => true)).map((p) => `${p.firstName || ''} ${p.lastName || ''}`.trim()).filter(Boolean), onStep: () => window.dispatchEvent(new Event('toma-takes')), removeMany, text: { on: keepFullText, drop: (noteId) => textDel(noteId), keep: (noteId, text, o) => keepTranscript(noteId, text, { ...o, people: all('passenger', live(() => true)).map((p) => ({ firstName: p.firstName, lastName: p.lastName })) }) }, audio: { on: betterSpeechOn, get: audioGet, del: audioDel, keep: (keys, o) => { if (!authState().connected || demoMode()) return 0; const n = keepClips(keys, o); if (n) nudgeRecs(); return n; }, b64: blobToBase64, wav: toWav16k, log: logRoute }, glossary: glossaryOf({ groups: all('group'), hotels: all('hotel'), places: all('place'), agency: all('plan')[0]?.agency }), canSend: () => hasConsent() && !!geminiKey(), userName: local.get('user', null)?.name || '', generate, people: people(), update, getNote: (id) => get(id), groups: all('group').map((g) => ({ id: g.id, name: g.name })), plan: all('plan')[0] || {}, today: todayIso(), create, createMany, lang: 'sr', hasKey: () => !!geminiKey() });
const copyText = async (x) => { try { await navigator.clipboard.writeText(markOut(x)); return true; } catch { return false; } };
export function openMail(url) { // only ever called from a tap
  if (location.hostname === '127.0.0.1') window.__lastMailto = url; // tests only
  const a = document.createElement('a'); a.href = url; a.rel = 'noopener'; document.body.append(a); a.click(); a.remove();
}

/** The ONE action that moves a ready call forward: ask who (several), a new contact (none), else open the mejl. */
const mainKind = (x) => { const w = whoState(x); return w.kind === 'several' ? 'who' : w.kind === 'none' ? 'newContact' : 'open'; };
// ---------------- the block: the button, the permanent line, the rows ----------------
export const takeRowHtml = (x) => rowHtml(x); // the Reci Tomi screen shows processing / failed / waiting takes with the very same rows
const rowHtml = (x) => {
  const act = (k, label, cls = '') => `<button type="button" class="btn small ${cls}" data-take-act="${k}" data-take="${esc(x.id)}">${esc(label)}</button>`;
  const link = (k, label) => `<button type="button" class="link" data-take-act="${k}" data-take="${esc(x.id)}">${esc(label)}</button>`;
  if (x.state === 'processing') { const s = Math.max(0, Math.round((Date.now() - ((x.lease || Date.now()) - LEASE_MS)) / 1000)); // started = lease − LEASE_MS
    return `<div class="rec-row" data-take-row="${esc(x.id)}"><span class="rec-t"><b data-proc>${esc(t(s >= SLOW_S ? 'rc.row.slow' : 'rc.row.processing'))}</b>${(() => { const st = stepOf(x.id); return st ? `<small class="rc-step" data-step>${esc(t('gs.row.' + st.step, { n: st.arg }))}</small>` : ''; })()}<small data-elapsed data-since="${esc((x.lease || Date.now()) - LEASE_MS)}">${esc(t('rc.row.secs', { s }))}</small>${s >= STUCK_S ? `<small class="rc-slow">${esc(t('rc.row.googleSlow'))}</small>` : ''}<small class="rc-saved">${esc(t('rc.row.saved'))}</small></span>${s >= STUCK_S ? `<span class="rec-a">${act('cancel', t('rc.cancel'), 'ghost')}</span>` : ''}</div>`; }
  if (x.state === 'failed') {
    const fr = failReason(x), why = t(fr.key, { time: fr.time ? new Date(fr.time).toLocaleTimeString(getLang() === 'en' ? 'en-GB' : 'sr-Latn', { hour: '2-digit', minute: '2-digit' }) : '', model: fr.model || '', min: fr.min || '' }), short = x.err === 'short', plain = true; // the reason itself is ALWAYS the headline (from the first render), with what happens next
    return `<div class="rec-row bad" data-take-row="${esc(x.id)}"><span class="rec-t">${plain ? `<b data-why>${esc(why)}</b>${short ? '' : `<small>${esc(t('rc.row.kept'))}</small><details class="rc-det"><summary>${esc(t('rc.row.details'))}</summary><small data-attempt>${esc([t('rc.row.attempt', { n: x.attempts || 1, max: Math.max(4, x.attempts || 1) }), x.calls ? t('rc.row.calls', { n: x.calls }) : '', t(codeLabelKey(x.err)), x.errMsg || ''].filter(Boolean).join(' · '))}</small></details>`}` : `<b>${esc(t('rc.row.failed'))}</b><details class="rc-det"><summary>${esc(t('rc.row.details'))}</summary><small data-attempt>${esc([t('rc.row.attempt', { n: x.attempts || 1, max: Math.max(4, x.attempts || 1) }), t(codeLabelKey(x.err))].filter(Boolean).join(' · '))}</small><small data-why>${esc(why)}${x.errMsg ? ` (${esc(x.errMsg)})` : ''}</small></details>`}</span><span class="rec-a">${short ? act('more', t('rc.again'), 'primary') : x.err === 'nothing' ? act('process', t('rc.retry'), 'primary') + act('more', t('rc.append'), '') : act('process', t(x.err === 'overload' ? 'rc.retryNow' : 'rc.retry'), 'primary')}${act('delete', t('rc.delete'), 'ghost')}</span></div>`; // the REAL reason, never a bare "did not work"
  }
  if (x.state === 'ready') { // one calm row: who · when · the gist, and ONE action; everything else is in the card (tap the title)
    const w = whoState(x), who = w.kind === 'matched' || w.kind === 'chosen' ? w.contact.name : x.spoken?.name || x.who || t('rc.row.call');
    const gist = cardLines(x).brief, check = x.letter?.nCheck || x.contra ? t('rc.row.checkShort') : '';
    const when = x.doneAt ? fmtAgo(x.doneAt) : '', sub = [check, when, gist].filter(Boolean).join(' · ');
    const mk = mainKind(x), main = mk === 'who' ? act('who', t('rc.pick'), 'primary') : act(mk, t('rc.mail'), 'primary');
    return `<div class="rec-row ready" data-take-row="${esc(x.id)}"><button type="button" class="rec-t rec-card-open" data-take-act="card" data-take="${esc(x.id)}"><b>${esc(who)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</button><span class="rec-a rec-main">${main}</span></div>`;
  }
  return `<div class="rec-row" data-take-row="${esc(x.id)}"><span class="rec-t"><b>${esc(t('rc.row.recorded', { n: wordCount(x.text) }))}</b>${x.err === 'nokey' ? `<small>${esc(t('rc.row.nokey'))} <a href="#/podesavanja/gemini">${esc(t('rc.key'))}</a></small>` : ''}</span><span class="rec-a">${act('more', t('rc.more'))}${act('process', t('rc.process'), 'primary')}${act('delete', t('rc.delete'), 'ghost')}</span></div>`;
};
/** The record block for the trip (Pregled) or one group. Redrawn in place when the queue changes. */
export function recBlockHtml({ groupId = null } = {}) {
  return `<div class="rec-block" data-rec-block data-rec-group="${esc(groupId || '')}">
    <button type="button" class="btn primary rec-btn" data-rec>${icon('mic')}<span>${esc(t('rc.btn'))}</span><small class="tag soft">${esc(t('rc.try'))}</small></button>
    <p class="hint rec-note">${esc(t('rc.hint'))}</p>
    ${takes(groupId).slice().reverse().map(rowHtml).join('')}
  </div>`;
}
const redraw = () => { for (const el of document.querySelectorAll('[data-rec-block]')) { const n = document.createElement('div'); n.innerHTML = recBlockHtml({ groupId: el.dataset.recGroup || null }); el.replaceWith(n.firstElementChild); } };
/** A local notification — only if the planner allowed it, only while the page is hidden but alive, never with names. (No push server: nothing arrives when the app is closed.) */
export const notifyOn = () => local.get('notify', false) === true && typeof Notification !== 'undefined' && Notification.permission === 'granted';
function notifyReady() { // the service worker shows it where a page may not (Android Chrome); a plain Notification elsewhere
  if (!document.hidden || !notifyOn()) return;
  const text = t('rc.readyToast'), plain = () => { try { new Notification(text, { tag: 'toma-take' }); } catch { /* not allowed here */ } };
  if (navigator.serviceWorker?.ready) navigator.serviceWorker.ready.then((r) => (r.showNotification ? r.showNotification(text, { tag: 'toma-take' }) : plain())).catch(plain); else plain();
}
export async function setNotify(on) {
  if (!on) { local.set('notify', false); return false; }
  if (typeof Notification === 'undefined') { toast(t('rc.notify.none')); return false; }
  const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  local.set('notify', p === 'granted'); if (p !== 'granted') toast(t('rc.notify.denied'));
  return p === 'granted';
}
const seenKey = (x) => `${x.id}:${x.added || 0}`; // an addition to a ready take is announced too
const seen = new Set(takes().filter((x) => x.state === 'ready').map(seenKey)); // a take that was already ready when the app opened is not announced again
addEventListener('storage', (e) => { if (e.key === 'toma-takes') redraw(); }); // another tab changed the queue
let rtDotOn = false; // kept in module state: the nav is rebuilt on every sync / trip change and re-applies it
const rtDot = (on) => { rtDotOn = on; for (const el of document.querySelectorAll('.nav-it[data-nav=reci-tomi]')) el.classList.toggle('rt-dot', on); };
export const reapplyRtDot = () => rtDot(rtDotOn);
addEventListener('hashchange', () => { if (/^#\/reci-tomi/.test(location.hash)) rtDot(false); });
addEventListener('toma-takes', () => {
  redraw();
  for (const x of takes()) if (x.state === 'ready' && !seen.has(seenKey(x))) {
    seen.add(seenKey(x)); notifyReady();
    if (!/^#\/reci-tomi/.test(location.hash)) rtDot(true); // Option 1 (user): no toast, only a quiet dot on the Reci Tomi tab when the result is ready and you are elsewhere — the card is the result
  }
});

/** Clicks inside a block (called by Pregled and the group's notes). → true when handled. */
export function recClick(e) {
  if (e.target.closest('[data-rec]')) { startRecording({ groupId: e.target.closest('[data-rec-block]')?.dataset.recGroup || null }); return true; }
  const a = e.target.closest('[data-take-act]');
  if (!a) return false;
  act(a.dataset.takeAct, a.dataset.take);
  return true;
}
/** The short call card: Ukratko / Ključne tačke / Prepreke / Sledeći koraci / Budžet / Datumi — each only when present (Budžet always) — one primary action, the rest under "Više". */
/** The pieces of the call card — the sheet (phone, tablet) and the middle pane of Reci Tomi (wide desktop) draw the SAME card from these. */
export function cardParts(x) {
  const w = whoState(x), who = w.kind === 'matched' || w.kind === 'chosen' ? w.contact.name : x.spoken?.name || x.who || t('rc.row.call');
  const c = x.card || {}, { brief, points } = cardLines(x); // never a health line, never an unchecked figure
  const checks = [x.contra ? t('rc.row.contra') : ''].filter(Boolean), states = [x.letterKind === 'dopuna' ? t('rc.row.dopuna') : x.letterKind === 'replace' ? t('rc.row.replace') : '', x.sent ? t('rc.row.sent') : ''].filter(Boolean); /* "Proveri" holds only what is to be checked; where the e-mail stands (sent, an addition) is a status of its own */
  const ul = (a) => `<ul class="rc-list">${a.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
  const sec = (k, html) => (html ? `<section class="rc-sec"><h4>${esc(t(k))}</h4>${html}</section>` : '');
  const body = `${(x.checkItems || []).length ? `<section class="rc-sec rc-checkbox"><h4>${esc(t('rc.card.checkBox'))}</h4>${ul(x.checkItems.map((i) => i.text))}</section>` : x.letter?.nCheck ? `<section class="rc-sec rc-checkbox"><h4>${esc(t('rc.card.checkBox'))}</h4><p>${esc(tn('rc.row.check', x.letter.nCheck))}</p></section>` : ''}${sec('rc.card.check', checks.length ? ul(checks) : '')}${sec('rc.card.state', states.length ? ul(states) : '')}${sec('rc.card.brief', brief ? `<p>${esc(brief)}</p>` : '')}${sec('rc.card.important', (x.important || []).length ? ul(x.important.map((p) => (p.check ? `${p.text} (${t('rc.card.checkMark')})` : p.text))) : '')}${sec('rc.card.points', points.length ? ul(points) : '')}${sec('rc.card.obst', (c.obstacles || []).length ? ul(c.obstacles) : '')}${sec('rc.card.next', (x.taskTitles || []).length ? ul(x.taskTitles) : '')}${sec('rc.card.budget', `<p>${esc(c.budget ? t('rc.card.budgetYes', { b: c.budget }) : t('rc.card.budgetNo'))}</p>`)}${sec('rc.card.dates', (c.dates || []).length ? ul(c.dates) : '')}${x.model ? `<p class="note rc-model" data-model>${esc(t('rc.card.model', { m: x.model }))}${x.calls ? ` · ${esc(t('rc.row.calls', { n: x.calls }))}` : ''}</p>` : ''}`;
  const m = (k, label) => `<button type="button" class="link" data-card-act="${k}">${esc(label)}</button>`;
  const more = `<div class="rc-more rc-more-l" data-more hidden>${m('copy', t('rc.copy'))}${m('moreAfter', t('rc.more'))}${x.kept ? m('reprocess', t('rc.reprocess')) : ''}${w.kind === 'matched' || w.kind === 'chosen' ? m('who', t('rc.notHim')) + m('editContact', t('rc.contact.edit')) : m('who', t('rc.pick'))}${w.kind === 'none' || w.kind === 'several' ? m('noContact', t('rc.noContact')) : ''}${x.sent ? '' : m('sent', t('rc.sent'))}${m('undo', t('rc.undo'))}${m('dismiss', t('rc.dismiss'))}</div>`;
  const main = mainKind(x);
  return { who, sub: x.doneAt ? fmtAgo(x.doneAt) : '', body, more, main, mainLabel: main === 'open' ? t('rc.open') : main === 'who' ? t('rc.pick') : t('rc.mail'), paneLabel: main === 'who' ? t('rc.pick') : t('rc.mail') };
}
/** OP1.3: who / new contact / an address for a contact without one are asked ON the call's card in the feed (askui.js), whichever screen the tap came from. → true when the card took the question (no feed card on this screen: the old sheets still serve). */
function askOnCard(kind, x) {
  const card = document.querySelector(`.rt-card[data-take-row="${CSS.escape(x.id)}"]`); if (!card || card.closest('[hidden]') || document.querySelector('.sheet-back:not(.out)')) return false; // a hidden screen's card or an open sheet (the group notes, Svi zadaci) keeps the sheets
  const w = whoState(x), c = w.kind === 'matched' || w.kind === 'chosen' ? w.contact : null;
  if (kind === 'who') openAsk(x.id, 'who'); else if (kind === 'newContact' || (kind === 'open' && c && !c.email)) openAsk(x.id, 'email'); else return false;
  window.dispatchEvent(new Event('toma-takes'));
  setTimeout(() => { const b = document.querySelector(`.rt-card[data-take-row="${CSS.escape(x.id)}"] [data-askbox]`); b?.scrollIntoView({ block: 'nearest' }); (b?.querySelector('[data-ask-email]') || b?.querySelector('[data-rt=askPick]'))?.focus(); }, 80);
  return true;
}
/** An action of a take by name (the pane's buttons use the same actions as the sheet's). */
export const takeAct = (kind, id) => act(kind, id);
function openCard(id) {
  const x = getTake(id); if (!x || x.state !== 'ready') return;
  const { who, sub, body, more, main, mainLabel } = cardParts(x);
  const s = sheet({ title: who, sub, size: 'md', className: 'rec-card', body: body + `<div data-nudge-slot>${nudgeHtml(x)}</div>` + more,
    actions: [{ label: t('rc.card.moreMenu'), icon: 'more', kind: 'ghost', onClick: (api) => { const p = s.body.querySelector('[data-more]'); p.hidden = !p.hidden; s.el.querySelector('.sheet-f .btn')?.setAttribute('aria-expanded', String(!p.hidden)); if (!p.hidden) p.scrollIntoView({ block: 'nearest' }); return false; } }, { label: mainLabel, kind: 'primary', onClick: () => { setTimeout(() => act(main, id), 0); } }] });
  { const mb = s.el.querySelector('.sheet-f .btn'); mb?.setAttribute('aria-expanded', 'false'); mb?.setAttribute('aria-controls', 'rc-more-panel'); s.body.querySelector('[data-more]')?.setAttribute('id', 'rc-more-panel'); }
  { const w0 = whoState(x), h = s.el.querySelector('.sheet-ttl h2'); if (h && (w0.kind === 'matched' || w0.kind === 'chosen')) { h.classList.add('rc-name-edit'); h.tabIndex = 0; h.setAttribute('role', 'button'); h.setAttribute('aria-label', `${who} — ${t('rc.contact.edit')}`); const go = () => { s.close(); setTimeout(() => act('editContact', id), 0); }; h.addEventListener('click', go); h.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }); } }
  s.body.addEventListener('click', (e) => { // OP1.3: the chat nudge works in the sheet too (same buttons as on the card)
    const n = e.target.closest('[data-rt^=nudge], [data-rt^=reply]'); if (n) { nudgeClick(n.dataset.rt, n).then(() => { const slot = s.body.querySelector('[data-nudge-slot]'); if (slot) slot.innerHTML = nudgeHtml(getTake(id) || x); }); return; }
    const b = e.target.closest('[data-card-act]'); if (!b) return; s.close(); setTimeout(() => act(b.dataset.cardAct, id), 0); });
  // MI.15 r3: the cleaned text of the call, kept on this phone only, collapsed — one quiet line, never on a list
  /* VM1 (variant: the section stays): the cleaned text of the recording sits collapsed on the card ("Ceo tekst snimka"), and when the recording itself is gone "Obradi ponovo" can run from it */
  if (x.noteId) transcriptOf(x.noteId).then((txt) => { if (!txt || !s.body.isConnected) return; const d = document.createElement('details'); d.className = 'rc-more rc-tx'; d.innerHTML = `<summary>${esc(t('rc.card.tx'))}</summary><p class="rc-txt txt-sel">${esc(txt)}</p>`; s.body.append(d); const more = s.body.querySelector('[data-more]'); if (!x.kept && more && !more.querySelector('[data-card-act=reprocess]')) { const b = document.createElement('button'); b.type = 'button'; b.className = 'link'; b.dataset.cardAct = 'reprocess'; b.textContent = t('rc.reprocess'); more.append(b); } }).catch(() => {});
}
/** "Obradi ponovo iz snimka": the recording (still on this phone, else from the planner's own Drive) becomes a NEW take that replaces this call when it is ready; if it fails the old call stays. */
async function reprocess(id) {
  const x = getTake(id); if (!x) return;
  if (takes().some((y) => y.replaces === id)) return; // already being redone: a second tap makes no second call
  if (!(await confirmSheet({ title: t('rc.reprocessT'), text: t('rc.reprocessText'), ok: t('rc.reprocess') }))) return;
  const blobs = await fetchRecording(id); let nid = null;
  if (takes().some((y) => y.replaces === id)) return; // (a second tap during the download)
  for (const b of blobs) {
    const k = `clip_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    if (!(await audioPut(k, b))) continue;
    if (!nid) nid = addTake({ text: '', groupId: x.groupId, tripId: x.tripId, audioId: k, replaces: id })?.id; else attachAudio(nid, k);
  }
  if (!nid && x.noteId) { const tx = await transcriptOf(x.noteId); if (tx && !takes().some((y) => y.replaces === id)) nid = addTake({ text: tx, groupId: x.groupId, tripId: x.tripId, replaces: id, fromTranscript: true })?.id; } /* the recording is gone: the hidden text of it is read again (the same text route as live words) */
  if (!nid) { toast(t('rc.reprocessNone'), { kind: 'bad' }); return; }
  processAsked(nid);
}
async function act(kind, id) {
  const x = getTake(id);
  if (!x) return;
  if (kind === 'card') { openCard(id); return; }
  if (kind === 'process') { processAsked(id); return; }
  if (kind === 'more') { reopenTake(id); startRecording({ groupId: x.groupId, takeId: id }); return; }
  if (kind === 'askEmail') { import('./nudgeui.js').then((m) => m.nudgeClick('askEmail', { dataset: { take: id } })).then(() => window.dispatchEvent(new Event('toma-takes'))); return; } // MI.5: a phone but no address — the chat app opens with the short ask
  if (kind === 'reprocess') { reprocess(id); return; } // VA2: the notes again from the kept recording — the new call replaces this one once it is ready
  if (kind === 'moreAfter') { startRecording({ groupId: x.groupId, parentId: id }); return; } // after processing: a new take that is merged into the same notes
  if (kind === 'delete' || kind === 'dismiss') { dismissTake(id); return; }
  if (kind === 'cancel') { cancelTake(id); return; }
  if (kind === 'sent') { markSent(id); return; }
  if (kind === 'copy') { toast((await copyText(`${x.letter.subject}\n\n${x.letter.body}`)) ? t('rc.copied') : t('rem.selectCopy')); return; }
  if (kind === 'editContact') { const w = whoState(x); if (w.contact && (w.kind === 'matched' || w.kind === 'chosen')) contactSheet({ contact: w.contact, onSave: () => {} }); return; } // Više > Kontakt / a tap on the name: name, firma, e-mail, telefon (the sheet saves through the store)
  if (askOnCard(kind, x)) return; // OP1.3: the same inline questions everywhere (sheet, pane, E key) — the feed card shows them
  if (kind === 'open') { const w = whoState(x); if (w.kind === 'matched') setContact(id, w.contact, { update, getNote: (i) => get(i) }); openFor(x, w.contact); return; } // a unique match is remembered on the take and the note when the letter is opened
  if (kind === 'noContact') { setContact(id, null, { update, none: true }); return; }
  if (kind === 'newContact') { contactSheet({ spoken: x.spoken, onSave: (c) => chosen(id, c, true) }); return; }
  if (kind === 'who') {
    const list = candidates(x), w = whoState(x);
    if (!list.length) { contactSheet({ spoken: x.spoken, onSave: (c) => chosen(id, c, true) }); return; }
    pickSheet({ list: list.slice(), preselect: w.kind === 'chosen' ? w.contact?.id : undefined, onChoose: (c) => chosen(id, c), onNew: () => contactSheet({ spoken: x.spoken, onSave: (c) => chosen(id, c, true) }) });
    return;
  }
  if (kind === 'undo') {
    const u = undoTake(id, { removeMany });
    if (u) toast(t('rc.undone'), { ms: 8000, action: t('common.undo'), onAction: () => { restore(u.removed); restoreTake(u.take); } }); // undo of undo: the notes, the tasks and the row with its letter
  }
}

/** 'Obradi' from the row or from the recording sheet: the consent (once), then — only when health words are in the text — one calm question before it goes to Google. Declining holds the take back from the safeguard. */
async function processAsked(id) {
  const x = getTake(id); if (!x) return;
  if (!(await ack())) return;
  if (!geminiKey()) { toast(t('rc.nokeyLine'), { ms: 7000, action: t('rc.key'), onAction: () => { location.hash = '#/podesavanja/gemini'; } }); processTake(id, deps()); return; } // never a silent tap (the take stays waiting, marked 'no key')
  processTake(id, deps());
}
/** Open the letter in the planner's own mail app — only from a tap; To = the contact's address when there is one (typed by the planner, never sent anywhere). */
function openFor(x, contact, asked = false) {
  if (contact && !contact.email && !asked) { contactSheet({ spoken: x.spoken, contact, onSave: (c) => chosen(x.id, c, true) }); return; } // asked once: with no address the mejl opens without one, never a second question // a known person without an address: ask for it once
  const m = takeMail(markLetter(x), contact?.email || '');
  if (m.tooLong) { copyText(`${x.letter.subject}\n\n${x.letter.body}`).then(() => toast(t('rc.long'), { ms: 7000 })); } else { markOpened(x.id); openMail(m.url); } // 'Poslato?' is asked only when a mail really opened
}
/** Chosen or saved contact: the take and the note remember it, then the letter opens with the address filled in. */
function chosen(id, contact, asked = false) { const x = setContact(id, contact, { update, getNote: (i) => get(i) }); if (x) openFor(x, contact, asked); }

// ---------------- the consent ----------------
/** → Promise<boolean>. The ONE Gemini consent (given at key setup; asked here only once for a key that predates it). */
export async function ack() { return hasConsent() || geminiConsentSheet(); }

// ---------------- recording ----------------
/** Desktop: text typed or pasted on the Reci Tomi screen becomes a take like a recording (same consent, same steps). */
export async function pasteTake(text, { groupId = null } = {}) {
  const x = addTake({ text, groupId }); if (!x) return null;
  window.dispatchEvent(new Event('toma-takes')); await processAsked(x.id); return x;
}
const liveRec = new Set(); // takes whose recording sheet is open: the start-up safeguard never sends them mid-sentence
export async function startRecording({ groupId = null, takeId = null, parentId = null } = {}) {
  if (!speechCtor()) { toast(t('rc.noSupport'), { ms: 6000 }); callSummarySheet({ groupId }); return; }
  if (!(await ack())) return;
  let watch = null; /* VM2: the silence watch of this recording (levels from the recorder, words from the live dictation) */
  const rec = betterSpeechOn() && audioSupported() ? createRecorder({ onLevel: (db) => watch?.level(db, Date.now()) }) : null; // VB: the planner's own voice is kept next to the live text; if the microphone cannot be shared it simply stays off
  let asking = false, warned = false, recStarted = false, buffer = '', interim = '', phase = 'listen', errCode = '', d = null, wl = createWakeLock(), id = takeId, base = takeId ? (getTake(takeId)?.text || '') : '';
  const s = sheet({ title: t('rc.btn'), size: 'sm', className: 'rec-sheet', body: '<div data-rec-body></div>', actions: [] });
  s.el.querySelector('.sheet-f')?.remove();
  // Option 1 (user, 2026-12-01): × keeps the recording exactly like Esc, the backdrop and a swipe do; deleting happens only from the call card
  const host = s.body.querySelector('[data-rec-body]'), hintOn = showLiveHint(local.get('rec-count', 0)); // the hint is for the first 10 recordings only
  function draw() {
    if (phase === 'listen') host.innerHTML = `<p class="rec-state"><span class="rec-dot"></span><span class="rec-word" aria-live="polite">${esc(t('rc.listening'))}</span><span class="rec-time" data-time aria-live="off">${clock()}</span></p><div class="rec-live" data-live aria-live="off">${esc(buffer)} <i>${esc(interim)}</i></div>${hintOn ? `<p class="hint">${esc(t('rc.liveHint'))}</p>` : ''}
      ${asking ? `<div class="rec-ask" data-ask role="alert"><b>${esc(t('rc.silence.q'))}</b><span class="rec-ask-a"><button type="button" class="btn primary small" data-ask-end>${esc(t('rc.silence.end'))}</button><button type="button" class="btn small" data-ask-go>${esc(t('rc.silence.go'))}</button></span></div>` : ''}${warned ? `<p class="note" data-cap-warn>${icon('info')}<span>${esc(t('rc.cap.warn'))}</span></p>` : ''}
      <button type="button" class="btn primary rec-stop" data-stop><span class="rec-sq" aria-hidden="true"></span>${esc(t('rc.stop'))}</button>`;
    else host.innerHTML = `<p class="note">${icon('info')}<span>${esc(phase === 'empty' ? t('rc.heard') : t('rc.err.' + errCode))}</span></p>
      <div class="nt-foot"><button type="button" class="btn" data-type>${esc(t('rc.type'))}</button><button type="button" class="btn primary" data-again>${esc(t('rc.again'))}</button></div>`;
  }
  let t0 = Date.now(), tick = null;
  const clock = () => { const sec = Math.floor((Date.now() - t0) / 1000); return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`; };
  /** Write what has been said so far to the device — as it is said, so a reload, a closed tab or a crash loses nothing. A take that has already moved on (processing, ready) is not touched: the words go to a new take. */
  function commit(spoken) {
    if (wordCount(spoken) < 2) return;
    if (id && getTake(id)?.state === 'recorded') { setTakeText(id, appendSpoken(base, spoken)); return; }
    id = addTake({ text: spoken, groupId, parentId })?.id; base = ''; if (id) liveRec.add(id);
    if (id) rec?.link?.({ take: id, group: groupId || '', trip: currentTripId() }); // a recovery joins the audio to these words
  }
  function begin() {
    t0 = Date.now(); clearInterval(tick); asking = false; warned = false; watch = createSilenceWatch(silenceTiming(), t0);
    tick = setInterval(() => { const el = host.querySelector('[data-time]'); if (el) el.textContent = clock(); if (phase === 'listen') for (const e of watch.tick(Date.now())) onSilence(e); }, 1000);
    phase = 'listen'; interim = ''; errCode = ''; buffer = ''; base = id ? (getTake(id)?.text || '') : base; draw();
    d = createDictation({ lang: LANG, onFinal: (x) => { watch?.heard(Date.now()); buffer = appendSpoken(buffer, x); interim = ''; commit(buffer); live(); }, onInterim: (x) => { if (x) { watch?.heard(Date.now()); interim = x; live(); } }, // an empty interim only means "the engine stopped": the grey words are kept
      onError: (c) => { if (c === 'network' && rec && recStarted && phase === 'listen') { const el = host.querySelector('[data-live]'); if (el) el.innerHTML = `<i>${esc(t('rc.audioOnly'))}</i>`; return; } /* no internet for the speech engine: the recording goes on and is processed when the network is back */ errCode = c; const heard = wordCount(appendSpoken(buffer, interim)) >= 2; if (heard || (rec && recStarted)) { finish(true); /* the dictation failed but the recording may have it all */ if (heard) toast(t('rc.err.' + (c === 'max' ? 'max' : 'failed'))); } else { clearInterval(tick); wl.release(); phase = 'error'; draw(); } } });
    d.start(); wl.acquire(); if (rec && !recStarted) { recStarted = true; rec.start(); } // the screen stays on while listening (the phone's timeout would stop the recognition)
  }
  const live = () => { const el = host.querySelector('[data-live]'); if (el) { el.innerHTML = `${esc(buffer)} <i>${esc(interim)}</i>`; el.scrollTop = el.scrollHeight; } };
  /** VM2: what the silence watch found. A question after ~20 s of silence (with a vibration), the end after ~60 s unanswered, a warning at 9:00 and the end at 10:00 — everything said is kept each time. */
  function onSilence(e) {
    if (phase !== 'listen') return;
    if (e === 'prompt') { asking = true; try { navigator.vibrate?.([200, 100, 200]); } catch { /* no vibration */ } draw(); }
    else if (e === 'giveup') { toast(t('rc.silence.done'), { ms: 5000 }); finish(true); }
    else if (e === 'warn') { warned = true; draw(); }
    else if (e === 'cap') { toast(t('rc.cap.end'), { ms: 6000 }); finish(true); }
  }
  async function finish(auto = false) { // 'Gotovo' (auto) → straight on to the notes; closing the sheet only saves the words. Everything said, grey words included, is on the device (read BEFORE the engine is stopped)
    if (phase === 'done' || phase === 'closing') return; // a second tap on Gotovo while the sheet closes
    const spoken = appendSpoken(buffer, interim); clearInterval(tick); d?.stop(); wl.release(); phase = 'closing';
    const clip = rec ? await rec.stop() : null, words = wordCount(spoken) >= 2;
    let key = null;
    if (clip && clip.ms >= 1500 && clip.blob.size > 2000) { const k = `clip_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`; if (await audioPut(k, clip.blob)) { key = k; try { clip.discard?.(); } catch { /* the parts are cleaned up later */ } } else { try { clip.failed?.(); } catch { /* ignore */ } } }
    if (!words && !key) { phase = errCode ? 'error' : 'empty'; recStarted = false; draw(); return; } // nothing usable: the error / 'I heard nothing' screen, and 'again' may start the recorder again
    local.set('rec-count', (Number(local.get('rec-count', 0)) || 0) + 1); // a finished recording counts toward the 10 that show the hint
    if (words) commit(spoken);
    if (key) { if (id && getTake(id)?.state === 'recorded') attachAudio(id, key); else id = addTake({ text: words ? spoken : '', groupId, parentId, audioId: key })?.id; }
    buffer = ''; interim = ''; phase = 'done';
    if (auto) { const tid = id; s.close(); if (tid) processAsked(tid); } // no 'Obradi', no word count: the notes are made right away
  }
  host.addEventListener('click', async (e) => {
    if (e.target.closest('[data-stop]')) { finish(true); return; }
    if (e.target.closest('[data-ask-end]')) { finish(true); return; }
    if (e.target.closest('[data-ask-go]')) { asking = false; watch?.answered(Date.now()); draw(); return; }
    if (e.target.closest('[data-again]')) { begin(); return; }
    if (e.target.closest('[data-type]')) { s.close(); callSummarySheet({ groupId }); return; }
  });
  if (takeId) liveRec.add(takeId);
  s.result.then(async () => { if (phase === 'listen') { try { await finish(); } catch { /* sheet already gone */ } if (id && getTake(id)?.state === 'recorded' && hasConsent() && geminiKey()) processAsked(id); /* closed by a swipe / Back: the words are processed now, not after 10 minutes */ } else if (phase !== 'done' && phase !== 'closing') rec?.abort(); clearInterval(tick); if (id) liveRec.delete(id); if (takeId) liveRec.delete(takeId); d?.abort(); wl.release(); document.removeEventListener('visibilitychange', away); removeEventListener('pagehide', hide); }); // closing while listening keeps what was said
  const hide = () => { if (phase === 'listen') { try { commit(appendSpoken(buffer, interim)); } catch { /* leaving */ } } d?.abort(); rec?.suspend?.(); wl.release(); }; // leaving the page: the recording stops but is kept for recovery (closing the sheet keeps it too)
  const away = () => { if (document.hidden && phase === 'listen') { try { commit(appendSpoken(buffer, interim)); } catch { /* leaving */ } } }; // the app went to the background mid-take: what was said so far is on the device
  document.addEventListener('visibilitychange', away);
  addEventListener('pagehide', hide, { once: true });
  begin();
}

// ---------------- when the app opens / comes back ----------------
/** The safeguard: what was recorded and not processed is processed when the app is opened, and again when it comes back to the front. Never loses a take. */
const MINUTE_MS = 60000;
export function startTakes() {
  const run = (opened, online = false) => { if (hasConsent() && geminiKey()) resumeTakes({ ...deps(), busy: (id) => liveRec.has(id) }, { opened, online }); };
  setTimeout(() => run(true), 2500);
  sweepTrashed(); // a discard whose 5 s ran out while the app was closed
  setTimeout(() => { sweepClips().catch(() => {}); }, 6000); // clips no take points to (and week-old unprocessed ones) are cleaned up
  addEventListener('online', () => run(false, true)); // back online: the offline ones retry at once
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { run(false); redraw(); } }); // a run that finished while the page was hidden shows its end state at once
  setInterval(() => { // elapsed seconds on a processing row; the 'Prekini' link appears by itself
    let stuck = false;
    const shown = (sel) => [...document.querySelectorAll(sel)].filter((el) => !el.closest('[hidden]')); // a screen that is only hidden is not redrawn, so it must not keep the ticker busy
    for (const el of shown('[data-elapsed]')) { const s = Math.round((Date.now() - Number(el.dataset.since)) / 1000); el.textContent = t('rc.row.secs', { s }); if (s >= STUCK_S && !el.closest('.rec-row, .rt-card')?.querySelector('[data-take-act=cancel]')) stuck = true; }
    for (const el of shown('[data-proc]')) { const sec = Math.round((Date.now() - Number(el.closest('.rec-row, .rt-card')?.querySelector('[data-elapsed]')?.dataset.since || Date.now())) / 1000); if (sec >= SLOW_S && el.textContent !== t('rc.row.slow')) stuck = true; }
    if (stuck) { redraw(); window.dispatchEvent(new Event('toma-takes')); } // Reci Tomi draws its own feed: it redraws on the same event
  }, 1000);
  setInterval(() => run(false), MINUTE_MS);
}
