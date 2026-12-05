// Podešavanja — language, appearance, Google Drive connection, team (placeholder), app (install, updates, data).
import { navApp, setNavApp, platform } from '../nav.js';
import { all, local, currentUser, setCurrentUser, demoMode, setDemo, deviceId } from '../store.js';
import { t, tn, getLang, setLang } from '../i18n.js';
import { busyRun, esc, icon, seg, onSeg, sheet, toast, confirmSheet, layout, modKey, coarse } from '../ui.js';
import { authState, onAuth, connect, disconnect } from '../auth.js';
import { syncStatus, syncInfo, onSync, syncNow, adoptAccount } from '../sync.js';
import { clearSampleFolder } from '../syncwire.js';
import { isStandalone, isIOS, canPromptInstall, promptInstall, onInstallChange, inAppBrowser } from '../install.js';
import { APP_VERSION } from '../version.js';
import { seedAll } from '../demo.js';
import { resetPrimer } from '../primer.js';
import { applyTheme, showShortcuts } from '../shell.js';
import { checkForUpdate } from '../update.js';
import { pending, enqueue, userEmail, shareApp, qrSvg, feedbackReady } from '../feedback.js';
import { buildReport } from '../diag.js';
import { APP_URL } from '../config.js';
import { geminiKey, geminiModel, setGemini, testKey, checkKey, listModels, lastModel, usageToday, quotaResetAt, geminiSyncKey, setGeminiSync, exhaustedModels, FALLBACK_MODELS, AUTO, modelNotice, clearModelNotice } from '../gemini.js';
import { local as ls } from '../store.js';
import { explainGemini } from '../gemexplain.js';
const modelList = () => ls.get('gemini-models', null)?.list || FALLBACK_MODELS; // never an empty dropdown; the key's own list replaces it
/** Withdrawn / never-given consent means TOMA makes NO request to Google's AI (not even a key check or the model list): the ticked box in the form counts as giving it, like saving does. */
function noConsent(f) {
  if (hasConsent()) return false;
  if (f?.elements.consent?.checked) { giveConsent(); return false; }
  toast(t('set.gemNeedConsentCall'), { kind: 'bad', ms: 6000 }); return true;
}

export const gemErr = (e, ctx = '') => t('gem.e.' + (e?.code === 'cut' && ctx === 'import' ? 'cutImport' : (e?.code || 'server')), { time: e?.resetAt ? new Date(e.resetAt).toLocaleTimeString(getLang() === 'en' ? 'en-GB' : 'sr-Latn', { hour: '2-digit', minute: '2-digit' }) : '' });
import { playIntro, acronymHTML } from '../intro.js';
import { startTour } from '../tour.js';
import { tryPrimer } from '../primer.js';
import { connectPage, connectSheet, connectStart } from './connectui.js';
import { STEPS, STEP_KEYS, textSize, setTextSize } from '../textsize.js';
import { WHATS_NEW } from '../whatsnew.js';
import { privacyBody, privacyWire } from './privacy.js';
import { hasConsent, giveConsent, withdrawChannel } from '../consent.js';
import { betterSpeechOn, setBetterSpeech } from '../audio.js';
import { keepOn, setKeep, queued } from '../recs.js';
import { geminiConsentSheet } from './gemconsent.js';
import { notifyOn, setNotify } from './recui.js';

let root, hooked = false;
const view = {
  id: 'podesavanja',
  mount(el) {
    root = el;
    el.addEventListener('click', onClick);
    onSeg(el, 'lang', (v) => setLang(v));
    onSeg(el, 'theme', (v) => { local.set('theme', v); applyTheme(); });
    onSeg(el, 'intro', (v) => local.set('intro', v === 'on'));
    onSeg(el, 'gemconsent', (v) => { if (v === 'off') { withdrawChannel(); view.render(); } else geminiConsentSheet().then(() => view.render()); }); // the switch always shows what is stored (Cancel leaves it off)
    onSeg(el, 'keeprec', (v) => { setKeep(v === 'on'); view.render(); });
    onSeg(el, 'betterspeech', (v) => { setBetterSpeech(v === 'on'); view.render(); });
    onSeg(el, 'notify', (v) => { setNotify(v === 'on').then(() => view.render()); });
    onSeg(el, 'gemsync', (v) => { setGeminiSync(v === 'on'); dispatchEvent(new Event('toma-gemini')); });
    onSeg(el, 'demo', async (v) => {
      const on = v === 'on';
      if (on === demoMode()) return;
      if (!(await confirmSheet({ title: t(on ? 'demo.onTitle' : 'demo.offTitle'), text: t(on ? 'demo.onText' : 'demo.offText'), ok: t(on ? 'demo.onOk' : 'demo.offOk') }))) { view.render(); return; }
      if (on) { try { await clearSampleFolder(); } catch { /* the local reset happens anyway */ } }
      await setDemo(on, seedAll);
      location.hash = '#/pregled'; location.reload();
    });
    // a typed key never lingers in a field the browser could read when the route changes: back to the saved display (or empty) on leaving
    const forgetTyped = () => root?.querySelectorAll('[data-key]').forEach((i) => { i.value = geminiKey() ? '••••••••' + geminiKey().slice(-4) : ''; });
    if (!globalThis.__tomaSetWired) { globalThis.__tomaSetWired = true; addEventListener('hashchange', () => forgetTyped()); addEventListener('pagehide', () => forgetTyped()); document.addEventListener('visibilitychange', () => { if (document.hidden) forgetTyped(); }); } // once (not again on a language switch); root is module-level so the first closure still sees the current one
    el.addEventListener('submit', (e) => {
      if (!e.target.matches('[data-gem-form]')) return;
      e.preventDefault();
      const f = e.target, k = f.querySelector('[data-key]').value.trim();
      if (k && !k.startsWith('••') && !hasConsent() && !f.elements.consent?.checked) { toast(t('set.gemNeedConsent'), { kind: 'bad' }); return; } // saving a key needs the ONE consent
      if (f.elements.consent?.checked) giveConsent();
      setGemini(k.startsWith('••') ? geminiKey() : k, f.elements.model.value); clearModelNotice();
      dispatchEvent(new Event('toma-gemini'));
      toast(t(geminiKey() ? 'set.gemSaved' : 'set.gemRemoved')); view.render();
      if (hasConsent() && geminiKey() && !ls.get('gemini-models', null)?.list?.length) listModels().then(() => view.render(), () => {});
    });
    onSeg(el, 'ts', (v) => { setTextSize(v === 'system' ? 'system' : Number(v)); view.render(); });
    el.addEventListener('change', (e) => { if (e.target.matches('[data-navapp]')) { setNavApp(e.target.value); toast(t('common.saved')); } });
    if (!hooked) { hooked = true; onAuth(() => view.render()); onInstallChange(() => view.render()); onSync(() => { if (!root) return; if (view.sub === 'main') { view.render(); return; } const c = root.querySelector('[data-sync-card]'); if (c) c.outerHTML = syncCard(); }); }
  },
  show(params) { this.sub = { 'o-aplikaciji': 'about', gemini: 'gemini', 'povratne-informacije': 'feedback', 'podaci-i-privatnost': 'privacy', 'izgled-i-jezik': 'look', napredno: 'adv', 'google-drive': 'drive', povezivanja: 'conn' }[params?.[0]] || 'main'; this.render(); /* the page was just rebuilt: its scroll area is new and already at the top (no forced layout here) */ },
  layoutChanged() { this.render(); },
  render() {
    if (!root) return;
    const a = authState(), s = syncStatus(), me = currentUser();
    if (this.sub === 'about') { root.innerHTML = aboutPage(); return; }
    if (this.sub === 'conn') { root.innerHTML = connectPage(); connectStart(root); return; }
    if (this.sub === 'gemini') { root.innerHTML = geminiPage(); if (hasConsent() && geminiKey() && !ls.get('gemini-models', null)?.list?.length) listModels().then(() => { if (this.sub === 'gemini') view.render(); }, () => {}); return; } /* consent withdrawn = no request to Google at all, not even the model list */
    if (this.sub === 'feedback') { root.innerHTML = feedbackPage(); return; }
    if (this.sub === 'look') { root.innerHTML = lookPage(); return; }
    if (this.sub === 'adv') { root.innerHTML = advPage(); return; }
    if (this.sub === 'drive') { root.innerHTML = drivePage(a, me); return; }
    if (this.sub === 'privacy') { root.innerHTML = `${subHead(t('pv.title'), t('pv.sub'))}<div class="pane-scroll page narrow">${privacyBody()}</div>`; privacyWire(root, () => view.render()); return; }
    root.innerHTML = mainPage(a, s, me);
  },
};
export default view;

// ---------------- Settings: the calm first screen (user, 2026-11-30: never too busy) ----------------
// A row = icon · label · value · chevron, rows live in a grouped list (.set-group). Choices open their own page.
const chev = () => icon('chevR', 'dim');
const setRow = ({ href, act, ic, label, value = '', hint = '', cls = '', extra = '', sub = '' }) => {
  const inner = `<span class="set-ic">${ic}</span><div class="set-t"><b>${esc(label)}</b>${hint ? `<small>${esc(hint)}</small>` : ''}</div>${extra}${value ? `<span class="set-v">${esc(value)}</span>` : ''}${href || act ? chev() : ''}`;
  return href ? `<a class="set-row btnrow ${cls}" href="${href}" ${sub ? `data-sub="${sub}"` : ''}>${inner}</a>` : act ? `<button type="button" class="set-row btnrow ${cls}" data-act="${act}">${inner}</button>` : `<div class="set-row ${cls}">${inner}</div>`;
};
const needsAttention = (a, st) => a.needsReconnect || ['reconnect', 'account', 'error', 'update'].includes(st);
function driveRow(a, s) {
  if (!a.connected) {
    return `<div class="set-row drive-row off"><span class="set-ic">${icon('drive')}</span><div class="set-t"><b>${esc(t('set.drive'))}</b><small>${esc(t('set.onlyHere'))}</small></div><button type="button" class="btn primary" data-act="connect" ${a.busy ? 'disabled' : ''}>${esc(a.busy ? t('set.drive.connecting') : t('set.drive.connectShort'))}</button></div>`;
  }
  if (a.needsReconnect) return `<div class="set-row drive-row"><span class="set-ic">${icon('drive')}</span><div class="set-t"><b>${esc(t('set.drive'))}</b><small>${esc(t('set.drive.reconnect'))}</small></div><button type="button" class="btn primary" data-act="connect">${esc(t('set.drive.reconnectBtn'))}</button></div>`; // one tap to reconnect, never a popup by itself
  const value = t('sync.' + s);
  return setRow({ href: '#/podesavanja/google-drive', ic: icon('drive'), label: t('set.drive'), value, hint: a.email || a.name || '', cls: 'drive-row' });
}
function profileRow(me) {
  const pic = me.photo, initials = me.name.split(' ').map((x) => x[0]).join('').slice(0, 2);
  const agency = all('plan')[0]?.agency || '';
  return `<button type="button" class="set-row btnrow set-me" data-act="myname">${pic ? `<img class="avatar lg me-photo" src="${esc(pic)}" alt="" width="52" height="52">` : `<span class="avatar lg me">${esc(initials)}</span>`}<div class="set-t"><b>${esc(me.name)}</b><small>${esc([t('role.' + me.role), agency].filter(Boolean).join(' · '))}</small></div>${chev()}</button>`;
}
function mainPage(a, s, me) {
  const st = syncInfo().status;
  return `
      <header class="vh"><a class="icon-btn back" href="#/pregled" aria-label="${esc(t('nav.home'))}">${icon('chevL')}</a><div class="vh-t"><h1>${esc(t('nav.settings'))}</h1></div></header>
      <div class="pane-scroll page narrow">
        ${a.connected && needsAttention(a, st) ? `<section class="set-sec">${syncCard()}</section>` : ''}
        <section class="set-sec"><div class="set-group">${driveRow(a, st)}</div></section>
        <section class="set-sec"><div class="set-group">
          ${profileRow(me)}
          ${setRow({ href: '#/podesavanja/izgled-i-jezik', ic: icon('sun'), label: t('set.lookRow'), value: `${getLang() === 'en' ? 'English' : 'Srpski'} · ${t('set.theme.' + local.get('theme', 'system'))}` })}
        </div></section>
        <section class="set-sec"><div class="set-group">
          ${setRow({ href: '#/podaci', ic: icon('data'), label: t('set.dataRow') })}
          ${setRow({ href: '#/podesavanja/gemini', ic: icon('spark'), sub: 'gemini', label: t('set.assistant'), value: geminiKey() ? t('set.assistantOn') : t('set.assistantOff') })}
          ${setRow({ href: '#/podesavanja/podaci-i-privatnost', ic: icon('shield'), sub: 'privacy', label: t('pv.title') })}
          ${setRow({ href: '#/podesavanja/napredno', ic: icon('sliders'), label: t('set.advRow') })}
        </div></section>
        <section class="set-sec"><div class="set-group">
          ${setRow({ href: '#/kako-radi', ic: icon('list'), label: t('how.row'), hint: t('how.rowSub') })}
          ${setRow({ act: 'tour', ic: icon('play'), label: t('tour.title'), hint: t('tour.offerSub') })}
          ${setRow({ href: '#/podesavanja/povezivanja', ic: icon('link'), label: t('cn.row'), hint: t('cn.rowSub') })}
        </div></section>
        <section class="set-sec"><div class="set-group">
          ${setRow({ href: '#/podesavanja/povratne-informacije', ic: icon('chat'), sub: 'feedback', label: t('set.fbRow'), extra: pending() ? `<span class="tag warn">${esc(tn('fb.waiting', pending()))}</span>` : '' })}
          <a class="set-row btnrow about-link" href="#/podesavanja/o-aplikaciji"><img src="icons/icon.svg" alt="" width="38" height="38"><div class="set-t"><b>${esc(t('about.title'))}</b></div><span class="set-v">v${esc(APP_VERSION)}</span>${chev()}</a>
        </div></section>
        <footer class="set-foot"><a href="privacy.html?lang=${getLang()}" data-privacy-foot>${esc(t('set.privacy'))}</a><span>·</span><span>TOMA v${esc(APP_VERSION)}</span><span>·</span><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a></footer>
      </div>`;
}
function lookPage() {
  return `${subHead(t('set.lookRow'), '')}
      <div class="pane-scroll page narrow">
        <section class="set-sec"><div class="set-group">
          <div class="set-row"><span class="set-ic">${icon('globe')}</span><div class="set-t"><b>${esc(t('set.language'))}</b></div>${seg('lang', [['sr', 'Srpski'], ['en', 'English']], getLang())}</div>
          <div class="set-row"><span class="set-ic">${icon('sun')}</span><div class="set-t"><b>${esc(t('set.theme'))}</b></div>${seg('theme', [['system', t('set.theme.system'), 'monitor'], ['light', t('set.theme.light'), 'sun'], ['dark', t('set.theme.dark'), 'moon']], local.get('theme', 'system'))}</div>
          <div class="set-row"><span class="set-ic">${icon('text')}</span><div class="set-t"><b>${esc(t('set.ts'))}</b><small>${esc(coarse() ? t('set.tsHintTouch') : t('set.tsHint'))}</small></div>${tsSeg()}</div>
        </div></section>
      </div>`;
}
function advPage() {
  const nav = [['', t('nav.default.' + platform())], ['google', 'Google Maps'], ['waze', 'Waze'], ...(platform() === 'ios' ? [['apple', t('nav.app.apple')]] : [])];
  return `${subHead(t('set.advRow'), t('set.advSub'))}
      <div class="pane-scroll page narrow">
        <section class="set-sec"><div class="set-group">
          <div class="set-row demo-row"><span class="set-ic">${icon('star')}</span><div class="set-t"><b>${esc(t('demo.title'))}</b><small>${esc(t('demo.hint'))}</small></div>${seg('demo', [['on', t('set.on')], ['off', t('set.off')]], demoMode() ? 'on' : 'off')}</div>
          <div class="set-row"><span class="set-ic">${icon('clock')}</span><div class="set-t"><b>${esc(t('rp.title'))}</b><small>${esc(t('rp.rowHint'))}</small></div><button type="button" class="btn small" data-act="restorePoints">${esc(t('rp.open'))}</button></div>
          ${demoMode() ? `<div class="set-row"><span class="set-ic">${icon('undo')}</span><div class="set-t"><b>${esc(t('ex.reset'))}</b><small>${esc(t('ex.resetHint'))}</small></div><button type="button" class="btn small" data-act="primerReset">${esc(t('ex.resetOk'))}</button></div>` : ''}
          <div class="set-row"><span class="set-ic">${icon('map')}</span><div class="set-t"><b>${esc(t('nav.setting'))}</b><small>${esc(t('nav.settingHint'))}</small></div><select data-navapp aria-label="${esc(t('nav.setting'))}">${nav.map(([v, l]) => `<option value="${v}" ${navApp() === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
          <div class="set-row"><span class="set-ic">${icon('mic')}</span><div class="set-t"><b>${esc(t('set.betterSpeech'))}</b><small>${esc(t('set.betterSpeechHint'))}</small></div>${seg('betterspeech', [['on', t('set.on')], ['off', t('set.off')]], betterSpeechOn() ? 'on' : 'off')}</div>
          <div class="set-row"><span class="set-ic">${icon('cloud')}</span><div class="set-t"><b>${esc(t('set.keepRec'))}</b><small>${esc(t('set.keepRecHint') + (queued().length ? ' ' + t('set.keepRecN', { n: queued().length }) : ''))}</small></div>${seg('keeprec', [['on', t('set.on')], ['off', t('set.off')]], keepOn() ? 'on' : 'off')}</div>
        </div></section>
      </div>`;
}
function drivePage(a, me) {
  return `${subHead(t('set.drive'), t('set.driveSub'))}
      <div class="pane-scroll page narrow">
        <section class="set-sec">
          <div class="drive-card ${a.connected ? 'on' : ''}">
            <span class="set-ic big">${icon('drive')}</span>
            <div class="set-t"><b>${esc(a.connected ? t('set.drive.connected') : t('set.drive.off'))}</b>
              <small>${esc(a.connected ? (a.email || a.name || '') : t('set.drive.offHint'))}</small>
              ${a.connected ? `<span class="tag ${a.needsReconnect ? 'bad' : 'soft'}">${icon(a.needsReconnect ? 'warn' : 'lock')}${esc(a.needsReconnect ? t('set.drive.reconnect') : a.longAccess ? t('set.drive.stays') : t('set.drive.short'))}</span>` : ''}</div>
            <div class="set-a">${a.connected
              ? `${a.needsReconnect ? `<button type="button" class="btn primary" data-act="connect">${esc(t('set.drive.reconnectBtn'))}</button>` : ''}<button type="button" class="btn ghost" data-act="disconnect">${icon('logout')}<span>${esc(t('set.drive.disconnect'))}</span></button>`
              : `<button type="button" class="btn primary" data-act="connect" ${a.busy ? 'disabled' : ''}>${icon('drive')}<span>${esc(a.busy ? t('set.drive.connecting') : t('set.drive.connect'))}</span></button>`}</div>
          </div>
          ${syncCard()}
        </section>
      </div>`;
}
function nameSheet() {
  const me = currentUser();
  const save = (sh) => {
    const input = sh.body.querySelector('[data-myname-in]'), n = input.value.trim();
    if (!n) { input.focus(); return false; } // an empty name is not saved; the sheet stays
    setCurrentUser({ ...currentUser(), name: n }); toast(t('common.saved')); view.render();
  };
  const sh = sheet({ title: t('set.myNameShort'), sub: t('set.myName'), size: 'sm', body: `<form data-myname-form data-own><label class="fld"><span>${esc(t('set.myNameShort'))}</span><input data-myname-in value="${esc(me.name)}" autocomplete="name"></label></form>`,
    actions: [{ label: t('common.cancel') }, { label: t('common.save'), kind: 'primary', onClick: save }] });
  const form = sh.body.querySelector('[data-myname-form]');
  form.addEventListener('submit', (e) => { e.preventDefault(); if (save(sh) !== false) sh.close(); });
  setTimeout(() => sh.body.querySelector('[data-myname-in]')?.focus(), 60);
}

// ---------------- Settings → Gemini ----------------
function subHead(title, sub) {
  return `<header class="vh"><a class="icon-btn back" href="#/podesavanja" aria-label="${esc(t('nav.settings'))}">${icon('chevL')}</a><div class="vh-t"><h1>${esc(title)}</h1><p class="sub">${esc(sub)}</p></div></header>`;
}
function geminiPage() {
  return `${subHead(t('set.gem'), t('set.gemSub'))}
      <div class="pane-scroll page narrow">
        <section class="set-sec">
          <div class="drive-card ${geminiKey() ? 'on' : ''}"><span class="set-ic big">${icon('spark')}</span><div class="set-t"><b>${esc(geminiKey() ? t('set.gemOn') : t('set.gemOff'))}</b><small>${esc(geminiKey() && lastModel() ? t('set.gemWorks', { m: lastModel() }) : t('set.gemHint'))}</small></div></div>
          <form class="gem-form" data-gem-form autocomplete="off">
            <label class="fld"><span>${esc(t('set.gemKey'))}</span><input data-key type="text" class="secret" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="AIza…" value="${geminiKey() ? '••••••••' + esc(geminiKey().slice(-4)) : ''}"></label>
            ${geminiModel() !== AUTO ? `<p class="note" data-pinned>${icon('info')} <span>${esc(t('set.gemPinned', { m: geminiModel() }))}</span> <button type="button" class="link" data-act="modelAuto">${esc(t('set.gemBackAuto'))}</button></p>` : ''}
            <details class="gem-adv" data-adv ${geminiModel() !== AUTO ? 'open' : ''}><summary>${esc(t('set.gemAdv'))}</summary>
            <label class="fld"><span>${esc(t('set.gemModel'))}</span><span class="gem-model"><select name="model">${[AUTO, ...modelList()].map((m) => `<option value="${esc(m)}" ${m === geminiModel() ? 'selected' : ''}>${esc(m === AUTO ? t('set.gemAuto') : m)}</option>`).join('')}</select><button type="button" class="icon-btn" data-act="gemModels" title="${esc(t('set.gemRefresh'))}" aria-label="${esc(t('set.gemRefresh'))}" ${geminiKey() ? '' : 'disabled'}>${icon('refresh')}</button></span></label>
            </details>
            ${hasConsent() ? '' : `<label class="gc-ck"><input type="checkbox" name="consent"><span>${esc(t('gc.ck'))} · <a href="privacy.html?lang=${getLang()}" target="_blank" rel="noopener">${esc(t('gc.policy'))}</a></span></label>`}
            <div class="gem-a"><button type="submit" class="btn primary">${esc(t('common.save'))}</button><button type="button" class="btn" data-act="gemTest">${esc(t('set.gemTest'))}</button>${geminiKey() ? `<button type="button" class="btn ghost" data-act="gemProbe">${esc(t('set.gemProbe'))}</button>` : ''}${geminiKey() ? `<button type="button" class="btn ghost" data-act="gemRemove">${esc(t('set.gemRemove'))}</button>` : ''}<a class="link" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">${icon('link')} ${esc(t('set.gemGet'))}</a></div>
          </form>
          <div class="set-row"><span class="set-ic">${icon('cloud')}</span><div class="set-t"><b>${esc(t('set.gemSync'))}</b><small>${esc(t('set.gemSyncHint'))}</small></div>${seg('gemsync', [['on', t('set.on')], ['off', t('set.off')]], geminiSyncKey() ? 'on' : 'off')}</div>
          <div class="set-row"><span class="set-ic">${icon('shield')}</span><div class="set-t"><b>${esc(t('set.gemConsent'))}</b><small>${esc(t('set.gemConsentHint'))}</small></div>${seg('gemconsent', [['on', t('set.on')], ['off', t('set.off')]], hasConsent() ? 'on' : 'off')}</div>
          <div class="set-row"><span class="set-ic">${icon('chat')}</span><div class="set-t"><b>${esc(t('rc.notify'))}</b><small>${esc(t('rc.notifyHint'))}</small></div>${seg('notify', [['on', t('set.on')], ['off', t('set.off')]], notifyOn() ? 'on' : 'off')}</div>
          ${local.get('gemini-quota', 0) ? `<p class="gem-usage" data-gem-free>${icon('info')}<span>${esc(t('set.gemFreeLimit'))}</span></p>` : ''}
          ${geminiKey() ? `<p class="gem-usage">${icon('clock')}<span>${esc(t('set.gemUsage', { n: usageToday(), time: new Date(quotaResetAt()).toLocaleTimeString(getLang() === 'en' ? 'en-GB' : 'sr-Latn', { hour: '2-digit', minute: '2-digit' }) }))}</span></p>` : ''}
          ${exhaustedModels().length ? `<p class="gem-usage">${icon('clock')}<span>${esc(t('set.gemPaused', { m: exhaustedModels().join(', ') }))}</span></p>` : ''}
          ${modelNotice() ? `<p class="note warn" data-model-gone>${icon('warn')} ${esc(t('set.modelGone', { m: modelNotice().from }))}</p>` : ''}
          <p class="note">${icon('info')} ${esc(t('set.gemFree'))}</p>
        </section>
      </div>`;
}

// ---------------- Settings → Povratne informacije ----------------
function feedbackPage() {
  const n = pending();
  return `${subHead(t('fb.title'), t('fb.sub'))}
      <div class="pane-scroll page narrow">
        <section class="set-sec">
          <button type="button" class="fb-card" data-act="fbSend"><span class="fb-ic">${icon('chat')}</span><div><b>${esc(t('fb.send'))}</b><small>${esc(t('fb.sendHint'))}</small></div>${icon('chevR', 'dim')}</button>
          <button type="button" class="fb-card" data-act="fbDiag"><span class="fb-ic">${icon('rules')}</span><div><b>${esc(t('fb.diag'))}</b><small>${esc(t('fb.diagHint'))}</small></div>${icon('chevR', 'dim')}</button>
          <button type="button" class="fb-card" data-act="fbShare"><span class="fb-ic">${icon('upload')}</span><div><b>${esc(t('fb.share'))}</b><small>${esc(t('fb.shareHint'))}</small></div>${icon('chevR', 'dim')}</button>
          ${n ? `<p class="note">${icon('info')} ${esc(tn('fb.queued', n))}</p>` : ''}
          <p class="hint fb-privacy">${icon('shield')} ${esc(t('fb.privacy'))} <a href="privacy.html?lang=${getLang()}">${esc(t('set.privacy'))}</a></p>
        </section>
      </div>`;
}

// ---------------- sync status (Drive section) — refreshed on its own when the status changes ----------------
export function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  return m < 1 ? t('sync.justNow') : m < 60 ? t('sync.minAgo', { n: m }) : m < 1440 ? t('sync.hAgo', { n: Math.round(m / 60) }) : t('sync.dAgo', { n: Math.round(m / 1440) });
}
function syncCard() {
  const i = syncInfo(), st = i.status;
  const reason = st === 'synced' ? t('sync.r.synced', { when: ago(i.at) }) : st === 'pending' ? (i.at ? t('sync.r.pending', { n: i.pending }) : t('sync.r.first'))
    : st === 'error' && i.reason === 'rate' ? t('sync.r.rate', { time: new Date(i.until || Date.now()).toLocaleTimeString(getLang() === 'sr' ? 'sr-Latn' : 'en', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) })
    : st === 'error' ? t('sync.r.' + (i.reason || 'failed')) + (i.detail && ['forbidden', 'scope', 'failed'].includes(i.reason) ? ` (${i.detail})` : '') : st === 'reconnect' ? t('sync.r.auth') : st === 'account' ? t('sync.r.account', { email: i.reason || '?', saved: i.savedEmail || '?' })
    : t('sync.r.' + st);
  const ic = { synced: 'check', syncing: 'refresh', pending: 'cloud', offline: 'cloud', error: 'warn', reconnect: 'warn', account: 'warn', update: 'download', demo: 'star', off: 'lock' }[st] || 'cloud';
  const act = st === 'account' ? `<button type="button" class="btn small primary" data-act="syncAdopt">${esc(t('sync.useThis'))}</button>`
    : st === 'update' ? `<button type="button" class="btn small primary" data-act="update">${esc(t('sync.updateBtn'))}</button>`
    : ['synced', 'pending', 'error', 'syncing'].includes(st) ? `<button type="button" class="btn small" data-act="syncNow" ${i.busy ? 'disabled' : ''}>${icon('refresh')}<span>${esc(t('sync.now'))}</span></button>` : '';
  const devs = st === 'off' || st === 'demo' ? [] : (i.devices || []).slice().sort((a, b) => b.at - a.at);
  const me = deviceId();
  return `<div class="sync-card st-${st}" data-sync-card data-status="${st}">
      <div class="sync-head"><span class="sync-ic">${icon(ic)}</span><div class="set-t"><b>${esc(demoMode() && ['synced', 'pending', 'syncing'].includes(st) ? t('sync.sampleOn') : t('sync.' + st))}</b><small>${esc(reason)}</small></div>${act}</div>
      ${devs.length ? `<div class="sync-devs"><h3>${esc(t('sync.devices'))}</h3><ul>${devs.map((d) => `<li class="${d.dev === me ? 'me' : ''}"><span>${icon(/iPhone|Android|iPad/.test(d.label) ? 'mobile' : 'laptop')}</span><b>${esc(d.label || d.dev)}</b><small>${esc(d.dev === me ? t('sync.thisDevice') : t('sync.seen', { when: ago(d.at) }))}</small></li>`).join('')}</ul></div>` : ''}
      ${i.folders > 1 ? `<p class="hint" data-folders-note>${esc(t('sync.merged', { n: i.folders, name: demoMode() ? 'TOMA – Primer' : 'TOMA' }))}</p>` : ''}
      <p class="sync-what">${esc(t(demoMode() ? 'sync.sampleWhat' : 'sync.what'))}</p>
    </div>`;
}

// ---------------- Settings → O aplikaciji (everything that is not a setting) ----------------
// guard:about {
function aboutPage() {
  return `
      <header class="vh"><a class="icon-btn back" href="#/podesavanja" aria-label="${esc(t('nav.settings'))}">${icon('chevL')}</a><div class="vh-t"><h1>${esc(t('about.title'))}</h1><p class="sub">TOMA · v${esc(APP_VERSION)}</p></div></header>
      <div class="pane-scroll page narrow">
        <section class="set-sec about">
          <div class="about-hero">
            <button type="button" class="about-ico" data-act="intro" aria-label="${esc(t('about.replay'))}"><img src="icons/icon.svg" alt="" width="84" height="84"></button>
            <div class="about-id">
              <b class="about-name">TOMA</b>
              <p class="about-acr">${acronymHTML((w) => w, 2)}</p>
              <div class="about-meta"><span class="about-ver">v${esc(APP_VERSION)}</span><span class="about-stage">${esc(t('about.stage'))}</span></div>
            </div>
            <p class="about-lead">${esc(t('about.lead'))}</p>
            <small class="about-hint">${icon('play')}${esc(t('about.hint'))}</small>
          </div>
          <div class="about-feats">${[['users', 'groups', 'grupe'], ['route', 'routes', 'rute'], ['bed', 'rooms', 'sobe'], ['data', 'data', 'podaci']].map(([ic, k, href]) => `<a class="about-feat" href="#/${href}"><span class="set-ic">${icon(ic)}</span><b>${esc(t('about.f.' + k))}</b><small>${esc(t('about.f.' + k + 'D'))}</small></a>`).join('')}</div>
          <ul class="about-facts">${[['cloud', 'offline'], ['lock', 'local'], ['globe', 'langs']].map(([ic, k]) => `<li>${icon(ic)}<span>${esc(t('about.' + k))}</span></li>`).join('')}</ul>
          <button type="button" class="set-row btnrow" data-act="tour"><span class="set-ic">${icon('play')}</span><div class="set-t"><b>${esc(t('tour.title'))}</b><small>${esc(t('tour.offerSub'))}</small></div>${icon('chevR', 'dim')}</button>
          <button type="button" class="set-row btnrow" data-act="whatsnew"><span class="set-ic">${icon('spark')}</span><div class="set-t"><b>${esc(t('about.wn', { v: WHATS_NEW[0].v }))}</b><small>${esc(t(WHATS_NEW[0].items[0]))}…</small></div>${icon('chevR', 'dim')}</button>
        </section>
        <section class="set-sec"><div class="set-group"><button type="button" class="set-row btnrow" data-act="primer"><span class="set-ic">${icon('star')}</span><div class="set-t"><b>${esc(t('ex.try'))}</b><small>${esc(t('ex.trySub'))}</small></div>${icon('chevR', 'dim')}</button></div></section>

        <section class="set-sec"><h2>${esc(t('set.app'))}</h2>
          ${isStandalone() ? `<div class="set-row"><span class="set-ic">${icon('check')}</span><div class="set-t"><b>${esc(t('set.installed'))}</b><small>${esc(t('set.installedHint'))}</small></div></div>`
            : `<button type="button" class="set-row btnrow" data-act="install"><span class="set-ic">${icon('download')}</span><div class="set-t"><b>${esc(t('set.install'))}</b><small>${esc(inAppBrowser() ? t('install.inApp') : isIOS() ? t('set.installIos') : t('set.installHint'))}</small></div>${icon('chevR', 'dim')}</button>`}
          <button type="button" class="set-row btnrow" data-act="update"><span class="set-ic">${icon('refresh')}</span><div class="set-t"><b>${esc(t('set.update'))}</b><small>${esc(t('set.version', { v: APP_VERSION }))}</small></div>${icon('chevR', 'dim')}</button>
          ${layout() === 'desktop' ? `<div class="set-row quiet" data-intro-row><span class="set-ic">${icon('play')}</span><div class="set-t"><b>${esc(t('set.intro'))}</b><small>${esc(t('set.introHint'))}</small></div>${seg('intro', [['on', t('set.on')], ['off', t('set.off')]], local.get('intro', true) === false ? 'off' : 'on')}</div>` : ''}
          ${layout() === 'phone' ? '' : `<button type="button" class="set-row btnrow" data-act="keys"><span class="set-ic">${icon('keyboard')}</span><div class="set-t"><b>${esc(t('set.shortcuts'))}</b><small>${esc(t('set.shortcutsHint', { mod: modKey() }))}</small></div>${icon('chevR', 'dim')}</button>`}
          <a class="set-row btnrow" href="privacy.html?lang=${getLang()}" data-privacy><span class="set-ic">${icon('shield')}</span><div class="set-t"><b>${esc(t('set.privacy'))}</b><small>${esc(t('set.privacyHint'))}</small></div>${icon('chevR', 'dim')}</a>
        </section>
        <section class="set-sec"><h2>${esc(t('about.roles'))}</h2>
          <div class="roles">${['planner', 'coordinator', 'guide', 'driver'].map((r) => `<div><b>${esc(t('role.' + r))}</b><small>${esc(t('role.' + r + '.d'))}</small></div>`).join('')}</div>
        </section>
          <p class="about-credits">${esc(t('about.credits'))} · <a href="img/CREDITS.md" target="_blank" rel="noopener" data-photo-credits>${esc(t('about.photos'))}</a> · <a href="privacy.html?lang=${getLang()}">${esc(t('set.privacy'))}</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a></p>

      </div>`;
}
// } guard:about

function tsSeg() {
  const cur = String(textSize());
  const opts = [['system', t('set.ts.system'), '']].concat(STEPS.map((v, i) => [String(v), 'A', t(STEP_KEYS[i]), 12 + i * 2.5]));
  return `<div class="seg ts-seg" role="radiogroup" data-seg="ts" aria-label="${esc(t('set.ts'))}">${opts.map(([v, label, name, px]) => `<button type="button" role="radio" aria-checked="${v === cur}" class="${v === cur ? 'on' : ''}" data-v="${v}"${name ? ` aria-label="${esc(name)}" title="${esc(name)}"` : ''}>${px ? `<span style="font-size:${px}px">${label}</span>` : `<span>${esc(label)}</span>`}</button>`).join('')}</div>`;
}

async function onClick(e) {
  const cx = e.target.closest('[data-cn]'); if (cx) { connectSheet(cx.dataset.cn); return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act;
  if (act === 'restorePoints') { const m = await import('./restoreui.js'); m.openRestorePoints(); }
  else if (act === 'myname') nameSheet();
  else if (act === 'syncNow') await busyRun(b, () => syncNow());
  else if (act === 'syncAdopt') await busyRun(b, () => adoptAccount());
  else if (act === 'connect') {
    await busyRun(b, async () => { try { await connect(); toast(t('set.drive.done')); } catch (err) { if (err.code !== 'cancelled') toast(err.message || t('auth.e.failed'), { kind: 'bad', ms: 6000 }); } });
  } else if (act === 'disconnect') {
    if (await confirmSheet({ title: t('set.drive.disconnect'), text: t('set.drive.disconnectText'), ok: t('set.drive.disconnect') })) { await disconnect(); toast(t('set.drive.disconnected')); }
  } else if (act === 'install') installFlow();
  else if (act === 'update') {
    await busyRun(b, async () => { const r = await checkForUpdate(); toast(t(`update.${r}`)); });
  } else if (act === 'primerReset') {
    resetPrimer();
  } else if (act === 'gemTest') {
    const f = root.querySelector('[data-gem-form]'), k = f.querySelector('[data-key]').value.trim(), key = k.startsWith('••') ? geminiKey() : k;
    if (noConsent(f)) return;
    if (!key) { toast(t('gem.e.nokey'), { kind: 'bad' }); return; }
    await busyRun(b, async () => {
      try { const m = await checkKey(key); toast(t('set.gemOk', { m })); if (key === geminiKey()) view.render(); } // GET /models: no quota spent
      catch (e) { const x = explainGemini(e); toast(`${x.title} — ${x.body}`, { kind: x.severity === 'error' ? 'bad' : '', ms: 7000 }); }
    });
  } else if (act === 'gemProbe') {
    const f = root.querySelector('[data-gem-form]'), k = f.querySelector('[data-key]').value.trim(), key = k.startsWith('••') ? geminiKey() : k;
    if (noConsent(f)) return;
    if (!key) { toast(t('gem.e.nokey'), { kind: 'bad' }); return; }
    await busyRun(b, async () => {
      try { const m = await testKey(key, f.elements.model.value); toast(t('set.gemOk', { m })); if (key === geminiKey()) view.render(); } // one tiny request (spends a little quota)
      catch (e) { const x = explainGemini(e); toast(`${x.title} — ${x.body}`, { kind: x.severity === 'error' ? 'bad' : '', ms: 7000 }); }
    });
  } else if (act === 'modelAuto') {
    setGemini(geminiKey(), AUTO); dispatchEvent(new Event('toma-gemini')); view.render(); // one calm tap back to Automatski; never switched silently
  } else if (act === 'gemModels') {
    if (noConsent(root.querySelector('[data-gem-form]'))) return;
    await busyRun(b, async () => {
      try { const l = await listModels(geminiKey(), { force: true }); toast(t('set.gemListed', { n: l.length })); view.render(); }
      catch (e) { toast(gemErr(e), { kind: 'bad' }); }
    });
  } else if (act === 'fbSend') feedbackSheet();
  else if (act === 'fbDiag') diagSheet();
  else if (act === 'fbShare') shareSheet();
  else if (act === 'gemRemove') { setGemini('', geminiModel()); dispatchEvent(new Event('toma-gemini')); toast(t('set.gemRemoved')); view.render(); }
  else if (act === 'keys') showShortcuts();
  else if (act === 'intro') playIntro();
  else if (act === 'primer') tryPrimer((h) => { location.hash = h; });
  else if (act === 'tour') startTour((h) => { location.hash = h; });
  else if (act === 'whatsnew') sheet({ title: t('wn.title'), size: 'sm', body: `<div class="wn txt-sel">${WHATS_NEW.map((r) => `<section><h3><span class="about-ver">v${esc(r.v)}</span></h3><ul>${r.items.map((k) => `<li>${esc(t(k))}</li>`).join('')}</ul></section>`).join('')}</div>`, actions: [{ label: t('common.close'), kind: 'primary' }] });
}

export async function installFlow() {
  if (inAppBrowser()) { sheet({ title: t('set.install'), size: 'sm', body: `<p>${esc(t('install.inApp'))}</p>`, actions: [{ label: t('common.close'), kind: 'primary' }] }); return; }
  if (canPromptInstall()) { if (await promptInstall()) toast(t('install.done')); return; }
  const steps = isIOS()
    ? [['upload', t('install.ios1')], ['plus', t('install.ios2')], ['check', t('install.ios3')]]
    : [['more', t('install.and1')], ['download', t('install.and2')], ['check', t('install.and3')]];
  sheet({ title: t('set.install'), size: 'sm', body: `<div class="in-head"><img src="icons/icon-192.png" alt="" width="56" height="56"><div><b>TOMA</b><small>${esc(t('install.why'))}</small></div></div><ol class="steps">${steps.map(([ic, s]) => `<li><span class="set-ic">${icon(ic)}</span><span>${esc(s)}</span></li>`).join('')}</ol>`, actions: [{ label: t('common.ok'), kind: 'primary' }] });
}


// ---------------- feedback sheets ----------------
const KINDS = [['bug', 'warn'], ['idea', 'spark'], ['like', 'star'], ['dislike', 'x']];
function sentToast(r) { toast(feedbackReady() && navigator.onLine !== false ? t('fb.sent') : t('fb.queuedNow')); view.render(); }
function feedbackSheet() {
  let kind = 'idea';
  const s = sheet({
    title: t('fb.send'), size: 'md',
    body: `<form class="fb-form" novalidate data-own>
      <div class="chips wrap" role="radiogroup">${KINDS.map(([k, ic]) => `<button type="button" class="chip ${k === kind ? 'on' : ''}" role="radio" aria-checked="${k === kind}" data-kind="${k}">${icon(ic)}${esc(t('fb.k.' + k))}</button>`).join('')}</div>
      <label class="fld"><span>${esc(t('fb.text'))}</span><textarea name="text" rows="5" placeholder="${esc(t('fb.textPh'))}"></textarea></label>
      <label class="fld"><span>${esc(t('fb.email'))}</span><input name="email" type="email" value="${esc(userEmail())}" placeholder="ime@primer.rs" autocomplete="email"></label>
      <label class="chk"><input type="checkbox" name="tech" checked><span>${esc(t('fb.attach'))}</span></label>
    </form>`,
    actions: [{ label: t('common.cancel') }, { label: t('fb.sendBtn'), kind: 'primary', onClick: async (api) => {
      const f = api.body.querySelector('form'), text = f.elements.text.value.trim();
      if (!text) { f.elements.text.focus(); return false; }
      const email = f.elements.email.value.trim(); local.set('fb-email', email);
      const report = f.elements.tech.checked ? (await buildReport()).slice(0, 20000) : '';
      enqueue({ app: 'toma', kind: 'feedback', type: kind, text, email, report }).then(sentToast);
    } }],
  });
  s.body.addEventListener('click', (e) => { const c = e.target.closest('[data-kind]'); if (!c) return; kind = c.dataset.kind; s.body.querySelectorAll('[data-kind]').forEach((x) => { const on = x === c; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); }); });
  requestAnimationFrame(() => s.body.querySelector('textarea')?.focus());
}
async function diagSheet() {
  const report = await buildReport();
  sheet({
    title: t('fb.diag'), sub: t('fb.diagSub'), size: 'lg',
    body: `<div data-own><label class="fld"><span>${esc(t('fb.note'))}</span><input name="note" placeholder="${esc(t('fb.notePh'))}"></label>
      <label class="fld"><span>${esc(t('fb.email'))}</span><input name="email" type="email" value="${esc(userEmail())}" autocomplete="email"></label>
      <pre class="diag-report" tabindex="0">${esc(report)}</pre></div>`,
    actions: [{ label: t('fb.copy'), onClick: async () => { try { await navigator.clipboard.writeText(report); toast(t('fb.copied')); } catch {} return false; } }, /* out:ok — text marked where built / not message text */
      { label: t('fb.sendBtn'), kind: 'primary', onClick: (api) => { const email = api.body.querySelector('[name=email]').value.trim(); local.set('fb-email', email); enqueue({ app: 'toma', kind: 'diag', note: api.body.querySelector('[name=note]').value.trim(), email, report: report.slice(0, 45000) }).then(sentToast); } }],
  });
}
async function shareSheet() {
  const s = sheet({
    title: t('fb.share'), size: 'sm',
    body: `<div class="share-box"><div class="share-qr" data-qr aria-label="QR"></div><p class="share-url">${esc(APP_URL)}</p><p class="hint">${esc(t('fb.shareScan'))}</p></div>`,
    actions: [{ label: t('fb.copyLink'), onClick: async () => { try { await navigator.clipboard.writeText(APP_URL); toast(t('fb.copied')); } catch {} return false; } }, /* out:ok — text marked where built / not message text */
      ...(navigator.share ? [{ label: t('fb.shareBtn'), kind: 'primary', onClick: async () => { await shareApp(); } }] : [{ label: t('common.close'), kind: 'primary' }])],
  });
  try { s.body.querySelector('[data-qr]').innerHTML = await qrSvg(APP_URL); } catch {}
}
