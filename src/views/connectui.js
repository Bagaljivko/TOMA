// Settings → Povezivanja — danas i sutra. Desktop (pane ≥ 1160 px): hub and spoke map — what works today on the LEFT, on hold and ideas on the right;
// below that: the same items as grouped lists (two columns when there is room). A tap on a system (or its line) opens "Šta radi / Šta treba / Kuda idu podaci".
// Honest labels only: "Radi danas" / "Na čekanju" / "Ideje". Nothing here sends or connects anything.
import { t } from '../i18n.js';
import { esc, icon, sheet } from '../ui.js';
import { CONNECTIONS, byTier } from '../connect.js';

const ARROW = {
  in: '<path d="M20 12H6M11 7l-5 5 5 5"/>',
  out: '<path d="M4 12h14M13 7l5 5-5 5"/>',
  both: '<path d="M4 8.5h15M15.5 5l3.5 3.5-3.5 3.5M20 15.5H5M8.5 12 5 15.5 8.5 19"/>',
};
const dirIc = (d) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ARROW[d]}</svg>`;
const name = (c) => t(`cn.${c.id}.n`);
const aria = (c) => t('cn.aria', { n: name(c), tier: t(`cn.${c.tier}`), dir: t(`cn.${c.dir}`) });
const ln = (k) => `<svg class="ln ${k}" viewBox="0 0 34 10" aria-hidden="true"><line x1="2" y1="5" x2="32" y2="5"/></svg>`;
const tag = (tier) => `<span class="tag ${tier === 'on' ? 'good' : tier === 'wait' ? 'cn-wait' : 'cn-idea'}">${esc(t(`cn.${tier}`))}</span>`;

// ---- the map (fixed 1120-wide drawing, shown only when the container is wide enough)
const W = 1120, CW = 330, CH = 52, CX = 560, R = 62;
function mapHtml() {
  const left = byTier('on'), pitchL = 58, H = Math.max(left.length * pitchL + 70, 520), CY = H / 2;
  const rows = [{ gh: 'wait' }, ...byTier('wait').map((c) => ({ c })), { gh: 'idea' }, ...byTier('idea').map((c) => ({ c }))];
  const pos = {};
  left.forEach((c, i) => { const y = 54 + i * pitchL + CH / 2, d = (y - CY) / (H / 2); pos[c.id] = { x: 14 + 60 * d * d, y, side: 'l' }; });
  let y = 0; const ys = rows.map((r) => { const h = r.gh ? 34 : 62; const at = y + h / 2; y += h; return at; });
  const top = (H - y) / 2;
  const ghs = [];
  rows.forEach((r, i) => { const yy = top + ys[i]; if (r.gh) ghs.push(`<div class="cn-gh" style="left:${W - CW - 14}px;top:${yy - 12}px">${ln(r.gh)}${tag(r.gh)}</div>`); else { const d = (yy - CY) / (H / 2); pos[r.c.id] = { x: W - CW - 14 - 60 * d * d, y: yy, side: 'r' }; } });
  const mk = (id) => `<marker id="cn-a-${id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="9" markerHeight="9" orient="auto"><path d="M1.5 1.5 8.5 5 1.5 8.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></marker>`;
  let wires = `<defs>${['on', 'wait', 'idea'].map(mk).join('')}</defs>`;
  for (const c of CONNECTIONS) {
    const P = pos[c.id], ex = P.side === 'r' ? P.x - 4 : P.x + CW + 4, ey = P.y;
    const a = Math.atan2(ey - CY, ex - CX), sx = CX + (R + 6) * Math.cos(a), sy = CY + (R + 6) * Math.sin(a), mx = sx + (ex - sx) * 0.55;
    const d = `M${sx.toFixed(1)} ${sy.toFixed(1)} C${mx.toFixed(1)} ${(sy + (ey - sy) * 0.1).toFixed(1)}, ${mx.toFixed(1)} ${ey.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`;
    // the arrowhead sits only at the node end (an outgoing or two-way link); the label inside each node tells the direction in words
    wires += `<path class="w ${c.tier}" d="${d}" ${c.dir !== 'in' ? `marker-end="url(#cn-a-${c.tier})"` : ''}/><path class="hit" d="${d}" data-cn="${c.id}" aria-hidden="true"/>`;
  }
  const node = (c) => `<button type="button" class="cn-n ${c.tier}" data-cn="${c.id}" aria-label="${esc(aria(c))}" style="left:${pos[c.id].x.toFixed(0)}px;top:${(pos[c.id].y - CH / 2).toFixed(0)}px"><span class="hic">${icon(c.icon)}</span><span class="tx"><b>${esc(name(c))}</b><small>${esc(t(`cn.${c.id}.s`))}</small></span><span class="cn-d">${dirIc(c.dir)}${esc(t(`cn.${c.dir}`))}</span></button>`;
  const nodes = [...byTier('on'), ...byTier('wait'), ...byTier('idea')].map(node).join(''); // focus order: today → on hold → ideas
  return `<div class="cn-map" style="height:${H}px"><svg class="wires" viewBox="0 0 ${W} ${H}" aria-hidden="true">${wires}</svg>
    <div class="cn-hub"><img src="icons/icon.svg" alt="" width="46" height="46"><b>${esc(t('cn.hub'))}</b><small>${esc(t('cn.hubSub'))}</small></div>
    <div class="cn-gh" style="left:14px;top:12px">${ln('on')}${tag('on')}<span>${byTier('on').length}</span></div>${ghs.join('')}${nodes}</div>`;
}
// ---- the grouped list (phone, tablet, narrow desktop)
function listsHtml() {
  const group = (tier) => `<section class="cn-grp"><div class="cn-g">${ln(tier)}${tag(tier)}<em>${byTier(tier).length}</em></div><div class="cn-list ${tier}">${byTier(tier).map((c) => `<button type="button" class="cn-r ${tier}" data-cn="${c.id}" aria-label="${esc(aria(c))}"><span class="hic">${icon(c.icon)}</span><span class="tx"><b>${esc(name(c))}</b><small>${esc(t(`cn.${c.id}.s`))}</small></span><span class="cn-d">${dirIc(c.dir)}${esc(t(`cn.${c.dir}`))}</span></button>`).join('')}</div></section>`;
  return `<div class="cn-lists">${['on', 'wait', 'idea'].map(group).join('')}</div>`;
}
export function connectPage() {
  const legend = `<div class="cn-leg cn-w"><span class="cn-li">${ln('on')}${tag('on')}</span><span class="cn-li">${ln('wait')}${tag('wait')}</span><span class="cn-li">${ln('idea')}${tag('idea')}</span>
    <span class="cn-dirs">${['in', 'out', 'both'].map((d) => `<span>${dirIc(d)}${esc(t(`cn.${d}`))}</span>`).join('')}</span></div>`;
  return `<header class="vh"><a class="icon-btn back" href="#/podesavanja/o-aplikaciji" aria-label="${esc(t('about.title'))}">${icon('chevL')}</a><div class="vh-t"><h1>${esc(t('cn.title'))}</h1><p class="sub">${esc(t('cn.sub'))}</p></div></header>
    <div class="pane-scroll page cn-page"><div class="cn-wrap">
      ${legend}${mapHtml()}${listsHtml()}
      <p class="note cn-foot cn-legend-line">${icon('info')}<span>${esc(t('cn.note'))}</span></p>
      <p class="note cn-foot">${icon('shield')}<span>${esc(t('cn.foot'))}${' '}<span class="cn-w">${esc(t('cn.hintMap'))}</span></span></p>
    </div></div>`;
}
export function connectSheet(id) {
  const c = CONNECTIONS.find((x) => x.id === id); if (!c) return;
  const need = { none: 'check', key: 'lock', acct: 'user' }[c.needs];
  sheet({
    title: name(c), sub: t(`cn.${c.id}.s`), className: 'cn-sh', size: 'sm',
    actions: [{ label: t('common.close'), kind: 'ghost' }, ...(c.id === 'gem' ? [{ label: t('gem.setUp'), kind: 'primary', onClick: () => { location.hash = '#/podesavanja/gemini'; } }] : [])],
    body: `<div class="cn-st">${tag(c.tier)}<span class="cn-dd">${dirIc(c.dir)}${esc(t(`cn.${c.dir}`))}</span></div>
      <h3 class="cn-h">${esc(t(c.tier === 'on' ? 'cn.what' : 'cn.whatIdea'))}</h3><p class="cn-p">${esc(t(`cn.${c.id}.w`))}</p>
      <h3 class="cn-h">${esc(t('cn.needs'))}</h3><div class="set-row cn-need"><span class="set-ic">${icon(need)}</span><div class="set-t"><b>${esc(t(`cn.need.${c.needs}`))}</b><small>${esc(t(`cn.${c.id}.k`))}</small></div></div>
      <h3 class="cn-h">${esc(t('cn.where'))}</h3><p class="cn-p">${esc(t(`cn.${c.id}.d`))}</p>
      ${c.tier !== 'on' ? `<div class="cn-warn">${icon('info')}<span>${esc(t(c.tier === 'wait' ? 'cn.warnWait' : 'cn.warnIdea'))}</span></div>` : ''}`,
  });
}
