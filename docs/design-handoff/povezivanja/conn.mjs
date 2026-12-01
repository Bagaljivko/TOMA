import { createRequire } from 'node:module';
const S = '/tmp/claude-0/-home-user-TOMA/73cad5dc-69f3-5abd-9a3e-7270514259de/scratchpad/';
const M = S + 'main', OUT = S + 'conn/';
const require = createRequire(M + '/package.json');
const { chromium } = require('playwright');
const { serve } = await import(M + '/tests/e2e/serve.mjs');
const srv = await serve(M);
const b = await chromium.launch();
const PH = { width: 390, height: 844 }, DK = { width: 1440, height: 900 };
const CSS = `
.cx-leg{display:flex;flex-wrap:wrap;align-items:center;gap:10px 22px;padding:12px 16px;border:1px solid var(--line);border-radius:var(--r-row);background:var(--surface);margin-bottom:14px}
.cx-li{display:flex;align-items:center;gap:8px;font-size:calc(13px*var(--ts));color:var(--muted);white-space:nowrap}
.cx-li svg.ln{width:34px;height:10px;flex:none}
.cx-dir{display:flex;align-items:center;gap:14px;margin-left:auto;font-size:calc(12.5px*var(--ts));color:var(--muted);white-space:nowrap}
.cx-dir span{display:inline-flex;align-items:center;gap:5px} .cx-dir .ic{width:15px;height:15px;color:var(--text-2)}
.tag.cx-maybe{background:transparent;box-shadow:inset 0 0 0 1px var(--line-strong);color:var(--text-2)}
.tag.cx-plan{background:transparent;box-shadow:inset 0 0 0 1px var(--line);color:var(--muted)}
.cx-note{display:flex;align-items:center;gap:8px;color:var(--muted);font-size:calc(12.5px*var(--ts));margin:2px 4px 0}
.cx-note .ic{width:15px;height:15px;flex:none}
/* desktop map */
.cx-map{position:relative;width:1120px;height:650px;margin:0 auto}
.cx-map svg.wires{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.cx-map .w{fill:none;stroke-linecap:round}
.cx-map .w.on{stroke:var(--text-2);stroke-width:1.6}
.cx-map .w.maybe{stroke:var(--muted);stroke-width:1.5;stroke-dasharray:7 5}
.cx-map .w.plan{stroke:var(--faint);stroke-width:1.8;stroke-dasharray:.1 6}
.cx-hub{position:absolute;left:498px;top:268px;width:124px;height:124px;border-radius:50%;background:var(--surface);box-shadow:var(--shadow-2),0 0 0 1px var(--line-strong);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;z-index:2}
.cx-hub img{width:46px;height:46px;border-radius:12px}
.cx-hub b{font-weight:720;letter-spacing:.02em;font-size:calc(15px*var(--ts));margin-top:4px}
.cx-hub small{color:var(--muted);font-size:calc(11.5px*var(--ts))}
.cx-n{position:absolute;width:236px;height:52px;display:flex;align-items:center;gap:10px;padding:0 12px 0 8px;border-radius:var(--r-field);background:var(--surface);border:1px solid var(--line-strong);text-align:left;color:var(--text);z-index:2;box-shadow:var(--shadow-1)}
.cx-n .hic,.cx-r .hic{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:var(--surface-2);color:var(--text-2);flex:none}
.cx-n .hic .ic,.cx-r .hic .ic{width:18px;height:18px}
.cx-n .tx,.cx-r .tx{flex:1;min-width:0;display:flex;flex-direction:column;gap:0}
.cx-n b,.cx-r b{font-weight:620;font-size:calc(14px*var(--ts));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cx-n small,.cx-r small{color:var(--muted);font-size:calc(12px*var(--ts));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cx-n.maybe{border-style:dashed;box-shadow:none}
.cx-n.plan{border:1px dotted var(--line-strong);background:transparent;box-shadow:none}
.cx-n.plan b{color:var(--text-2);font-weight:560} .cx-n.plan .hic,.cx-r.plan .hic{background:transparent;box-shadow:inset 0 0 0 1px var(--line);color:var(--faint)}
.cx-n.sel{box-shadow:0 0 0 2px var(--text)}
.cx-gh{position:absolute;display:flex;align-items:center;gap:8px;font-size:calc(12px*var(--ts));color:var(--muted);z-index:2;white-space:nowrap}
/* phone list */
.cx-g{display:flex;align-items:center;gap:8px;margin:18px 2px 8px;font-size:calc(12.5px*var(--ts));color:var(--muted)}
.cx-g svg.ln{width:28px;height:10px;flex:none} .cx-g em{font-style:normal;margin-left:auto;font:500 calc(12px*var(--ts)) var(--mono);color:var(--faint)}
.cx-list{display:grid;border:1px solid var(--line);border-radius:var(--r-row);overflow:hidden;background:var(--surface)}
.cx-list.maybe{border-style:dashed} .cx-list.plan{border-style:dotted;border-color:var(--line-strong);background:transparent}
.cx-r{display:flex;align-items:center;gap:12px;min-height:58px;padding:8px 12px;width:100%;text-align:left;color:var(--text)}
.cx-r+.cx-r{border-top:1px solid var(--line)}
.cx-r.plan b{color:var(--text-2);font-weight:560}
.cx-d{flex:none;display:inline-flex;align-items:center;gap:4px;font-size:calc(11.5px*var(--ts));color:var(--muted);white-space:nowrap}
.cx-d .ic{width:14px;height:14px}
.cx-ph .cx-leg{display:grid;gap:8px;padding:12px 14px}
.cx-ph .cx-dir{margin:2px 0 0;gap:12px;flex-wrap:wrap}
/* sheet */
.cx-sh .sheet-b{padding-top:2px}
.cx-st{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:14px}
.cx-st .cx-d{padding:2px 10px;border-radius:var(--r-pill);background:var(--surface-2);color:var(--text-2);font-size:calc(12px*var(--ts));font-weight:560;line-height:1.5}
.cx-h{font-size:calc(12px*var(--ts));font-weight:650;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);margin:14px 2px 6px}
.cx-p{margin:0 2px;color:var(--text-2);line-height:1.5;font-size:calc(14.5px*var(--ts))}
.cx-need{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.cx-need span{display:flex;flex-direction:column;align-items:center;gap:4px;padding:10px 6px;border-radius:var(--r-field);border:1px solid var(--line);color:var(--faint);font-size:calc(13px*var(--ts));font-weight:560;text-align:center}
.cx-need span .ic{width:18px;height:18px}
.cx-need span.on{border-color:var(--text);color:var(--text);background:var(--surface-2)}
.cx-need span small{font-weight:450;font-size:calc(11.5px*var(--ts));color:var(--muted)}
.cx-warn{display:flex;gap:10px;align-items:flex-start;margin-top:14px;padding:10px 12px;border-radius:var(--r-field);background:var(--surface-2);color:var(--text-2);font-size:calc(13.5px*var(--ts));line-height:1.45}
.cx-warn .ic{width:17px;height:17px;flex:none;margin-top:1px;color:var(--muted)}
`;
const NODES = [
  // [id, name, sub, icon, status, dir(in|out|both), needs(none|key|acct), what]
  ['drive', 'Google Drive', 'Tvoji podaci · tvoj nalog', 'drive', 'on', 'both', 'acct'],
  ['xls', 'Excel / CSV', 'Uvoz i izvoz spiskova', 'sheet', 'on', 'both', 'none'],
  ['forms', 'Google Forms', 'Prijave putnika', 'file', 'on', 'in', 'acct'],
  ['cal', 'Kalendar', 'Google · Apple · Outlook', 'calendar', 'on', 'out', 'none'],
  ['msg', 'Poruke', 'Viber · WhatsApp · SMS', 'chat', 'on', 'out', 'none'],
  ['mail', 'E-mail', 'Preko tvog mail programa', 'mail', 'on', 'out', 'none'],
  ['wx', 'Vremenska prognoza', 'MET Norway', 'cloud', 'on', 'in', 'none'],
  ['gem', 'Gemini', 'Reci Tomi · tvoj ključ', 'spark', 'on', 'both', 'key'],
  ['osm', 'OpenStreetMap', 'Adrese, hoteli, mapa', 'map', 'on', 'in', 'none'],
  ['gmail', 'Gmail nacrti', 'Pisma čekaju u Gmailu', 'mail', 'maybe', 'out', 'acct'],
  ['auto', 'Automatski uvoz prijava', 'Forms → TOMA bez klika', 'refresh', 'maybe', 'in', 'acct'],
  ['bank', 'Izvod iz banke', 'Uplate po pozivu na broj', 'wallet', 'plan', 'in', 'none'],
  ['ips', 'IPS QR za uplatu', 'Roditelj skenira i plati', 'fit', 'plan', 'out', 'none'],
  ['book', 'Knjigovodstvo', 'Minimax · Pantheon', 'rules', 'plan', 'out', 'acct'],
  ['etur', 'eTurista', 'Preko hotela', 'hotel', 'plan', 'out', 'none'],
  ['fly', 'Letovi', 'Vremena i kašnjenja', 'globe', 'plan', 'in', 'none'],
];
async function app(vp, dark) {
  const mobile = vp.width < 500;
  const ctx = await b.newContext({ viewport: vp, bypassCSP: true, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile, colorScheme: dark ? 'dark' : 'light', locale: 'sr-Latn-RS' });
  await ctx.route('https://**', (r) => r.abort());
  await ctx.addInitScript(([dark]) => { localStorage.setItem('toma-intro', 'false'); sessionStorage.setItem('toma-intro-seen', '1'); localStorage.setItem('toma-theme', JSON.stringify(dark ? 'dark' : 'light')); localStorage.setItem('toma-tour-first', '"done"'); localStorage.setItem('toma-tour-offered', 'true'); }, [dark]);
  const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.goto(srv.base + '#/podesavanja/o-aplikaciji'); await p.waitForTimeout(1800);
  await p.addStyleTag({ content: CSS });
  return p;
}
async function shot(name, vp, dark, opts = {}) {
  const p = await app(vp, dark);
  await p.evaluate(async ([NODES, opts]) => {
    const { icon, sheet } = await import('./src/ui.js');
    const desk = innerWidth > 900;
    const svgI = (d) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
    const DIR = {
      in: [svgI('<path d="M20 12H6M11 7l-5 5 5 5"/>'), 'u TOMA'],
      out: [svgI('<path d="M4 12h14M13 7l5 5-5 5"/>'), 'iz TOME'],
      both: [svgI('<path d="M4 8.5h15M15.5 5l3.5 3.5-3.5 3.5M20 15.5H5M8.5 12 5 15.5 8.5 19"/>'), 'oba smera'],
    };
    const ln = (k) => `<svg class="ln" viewBox="0 0 34 10"><line x1="2" y1="5" x2="32" y2="5" stroke-linecap="round" ${k === 'on' ? 'stroke="var(--text-2)" stroke-width="1.8"' : k === 'maybe' ? 'stroke="var(--muted)" stroke-width="1.6" stroke-dasharray="6 4"' : 'stroke="var(--faint)" stroke-width="2.2" stroke-dasharray=".1 5.5"'}/></svg>`;
    const TAG = { on: '<span class="tag good">Radi danas</span>', maybe: '<span class="tag cx-maybe">Moguće uz skriptu u tvom Google nalogu</span>', plan: '<span class="tag cx-plan">Planirano / istražujemo</span>' };
    const TAGS = { on: '<span class="tag good">Radi danas</span>', maybe: '<span class="tag cx-maybe">Moguće uz skriptu</span>', plan: '<span class="tag cx-plan">Planirano</span>' };
    const legend = desk
      ? `<div class="cx-leg"><span class="cx-li">${ln('on')}${TAG.on}</span><span class="cx-li">${ln('maybe')}${TAG.maybe}</span><span class="cx-li">${ln('plan')}${TAG.plan}</span>
         <span class="cx-dir"><span>${DIR.in[0]}u TOMA</span><span>${DIR.out[0]}iz TOME</span><span>${DIR.both[0]}oba smera</span></span></div>`
      : `<div class="cx-leg"><span class="cx-li">${ln('on')}${TAG.on}</span><span class="cx-li">${ln('maybe')}${TAG.maybe.replace(' u tvom Google nalogu', '')}<small>· u tvom Google nalogu</small></span><span class="cx-li">${ln('plan')}${TAG.plan}</span>
         <span class="cx-dir"><span>${DIR.in[0]}u TOMA</span><span>${DIR.out[0]}iz TOME</span><span>${DIR.both[0]}oba smera</span></span></div>`;
    const note = `<p class="cx-note">${icon('shield')}TOMA nema svoj server — svaka veza ide direktno sa tvog uređaja. ${desk ? 'Klikni na sistem ili liniju za detalje.' : ''}</p>`;
    let body;
    if (desk) {
      const W = 1120, cx = 560, cy = 330, R = 62, CW = 236, CH = 52;
      const pos = {};
      const right = NODES.filter((n) => n[4] === 'on');
      right.forEach((n, i) => { const y = 98 + i * 64; const d = (y - cy) / 256; pos[n[0]] = { x: 836 - 66 * d * d, y, side: 'r' }; });
      const left = NODES.filter((n) => n[4] !== 'on');
      const ly = [98, 162, 286, 350, 414, 478, 542];
      left.forEach((n, i) => { const y = ly[i]; const d = (y - cy) / 256; pos[n[0]] = { x: 284 + 66 * d * d - CW, y, side: 'l' }; });
      const mk = (id, col) => `<marker id="${id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1.5 8.5 5 1 8.5" fill="none" stroke="${col}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></marker>`;
      let wires = `<defs>${mk('a-on', 'var(--text-2)')}${mk('a-maybe', 'var(--muted)')}${mk('a-plan', 'var(--faint)')}</defs>`;
      for (const n of NODES) {
        const P = pos[n[0]], st = n[4], dir = n[5];
        const ex = P.side === 'r' ? P.x - 6 : P.x + CW + 6, ey = P.y;
        const a = Math.atan2(ey - cy, ex - cx), sx = cx + (R + 6) * Math.cos(a), sy = cy + (R + 6) * Math.sin(a);
        const mx = sx + (ex - sx) * 0.55;
        const d = `M${sx.toFixed(1)} ${sy.toFixed(1)} C${mx.toFixed(1)} ${(sy + (ey - sy) * 0.1).toFixed(1)}, ${mx.toFixed(1)} ${ey}, ${ex} ${ey}`;
        const ms = dir !== 'out' ? `marker-start="url(#a-${st})"` : '', me = dir !== 'in' ? `marker-end="url(#a-${st})"` : '';
        wires += `<path class="w ${st}" d="${d}" ${ms} ${me}/>`;
      }
      const nodes = NODES.map((n) => { const P = pos[n[0]]; return `<button class="cx-n ${n[4]} ${opts.sel === n[0] ? 'sel' : ''}" style="left:${P.x.toFixed(0)}px;top:${P.y - CH / 2}px"><span class="hic">${icon(n[3])}</span><span class="tx"><b>${n[1]}</b><small>${n[2]}</small></span></button>`; }).join('');
      body = `<div class="cx-map"><svg class="wires" viewBox="0 0 ${W} 650">${wires}</svg>
        <div class="cx-hub"><img src="icons/icon.svg" alt=""><b>TOMA</b><small>tvoj uređaj</small></div>
        <div class="cx-gh" style="left:${pos.drive.x - 40}px;top:44px">${ln('on')}${TAGS.on}<span>9 veza</span></div>
        <div class="cx-gh" style="left:${pos.gmail.x + 30}px;top:44px">${ln('maybe')}${TAG.maybe}</div>
        <div class="cx-gh" style="left:${pos.bank.x + 50}px;top:232px">${ln('plan')}${TAG.plan}</div>
        ${nodes}</div>`;
    } else {
      const grp = (st, title, extra = '') => { const ns = NODES.filter((n) => n[4] === st); return `<div class="cx-g">${ln(st)}${title}${extra}<em>${ns.length}</em></div><div class="cx-list ${st}">${ns.map((n) => `<button class="cx-r ${st}"><span class="hic">${icon(n[3])}</span><span class="tx"><b>${n[1]}</b><small>${n[2]}</small></span><span class="cx-d">${DIR[n[5]][0]}${DIR[n[5]][1]}</span></button>`).join('')}</div>`; };
      body = grp('on', TAGS.on) + grp('maybe', TAG.maybe.replace(' u tvom Google nalogu', '')) + grp('plan', TAG.plan);
    }
    const v = document.querySelector('.vh').parentElement;
    v.innerHTML = `<header class="vh"><a class="icon-btn back" href="#/podesavanja/o-aplikaciji" aria-label="O aplikaciji">${icon('chevL')}</a><div class="vh-t"><h1>Povezivanja</h1><p class="sub">Danas i sutra · sa čim TOMA radi</p></div></header>
      <div class="pane-scroll page ${desk ? '' : 'cx-ph'}" ${desk ? 'style="max-width:1160px;margin:0 auto;width:100%"' : ''}>${legend}${desk ? '' : note}${body}${desk ? note : ''}</div>`;
    if (opts.scroll) v.querySelector('.pane-scroll').scrollTop = 9999;
    const NEED = (k, hint) => `<div class="cx-need"><span class="${k === 'none' ? 'on' : ''}">${icon('check')}Ništa${k === 'none' && hint ? `<small>${hint}</small>` : ''}</span><span class="${k === 'key' ? 'on' : ''}">${icon('lock')}Tvoj ključ${k === 'key' && hint ? `<small>${hint}</small>` : ''}</span><span class="${k === 'acct' ? 'on' : ''}">${icon('user')}Tvoj nalog${k === 'acct' && hint ? `<small>${hint}</small>` : ''}</span></div>`;
    if (opts.sheet === 'gem') {
      sheet({ title: 'Gemini', sub: 'Reci Tomi', className: 'cx-sh', size: 'sm', actions: [{ label: 'Zatvori', kind: 'ghost' }, { label: 'Podesi ključ', kind: 'primary' }],
        body: `<div class="cx-st">${TAG.on}<span class="cx-d">${DIR.both[0]}oba smera</span></div>
          <div class="cx-h">Šta radi</div><p class="cx-p">Izgovoriš ili napišeš šta treba („Maja ide u sobu 12"). Gemini to pretvori u predlog — ništa se ne menja dok ne potvrdiš.</p>
          <div class="cx-h">Šta treba</div>${NEED('key', 'besplatan, Google AI Studio')}
          <div class="cx-h">Kuda idu podaci</div><p class="cx-p">Samo tvoja rečenica i delovi plana koje pominje, direktno sa uređaja na Google, tvojim ključem.</p>` });
    }
    if (opts.sheet === 'bank') {
      sheet({ title: 'Izvod iz banke', sub: 'Uplate po pozivu na broj', className: 'cx-sh', size: 'sm',
        body: `<div class="cx-st">${TAG.plan}<span class="cx-d">${DIR.in[0]}u TOMA</span></div>
          <div class="cx-h">Šta bi radilo</div><p class="cx-p">Učitaš izvod iz e-bankinga (fajl), a TOMA po pozivu na broj upari uplate sa putnicima i obeleži ko je platio.</p>
          <div class="cx-h">Šta bi trebalo</div>${NEED('none', 'fajl iz tvoje banke')}
          <div class="cx-warn">${icon('info')}<span>Još ne radi. TOMA se ne povezuje sa bankom — ovo je samo plan, ništa se ne šalje.</span></div>` });
    }
  }, [NODES, opts]);
  await p.waitForTimeout(600);
  await p.screenshot({ path: OUT + name + '.png' });
  await p.context().close();
}
await shot('desk-light', DK, false);
await shot('desk-dark', DK, true);
await shot('ph-light', PH, false);
await shot('ph-dark', PH, true);
await shot('ph-scroll-light', PH, false, { scroll: 1 });
await shot('ph-sheet-light', PH, false, { sheet: 'gem' });
await shot('ph-sheet-dark', PH, true, { sheet: 'bank' });
await shot('desk-sheet-light', DK, false, { sheet: 'gem', sel: 'gem' });
await b.close(); process.exit(0);
