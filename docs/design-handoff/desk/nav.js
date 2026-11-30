(() => {
const I = (d, c = 'ic') => `<svg class="${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const MIC = '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5M9 20.5h6"/>';
const RT = '<path d="M3.5 18.5V6h4.3a3.4 3.4 0 0 1 0 6.8H3.5M7.2 12.8l3 5.7M13 6h8M17 6v12.5"/>';
const GEAR = '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>';
const nav = document.querySelector('.nav');
nav.querySelector('.nav-search').insertAdjacentHTML('beforebegin', `<button class="nav-rt" type="button">${I(MIC)}<span>Reci Tomi</span><kbd>R</kbd></button>`);
const items = nav.querySelector('.nav-items');
items.querySelectorAll('.nav-it kbd').forEach((k) => k.remove());
const cnt = {};
items.querySelectorAll('.nav-it').forEach((a) => { const n = cnt[a.dataset.nav]; if (n) a.insertAdjacentHTML('beforeend', `<b class="cnt">${n}</b>`); });
const sobe = items.querySelector('[data-nav=sobe]');
sobe.insertAdjacentHTML('afterend', `<a href="#/rt" class="nav-it" data-nav="rt">${I(RT, 'ic rtm')}<span>Reci Tomi</span><b class="cnt">3</b></a>`);
// foot: who is signed in + gear; sync becomes the green dot + one line
nav.querySelector('.nav-me')?.remove();
nav.querySelector('.nav-foot').innerHTML = `<a class="nf-me" href="#/podesavanja"><span class="avatar">MP</span><span><b>Milan Petrović</b><small>Drive · sačuvano</small></span></a><a class="nf-gear" href="#/podesavanja" aria-label="Podešavanja" title="Podešavanja">${I(GEAR)}</a>`;
window.__navOn = (k) => { items.querySelectorAll('.nav-it').forEach((a) => a.classList.toggle('on', a.dataset.nav === k)); };
})();
