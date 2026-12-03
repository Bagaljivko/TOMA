// The explanation card (one renderer for Povezivanja and the screen guide): a sheet with at most five short blocks and, on a wide screen, a picture column.
//   Šta je to (+ a tiny example table) · Primer iz prakse · U TOMI / Šta bi TOMA radila · Šta TOMA ne radi (još) + Sledeći korak · Šta treba + Kuda idu podaci.
// Texts come from i18n keys `${keyPrefix}.<field>` — n (title) s (sub) is pb pt tm no nx k d ex path; missing optional fields are skipped. Pictures: img/explain/<shot>-<l|d>-<sr|en>.jpg (scripts/connect-shots.mjs),
// fetched lazily the first time (src/explainimg.js), not precached; a drawing (dashed = on hold, dotted = idea, solid = working) shows when there is no picture.
import { t, getLang } from '../i18n.js';
import { esc, icon, sheet, toast } from '../ui.js';
import { parseEx, factRows } from '../connect.js';
import { explainImg, downloadSample, W as EXW } from '../explainimg.js';
const EXH = 340; // the pictures are 472 × 340

const ARROW = {
  in: '<path d="M20 12H6M11 7l-5 5 5 5"/>',
  out: '<path d="M4 12h14M13 7l5 5-5 5"/>',
  both: '<path d="M4 8.5h15M15.5 5l3.5 3.5-3.5 3.5M20 15.5H5M8.5 12 5 15.5 8.5 19"/>',
};
export const dirIc = (d) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ARROW[d]}</svg>`;
export const tag = (tier, one = false) => `<span class="tag ${tier === 'on' ? 'good' : tier === 'wait' ? 'cn-wait' : 'cn-idea'}">${esc(t(one && tier === 'idea' ? 'cn.ideaOne' : `cn.${tier}`))}</span>`;

const txt = (pre, k) => { const v = t(`${pre}.${k}`); return v && !v.startsWith(`${pre}.`) ? v : ''; };
const block = (head, inner) => (inner ? `<section class="cn-b"><h3 class="cn-h">${esc(head)}</h3>${inner}</section>` : '');
const para = (v) => (v ? `<p class="cn-p txt-sel">${esc(v)}</p>` : '');
/** The small line under the bold "Nothing / A key / An account": never repeats it ("Ništa — samo fajl" shows only "samo fajl"). */
const needNote = (pre, needs) => { const head = t(`cn.need.${needs}`); let k = txt(pre, 'k').trim(); if (k === head) return ''; if (k.startsWith(head + ' — ')) k = k.slice(head.length + 3); else if (k.startsWith(head)) k = k.slice(head.length).replace(/^[\s.,:;—-]+/, ''); return k ? `<small>${esc(k)}</small>` : ''; };
const exTable = (pre, working) => { const ex = parseEx(txt(pre, 'ex')); return ex ? `${working ? '' : `<p class="cn-exhint">${esc(t('cn.exHint'))}</p>`}<div class="tbl-wrap cn-ex" aria-hidden="true"><table class="tbl compact"><thead><tr>${ex.head.map((x) => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${ex.rows.map((r) => `<tr>${r.map((x) => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''; };
const sampleBtns = (o) => (o.samples?.length ? `<div class="cn-samples">${o.samples.map(([f, k]) => `<button type="button" class="btn small" data-cn-sample="${esc(f)}">${icon('download')}<span>${esc(t(k))}</span></button>`).join('')}</div>` : '');
/** A drawing: what works (solid), is on hold (dashed frame) or only an idea (dotted frame) — never a fake screenshot. */
const hintArt = (tier, ic, label) => `<svg class="cn-art ${tier}" viewBox="0 0 236 150" role="img" aria-label="${esc(label)}">
  <rect x="3" y="3" width="230" height="144" rx="14" fill="var(--surface-2)" stroke="var(--line-strong)" stroke-width="1.5" ${tier === 'on' ? '' : `stroke-dasharray="${tier === 'idea' ? '1 6' : '7 5'}"`} stroke-linecap="round"/>
  <g transform="translate(98 34) scale(1.9)" fill="none" stroke="var(--text-2)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${icon(ic).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>
  <rect x="52" y="104" width="132" height="7" rx="3.5" fill="var(--line-strong)"/><rect x="72" y="119" width="92" height="7" rx="3.5" fill="var(--line)"/></svg>`;
function figure(o) {
  const working = o.tier === 'on';
  if (!working && !o.preview) return ''; // nothing to show: no column (an idea card is a single column)
  const inner = working ? `<div class="cn-shot ${o.phoneFrame ? 'phone' : 'crop'}" data-shot="${esc(o.shot || '')}">${hintArt('on', o.icon || 'info', o.title)}</div>` : `${o.preview ? `<div class="cn-shot crop" data-shot="${esc(o.preview)}">${hintArt(o.tier, o.icon || 'info', o.title)}</div>` : `<div class="cn-shot hint">${hintArt(o.tier, o.icon || 'info', o.title)}</div>`}`;
  return `<aside class="cn-fig"><div class="cn-fig-in">${inner}<p class="cn-figcap">${esc(t(working ? 'cn.figOn' : o.preview ? 'cn.exHint' : 'cn.figHint'))}</p></div></aside>`;
}
async function fillShot(root, o) {
  const box = root.querySelector('[data-shot]'), name = o.shot || o.preview; if (!box || !name) return;
  const dark = document.documentElement.classList.contains('is-dark'), url = await explainImg(name, dark, getLang());
  const noPic = () => { const fig = box.closest('.cn-fig'); if (fig && box.isConnected) { fig.closest('.cn-x')?.classList.remove('has-fig'); fig.remove(); } }; // no picture (offline, not cached, missing): a single column, not a drawing in a box (K, design review)
  if (!url) { noPic(); return; } if (!box.isConnected) return;
  const img = new Image(); img.width = EXW; img.height = EXH; img.loading = 'lazy'; img.decoding = 'async'; img.alt = ''; img.src = url;
  img.onerror = () => noPic();
  box.replaceChildren(img); box.classList.add('has-img'); // (a detached lazy image never loads, so it goes in at once; the blob is local)
}

let fsPending = null; // a full-screen request (the Povezivanja map overlay) that is still being granted
export const setFsPending = (p) => { fsPending = p; };
/** A sheet lives on <body>: it cannot show above a full-screen element, so leave full screen first. */
export const leaveFullscreen = () => { const out = () => { try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch { /* ignore */ } }; if (fsPending) fsPending.finally(out); else out(); };

/** Open the explanation card.
 *  o: { title, sub?, tier: 'on' | 'wait' | 'idea', dir?: 'in' | 'out' | 'both', keyPrefix, needs?: 'none' | 'key' | 'acct', open?: '#/address' (working items), shot?: 'name', phoneFrame?: bool,
 *       sample?: { file, label? } | samples?: [[file, label key]], preview?: 'shot' (on-hold documents: a picture, no download), backLabel?: string (the primary action closes the card instead of opening the screen), preGo?: '#/address' (the "Pre ovoga" row becomes a link) ("Preuzmi primer" buttons), icon?: icon name for the drawing, actions?: extra footer actions, beforeLeave?: () => void (runs before the address changes) } */
export function cardSheet(o) {
  leaveFullscreen();
  if (o.sample && !o.samples) o = { ...o, samples: [[o.sample.file, o.sample.label || 'cn.sample']] };
  const pre = o.keyPrefix, working = o.tier === 'on', to = working ? o.open : null, where = txt(pre, 'path'), needs = o.needs || 'none', dir = o.dir || 'out', noDir = dir === 'none'; // dir 'none' (a screen of TOMA: nothing leaves by itself) hides the direction chip and puts the data line as the row's own text (K)
  const need = { none: 'check', key: 'lock', acct: 'user', srv: 'cloud' }[needs];
  const story = txt(pre, 'pb') || txt(pre, 'pt') ? `<div class="cn-story">${txt(pre, 'pb') ? `<b>${esc(txt(pre, 'pb'))}</b>` : ''}${para(txt(pre, 'pt'))}</div>` : '';
  const no = para(txt(pre, 'no')), nx = txt(pre, 'nx') ? `<p class="cn-next txt-sel"><b>${esc(txt(pre, 'nxh') || t(o.tier === 'on' ? 'cn.hNext' : 'cn.hConsider'))}</b> ${esc(txt(pre, 'nx'))}</p>` : '';
  const dd = txt(pre, 'd'), fr = factRows({ needs, k: txt(pre, 'k'), pre: txt(pre, 'pre'), d: dd });
  const needRow = fr.need ? `<section class="cn-b"><h3 class="cn-h">${esc(t('cn.needs'))}</h3><div class="set-row cn-need"><span class="set-ic">${icon(need)}</span><div class="set-t"><b>${esc(t(`cn.need.${needs}`))}</b>${needNote(pre, needs)}</div></div></section>` : '';
  const preRow = fr.beforeText ? `<section class="cn-b"><h3 class="cn-h">${esc(t('cn.hBefore'))}</h3>${o.preGo ? `<button type="button" class="set-row btnrow" data-cn-go="${esc(o.preGo)}"><span class="set-ic">${icon('link')}</span><div class="set-t"><b>${esc(fr.beforeText)}</b></div>${icon('chevR', 'dim')}</button>` : `<div class="set-row cn-need"><span class="set-ic">${icon('link')}</span><div class="set-t"><b>${esc(fr.beforeText)}</b></div></div>`}</section>` : '';
  const whereRow = fr.where ? `<section class="cn-b"><h3 class="cn-h">${esc(t('cn.where'))}</h3><div class="set-row cn-need"><span class="set-ic">${icon(/Drive/i.test(dd) ? 'drive' : noDir ? 'shield' : { in: 'download', out: 'upload', both: 'refresh' }[dir])}</span><div class="set-t">${noDir ? `<span>${esc(dd)}</span>` : `<b>${esc(t(`cn.dirB.${dir}`))}</b><small>${esc(dd)}</small>`}</div></div></section>` : '';
  const rowsHtml = [needRow, preRow, whereRow].some(Boolean) ? `<div class="cn-two">${needRow}${preRow}${whereRow}</div>` : '';
  const pathRow = to && where ? `<button type="button" class="set-row btnrow cn-pathrow" data-cn-go="${esc(to)}"><span class="set-ic">${icon('pin')}</span><div class="set-t"><b>${esc(where)}</b></div>${icon('chevR', 'dim')}</button>` : '';
  const fig = figure({ ...o, tier: o.tier });
  let s = null;
  const leave = (addr) => { s?.close(); setTimeout(() => { o.beforeLeave?.(); location.hash = addr; }, 160); }; // close first (the sheet gives its history entry back): one Back press returns
  s = sheet({
    title: o.title, sub: o.sub || '', className: 'cn-sh cn-wide', size: 'lg',
    actions: [{ label: t('common.close'), kind: 'ghost' }, ...(o.backLabel ? [{ label: o.backLabel, kind: 'primary' }] : to && !o.actions ? [{ label: t('cn.open'), icon: 'chevR', kind: 'primary', onClick: () => { leave(to); return false; } }] : []), ...(o.actions || []).map((a) => (a.go ? { ...a, onClick: () => { leave(a.go); return false; } } : a))],
    body: `<div class="cn-x ${fig ? 'has-fig' : ''}">${fig}<div class="cn-col">
      <div class="cn-st">${tag(o.tier, true)}${noDir ? '' : `<span class="cn-dd">${dirIc(dir)}${esc(t(`cn.${dir}`))}</span>`}${to && where ? `<span class="cn-path">${esc(where)}</span>` : ''}</div>
      ${!working ? `<div class="cn-warn">${icon('info')}<span>${esc(t(o.tier === 'wait' ? 'cn.warnWait' : 'cn.warnIdea'))}</span></div>` : ''}
      ${block(t('cn.hIs'), `${para(txt(pre, 'is'))}${exTable(pre, working)}${sampleBtns(o)}`)}
      ${block(t('cn.hP'), story)}
      ${block(t(working ? 'cn.hTomi' : 'cn.hWould'), para(txt(pre, 'tm')))}
      ${block(t('cn.hNot'), `${no}${nx}`)}
      ${rowsHtml}
      ${pathRow}
    </div></div>`,
  });
  s.el.addEventListener('click', async (e) => {
    const g = e.target.closest('[data-cn-go]'); if (g) { leave(g.dataset.cnGo); return; }
    const d = e.target.closest('[data-cn-sample]'); if (d && !(await downloadSample(d.dataset.cnSample))) toast(t('cn.sampleErr'));
  });
  fillShot(s.el, o);
  return s;
}
