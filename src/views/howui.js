// "Kako agencija radi u TOMI" (K): every screen card in one list. A row = icon, screen name, one real agency line, chevron; it opens that screen's card.
// Reached from the last tour stop, Podešavanja and Ctrl+K. Read-only, no data of its own.
import { t } from '../i18n.js';
import { esc, icon } from '../ui.js';
import { GUIDE, GROUPS, FIRST, openGuide } from '../screenguide.js';

let root, app;
const tagOf = (g) => (g.tier === 'idea' ? `<span class="tag how-tag">${esc(t('how.ideaTag'))}</span>` : g.tier === 'wait' ? `<span class="tag how-tag">${esc(t('how.waitTag'))}</span>` : '');
const row = (g) => `<button type="button" class="set-row btnrow" data-guide="${g.id}"><span class="set-ic">${icon(g.icon)}</span><div class="set-t"><b>${esc(t(`guide.${g.id}.n`))}</b><small>${esc(t(`guide.${g.id}.tour`))}</small></div>${tagOf(g)}${icon('chevR', 'dim')}</button>`;
const opened = new Set(); // groups whose features are unfolded (this visit)
/** One group: the screen's own card(s) first, always visible; its feature cards behind one "Sve funkcije" fold (the page stays calm with 150 cards). */
const group = (gr) => {
  const all = GUIDE.filter((g) => g.grp === gr), first = all.filter((g) => FIRST.includes(g.id)), rest = all.filter((g) => !FIRST.includes(g.id));
  return `<section class="set-sec how-g" data-how-group="${gr}">${all.length > 1 ? `<h2>${esc(t(`how.g.${gr}`))}</h2>` : ''}<div class="set-group">${first.map(row).join('')}</div>
    ${rest.length ? `<details class="how-all" data-how-all="${gr}" ${opened.has(gr) ? 'open' : ''}><summary class="set-row btnrow"><span class="set-ic">${icon('list')}</span><div class="set-t"><b>${esc(t('how.all'))}</b><small>${esc(t('how.allN', { n: rest.length }))}</small></div>${icon('chevD', 'dim')}</summary><div class="set-group">${rest.map(row).join('')}</div></details>` : ''}</section>`;
};
const view = {
  id: 'kako-radi',
  mount(el, ctx) {
    root = el; app = ctx;
    el.addEventListener('toggle', (e) => { const d = e.target.closest?.('[data-how-all]'); if (d) { if (d.open) opened.add(d.dataset.howAll); else opened.delete(d.dataset.howAll); } }, true);
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-act=back]')) { app.go('#/podesavanja'); return; }
      const b = e.target.closest('[data-guide]'); if (b) openGuide(b.dataset.guide);
    });
  },
  show() { this.render(); },
  layoutChanged() {},
  render() {
    if (!root) return;
    root.innerHTML = `<header class="vh"><button type="button" class="icon-btn back" data-act="back" aria-label="${esc(t('how.back'))}">${icon('chevL')}</button><div class="vh-t"><h1>${esc(t('how.title'))}</h1><p class="sub">${esc(t('how.sub'))}</p></div></header>
      <div class="pane-scroll page how-page">${GROUPS.map(group).join('')}
        <section class="set-sec how-g" data-how-group="povezivanja"><div class="set-group"><a class="set-row btnrow" href="#/podesavanja/povezivanja"><span class="set-ic">${icon('link')}</span><div class="set-t"><b>${esc(t('cn.row'))}</b><small>${esc(t('cn.rowSub'))}</small></div>${icon('chevR', 'dim')}</a></div></section></div>`;
  },
};
export default view;
