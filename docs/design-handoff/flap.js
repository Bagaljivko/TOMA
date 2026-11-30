(() => {
// Split-flap "Toma radi" board inside the call bubble. window.__F = { t, RM, SLOW, END }
const F = window.__F; const t = F.t || 0, RM = !!F.RM, SLOW = !!F.SLOW, E = F.E == null ? -1 : F.E, END = E >= 0 ? 1 : 0;
const clamp = (v) => Math.max(0, Math.min(1, v)), io = (x) => x < .5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
if (!window.__fcss) { window.__fcss = 1; const s = document.createElement('style'); s.textContent = `
.fb{--ink:#EDEDEC;--tile:#1C1C1F;--seam:#0A0A0B;--acc:#FF6A4D;background:#0A0A0B;border-radius:10px;padding:10px 12px 11px 10px;display:grid;gap:9px;justify-self:start;font-family:'Geist Mono',ui-monospace,Menlo,monospace;
 box-shadow:inset 0 0 0 1px rgba(255,255,255,.06)}
.is-dark .fb{box-shadow:inset 0 0 0 1px rgba(255,255,255,.08)}
.fb-r{display:flex;align-items:center;gap:6px}.fb-w{display:flex;gap:2px}.fb-w+.fb-w{margin-left:4px}
.fb-rows{display:grid;gap:4px}.fb-rows .fb-h{width:200px;flex:none}
.fc{position:relative;width:15px;height:21px;border-radius:3px;overflow:hidden;flex:none;box-shadow:inset 0 -1px 0 rgba(0,0,0,.45)}
.fc.s{width:12px;height:17px;border-radius:2.5px}
.fc i{position:absolute;left:0;right:0;height:50%;overflow:hidden}
.fc i.t{top:0;transform-origin:50% 100%}.fc i.b{top:50%;transform-origin:50% 0}
.fc em{position:absolute;left:0;right:0;top:0;height:21px;line-height:21px;text-align:center;font:600 14px/21px 'Geist Mono',ui-monospace,monospace;font-style:normal;color:var(--ink);background:var(--tile)}
.fc.s em{height:17px;line-height:17px;font-size:11px;color:#D6D6D2}
.fc i.b em{top:-10.5px}.fc.s i.b em{top:-8.5px}
.fc em.a{color:var(--acc)} .fc em.x{background:color-mix(in srgb,var(--acc) 50%,var(--tile))}
.fc::after{content:'';position:absolute;left:0;right:0;top:calc(50% - .5px);height:1px;background:var(--seam);z-index:3}
.fc i.f{z-index:2}
.fb-st{font-size:14.5px;color:var(--text-2);line-height:1.35}.fb-st.slow{color:var(--muted)}
.vh-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.pend{position:relative;overflow:hidden}.pend>.lay{position:absolute;left:0;right:0;top:0}
`; document.head.append(s); }
// deterministic random letters (Latin only)
const AL = 'ABCDEFGHIJKLMNOPRSTUVZ0123456789ŠĐČĆŽ';
const rnd = (a, b, c) => { let h = (a * 73856093) ^ (b * 19349663) ^ (c * 83492791); h = (h ^ (h >>> 13)) * 1274126177; return AL[Math.abs(h ^ (h >>> 16)) % AL.length]; };
const FD = 0.08, ST = 0.09; // fold duration, step between letters
// a cell = list of events [time, char]; render the state at time t
const cell = (ev, tt, small, accFrom) => {
  let k = -1; for (let i = 0; i < ev.length; i++) if (ev[i][0] <= tt) k = i;
  const cur = k < 0 ? ' ' : ev[k][1], prev = k <= 0 ? ' ' : ev[k - 1][1], p = k < 0 ? 1 : (tt - ev[k][0]) / FD;
  const acc = (c, i) => accFrom != null && i >= accFrom && c !== ' ' && c !== '■';
  const isAcc = (c, idx) => acc(c, idx);
  const em = (c, a) => `<em class="${c === '■' ? 'x' : ''}${a ? ' a' : ''}">${c === '■' || c === ' ' ? '' : c}</em>`;
  const settled = k === ev.length - 1;
  const aCur = k === ev.s && isAcc(cur, k), aPrev = k - 1 === ev.s && isAcc(prev, k);
  const cls = small ? 'fc s' : 'fc';
  if (p >= 1) return `<span class="${cls}"><i class="t">${em(cur, aCur)}</i><i class="b">${em(cur, aCur)}</i></span>`;
  // fold: old top flap falls (scaleY 1->0), then new bottom flap lands (0->1)
  const top = `<i class="t">${em(cur, aCur)}</i>`, bot = `<i class="b">${em(prev, aPrev)}</i>`;
  let flap;
  if (p < .5) { const s = Math.cos(p / .5 * Math.PI / 2); flap = `<i class="t f" style="transform:scaleY(${s.toFixed(3)});filter:brightness(${(1 - .35 * (1 - s)).toFixed(2)})">${em(prev, aPrev)}</i>`; }
  else { const s = Math.sin((p - .5) / .5 * Math.PI / 2); flap = `<i class="b f" style="transform:scaleY(${s.toFixed(3)});filter:brightness(${(.7 + .3 * s).toFixed(2)})">${em(cur, aCur)}</i>`; }
  return `<span class="${cls}">${top}${bot}${flap}</span>`;
};
// schedule: a word flips through n random letters then settles; letters settle left to right
const word = (txt, t0, seed, stag = .035, n = 3) => [...txt].map((ch, i) => {
  if (ch === ' ') return null; const s = t0 + i * stag, ev = [];
  for (let j = 0; j < n; j++) ev.push([s + j * ST, rnd(seed, i, j)]); ev.push([s + n * ST, ch]); ev.s = n; return ev; });
const clear = (evs, t1, stag, seed) => evs.forEach((ev, i) => { if (ev) { ev.push([t1 + i * stag, rnd(seed, i, 99)]); ev.push([t1 + i * stag + ST, ' ']); } });
// --- header TOMA RADI (settles once, then holds) ---
const HD = 'TOMA RADI', T0 = RM ? -9 : 0;
const hd = word(HD, T0 + .05, 1, .05, 4);
// --- rows loop ---
const L = 2.8, LS = .62; // loop length, loop start
const ROWS = [['UKRATKO', 2], ['KLJUČNE TAČKE', 4], ['SLEDEĆI KORACI', 3]];
const tl = RM ? 1.95 : SLOW ? 1.95 : t - LS; const lp = tl < 0 ? 0 : Math.floor(tl / L), lt = tl < 0 ? -1 : tl - lp * L;
const rows = ROWS.map(([h, n], r) => { const s = .1 + r * .42; const hw = word(h, s, 10 + r + lp * 7, .035, 3);
  const bars = Array.from({ length: n }, (_, j) => [[s + .55 + j * .05, rnd(lp, r, j)], [s + .55 + j * .05 + ST, '■']]);
  const all = [...hw, ...bars]; if (!END) clear(all, 2.3 + r * .06, .018, lp + 3); return { hw, bars, txt: h }; });
// --- final flip (END): every tile flips once to blank, cascade left to right ---
const endT = Math.max(0, E);
if (END > 0) { const all = [...hd, ...rows.flatMap((r) => [...r.hw, ...r.bars])]; let i = 0; all.forEach((ev) => { if (!ev) return; ev.push([100 + (i % 14) * .02 + Math.floor(i / 14) * .04, rnd(9, i, 1)]); ev.push([100 + (i % 14) * .02 + Math.floor(i / 14) * .04 + ST, ' ']); i++; }); }
const T = (RM ? 99 : t), TR = END > 0 ? 100 + endT : lt;
const ht = END > 0 ? 100 + endT : T;
const sp = '<span style="width:6px;flex:none"></span>';
const hdr = `<div class="fb-r fb-hd"><div class="fb-w">${hd.map((ev, i) => ev ? cell(ev, ht, false, i < 4 ? 0 : 99) : sp).join('')}</div></div>`;
const rowsH = rows.map((r) => `<div class="fb-r"><div class="fb-w fb-h">${r.hw.map((ev) => ev ? cell(ev, TR, true) : '<span style="width:5px;flex:none"></span>').join('')}</div><div class="fb-w">${r.bars.map((ev) => cell(ev, TR, true)).join('')}</div></div>`).join('');
const board = `<div class="fb" aria-hidden="true">${hdr}<div class="fb-rows">${rowsH}</div></div>`;
const st = SLOW ? `<div class="fb-st slow" role="status">Toma radi… malo duže nego obično</div>` : `<div class="vh-sr" role="status">Toma radi…</div>`;
const sec = 14 + Math.floor(t);
const who = `<div class="rc-who"><span class="avatar">T</span><b>Toma</b><time>sada · 0:${String(14).padStart(2, '0')}</time></div>`;
const I = (d) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const fin = `<div class="rc-who"><span class="avatar" style="background:var(--surface-3);color:var(--text)">NP</span><b>Nikola Petrović</b><span>· Turist Plus</span><time>sada</time></div><p style="margin:0;font-size:14.5px;line-height:1.4">Potvrdio 45 putnika za Zlatibor, 11–13. april. Traži ponudu do petka.</p><div class="chips"><span class="tag">${I('<rect x="3" y="5.5" width="18" height="13" rx="3"/><path d="M4 7.5l8 6 8-6"/>')}Mejl</span><span class="tag">${I('<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>')}Kalendar</span></div>`;
const bub = document.querySelector('.rc-prep'); if (!bub) return;
bub.style.cssText = ''; bub.className = 'rc-msg tomi rc-prep';
const body = `${who}<div style="display:grid;gap:8px;padding:2px 0 2px">${board}${st}</div>`;
const M = clamp((E - .5) / .7); // morph after the final flip
if (END > 0) {
  bub.innerHTML = `<div class="pend"><div class="lay a" style="display:grid;gap:4px">${body}</div><div class="lay b" style="display:grid;gap:4px">${fin}</div></div>`;
  const a = bub.querySelector('.lay.a'), b = bub.querySelector('.lay.b'), ha = a.offsetHeight, hb = b.offsetHeight, e = io(M);
  bub.querySelector('.pend').style.height = (ha + (hb - ha) * e) + 'px';
  a.style.opacity = 1 - clamp(M / .35); a.style.transform = `translateY(${-6 * e}px)`;
  b.style.opacity = clamp((M - .3) / .7); b.style.transform = `translateY(${6 * (1 - e)}px)`;
} else bub.innerHTML = body;
})();
