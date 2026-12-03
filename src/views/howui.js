// "Kako agencija radi u TOMI" (K): every screen card in one list. A row = icon, screen name, one real agency line, chevron; it opens that screen's card.
// Reached from the last tour stop, Podešavanja and Ctrl+K. Read-only, no data of its own.
import { t } from '../i18n.js';
import { esc, icon } from '../ui.js';
import { GUIDE, GROUPS, openGuide } from '../screenguide.js';

let root, app;
const row = (g) => `<button type="button" class="set-row btnrow" data-guide="${g.id}"><span class="set-ic">${icon(g.icon)}</span><div class="set-t"><b>${esc(t(`guide.${g.id}.n`))}</b><small>${esc(t(`guide.${g.id}.tour`))}</small></div>${icon('chevR', 'dim')}</button>`;
const view = {
  id: 'kako-radi',
  mount(el, ctx) {
    root = el; app = ctx;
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
      <div class="pane-scroll page how-page">${GROUPS.map((gr) => `<section class="set-sec how-g" data-how-group="${gr}">${GUIDE.filter((g) => g.grp === gr).length > 1 ? `<h2>${esc(t(`how.g.${gr}`))}</h2>` : ''}<div class="set-group">${GUIDE.filter((g) => g.grp === gr).map(row).join('')}</div></section>`).join('')}
        <section class="set-sec how-g" data-how-group="povezivanja"><div class="set-group"><a class="set-row btnrow" href="#/podesavanja/povezivanja"><span class="set-ic">${icon('link')}</span><div class="set-t"><b>${esc(t('cn.row'))}</b><small>${esc(t('cn.rowSub'))}</small></div>${icon('chevR', 'dim')}</a></div></section></div>`;
  },
};
export default view;
