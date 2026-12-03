// List za vodiča (plan 3c) — the planner's side: make / update / revoke the guide's list for one group.
// The list is encrypted on this device and saved as ONE file on the planner's Drive, shared by link (it is ciphertext
// only); the key is kept with the group and travels only after # in the link. Updating rewrites the same file, so the
// guide's link never changes. Revoking deletes the file: the link stops working, and the guide's phone wipes its copy
// the next time the page is opened.
import { get, update, pageSpace } from '../store.js';
import { markOut } from '../demomark.js';
import { t } from '../i18n.js';
import { esc, icon, sheet, toast, confirmSheet, fmtAgo, fmtDate } from '../ui.js';
import { guidePackage, sealPkg, newKey, guideHash, pkgSig, sameSig } from '../share.js';
import { createDrive } from '../drive.js';
import { authState, connect, getToken } from '../auth.js';
import { qrSvg } from '../feedback.js';
import { go } from '../nav.js';
import { shareFailure } from '../shareerr.js';
import { openPreview } from '../preview.js';
import { local } from '../store.js';

const drive = () => createDrive({ token: (force) => getToken({ force, silent: true }), space: pageSpace }); // the sample's guide link lives in the sample's own folder
const linkOf = (gl) => new URL('v.html', location.href).href.replace(/[?#].*$/, '') + guideHash(gl.id, gl.k);
const fileName = () => `toma-${Math.random().toString(36).slice(2, 10)}.toma-list`; // nothing about the group in the Drive file name

/** The guide's list no longer matches the plan (something changed after the last upload). */
export const guideStale = (g) => { try { return !!(g?.guideLink && !sameSig(guidePackage(g.id), g.guideLink.sig)); } catch { return false; } };

export function guideLinkSheet(g) {
  if (!g) return;
  const guide = get(g.guideId);
  const s = sheet({ title: t('gl.title'), sub: [guide?.name, g.name].filter(Boolean).join(' · '), size: 'sm', className: 'trv-sheet gl-sheet', body: '<div data-gl></div>',
    actions: [{ label: t('common.close'), kind: 'ghost' }, { label: t('drv.copy'), kind: 'primary', onClick: () => { copy(); return false; } }] });
  const box = s.body.querySelector('[data-gl]');
  const copyBtn = () => s.body.closest('.sheet')?.querySelector('.sheet-f .btn.primary');
  const li = (k, ok = true) => `<li class="${ok ? '' : 'no'}">${icon(ok ? 'check' : 'x')}<span>${esc(t(k))}</span></li>`;
  const what = `<ul class="send-list">${['gl.g.stops', 'gl.g.pax', 'gl.g.emerg', 'gl.g.contacts'].map((k) => li(k)).join('')}${li('gl.g.no', false)}</ul>`;
  let busy = false;
  const pvBtn = (quiet = false) => `<button type="button" class="${quiet ? 'link' : 'btn wide'}" data-act="glPreview">${icon('mobile')}<span>${esc(t('pv.guide'))}</span></button>${quiet ? '' : `<p class="hint">${esc(t('pv.guideNote'))}</p>`}`;

  async function draw() {
    const cur = get(g.id), gl = cur?.guideLink;
    const b = copyBtn(); if (b) b.hidden = !gl;
    if (cur?.sample === true) { // a SAMPLE group is never put in Drive: only the preview (the self-contained link says Primer)
      box.innerHTML = `<p class="note" data-gl-sample>${icon('lock')} ${esc(t('gl.sample'))}</p>${what}<p class="gl-pv">${pvBtn()}</p>`;
      return;
    }
    if (!authState().connected) {
      box.innerHTML = `<p class="note">${icon('lock')} ${esc(t('gl.needDrive'))}</p>${what}<button type="button" class="btn wide" data-act="glConnect">${icon('drive')}<span>${esc(t('gl.connect'))}</span></button><p class="gl-pv">${pvBtn(true)}</p>`;
      return;
    }
    if (!gl) {
      box.innerHTML = `<p class="note">${icon('lock')} ${esc(t('gl.how'))}</p>${what}<button type="button" class="btn primary wide" data-act="glMake" ${busy ? 'disabled' : ''}>${icon('link')}<span>${esc(t(busy ? 'gl.making' : 'gl.make'))}</span></button><p class="gl-pv">${pvBtn(true)}</p>`;
      return;
    }
    let qr = ''; try { qr = await qrSvg(linkOf(gl), 3); } catch {}
    box.innerHTML = `${guideStale(cur) ? `<p class="note warn" data-stale>${esc(t('gl.stale'))}</p>` : ''}<p class="note">${icon('lock')} ${esc(t('gl.how'))}</p>
      <div class="trv-share"><div class="qr-tile" data-qr>${qr}</div>${what}</div>
      <div class="rem-apps two">${[['viber', 'Viber'], ['whatsapp', 'WhatsApp']].map(([k, l]) => `<button type="button" class="btn" data-share="${k}">${icon('chat')}<span>${l}</span></button>`).join('')}</div>
      <div class="gl-row"><span class="dx-ic">${icon('refresh')}</span><div class="dx-t"><b>${esc(t('gl.same'))}</b><small class="muted">${esc(t('gl.when', { ago: fmtAgo(gl.at), exp: gl.exp ? fmtDate(gl.exp + 'T12:00', { day: 'numeric', month: 'short' }) : '—' }))}</small></div><button type="button" class="btn small" data-act="glUpdate" ${busy ? 'disabled' : ''}>${esc(t('gl.update'))}</button></div>
      <button type="button" class="link gl-revoke" data-act="glRevoke" ${busy ? 'disabled' : ''}>${icon('x')} ${esc(t('gl.revoke'))}</button>
      <p class="hint">${esc(t('gl.revokeHint'))}</p>`;
  }
  const fail = (e) => { const f = shareFailure(e, e?.step); try { const l = local.get('diag', []); l.push({ t: Date.now(), k: 'guide-link', s: e?.step || '', m: `${e?.status || ''} ${f.reason} ${e?.message || ''}`.slice(0, 200) }); local.set('diag', l.slice(-40)); } catch { /* diagnostics only */ } toast(t(f.key, { reason: f.reason }), { kind: 'bad', ms: 6000 }); };
  async function run(fn) { if (busy) return; busy = true; await draw(); try { await fn(); } catch (e) { fail(e); } busy = false; if (box.isConnected) await draw(); }

  const make = () => run(async () => {
    const pkg = guidePackage(g.id), key = newKey(), d = drive();
    const id = await d.create(await d.folder(), fileName(g), new Blob([await sealPkg(pkg, key)], { type: 'application/octet-stream' }), { kind: 'guide' }).catch((e) => { throw Object.assign(e, { step: 'create' }); });
    try { await d.share(id); } catch (e) { await d.remove(id).catch(() => {}); throw Object.assign(e, { step: 'share' }); } // sharing by link refused (some organisations forbid it): leave nothing behind
    update(g.id, { guideLink: { id, k: key, at: Date.now(), sig: pkgSig(pkg), exp: pkg.exp } });
    toast(t('gl.made'));
  });
  const refresh = () => run(async () => {
    const gl = get(g.id).guideLink, pkg = guidePackage(g.id);
    try { await drive().update(gl.id, new Blob([await sealPkg(pkg, gl.k)], { type: 'application/octet-stream' }), { kind: 'guide' }); }
    catch (e) { if (e.status !== 404) throw Object.assign(e, { step: 'update' }); update(g.id, { guideLink: null }); toast(t('gl.e.gone'), { kind: 'bad', ms: 6000 }); return; } // the file was deleted in Drive: the old link is dead
    update(g.id, { guideLink: { ...gl, at: Date.now(), sig: pkgSig(pkg), exp: pkg.exp } });
    toast(t('gl.updated'));
  });
  async function revoke() {
    if (!(await confirmSheet({ title: t('gl.revokeT'), text: t('gl.revokeText'), ok: t('gl.revokeOk'), danger: true }))) return;
    run(async () => { await drive().remove(get(g.id).guideLink.id).catch((e) => { throw Object.assign(e, { step: 'revoke' }); }); update(g.id, { guideLink: null }); toast(t('gl.revoked')); });
  }
  async function copy() { const gl = get(g.id)?.guideLink; if (!gl) return; try { await navigator.clipboard.writeText(linkOf(gl)); toast(t('drv.copied')); } catch { toast(linkOf(gl)); } } /* out:ok — text marked where built / not message text */

  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act],[data-share]'); if (!b) return;
    if (b.dataset.act === 'glConnect') { try { await connect(); } catch (err) { toast(err?.message || t('gl.e.drive'), { kind: 'bad' }); } draw(); }
    else if (b.dataset.act === 'glPreview') { await openPreview({ pkg: guidePackage(g.id), kind: 'guide' }); }
    else if (b.dataset.act === 'glMake') make();
    else if (b.dataset.act === 'glUpdate') refresh();
    else if (b.dataset.act === 'glRevoke') revoke();
    else if (b.dataset.share) { const msg = encodeURIComponent(markOut(t('gl.msg', { grp: g.name, url: linkOf(get(g.id).guideLink) }))); go(b.dataset.share === 'viber' ? `viber://forward?text=${msg}` : `https://wa.me/?text=${msg}`); }
  });
  draw();
}
