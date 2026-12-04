// "Svi razgovori (N)" — every call of every trip in one calm list (MI.15 release 2): who · when · the trip · the first line. A tap opens the whole summary
// (read only). Contacts are shared across trips, so one person's calls from several trips sit together; the search finds a person, a trip or a word.
// Opened from the notes list; reusable from the new Reci Tomi tab.
import { t, tn } from '../i18n.js';
import { esc, icon, sheet, fmtDate, seg, onSeg } from '../ui.js';
import { allCalls } from '../notes.js';

const fold = (x) => String(x).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'dj');
const fold2 = (x) => String(x).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd'); // "dorde" finds "Đorđe" as well as "djordje"
const SHOWN = 40;

export const callsCount = () => allCalls().length;
const KINDS = { call: ['call'], meeting: ['meeting'], all: ['call', 'meeting'] };

export function allCallsSheet({ kind = 'call' } = {}) {
  const every = allCalls({ kinds: KINDS.all }), nMeet = every.filter((x) => x.kind === 'meeting').length;
  let mode = nMeet ? kind : 'call', q = '';
  const rows = () => every.filter((c) => KINDS[mode].includes(c.kind));
  const trips = new Set(every.map((c) => c.tripId).filter(Boolean));
  const row = (c) => `<li><button type="button" class="nt-note cl-row" data-call="${esc(c.id)}"><span class="set-ic">${icon(c.kind === 'meeting' ? 'text' : 'phone')}</span><span class="nt-nt"><b>${esc(c.who || t('cl.noWho'))}</b><small>${esc([c.at ? fmtDate(c.at, { day: 'numeric', month: 'short' }) : '', trips.size > 1 ? c.trip : ''].filter(Boolean).join(' · '))}</small><span class="cl-gist">${esc(c.gist)}</span></span></button></li>`;
  const s = sheet({
    title: t('cl.title'), sub: '', size: 'md', className: 'nt-sheet cl-sheet',
    body: `${nMeet ? `<div data-kinds></div>` : ''}${every.length > 6 ? `<label class="search">${icon('search')}<input type="search" data-q placeholder="${esc(t('cl.search'))}" aria-label="${esc(t('cl.search'))}" autocomplete="off"></label>` : ''}<p class="hint cl-n" data-n></p><ul class="nt-list" data-list></ul><p class="hint" data-more hidden></p>`,
    actions: [{ label: t('common.close'), kind: 'ghost' }],
  });
  const B = s.body, list = B.querySelector('[data-list]'), more = B.querySelector('[data-more]'), kinds = B.querySelector('[data-kinds]');
  function draw() {
    const base = rows(), f = fold(q.trim()), f2 = fold2(q.trim()), hit = base.filter((c) => { if (!f) return true; const h = `${c.who} ${c.trip} ${c.text} ${(c.important || []).join(' ')}`; return fold(h).includes(f) || fold2(h).includes(f2); });
    if (kinds) { kinds.innerHTML = seg('clkind', [['call', t('cl.k.call')], ['meeting', t('cl.k.meeting')], ['all', t('cl.k.all')]], mode); onSeg(kinds, 'clkind', (v) => { mode = v; draw(); }); }
    B.querySelector('[data-n]').textContent = tn('cl.count', base.length);
    list.innerHTML = hit.length ? hit.slice(0, SHOWN).map(row).join('') : `<li class="hint">${esc(t(base.length ? 'cl.noHit' : 'cl.none'))}</li>`;
    more.hidden = hit.length <= SHOWN; more.textContent = t('cl.more', { n: hit.length - SHOWN });
  }
  draw();
  B.addEventListener('input', (e) => { if (e.target.matches('[data-q]')) { q = e.target.value; draw(); } });
  B.addEventListener('click', (e) => {
    const b = e.target.closest('[data-call]'); if (!b) return;
    const c = every.find((x) => x.id === b.dataset.call); if (!c) return;
    sheet({ title: c.who || t('cl.noWho'), sub: [c.at ? fmtDate(c.at, { day: 'numeric', month: 'long', year: 'numeric' }) : '', c.trip].filter(Boolean).join(' · '), size: 'sm',
      body: `<div class="cl-text">${esc(c.text).replace(/\n/g, '<br>')}</div>`, actions: [{ label: t('common.close'), kind: 'ghost' }] });
  });
  return s;
}
