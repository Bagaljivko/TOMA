(() => {
const I = (d) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const GEAR = '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>';
const SRCH = '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>';
const TASK = '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.5 12.2l2.4 2.4 4.6-4.9"/>';
const MAIL = '<rect x="3" y="5.5" width="18" height="13" rx="3"/><path d="M4 7.5l8 6 8-6"/>';
const CAL = '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>';
const HAND = '<path d="M4.5 5.5h15a1 1 0 0 1 1 1v8.5a1 1 0 0 1-1 1H10l-4.5 3.5V6.5a1 1 0 0 1 1-1z"/><path d="M9 11l2.2 2.2L15.5 9"/>';
const CHEV = '<path d="M9.5 6l6 6-6 6"/>';
const X = '<path d="M7 7l10 10M17 7L7 17"/>';
if (!window.__day) { window.__day = 1;
const st = document.createElement('style'); st.textContent = `
.rc-hb{display:flex;gap:8px}
.rc-set{width:44px;height:44px;border-radius:50%;display:grid;place-items:center;color:var(--text-2);border:1px solid var(--line);background:var(--surface);position:relative}
.rc-set .ic{width:21px;height:21px}
.rc-dan{width:100%;border-color:var(--line-strong);gap:6px;padding-bottom:6px}
.rc-dan .rc-who span{color:var(--muted)}
.rc-dan .rc-who time{margin-left:auto}
.rc-dan .dx{width:32px;height:32px;margin:-4px -6px -4px 2px;display:grid;place-items:center;border-radius:50%;color:var(--muted)}.rc-dan .dx .ic{width:16px;height:16px}
.rc-dan .hi{font-size:15px;font-weight:600;-webkit-line-clamp:unset}
.rc-dan ul{list-style:none;margin:0;padding:0;display:grid}
.rc-dan li{display:flex;align-items:center;gap:10px;min-height:44px;border-top:1px solid var(--line);font-size:14px}
.rc-dan li:first-child{border-top:0}
.rc-dan li .ic{width:18px;height:18px;color:var(--text-2);flex:none}
.rc-dan li span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rc-dan li em{font-style:normal;font-size:12px;color:var(--muted);white-space:nowrap}.rc-dan li em.w{color:var(--warn);font-weight:600}
.rc-wk{display:flex;align-items:center;gap:8px;min-height:44px;margin:2px -12px 0;padding:0 12px;border-top:1px solid var(--line);font-size:13.5px;color:var(--text-2);text-align:left;width:calc(100% + 24px)}
.rc-wk b{font-weight:600;color:var(--text)} .rc-wk .t{flex:1} .rc-wk .ic{width:16px;height:16px;color:var(--muted)}
.dn h3{display:flex;align-items:center;gap:8px;margin:14px 0 2px;font-size:12.5px;font-weight:650;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.dn h3:first-child{margin-top:4px} .dn h3 i{font:600 11.5px var(--mono);font-style:normal;color:var(--faint)}
.dn .nt-mini li{min-height:52px}
.dn .nt-t small{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dn .nt-t .tag{font-size:11.5px;padding:0 8px}
.dn-k{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:6px}
.dn-k div{background:var(--surface-2);border-radius:var(--r-field);padding:10px 12px;display:grid;gap:1px}
.dn-k b{font-size:22px;font-weight:650;font-variant-numeric:tabular-nums;letter-spacing:-.01em;line-height:1.15}
.dn-k small{font-size:12px;color:var(--muted);line-height:1.25}
.dn .hint{margin:10px 0 0;font-size:13px;color:var(--muted)}
`; document.head.append(st); }
const d = document.querySelector('section.rc');
// header: search + gear (Podešavanja), same 44px round buttons; replaces the photo on every tab
d.querySelector('.rc-srch').outerHTML = `<div class="rc-hb"><button class="rc-srch" aria-label="Traži osobu">${I(SRCH)}</button><a class="rc-set" href="#/podesavanja" aria-label="Podešavanja">${I(GEAR)}</a></div>`;
d.querySelector('.rc-due .t').innerHTML = '<b>Danas:</b> 3 zadatka · 2 obećanja';
const ini = (n) => n.split(' ').map((w) => w[0]).join('');
const m = (n, o, tm, g, mail, cal) => `<div class="rc-msg"><button class="rc-who"><span class="avatar">${ini(n)}</span><b>${n}</b><span>· ${o}</span><time>${tm}</time></button><p>${g}</p><div class="chips">${mail ? `<span class="tag">${I(MAIL)}Mejl</span>` : ''}${cal ? `<span class="tag">${I(CAL)}Kalendar</span>` : ''}</div></div>`;
const day = `<div class="rc-msg tomi rc-dan"><div class="rc-who"><span class="avatar">T</span><b>Tomi</b><span>· Tvoj dan</span><time>08:00</time><button class="dx" aria-label="Skloni do sutra">${I(X)}</button></div>
<p class="hi">Dobro jutro, Milane. Danas su na redu:</p>
<ul><li>${I(TASK)}<span>Ponuda za OŠ Vuk Karadžić</span><em class="w">kasni 1 dan</em></li>
<li>${I(MAIL)}<span>Mejl Petru Joviću čeka slanje</span><em>od četvrtka</em></li>
<li>${I(HAND)}<span>Obećao si: raspored vožnje Mariji</span><em>do 12h</em></li></ul>
<button class="rc-wk">${I(CAL)}<span class="t">Prošla nedelja: <b>14 poziva · 11 urađeno</b></span>${I(CHEV)}</button></div>`;
d.querySelector('.rc-feed').innerHTML = `<div class="rc-day">Četvrtak</div>${m('Petar Jović', 'Hotel Park', 'čet 14:20', 'Soba za 3 vodiča, traži se popust za grupu iznad 40 osoba.', 1, 1)}
<div class="rc-day">Petak</div>${m('Ana Marković', 'OŠ Vuk Karadžić', 'pet 10:42', 'Želi 2 autobusa za ekskurziju, rok za odgovor je petak do podne.', 1, 1)}${m('Marija Savić', 'Autoprevoz Niš', 'pet 16:05', 'Polazak u 7:30 potvrđen; šaljem joj raspored vožnje do ponedeljka u 12h.', 1, 0)}
<div class="rc-day">Danas · ponedeljak</div>${day}`;
d.querySelector('.pane-scroll').scrollTop = 99999;
})();
