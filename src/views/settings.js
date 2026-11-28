// Podešavanja — language, appearance, Google Drive connection, team (placeholder), app (install, updates, data).
import { all, local, currentUser, setCurrentUser, resetAll } from '../store.js';
import { t, getLang, setLang } from '../i18n.js';
import { esc, icon, seg, onSeg, sheet, toast, confirmSheet, layout, modKey } from '../ui.js';
import { authState, onAuth, connect, disconnect } from '../auth.js';
import { syncStatus } from '../sync.js';
import { isStandalone, isIOS, canPromptInstall, promptInstall, onInstallChange, inAppBrowser } from '../install.js';
import { APP_VERSION } from '../version.js';
import { seedData } from '../demo.js';
import { applyTheme, showShortcuts } from '../shell.js';
import { checkForUpdate } from '../update.js';
import { geminiKey, geminiModel, setGemini, testKey, listModels, lastModel, usageToday, quotaResetAt, geminiSyncKey, setGeminiSync, AUTO } from '../gemini.js';
import { local as ls } from '../store.js';
const modelList = () => ls.get('gemini-models', null)?.list || [];
export const gemErr = (e) => t('gem.e.' + (e?.code || 'server'), { time: e?.resetAt ? new Date(e.resetAt).toLocaleTimeString(getLang() === 'en' ? 'en-GB' : 'sr-Latn', { hour: '2-digit', minute: '2-digit' }) : '' });
import { playIntro, acronymHTML } from '../intro.js';
import { STEPS, STEP_KEYS, textSize, setTextSize } from '../textsize.js';
import { WHATS_NEW } from '../whatsnew.js';

let root, hooked = false;
const view = {
  id: 'podesavanja',
  mount(el) {
    root = el;
    el.addEventListener('click', onClick);
    onSeg(el, 'lang', (v) => setLang(v));
    onSeg(el, 'theme', (v) => { local.set('theme', v); applyTheme(); });
    onSeg(el, 'intro', (v) => local.set('intro', v === 'on'));
    onSeg(el, 'gemsync', (v) => setGeminiSync(v === 'on'));
    el.addEventListener('submit', (e) => {
      if (!e.target.matches('[data-gem-form]')) return;
      e.preventDefault();
      const f = e.target, k = f.elements.key.value.trim();
      setGemini(k.startsWith('••') ? geminiKey() : k, f.elements.model.value);
      toast(t(geminiKey() ? 'set.gemSaved' : 'set.gemRemoved')); view.render();
      if (geminiKey() && !modelList().length) listModels().then(() => view.render(), () => {});
    });
    onSeg(el, 'ts', (v) => { setTextSize(v === 'system' ? 'system' : Number(v)); view.render(); });
    el.addEventListener('change', (e) => { if (e.target.matches('[data-myname]')) { const n = e.target.value.trim(); if (n) { setCurrentUser({ ...currentUser(), name: n }); toast(t('common.saved')); } } });
    if (!hooked) { hooked = true; onAuth(() => view.render()); onInstallChange(() => view.render()); }
  },
  show(params) { this.sub = params?.[0] === 'o-aplikaciji' ? 'about' : 'main'; this.render(); root.querySelector('.pane-scroll')?.scrollTo(0, 0); },
  layoutChanged() { this.render(); },
  render() {
    if (!root) return;
    const a = authState(), s = syncStatus(), me = currentUser();
    if (this.sub === 'about') { root.innerHTML = aboutPage(); return; }
    root.innerHTML = `
      <header class="vh"><div class="vh-t"><h1>${esc(t('nav.settings'))}</h1><p class="sub">${esc(t('set.sub'))}</p></div></header>
      <div class="pane-scroll page narrow">
        <section class="set-sec"><h2>${esc(t('set.general'))}</h2>
          <div class="set-row"><span class="set-ic">${icon('globe')}</span><div class="set-t"><b>${esc(t('set.language'))}</b><small>${esc(t('set.languageHint'))}</small></div>${seg('lang', [['sr', 'Srpski'], ['en', 'English']], getLang())}</div>
          <div class="set-row"><span class="set-ic">${icon('sun')}</span><div class="set-t"><b>${esc(t('set.theme'))}</b><small>${esc(t('set.themeHint'))}</small></div>${seg('theme', [['system', t('set.theme.system'), 'monitor'], ['light', t('set.theme.light'), 'sun'], ['dark', t('set.theme.dark'), 'moon']], local.get('theme', 'system'))}</div>
          <div class="set-row"><span class="set-ic">${icon('text')}</span><div class="set-t"><b>${esc(t('set.ts'))}</b><small>${esc(t('set.tsHint'))}</small></div>${tsSeg()}</div>
          <div class="set-row"><span class="set-ic">${icon('play')}</span><div class="set-t"><b>${esc(t('set.intro'))}</b><small>${esc(t('set.introHint'))}</small></div>${seg('intro', [['on', t('set.on')], ['off', t('set.off')]], local.get('intro', true) === false ? 'off' : 'on')}</div>
        </section>

        <section class="set-sec"><h2>${esc(t('set.drive'))}</h2>
          <div class="drive-card ${a.connected ? 'on' : ''}">
            <span class="set-ic big">${icon('drive')}</span>
            <div class="set-t"><b>${esc(a.connected ? t('set.drive.connected') : t('set.drive.off'))}</b>
              <small>${esc(a.connected ? (a.email || a.name || '') : t('set.drive.offHint'))}</small>
              ${a.connected ? `<span class="tag ${s === 'reconnect' ? 'bad' : 'soft'}">${icon(s === 'reconnect' ? 'warn' : 'lock')}${esc(s === 'reconnect' ? t('set.drive.reconnect') : a.longAccess ? t('set.drive.stays') : t('set.drive.short'))}</span>` : ''}</div>
            <div class="set-a">${a.connected
              ? `${s === 'reconnect' ? `<button type="button" class="btn primary" data-act="connect">${esc(t('set.drive.reconnectBtn'))}</button>` : ''}<button type="button" class="btn ghost" data-act="disconnect">${icon('logout')}<span>${esc(t('set.drive.disconnect'))}</span></button>`
              : `<button type="button" class="btn primary" data-act="connect" ${a.busy ? 'disabled' : ''}>${icon('drive')}<span>${esc(a.busy ? t('set.drive.connecting') : t('set.drive.connect'))}</span></button>`}</div>
          </div>
          <p class="note">${icon('info')} ${esc(t('set.drive.note'))}</p>
        </section>

        <section class="set-sec"><h2>${esc(t('set.gem'))}</h2>
          <div class="drive-card ${geminiKey() ? 'on' : ''}"><span class="set-ic big">${icon('spark')}</span><div class="set-t"><b>${esc(geminiKey() ? t('set.gemOn') : t('set.gemOff'))}</b><small>${esc(geminiKey() && lastModel() ? t('set.gemWorks', { m: lastModel() }) : t('set.gemHint'))}</small></div></div>
          <form class="gem-form" data-gem-form autocomplete="off">
            <label class="fld"><span>${esc(t('set.gemKey'))}</span><input name="key" type="password" spellcheck="false" placeholder="AIza…" value="${geminiKey() ? '••••••••' + esc(geminiKey().slice(-4)) : ''}"></label>
            <label class="fld"><span>${esc(t('set.gemModel'))}</span><span class="gem-model"><select name="model">${[AUTO, ...modelList()].map((m) => `<option value="${esc(m)}" ${m === geminiModel() ? 'selected' : ''}>${esc(m === AUTO ? t('set.gemAuto') : m)}</option>`).join('')}</select><button type="button" class="icon-btn" data-act="gemModels" title="${esc(t('set.gemRefresh'))}" aria-label="${esc(t('set.gemRefresh'))}" ${geminiKey() ? '' : 'disabled'}>${icon('refresh')}</button></span></label>
            <div class="gem-a"><button type="submit" class="btn primary">${esc(t('common.save'))}</button><button type="button" class="btn" data-act="gemTest">${esc(t('set.gemTest'))}</button>${geminiKey() ? `<button type="button" class="btn ghost" data-act="gemRemove">${esc(t('set.gemRemove'))}</button>` : ''}<a class="link" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">${icon('link')} ${esc(t('set.gemGet'))}</a></div>
          </form>
          <div class="set-row"><span class="set-ic">${icon('cloud')}</span><div class="set-t"><b>${esc(t('set.gemSync'))}</b><small>${esc(t('set.gemSyncHint'))}</small></div>${seg('gemsync', [['on', t('set.on')], ['off', t('set.off')]], geminiSyncKey() ? 'on' : 'off')}</div>
          ${geminiKey() ? `<p class="gem-usage">${icon('clock')}<span>${esc(t('set.gemUsage', { n: usageToday(), time: new Date(quotaResetAt()).toLocaleTimeString(getLang() === 'en' ? 'en-GB' : 'sr-Latn', { hour: '2-digit', minute: '2-digit' }) }))}</span></p>` : ''}
          <p class="note">${icon('info')} ${esc(t('set.gemFree'))}</p>
        </section>

        <section class="set-sec"><h2>${esc(t('set.team'))}</h2>
          <div class="set-row"><span class="avatar lg me">${esc(me.name.split(' ').map((x) => x[0]).join('').slice(0, 2))}</span><div class="set-t"><b>${esc(me.name)} <span class="tag soft">${esc(t('set.you'))}</span></b><small>${esc(t('role.' + me.role))} · ${esc(t('set.agency', { a: all('plan')[0]?.agency || '' }))}</small></div></div>
          <label class="fld"><span>${esc(t('set.myName'))}</span><input data-myname value="${esc(me.name)}" autocomplete="name"></label>
          <div class="set-row ph"><span class="set-ic">${icon('users')}</span><div class="set-t"><b>${esc(t('set.invite'))}</b><small>${esc(t('set.inviteHint'))}</small></div><span class="tag">${esc(t('common.soon'))}</span></div>
        </section>

        <a class="set-row btnrow about-link" href="#/podesavanja/o-aplikaciji"><img src="icons/icon.svg" alt="" width="38" height="38"><div class="set-t"><b>${esc(t('about.title'))}</b><small>TOMA · v${esc(APP_VERSION)} · ${esc(t('about.linkHint'))}</small></div>${icon('chevR', 'dim')}</a>
      </div>`;
  },
};
export default view;

// ---------------- Settings → O aplikaciji (everything that is not a setting) ----------------
function aboutPage() {
  return `
      <header class="vh"><a class="icon-btn back" href="#/podesavanja" aria-label="${esc(t('nav.settings'))}">${icon('chevL')}</a><div class="vh-t"><h1>${esc(t('about.title'))}</h1><p class="sub">TOMA · v${esc(APP_VERSION)}</p></div></header>
      <div class="pane-scroll page narrow">
        <section class="set-sec about">
          <div class="about-hero">
            <button type="button" class="about-ico" data-act="intro" aria-label="${esc(t('about.replay'))}"><img src="icons/icon.svg" alt="" width="84" height="84"></button>
            <div class="about-id">
              <b class="about-name">TOMA</b>
              <p class="about-acr">${acronymHTML((w) => w)}</p>
              <div class="about-meta"><span class="about-ver">v${esc(APP_VERSION)}</span><span class="about-stage">${esc(t('about.stage'))}</span></div>
            </div>
            <p class="about-lead">${esc(t('about.lead'))}</p>
            <small class="about-hint">${icon('play')}${esc(t('about.hint'))}</small>
          </div>
          <div class="about-feats">${[['users', 'groups', 'grupe'], ['route', 'routes', 'rute'], ['bed', 'rooms', 'sobe'], ['data', 'data', 'podaci']].map(([ic, k, href]) => `<a class="about-feat" href="#/${href}"><span class="set-ic">${icon(ic)}</span><b>${esc(t('about.f.' + k))}</b><small>${esc(t('about.f.' + k + 'D'))}</small></a>`).join('')}</div>
          <ul class="about-facts">${[['cloud', 'offline'], ['lock', 'local'], ['globe', 'langs']].map(([ic, k]) => `<li>${icon(ic)}<span>${esc(t('about.' + k))}</span></li>`).join('')}</ul>
          <button type="button" class="set-row btnrow" data-act="whatsnew"><span class="set-ic">${icon('spark')}</span><div class="set-t"><b>${esc(t('about.wn', { v: WHATS_NEW[0].v }))}</b><small>${esc(t(WHATS_NEW[0].items[0]))}…</small></div>${icon('chevR', 'dim')}</button>
        </section>

        <section class="set-sec"><h2>${esc(t('set.app'))}</h2>
          ${isStandalone() ? `<div class="set-row"><span class="set-ic">${icon('check')}</span><div class="set-t"><b>${esc(t('set.installed'))}</b><small>${esc(t('set.installedHint'))}</small></div></div>`
            : `<button type="button" class="set-row btnrow" data-act="install"><span class="set-ic">${icon('download')}</span><div class="set-t"><b>${esc(t('set.install'))}</b><small>${esc(inAppBrowser() ? t('install.inApp') : isIOS() ? t('set.installIos') : t('set.installHint'))}</small></div>${icon('chevR', 'dim')}</button>`}
          <button type="button" class="set-row btnrow" data-act="update"><span class="set-ic">${icon('refresh')}</span><div class="set-t"><b>${esc(t('set.update'))}</b><small>${esc(t('set.version', { v: APP_VERSION }))}</small></div>${icon('chevR', 'dim')}</button>
          ${layout() === 'phone' ? '' : `<button type="button" class="set-row btnrow" data-act="keys"><span class="set-ic">${icon('keyboard')}</span><div class="set-t"><b>${esc(t('set.shortcuts'))}</b><small>${esc(t('set.shortcutsHint', { mod: modKey() }))}</small></div>${icon('chevR', 'dim')}</button>`}
          <a class="set-row btnrow" href="privacy.html?lang=${getLang()}" data-privacy><span class="set-ic">${icon('shield')}</span><div class="set-t"><b>${esc(t('set.privacy'))}</b><small>${esc(t('set.privacyHint'))}</small></div>${icon('chevR', 'dim')}</a>
          <button type="button" class="set-row btnrow" data-act="reset"><span class="set-ic">${icon('refresh')}</span><div class="set-t"><b>${esc(t('set.reset'))}</b><small>${esc(t('set.resetHint'))}</small></div>${icon('chevR', 'dim')}</button>
        </section>
        <section class="set-sec"><h2>${esc(t('about.roles'))}</h2>
          <div class="roles">${['planner', 'coordinator', 'guide', 'driver'].map((r) => `<div><b>${esc(t('role.' + r))}</b><small>${esc(t('role.' + r + '.d'))}</small></div>`).join('')}</div>
        </section>
          <p class="about-credits">${esc(t('about.credits'))} · <a href="privacy.html?lang=${getLang()}">${esc(t('set.privacy'))}</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a></p>

      </div>`;
}


function tsSeg() {
  const cur = String(textSize());
  const opts = [['system', t('set.ts.system'), '']].concat(STEPS.map((v, i) => [String(v), 'A', t(STEP_KEYS[i]), 12 + i * 2.5]));
  return `<div class="seg ts-seg" role="radiogroup" data-seg="ts" aria-label="${esc(t('set.ts'))}">${opts.map(([v, label, name, px]) => `<button type="button" role="radio" aria-checked="${v === cur}" class="${v === cur ? 'on' : ''}" data-v="${v}"${name ? ` aria-label="${esc(name)}" title="${esc(name)}"` : ''}>${px ? `<span style="font-size:${px}px">${label}</span>` : `<span>${esc(label)}</span>`}</button>`).join('')}</div>`;
}

async function onClick(e) {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act;
  if (act === 'connect') {
    try { await connect(); toast(t('set.drive.done')); }
    catch (err) { if (err.code !== 'cancelled') toast(err.message || t('auth.e.failed'), { kind: 'bad', ms: 6000 }); }
  } else if (act === 'disconnect') {
    if (await confirmSheet({ title: t('set.drive.disconnect'), text: t('set.drive.disconnectText'), ok: t('set.drive.disconnect') })) { await disconnect(); toast(t('set.drive.disconnected')); }
  } else if (act === 'install') installFlow();
  else if (act === 'update') {
    b.disabled = true;
    const r = await checkForUpdate();
    b.disabled = false;
    toast(t(`update.${r}`));
  } else if (act === 'gemTest') {
    const f = root.querySelector('[data-gem-form]'), k = f.elements.key.value.trim(), key = k.startsWith('••') ? geminiKey() : k;
    if (!key) { toast(t('gem.e.nokey'), { kind: 'bad' }); return; }
    b.disabled = true;
    try { const m = await testKey(key, f.elements.model.value); toast(t('set.gemOk', { m })); if (key === geminiKey()) view.render(); }
    catch (e) { toast(gemErr(e), { kind: 'bad', ms: 6000 }); }
    finally { b.disabled = false; }
  } else if (act === 'gemModels') {
    b.disabled = true;
    try { const l = await listModels(geminiKey(), { force: true }); toast(t('set.gemListed', { n: l.length })); view.render(); }
    catch (e) { toast(gemErr(e), { kind: 'bad' }); b.disabled = false; }
  } else if (act === 'gemRemove') { setGemini('', geminiModel()); toast(t('set.gemRemoved')); view.render(); }
  else if (act === 'keys') showShortcuts();
  else if (act === 'intro') playIntro();
  else if (act === 'whatsnew') sheet({ title: t('wn.title'), size: 'sm', body: `<div class="wn">${WHATS_NEW.map((r) => `<section><h3><span class="about-ver">v${esc(r.v)}</span></h3><ul>${r.items.map((k) => `<li>${esc(t(k))}</li>`).join('')}</ul></section>`).join('')}</div>`, actions: [{ label: t('common.close'), kind: 'primary' }] });
  else if (act === 'reset') {
    if (await confirmSheet({ title: t('set.reset'), text: t('set.resetText'), ok: t('set.resetOk'), danger: true })) { await resetAll(seedData); toast(t('set.resetDone')); }
  }
}

export async function installFlow() {
  if (inAppBrowser()) { sheet({ title: t('set.install'), size: 'sm', body: `<p>${esc(t('install.inApp'))}</p>`, actions: [{ label: t('common.close'), kind: 'primary' }] }); return; }
  if (canPromptInstall()) { if (await promptInstall()) toast(t('install.done')); return; }
  const steps = isIOS()
    ? [['upload', t('install.ios1')], ['plus', t('install.ios2')], ['check', t('install.ios3')]]
    : [['more', t('install.and1')], ['download', t('install.and2')], ['check', t('install.and3')]];
  sheet({ title: t('set.install'), size: 'sm', body: `<div class="in-head"><img src="icons/icon-192.png" alt="" width="56" height="56"><div><b>TOMA</b><small>${esc(t('install.why'))}</small></div></div><ol class="steps">${steps.map(([ic, s]) => `<li><span class="set-ic">${icon(ic)}</span><span>${esc(s)}</span></li>`).join('')}</ol>`, actions: [{ label: t('common.ok'), kind: 'primary' }] });
}
