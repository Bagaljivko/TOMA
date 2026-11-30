(() => {
// Three "fit" directions for the Toma processing bubble. window.__F = { V:'A'|'B'|'C', t, RM, SLOW, E }
const F = window.__F, V = F.V, t = F.t || 0, RM = !!F.RM, SLOW = !!F.SLOW, E = F.E == null ? -1 : F.E, END = E >= 0;
const clamp = (v) => Math.max(0, Math.min(1, v)), io = (x) => x < .5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2, eo = (x) => 1 - (1 - x) ** 3;
if (!window.__fitcss) { window.__fitcss = 1; const s = document.createElement('style'); s.textContent = `
.vh-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.pend{position:relative;overflow:hidden}.pend>.lay{position:absolute;left:0;right:0;top:0}
.fc{position:relative;display:inline-block;overflow:hidden;flex:none}
.fc i{position:absolute;left:0;right:0;height:50%;overflow:hidden;font-style:normal}
.fc i.t{top:0;transform-origin:50% 100%}.fc i.b{top:50%;transform-origin:50% 0}.fc i.f{z-index:2}
.fc em{position:absolute;left:0;right:0;top:0;text-align:center;font-style:normal}
/* A: glass flaps */
.ga{display:grid;gap:8px;padding:2px 0 4px}
.ga-r{display:flex;align-items:center;gap:3px}.ga-sp{width:7px;flex:none}
.ga .fc{width:18px;height:26px;border-radius:6px;--tile:linear-gradient(180deg,#FCFCFB,#F1F1EE 50%,#EAEAE6 50.1%,#F0F0EC)}
.ga .fc em{height:26px;font:600 14.5px/26px var(--mono);color:var(--text);background:var(--tile)}
.ga .fc i.b em{top:-13px}
.ga .fc::before{content:'';position:absolute;inset:0;border-radius:inherit;z-index:4;pointer-events:none;box-shadow:inset 0 1px .5px rgba(255,255,255,1),inset 0 0 0 .5px rgba(20,20,20,.10),inset 0 -1px 1px rgba(20,20,20,.05)}
.ga .fc::after{content:'';position:absolute;left:1px;right:1px;top:calc(50% - .5px);height:1px;background:rgba(20,20,20,.07);z-index:3}
.ga .fc b{position:absolute;inset:0;z-index:3;pointer-events:none;background:linear-gradient(180deg,color-mix(in srgb,var(--o-1) 30%,transparent),color-mix(in srgb,var(--o-1) 10%,transparent))}
.ga .s .fc{width:14px;height:20px}.ga .s .fc em{height:20px;font:600 11px/20px var(--mono);color:var(--text-2)}.ga .s .fc i.b em{top:-10px}
.ga .fc.gh{opacity:.32}
.ga-dots{margin-left:auto;display:flex;gap:4px;padding-right:2px}.ga-dots i{width:6px;height:6px;border-radius:50%;background:var(--line-strong)}.ga-dots i.on{background:var(--text-2)}
.is-dark .ga .fc{--tile:linear-gradient(180deg,#2E2E33,#27272B 50%,#222226 50.1%,#26262A)}
.is-dark .ga .fc::before{box-shadow:inset 0 1px .5px rgba(255,255,255,.16),inset 0 0 0 .5px rgba(255,255,255,.07),inset 0 -1px 1px rgba(0,0,0,.3)}
.is-dark .ga .fc::after{background:rgba(0,0,0,.45)}
.fit-st{font-size:13.5px;color:var(--muted);line-height:1.35}
/* B: one-line board */
.gb{display:grid;gap:9px;padding:2px 0 4px}
.gb-l{display:flex;align-items:center;height:22px;font:600 15.5px/22px var(--font);color:var(--text);white-space:nowrap}
.gb-l .fc{height:22px}.gb-l .fc em{height:22px;line-height:22px;background:var(--surface);color:inherit}.gb-l .fc i.b em{top:-11px}
.gb-l .fc u{position:absolute;left:0;right:0;top:calc(50% - .5px);height:1px;background:var(--line-strong);z-index:3}
.gb-l .m{color:var(--muted);font-weight:500}
.gb-rows{display:grid;gap:7px}
.gb-r{display:grid;grid-template-columns:112px 1fr;align-items:center;gap:8px}
.gb-r .h{display:flex;height:16px;font:600 11px/16px var(--font);letter-spacing:.06em;color:var(--muted);white-space:nowrap}
.gb-r .h .fc{height:16px}.gb-r .h .fc em{height:16px;line-height:16px;background:var(--surface);color:inherit}.gb-r .h .fc i.b em{top:-8px}
.gb-bar{position:relative;height:8px;border-radius:6px;background:var(--surface-2);overflow:hidden}
.gb-bar i{position:absolute;top:0;bottom:0;width:46%;background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--o-1) 34%,transparent),transparent)}
.gb-bar b{position:absolute;inset:0;border-radius:inherit;background:color-mix(in srgb,var(--o-1) 26%,transparent)}
.is-dark .gb-bar i{background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--o-1) 30%,transparent),transparent)}
/* C: liquid sorting */
.gcw{display:grid;gap:8px;padding:2px 0 4px}
.gc-st{font-size:14.5px;color:var(--text-2);line-height:1.35}.gc-st .m{color:var(--muted)}
.gc-p{position:relative;border-radius:10px;padding:10px 12px;display:grid;gap:9px;overflow:hidden;background:color-mix(in srgb,var(--surface-2) 72%,transparent);box-shadow:inset 0 1px .5px rgba(255,255,255,1),inset 0 0 0 .5px rgba(20,20,20,.07),inset 0 -8px 14px -12px rgba(20,20,20,.10)}
.is-dark .gc-p{background:color-mix(in srgb,var(--surface-2) 80%,transparent);box-shadow:inset 0 1px .5px rgba(255,255,255,.12),inset 0 0 0 .5px rgba(255,255,255,.06),inset 0 -8px 14px -12px rgba(0,0,0,.5)}
.gc-r{display:grid;grid-template-columns:104px 1fr;align-items:center;gap:6px;height:20px}
.gc-r .h{font:600 10.5px/1 var(--font);letter-spacing:.07em;color:var(--muted);white-space:nowrap}
.gc-slot{position:relative;height:20px}
.gc-slot .bar{position:absolute;left:0;top:6px;height:8px;border-radius:6px;background:color-mix(in srgb,var(--surface-3) 80%,transparent)}
.gc-w{position:absolute;left:0;top:0;height:20px;padding:0 7px;border-radius:6px;font:500 12.5px/20px var(--font);white-space:nowrap;color:var(--text-2);background:var(--surface);box-shadow:0 0 0 .5px var(--line-strong),0 2px 6px -3px rgba(20,20,20,.18)}
.is-dark .gc-w{background:var(--surface-3);box-shadow:0 0 0 .5px rgba(255,255,255,.08),0 2px 6px -3px rgba(0,0,0,.6)}
.gc-sh{position:absolute;inset:-10px;pointer-events:none;background:linear-gradient(105deg,transparent 38%,rgba(255,255,255,.75) 50%,transparent 62%)}
.is-dark .gc-sh{background:linear-gradient(105deg,transparent 38%,rgba(255,255,255,.07) 50%,transparent 62%)}
`; document.head.append(s); }
// ---- split-flap cell (shared) ----
const AL = 'ABCDEFGHIJKLMNOPRSTUVZŠĐČĆŽ', al = 'abcdeghijklmnoprstuvzšđčćž';
const rnd = (a, b, c, low) => { let h = (a * 73856093) ^ (b * 19349663) ^ (c * 83492791); h = (h ^ (h >>> 13)) * 1274126177; const S = low ? al : AL; return S[Math.abs(h ^ (h >>> 16)) % S.length]; };
const FD = .1, ST = .1;
const esc = (c) => c === ' ' ? '&nbsp;' : c;
const cell = (ev, tt, o = {}) => {
  let k = -1; for (let i = 0; i < ev.length; i++) if (ev[i][0] <= tt) k = i;
  const cur = k < 0 ? (o.blank ?? ' ') : ev[k][1], prev = k <= 0 ? (o.blank ?? ' ') : ev[k - 1][1], p = k < 0 ? 1 : (tt - ev[k][0]) / FD;
  const em = (c) => `<em>${esc(c)}</em>`, sty = o.w ? ` style="width:${o.w}px"` : '', hl = o.hl ? `<b style="opacity:${o.hl.toFixed(3)}"></b>` : '';
  if (p >= 1) return `<span class="fc${cur === ' ' && o.ghost ? ' gh' : ''}"${sty}><i class="t">${em(cur)}</i><i class="b">${em(cur)}</i>${hl}</span>`;
  const seam = o.seam ? `<u style="opacity:${(Math.sin(p * Math.PI) * .9).toFixed(2)}"></u>` : '';
  let flap; const dim = o.dim ?? .3;
  if (p < .5) { const s = Math.cos(p / .5 * Math.PI / 2); flap = `<i class="t f" style="transform:scaleY(${s.toFixed(3)});filter:brightness(${(1 - dim * (1 - s)).toFixed(2)})">${em(prev)}</i>`; }
  else { const s = Math.sin((p - .5) / .5 * Math.PI / 2); flap = `<i class="b f" style="transform:scaleY(${s.toFixed(3)});filter:brightness(${(1 - dim + dim * s).toFixed(2)})">${em(cur)}</i>`; }
  return `<span class="fc"${sty}><i class="t">${em(cur)}</i><i class="b">${em(prev)}</i>${flap}${seam}${hl}</span>`;
};
// a word flips through n random letters then settles; letters settle left to right
const word = (txt, t0, seed, stag, n, low) => [...txt].map((ch, i) => { const s = t0 + i * stag, ev = [];
  if (ch === ' ' || ch === '…' || ch === '.') { ev.push([s + n * ST * .5, ch]); return ev; }
  for (let j = 0; j < n; j++) ev.push([s + j * ST, rnd(seed, i, j, low && ch === ch.toLowerCase())]); ev.push([s + n * ST, ch]); return ev; });
// width of each char in a font (B uses proportional text)
const cv = window.__cv || (window.__cv = document.createElement('canvas').getContext('2d'));
const cw = (ch, font, ls = 0) => { cv.font = font; return cv.measureText(ch === ' ' ? ' ' : ch).width + ls; };
// ---- bubble chrome ----
const who = `<div class="rc-who"><span class="avatar">T</span><b>Toma</b><time>sada · 0:14</time></div>`;
const I = (d) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const fin = `<div class="rc-who"><span class="avatar" style="background:var(--surface-3);color:var(--text)">NP</span><b>Nikola Petrović</b><span>· Turist Plus</span><time>sada</time></div><p style="margin:0;font-size:14.5px;line-height:1.4">Potvrdio 45 putnika za Zlatibor, 11–13. april. Traži ponudu do petka.</p><div class="chips"><span class="tag">${I('<rect x="3" y="5.5" width="18" height="13" rx="3"/><path d="M4 7.5l8 6 8-6"/>')}Mejl</span><span class="tag">${I('<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>')}Kalendar</span></div>`;
const sr = `<div class="vh-sr" role="status">${SLOW ? 'Toma radi… malo duže nego obično' : 'Toma radi…'}</div>`;
const slowLine = SLOW ? `<div class="fit-st" aria-hidden="true">Toma radi… malo duže nego obično</div>` : '';
const T = RM ? 99 : t; // RM: everything already settled
let body = '', endFrac = 0;
const H = ['UKRATKO', 'KLJUČNE TAČKE', 'SLEDEĆI KORACI'];
if (V === 'A') {
  // header tiles settle once; then a stage line flips UKRATKO -> KLJUČNE TAČKE -> SLEDEĆI KORACI; one orange sheen per loop
  const hd = word('TOMA RADI', .05, 1, .05, 3);
  const SD = SLOW ? 1.6 : 1.0, L = SD * 3, LS = 1.0; const tl = Math.max(0, T - LS); const lp = Math.floor(tl / L), lt = tl - lp * L;
  const st = RM ? Math.floor(t / 2) % 3 : Math.floor(lt / SD);
  const W = 14; const ev = Array.from({ length: W }, () => []);
  // build flip history: previous stage text -> 1 random -> current stage text (letters staggered)
  const S0 = RM ? -1 : (T < LS ? -1 : 0);
  if (RM) { const tx = H[st].padEnd(W); ev.forEach((e, i) => e.push([0, tx[i]])); }
  else if (S0 >= 0) { const nStage = Math.floor(tl / SD); const from = Math.max(0, nStage - 1);
    for (let n = from; n <= nStage; n++) { const tx = H[n % 3].padEnd(W), t0 = LS + n * SD; ev.forEach((e, i) => { const s = t0 + i * .03; if (n === 0 || H[(n + 2) % 3].padEnd(W)[i] !== tx[i] || true) { if (tx[i] !== ' ' || (n > 0 && H[(n + 2) % 3].padEnd(W)[i] !== ' ')) e.push([s, tx[i] === ' ' ? ' ' : rnd(n, i, 5)]); e.push([s + ST, tx[i]]); } }); } }
  let endFlip = 0; if (END) endFlip = 1;
  const hev = hd.map((e) => e.slice());
  if (END) { [...hev, ...ev].forEach((e, i) => { const s = 100 + i * .018; e.push([s, ' ']); }); }
  const tt = END ? 100 + E : T;
  const sweep = RM || END ? -9 : (lt / L) * 1.6 - .2; // 0..1 across the header during the first ~60% of a loop
  const hdr = hev.map((e, i) => { if ('TOMA RADI'[i] === ' ') return '<span class="ga-sp"></span>'; const x = i / 8, d = Math.abs(sweep - x); const hl = T < LS ? 0 : clamp(1 - d / .22) * .9; return cell(e, tt, { hl, dim: .12, ghost: 1 }); }).join('');
  const sl = ev.map((e) => cell(e, tt, { dim: .12, ghost: 1 })).join('');
  const dots = `<div class="ga-dots">${[0, 1, 2].map((i) => `<i class="${S0 >= 0 || RM ? (i === st ? 'on' : '') : ''}"></i>`).join('')}</div>`;
  body = `<div class="ga" aria-hidden="true"><div class="ga-r">${hdr}</div><div class="ga-r s">${sl}${dots}</div></div>${slowLine}${sr}`;
  endFrac = clamp((E - .45) / .7);
} else if (V === 'B') {
  // the line itself flips in (proportional ink text, no tiles), headings flip in once, bars carry a soft orange shimmer
  const f1 = '600 15.5px Geist', f2 = '600 11px Geist';
  const base = 'Toma radi…', ext = ' malo duže nego obično';
  const lev = word(base, .05, 3, .045, 2, true);
  let xev = []; if (SLOW) xev = word(ext, 20.0, 4, .03, 1, true);
  const line = lev.map((e, i) => cell(e, END ? 99 : T, { w: cw(base[i], f1), seam: 1, dim: .06 })).join('') +
    (SLOW ? `<span class="m" style="display:flex">${xev.map((e, i) => cell(e, RM ? 99 : t, { w: cw(ext[i], '500 15.5px Geist'), seam: 1, dim: .06 })).join('')}</span>` : '');
  const hs = H.map((h, r) => word(h, .55 + r * .18, 20 + r, .025, 2));
  const L = SLOW ? 3.6 : 2.4, LS = 1.15; const tl = T - LS, lt = ((tl % L) + L) % L;
  const W = [.72, .9, .56];
  const rows = H.map((h, r) => { const hh = hs[r].map((e, i) => cell(e, T, { w: cw(h[i], f2, 11 * .06), seam: 1, dim: .05 })).join('');
    const a = (lt - r * .26 * (L / 2.4)) / (1.25 * L / 2.4), x = -50 + a * 150;
    const sh = !RM && !END && tl > 0 && a >= 0 && a <= 1 ? `<i style="left:${x.toFixed(1)}%;opacity:${Math.sin(a * Math.PI).toFixed(2)}"></i>` : '';
    const fill = RM ? `<b style="opacity:.35"></b>` : END ? `<b style="opacity:${(.4 + .6 * clamp((E - r * .08) / .35)).toFixed(2)}"></b>` : '';
    const grow = clamp((T - (.75 + r * .18)) / .5);
    return `<div class="gb-r"><div class="h">${hh}</div><div class="gb-bar" style="width:${(W[r] * 100 * eo(grow)).toFixed(1)}%">${sh}${fill}</div></div>`; }).join('');
  body = `<div class="gb" aria-hidden="true"><div class="gb-l">${line}</div><div class="gb-rows">${rows}</div></div>${sr}`;
  endFrac = clamp((E - .45) / .7);
} else {
  // C: transcript words drift into a frosted panel, settle in their row, melt into a bar; a slow liquid sheen once per loop
  const WD = [['Turist Plus, Zlatibor', '45 putnika', 'ponuda do petka'], ['potvrda grupe', '11–13. april', 'dodati u kalendar']];
  const L = SLOW ? 4.4 : 3.0, k = L / 3.0; const tl = Math.max(0, T - .25), lp = Math.floor(tl / L), lt = tl - lp * L;
  const ww = WD[lp % 2];
  const bw = [[70, 62], [58, 74], [66, 52]];
  const rows = H.map((h, r) => {
    const a0 = (.1 + r * .32) * k, a = RM ? 1 : END ? 1 : clamp((lt - a0) / (.9 * k)), e = eo(a);
    const out = RM || END ? 0 : clamp((lt - (2.45 * k + r * .06)) / (.45 * k));
    const x = 150 * (1 - e) + (r === 1 ? -20 : 10) * (1 - e) * Math.sin(e * Math.PI), y = -14 * (1 - e) * (1 - e);
    const op = (RM ? 1 : clamp(a * 2.2)) * (1 - out), bl = 3 * (1 - e) + 2 * out;
    const land = !RM && !END && a > .85 && a < 1 ? 1 : (a >= 1 && lt - (a0 + .9 * k) < .5 * k && !RM && !END) ? 1 - (lt - (a0 + .9 * k)) / (.5 * k) : 0;
    const col = land > 0 ? `color-mix(in srgb,var(--o-ink) ${(land * 100).toFixed(0)}%,var(--text-2))` : END ? 'var(--text)' : 'var(--text-2)';
    const wdiv = `<span class="gc-w" style="transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${(1 - .12 * out).toFixed(3)});opacity:${op.toFixed(3)};filter:blur(${bl.toFixed(2)}px);color:${col}">${ww[r]}</span>`;
    const bar = `<span class="bar" style="width:${bw[r][lp % 2]}%;opacity:${RM ? .9 : (.55 + .45 * out).toFixed(2)}"></span>`;
    return `<div class="gc-r"><span class="h">${h}</span><span class="gc-slot">${bar}${wdiv}</span></div>`; }).join('');
  const s = RM || END ? -1 : clamp((lt - 1.15 * k) / (1.5 * k));
  const sheen = s > 0 && s < 1 ? `<span class="gc-sh" style="transform:translateX(${(-110 + 220 * io(s)).toFixed(1)}%)"></span>` : '';
  const st = SLOW ? `Toma radi… <span class="m">malo duže nego obično</span>` : 'Toma radi…';
  body = `<div class="gcw"><div class="gc-st" role="status">${st}</div><div class="gc-p" aria-hidden="true">${rows}${sheen}</div></div>`;
  endFrac = clamp((E - .3) / .7);
}
const bub = document.querySelector('.rc-prep'); if (!bub) return;
bub.style.cssText = ''; bub.className = 'rc-msg tomi rc-prep';
const inner = `${who}<div style="padding:2px 0">${body}</div>`;
if (END) {
  bub.innerHTML = `<div class="pend"><div class="lay a" style="display:grid;gap:4px">${inner}</div><div class="lay b" style="display:grid;gap:4px">${fin}</div></div>`;
  const a = bub.querySelector('.lay.a'), b = bub.querySelector('.lay.b'), ha = a.offsetHeight, hb = b.offsetHeight, e = io(endFrac);
  bub.querySelector('.pend').style.height = (ha + (hb - ha) * e) + 'px';
  a.style.opacity = 1 - clamp(endFrac / .35); a.style.transform = `translateY(${-6 * e}px)`;
  b.style.opacity = clamp((endFrac - .3) / .7); b.style.transform = `translateY(${6 * (1 - e)}px)`;
} else bub.innerHTML = inner;
})();
