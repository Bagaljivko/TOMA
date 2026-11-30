(() => {
const I = (d) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const STOP = '<rect x="7" y="7" width="10" height="10" rx="2.2" fill="currentColor" stroke="none"/>';
const LOCK = '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>';
let wave = ''; const N = 64;
for (let i = 0; i < N; i++) { const env = Math.sin(Math.PI * (i + 0.5) / N); const n = 0.3 + 0.7 * Math.abs(Math.sin(i * 1.7 + 2.3) * Math.cos(i * 0.6 + 1)); wave += `<i style="height:${Math.round(4 + 48 * 0.75 * env * n)}px"></i>`; }
document.body.insertAdjacentHTML('beforeend', `<div class="rec-back"></div>
<div class="rec" role="dialog" aria-label="Snimanje"><div class="h"><span class="dot"></span>Slušam…<small>· prepis: Google</small><span class="tm">0:47</span></div>
<p>…dakle, Ana kaže da im trebaju dva autobusa za jedanaesti april, devedeset dva učenika i šest nastavnika, <i>i da je rok za ponudu petak do podne</i></p>
<div class="wv">${wave}</div>
<div class="row"><button class="btn">Otkaži<kbd>Esc</kbd></button><span class="sp"></span><button class="btn go">${I(STOP)}Gotovo<kbd>Space</kbd></button></div></div>
<div class="rec-cap">${I(LOCK)}Ti diktiraš sažetak posle poziva; sam razgovor se ne snima.</div>`);
const b = document.querySelector('.nav-rt'); b.classList.add('live'); b.querySelector('span').textContent = 'Snima… 0:47';
})();
