(() => {
const O = window.__O || {}; // S: rest|morph|rec|done ; P morph 0..1 ; TM ; W ; PH ring phase ; LV level ; B bubble 0..1 ; RM reduced
const S = O.S || 'rest';
const I = (d) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const MIC = '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5M9 20.5h6"/>';
const STOP = '<rect x="7" y="7" width="10" height="10" rx="2.2" fill="currentColor" stroke="none"/>';
const X = '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>';
const MAIL = '<rect x="3" y="5.5" width="18" height="13" rx="3"/><path d="M4 7.5l8 6 8-6"/>';
const CAL = '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>';
const SRCH = '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>';
const TASK = '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.5 12.2l2.4 2.4 4.6-4.9"/>';
const CHEV = '<path d="M9.5 6l6 6-6 6"/>';
const RT = '<path d="M3.5 18.5V6h4.3a3.4 3.4 0 0 1 0 6.8H3.5M7.2 12.8l3 5.7M13 6h8M17 6v12.5"/>';
document.querySelectorAll('section.rc').forEach((e)=>e.remove());
if (!window.__c3g) { window.__c3g = 1;
const st = document.createElement('style'); st.textContent = `
body.is-demo .vh h1::after{content:none!important;display:none!important}
.vh-t:has(.rc-srch){display:flex;align-items:center;justify-content:space-between;width:100%}
.rc-srch{width:44px;height:44px;border-radius:50%;display:grid;place-items:center;color:var(--text-2);border:1px solid var(--line);background:var(--surface)}
.rc-srch .ic{width:20px;height:20px}
.rc .pane-scroll{padding-bottom:170px!important}
.rc-pin{position:sticky;top:-12px;z-index:3;margin:-12px -14px 0;padding:12px 14px 8px;background:linear-gradient(180deg,var(--bg) 80%,transparent)}
.rc-due{display:flex;align-items:center;gap:10px;width:100%;min-height:44px;padding:0 10px 0 14px;margin:0;border:1px solid var(--line);border-radius:var(--r-pill);background:var(--surface);box-shadow:0 6px 14px -10px rgba(0,0,0,.25);font-size:14px;color:var(--text);text-align:left}
.rc-due .ic{width:18px;height:18px;color:var(--text-2)} .rc-due .t{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis} .rc-due b{font-weight:600}
.rc-due .chev{color:var(--muted);display:grid;place-items:center}
.rc-feed{display:flex;flex-direction:column;gap:12px;justify-content:flex-end;min-height:calc(100% - 50px)}
.rc-day{align-self:center;font-size:12px;color:var(--muted);font-weight:600;margin:4px 0}
.rc-msg{align-self:flex-start;width:92%;background:var(--surface);border:1px solid var(--line);border-radius:6px var(--r-field) var(--r-field) var(--r-field);padding:8px 12px 10px;display:grid;gap:4px}
.rc-who{display:flex;align-items:center;gap:8px;min-height:34px;font-size:13px;min-width:0}
.rc-who .avatar{width:26px;height:26px;font-size:10.5px;flex:none;background:var(--surface-3)}
.rc-who b{font-weight:600;text-decoration:underline;text-decoration-color:var(--line-strong);text-decoration-thickness:1.5px;text-underline-offset:3px;white-space:nowrap}
.rc-who span{color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.rc-who time{margin-left:auto;font:500 11.5px var(--mono);color:var(--muted);padding-left:8px;white-space:nowrap}
.rc-msg p{margin:0;font-size:14.5px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.rc-msg .chips{display:flex;gap:6px;margin-top:4px}.rc-msg .tag{gap:4px}
.rc-msg.tomi .avatar{background:var(--text);color:var(--bg)} .rc-msg.tomi b{text-decoration:none}
.rc-prep p{display:flex;align-items:center;gap:8px;color:var(--text-2)}
.rc-dots{display:inline-flex;gap:3px}.rc-dots i{width:5px;height:5px;border-radius:50%;background:var(--muted)}
.rc-sk{height:9px;border-radius:6px;background:var(--surface-2);margin-top:4px}.rc-sk.s{width:62%}
/* the morphing element: FAB pill <-> recording panel */
.rc-m{position:absolute;z-index:6;overflow:hidden;box-shadow:0 18px 40px -18px rgba(0,0,0,.45),0 2px 6px rgba(0,0,0,.12)}
.rc-m .surf{position:absolute;inset:0;background:var(--surface);border:1px solid var(--line);border-radius:inherit}
.rc-m .or{position:absolute;inset:0;background-color:var(--o-2);background-image:linear-gradient(180deg,var(--o-1),var(--o-2));box-shadow:inset 0 1px 0 rgba(255,255,255,.22)}
.rc-m .fab{position:absolute;right:0;bottom:0;height:56px;display:flex;align-items:center;gap:10px;padding:0 22px 0 18px;color:var(--o-on);font-weight:650;font-size:16px;white-space:nowrap}
.rc-m .fab .ic{width:24px;height:24px}
.rc-fabsh{position:absolute;z-index:5;border-radius:999px;box-shadow:0 12px 24px -10px var(--o-glow),0 2px 6px rgba(0,0,0,.16)}
.rc-pan{position:absolute;right:0;bottom:0;height:216px;padding:14px 14px 12px;display:grid;grid-template-rows:auto 1fr auto;gap:8px}
.rc-pan .h{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;color:var(--bad)} .rc-pan .h small{color:var(--muted);font-weight:500}
.rc-pan .dot{width:8px;height:8px;border-radius:50%;background:var(--bad)}
.rc-pan .tm{margin-left:auto;font:600 15px var(--mono);font-variant-numeric:tabular-nums;color:var(--text)}
.rc-pan p{margin:0;font-size:15.5px;line-height:1.45;color:var(--text);overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical} .rc-pan p i{font-style:normal;color:var(--muted)}
.rc-pan .row{display:flex;align-items:center;gap:12px}
.rc-x{width:48px;height:48px;border-radius:50%;display:grid;place-items:center;border:1px solid var(--line);background:var(--surface-2);color:var(--text-2);flex:none}.rc-x .ic{width:18px;height:18px}
.rc-wave{flex:1;display:flex;align-items:center;justify-content:center;gap:3px;height:48px}
.rc-wave i{width:3px;border-radius:3px;background:var(--text-2);opacity:.8}
.rc-stop{position:relative;flex:none;height:56px;padding:0 20px 0 16px;border-radius:999px;display:flex;align-items:center;gap:8px;background:var(--bad);color:var(--o-on);font-weight:650;font-size:16px}
.rc-stop .ic{width:22px;height:22px}
`; document.head.append(st);
const a = document.querySelector('.nav-it[data-nav=podaci]'); a.dataset.nav = 'rt'; a.href = '#/pregled'; a.innerHTML = I(RT) + '<span>Reci Tomi</span>'; a.classList.add('on');
document.querySelector('.nav-it[data-nav=pregled]').classList.remove('on'); }
const ini = (n) => n.split(' ').map((w) => w[0]).join('');
const m = (n, o, tm, g, mail, cal) => `<div class="rc-msg"><button class="rc-who"><span class="avatar">${ini(n)}</span><b>${n}</b><span>· ${o}</span><time>${tm}</time></button><p>${g}</p><div class="chips">${mail ? `<span class="tag">${I(MAIL)}Mejl</span>` : ''}${cal ? `<span class="tag">${I(CAL)}Kalendar</span>` : ''}</div></div>`;
const hdr = `<div class="vh"><div class="vh-t"><h1>Reci Tomi</h1><button class="rc-srch" aria-label="Traži osobu">${I(SRCH)}</button></div></div>`;
const due = `<div class="rc-pin"><button class="rc-due">${I(TASK)}<span class="t"><b>Danas:</b> 2 zadatka · 1 mejl čeka</span><span class="chev">${I(CHEV)}</span></button></div>`;
let feed = `<div class="rc-day">Prošle nedelje</div>${m('Jelena Ilić','Agencija Sunce','čet 16:05','Šalje spisak putnika za Kopaonik, dvoje dece sa alergijom na kikiriki.',1,1)}${m('Milan Stojković','Kombi prevoz','pet 08:40','Može da preuzme transfer sa aerodroma u subotu u 6 ujutru.',0,1)}<div class="rc-day">Ponedeljak</div>${m('Marija Savić','Autoprevoz Niš','pon 09:15','Potvrđen polazak u 7:30, vozač Dragan, autobus sa 50 mesta.',1,0)}
<div class="rc-day">Juče</div>${m('Petar Jović','Hotel Park','juče 14:20','Soba za 3 vodiča, traži se popust za grupu iznad 40 osoba.',1,1)}
<div class="rc-day">Danas</div>${m('Ana Marković','OŠ Vuk Karadžić','10:42','Želi 2 autobusa za ekskurziju, rok za odgovor je petak do podne.',1,1)}`;
const B = O.B ?? 0;
if (O.B != null) feed += `<div class="rc-msg tomi rc-prep" style="opacity:${B};transform:translateY(${(1 - B) * 16}px) scale(${0.97 + 0.03 * B});transform-origin:100% 100%"><div class="rc-who"><span class="avatar">T</span><b>Tomi</b><time>sada · 0:14</time></div><p>Pripremam beleške <span class="rc-dots"><i style="opacity:${O.D1 ?? 1}"></i><i style="opacity:${O.D2 ?? .5}"></i><i style="opacity:${O.D3 ?? .25}"></i></span></p><div class="rc-sk"></div><div class="rc-sk s"></div></div>`;
const host = document.querySelector('#views'); host.querySelectorAll(':scope > *').forEach((e) => e.style.display = 'none');
const d = document.createElement('section'); d.className = 'rc'; d.style.cssText = 'position:absolute;inset:0;display:flex;flex-direction:column;min-height:0';
d.innerHTML = hdr + `<div class="pane-scroll">${due}<div class="rc-feed">${feed}</div></div>`; host.append(d);
const sc = d.querySelector('.pane-scroll'); sc.scrollTop = 99999; { const mx = sc.scrollTop; const ps = d.querySelectorAll('.rc-msg:not(.tomi) p'); const t = ps[ps.length - 1].getBoundingClientRect(); const al = Math.max(0, mx - ((innerHeight - 112) - (t.top + t.height / 2))); sc.scrollTop = Math.round(al + (mx - al) * (O.SCR ?? 0)); }
// geometry: FAB rect (rest) and panel rect (recording), measured from the section
const W = d.clientWidth, H = d.clientHeight;
const fabW = 154, fab = { l: W - 16 - fabW, b: 84, w: fabW, h: 56, r: 28 }, pan = { l: 10, b: 80, w: W - 20, h: 216, r: 22 };
let p = O.P ?? (S === 'rec' ? 1 : 0);
const lerp = (x, y) => x + (y - x) * p;
const g = { l: lerp(fab.l, pan.l), b: lerp(fab.b, pan.b), w: lerp(fab.w, pan.w), h: lerp(fab.h, pan.h), r: lerp(fab.r, pan.r) };
const cl = (v) => Math.max(0, Math.min(1, v));
const orA = 1 - cl(p / 0.7), fabA = 1 - cl(p / 0.3), panA = cl((p - 0.45) / 0.55);
const lv = O.LV ?? 0.6, seed = O.SEED ?? 1; let wave = '';
for (let i = 0; i < 26; i++) { const env = Math.sin(Math.PI * (i + 0.5) / 26); const n = 0.35 + 0.65 * Math.abs(Math.sin(i * 1.7 + seed * 2.3) * Math.cos(i * 0.6 + seed)); wave += `<i style="height:${Math.round(4 + 38 * lv * env * n)}px"></i>`; }
const ph = O.PH ?? 0; const ring = (t) => { const k = (t % 1.6) / 1.6; const e = 1 - Math.pow(1 - k, 3); return `0 0 0 ${(e * 9).toFixed(1)}px color-mix(in srgb,var(--bad) ${Math.round((1 - k) * 34)}%,transparent)`; };
const rings = O.RM ? '0 0 0 4px color-mix(in srgb,var(--bad) 22%,transparent)' : `${ring(ph)},${ring(ph + 0.8)}`;
const el = document.createElement('div'); el.className = 'rc-m';
el.style.cssText = `left:${g.l}px;bottom:${g.b}px;width:${g.w}px;height:${g.h}px;border-radius:${g.r}px;${p === 0 ? 'box-shadow:none' : ''}${O.SC ? `;transform:scale(${O.SC});transform-origin:100% 100%` : ''}`;
el.innerHTML = `<div class="surf" style="opacity:${1 - orA}"></div><div class="or" style="opacity:${orA}"></div>
<div class="rc-pan" style="width:${pan.w}px;opacity:${panA};transform:translateY(${(1 - panA) * 8}px)"><div class="h"><span class="dot"></span>Slušam…<small>· prepis: Google</small><span class="tm">${O.TM || '0:00'}</span></div><p>${O.W || ''}</p>
<div class="row"><button class="rc-x" aria-label="Otkaži">${I(X)}</button><div class="rc-wave">${wave}</div><button class="rc-stop" style="box-shadow:${rings}">${I(STOP)}Gotovo</button></div></div>
<div class="fab" style="opacity:${fabA}">${I(MIC)}Reci Tomi</div>`;
d.append(el);
if (p === 0) { const sh = document.createElement('div'); sh.className = 'rc-fabsh'; sh.style.cssText = `left:${fab.l}px;bottom:${fab.b}px;width:${fab.w}px;height:${fab.h}px`; d.insertBefore(sh, el); }
})();
