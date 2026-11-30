(() => {
const I = (d, c = 'ic') => `<svg class="${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const SRCH = '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>';
const MAIL = '<rect x="3" y="5.5" width="18" height="13" rx="3"/><path d="M4 7.5l8 6 8-6"/>';
const CAL = '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>';
const CHK = '<path d="m5 12.5 4.4 4.4L19 7.3"/>';
const CHEV = '<path d="M9.5 6l6 6-6 6"/>';
const DOWN = '<path d="m6 9.5 6 6 6-6"/>';
const MORE = '<circle cx="5.5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18.5" cy="12" r="1.2"/>';
const DOC = '<path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20z"/><path d="M14 3.5V8h4M9.5 12h6M9.5 15.5h6"/>';
const ini = (n) => n.split(' ').map((w) => w[0]).join('');
const cr = (n, o, tm, g, tags, on) => `<button class="cr${on ? ' on' : ''}"><span class="avatar">${ini(n)}</span><span class="cr-t"><b>${n}</b><span>· ${o}</span><time>${tm}</time></span><p>${g}</p>${tags ? `<span class="tg">${tags}</span>` : ''}</button>`;
const left = `<section class="pl"><div class="pl-h"><h1>Reci Tomi <small>14 poziva ove nedelje</small></h1>
<label class="search">${I(SRCH)}<span>Traži osobu, firmu ili poziv</span><kbd>/</kbd></label>
<div class="seg"><button class="on" aria-pressed="true">Pozivi</button><button>Ljudi</button><button>Čeka mejl <b style="font:600 11px var(--mono);margin-left:2px">2</b></button></div></div>
<div class="pl-list"><div class="pl-day">Danas · ponedeljak</div>
${cr('Ana Marković', 'OŠ Vuk Karadžić', '10:42', 'Želi 2 autobusa za ekskurziju na Zlatibor, 11.–13. april. Ponuda do petka u podne.', '<span class="tag warn">Mejl čeka</span><span class="tag">4 koraka</span>', 1)}
${cr('Dragana Ilić', 'Turist Plus', '09:05', 'Potvrđuje 45 putnika za Zlatibor; konačan spisak šalje do srede.', '<span class="tag">2 koraka</span>')}
<div class="pl-day">Petak</div>
${cr('Marija Savić', 'Autoprevoz Niš', '16:05', 'Polazak u 7:30 potvrđen; šaljem joj raspored vožnje do ponedeljka u 12h.', '<span class="tag good">Mejl poslat</span>')}
<div class="pl-day">Četvrtak</div>
${cr('Petar Jović', 'Hotel Park', '14:20', 'Soba za 3 vodiča, traži se popust za grupu iznad 40 osoba.', '<span class="tag warn">Mejl čeka</span>')}
${cr('Nenad Kostić', 'Lasta', '11:30', 'Ponuda za 2 autobusa za Beč čeka odobrenje direktora.', '')}
<div class="pl-day">Sreda</div>
${cr('Jelena Đorđević', 'OŠ Branko Radičević', '13:10', 'Pita za cenu jednodnevnog izleta u Sremske Karlovce za 60 učenika.', '<span class="tag good">Mejl poslat</span>')}
</div></section>`;
const step = (k, dt, w, cal, done) => `<li class="${done ? 'done' : ''}"><button class="nt-check${done ? ' on' : ''}" aria-label="Urađeno">${done ? I(CHK) : ''}</button><span class="k"><b>${k}</b><span class="due${w ? ' w' : ''}">${dt}</span></span>${cal === 1 ? `<button class="cal in">${I(CHK)}U kalendaru</button>` : cal === 0 ? `<button class="cal">${I(CAL)}U kalendar</button>` : ''}</li>`;
const mid = `<section class="pm"><div class="pm-h"><span class="avatar">AM</span><div class="t"><h2>Ana Marković</h2><p>OŠ Vuk Karadžić, Beograd · poziv danas u 10:42 · 6 min</p></div>
<div class="a"><button class="icon-btn" aria-label="Još">${I(MORE)}</button></div></div>
<div class="pm-s"><div class="pm-in">
<div class="cc"><h3>Ukratko</h3><p class="lead">Ekskurzija na Zlatibor za ceo sedmi razred: 2 autobusa i hotel sa punim pansionom. Ana čeka našu ponudu do petka u podne, pre saveta roditelja.</p>
<div class="facts"><div><small>Budžet</small><b>do 14.000 RSD</b><small>po učeniku</small></div><div><small>Putovanje</small><b>11.–13. april</b><small>polazak u 7:00</small></div><div class="w"><small>Rok za ponudu</small><b>pet 4. dec, 12:00</b><small>savet roditelja 8. dec</small></div></div></div>
<div class="cc"><h3>Ključne tačke</h3><ul class="b"><li>92 učenika i 6 nastavnika</li><li>Hotel sa bazenom, puni pansion</li><li>Plaćanje u 3 rate, preko škole</li></ul>
<h3 class="sub">Prepreke</h3><ul class="b obs"><li>Savet roditelja odobrava cenu tek 8. decembra</li><li>Jedan učenik u kolicima: treba autobus sa rampom</li></ul></div>
<div class="cc"><h3>Sledeći koraci <i>1 / 4</i></h3><ul class="ks">
${step('Poslati ponudu Ani Marković', 'rok pet 4. dec u 12:00', 1, 1)}
${step('Pitati Autoprevoz Niš za autobus sa rampom', 'uto 1. dec', 0, 0)}
${step('Rezervisati 2 autobusa za 11. april', 'sre 2. dec', 0, 0)}
${step('Proveriti slobodne sobe u Hotelu Park', 'urađeno', 0, -1, 1)}</ul></div>
<button class="tr">${I(DOC)}Ceo transkript<small>6:12 · 1.040 reči · prepis: Google</small>${I(DOWN)}</button>
<p class="pm-note">Tomi može da pogreši: proveri brojeve pre slanja.</p>
</div></div><div class="pm-bar"><button class="btn">${I(CAL)}Kalendar</button><button class="btn primary">${I(MAIL)}Mejl → Ana Marković</button></div></section>`;
const task = (title, sub, done) => `<li><button type="button" class="nt-check${done ? ' on' : ''}" aria-label="Označi kao urađeno">${done ? I(CHK) : ''}</button><span class="nt-t"><b>${title}</b><small>${sub}</small></span></li>`;
const right = `<section class="pr"><div class="pr-h"><span class="avatar">T</span><span><b>Tvoj dan</b><small>ponedeljak, 30. novembar</small></span></div>
<div class="pr-s"><p class="hi">Dobro jutro, Milane. Tri stvari imaju rok danas, a dva obećanja čekaju.</p>
<h3>Rok danas <i>3</i></h3><ul class="nt-mini">
${task('Poslati ponudu za ekskurziju', 'OŠ Vuk Karadžić · <span class="nt-over">kasni 1 dan</span>')}
${task('Potvrditi 45 putnika za Zlatibor', 'Turist Plus · rok danas')}
${task('Rezervisati 2 autobusa za 11. april', 'Autoprevoz Niš · rok danas')}</ul>
<h3>Obećao sam <i>2</i></h3><ul class="nt-mini">
${task('Raspored vožnje do 12h', 'Mariji Savić <span class="tag good">Mejl poslat</span>')}
${task('Cena za 3 vodiča u Hotelu Park', 'Petru Joviću <span class="tag warn">Mejl čeka</span>')}</ul>
<h3>Ova nedelja</h3>
<div class="pr-k"><div><b>14</b><small>poziva snimljeno</small></div><div><b>11</b><small>zadataka urađeno</small></div><div><b>4 / 6</b><small>obećanja održano</small></div></div>
<a class="pr-more">${I(CAL)}<span>Prošla nedelja: 12 poziva</span>${I(CHEV)}</a>
</div></section>`;
const host = document.querySelector('#views'); host.querySelectorAll(':scope > *').forEach((e) => e.style.display = 'none');
const d = document.createElement('div'); d.className = 'drt'; d.innerHTML = left + mid + right; host.append(d);
document.body.dataset.view = 'rt';
window.__navOn('rt');
})();
