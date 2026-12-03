// Podaci — upload fleet lists, passenger lists and rooming lists (CSV / XLSX / photo), then a review screen where the
// extracted rows are checked and fixed before import. CSV and Excel files are really read (header → column guess);
// XLSX and photos show sample extracted rows (parsing / OCR comes later). Import only records the history entry.
import { TEMPLATE_ROWS } from '../templaterows.js';
import { live } from '../cancel.js';
import { all, get, create, update, currentUser } from '../store.js';
import { t, tn, DICTS } from '../i18n.js';
import { mapHeaders, isConsentHeader } from '../intake.js';
import { hasConsent } from '../consent.js';
import { geminiConsentSheet } from './gemconsent.js';
import { missingData } from '../missing.js';
import { missingSheet } from './missingui.js';
import { intakeCardHtml, intakeClick } from './intakeui.js';
import { esc, icon, layout, sheet, toast, fmtAgo, fmtDate, seg, onSeg, isTyping, coarse, meBtn } from '../ui.js';
import { sampleExtraction } from '../demo.js';
import { profilesHtml, listHtml, openProfile, TABS } from './profiles.js';
import { catClick, catFiltersHtml, catBarHtml, catalogListHtml, pruneSel, catPress } from './hotelcatui.js';
import { planImport, applyImport } from '../importer.js';
import { searchPlaces } from '../geo.js';
import { toLatin } from '../translit.js';
import { readXlsx } from '../xlsx.js';
import { geminiKey, extract, fileToBase64 } from '../gemini.js';
import { prepareImage } from '../imageprep.js';
import { gemErr } from './settings.js';
import { docsCardHtml, docsClick } from './docsui.js';
import { copyCardHtml, copyClick, copyChange } from './copyui.js';

const KINDS = ['passengers', 'fleet', 'rooming'];
const FIELDS = {
  fleet: ['name', 'kind', 'plate', 'seats', 'driver', 'phone'],
  passengers: ['firstName', 'lastName', 'age', 'gender', 'phone', 'pickup', 'group', 'note', 'birthDate', 'guardianName', 'guardianPhone', 'health'],
  rooming: ['hotel', 'room', 'roomType', 'guest1', 'guest2', 'guest3', 'guest4'],
};
const KIND_IC = { fleet: 'bus', passengers: 'users', rooming: 'bed' };
let root, app, review = null, show = 'all', ptab = 'putnici', pq = '';

const view = {
  id: 'podaci',
  mount(el, ctx) {
    root = el; app = ctx;
    for (const ev of ['pointerdown', 'pointerup', 'pointercancel', 'pointermove']) el.addEventListener(ev, (e) => { if (ptab === 'katalog') catPress(e, redrawCat); }, { passive: true });
    el.addEventListener('contextmenu', (e) => { if (ptab === 'katalog' && coarse() && e.target.closest('[data-cat-row]')) e.preventDefault(); }); // the long-press menu of the browser must not open over the selection
    el.addEventListener('click', (e) => { if (ptab === 'katalog') catPress(e, redrawCat); }, true); // capture: the click that ends a long press is swallowed (stopPropagation) before anything opens
    el.addEventListener('click', onClick);
    el.addEventListener('change', onChange);
    el.addEventListener('input', onInput);
    el.addEventListener('dragover', (e) => { const z = e.target.closest('[data-zone]'); if (z) { e.preventDefault(); z.classList.add('over'); } });
    el.addEventListener('dragleave', (e) => { e.target.closest('[data-zone]')?.classList.remove('over'); });
    el.addEventListener('drop', (e) => { const z = e.target.closest('[data-zone]'); if (!z) return; e.preventDefault(); z.classList.remove('over'); const f = e.dataTransfer.files?.[0]; if (f) readFile(z.dataset.zone, f); });
    onSeg(el, 'show', (v) => { show = v; drawTable(); });
    // desktop: rows copied from Excel (tab-separated) pasted anywhere on the import screen become a review — parsed here on the device, nothing is sent
    document.addEventListener('paste', (e) => {
      if (!root || root.hidden || this.mode !== 'home' || isTyping(e)) return;
      const text = e.clipboardData?.getData('text/plain') || ''; if (!text.includes('\t') || !/\n/.test(text.trim())) return;
      const rows = parseCsv(text.replace(/\s+$/, ''), '\t'); if (rows.length < 2) return;
      e.preventDefault();
      const kind = guessKind(rows[0]), r = fromRows(kind, t('data.pasted'), rows, 'xlsx');
      if (!r) { toast(t('data.readFailed'), { kind: 'bad' }); return; }
      review = r; show = 'all'; toast(tn('data.pastedToast', rows.length - 1)); app.go(`#/podaci/pregled/${kind}`);
    });
  },
  show(params, query) {
    const sub = params[0];
    if (sub === 'pregled') { if (!review || (params[1] && review.kind !== params[1])) review = fromSample(params[1] || 'passengers', 'sample'); }
    if (sub === 'profili') { const k = params[1]; if (TABS.some(([x]) => x === k)) ptab = k; if (params[2]) requestAnimationFrame(() => openProfile(params[2], app.go)); }
    this.mode = sub === 'pregled' ? 'review' : sub === 'profili' ? 'profiles' : 'home';
    const paste = query?.get?.('paste');
    if (paste) { history.replaceState(null, '', '#/podaci'); requestAnimationFrame(() => pasteSheet(paste)); }
    this.render();
  },
  layoutChanged() { this.render(); },
  /** A change to catalogue records only: redraw the catalogue's own list, not the whole screen (one edit must not rebuild everything and drop the search field's focus). */
  changed(types) { if (ptab === 'katalog' && types.every((x) => x === 'hotelcat') && root?.querySelector('[data-slot=pflist]')) { redrawCat(); return true; } return false; },
  render() {
    if (!root) return;
    root.innerHTML = this.mode === 'review' && review ? reviewHtml() : this.mode === 'profiles' ? profilesPage() : homeHtml();
    if (this.mode === 'profiles') { const on = root.querySelector('.pf-tools .chip.on'), bar = on?.parentElement; if (bar && on.offsetLeft + on.offsetWidth > bar.clientWidth) bar.scrollLeft = on.offsetLeft - 16; } // keep the open tab in view on phones
    if (this.mode === 'review') drawTable();
  },
  keys(e) {
    if (this.mode !== 'review' || isTyping(e)) return false;
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { doImport(); return true; }
    if (e.key === 'Escape') { app.go('#/podaci'); return true; }
    return false;
  },
};
export default view;

// ---------------- Uvoz | Profili ----------------
const modeSeg = (cur) => `<div class="seg" role="tablist" data-mode-seg><a role="tab" class="${cur === 'home' ? 'on' : ''}" aria-selected="${cur === 'home'}" href="#/podaci">${icon('upload')}<span>${esc(t('data.mode.import'))}</span></a><a role="tab" class="${cur === 'profiles' ? 'on' : ''}" aria-selected="${cur === 'profiles'}" href="#/podaci/profili/${ptab}">${icon('users')}<span>${esc(t('data.mode.profiles'))}</span></a></div>`;
function profilesPage() {
  return `<header class="vh"><div class="vh-t"><h1>${esc(t('nav.data'))}</h1><p class="sub">${esc(t('pf.sub'))}</p></div><div class="vh-a">${modeSeg('profiles')}${meBtn()}</div></header>
    <div class="pane-scroll page">${profilesHtml(ptab, pq)}</div>`;
}

// ---------------- home ----------------
function homeHtml() {
  const counts = {
    fleet: tn('data.count.fleet', all('vehicle').length),
    passengers: tn('data.count.pax', all('passenger', live()).length),
    rooming: t('data.count.rooming', { h: all('hotel').length, r: all('room').length }),
  };
  const imports = all('import').sort((a, b) => b.at - a.at);
  return `
    <header class="vh"><div class="vh-t"><h1>${esc(t('nav.data'))}</h1><p class="sub">${esc(t('data.sub'))}</p></div><div class="vh-a">${modeSeg('home')}${meBtn()}</div></header>
    <div class="pane-scroll page">
      ${docsCardHtml()}
      ${copyCardHtml()}
      ${intakeCardHtml()}
      <div class="upload-grid">${KINDS.map((k) => `
        <section class="ucard" data-zone="${k}">
          <div class="uc-h"><span class="uc-ic">${icon(KIND_IC[k])}</span><div><h2>${esc(t(`data.kind.${k}`))}</h2><p class="muted">${esc(t(`data.desc.${k}`))}</p></div></div>
          <p class="uc-now">${icon('check')} ${esc(counts[k])}</p>
          <label class="uc-drop">${icon('upload')}<span>${esc(coarse() ? t('data.dropTouch') : t('data.drop'))}</span><small>CSV · XLSX · PDF · ${esc(t('data.photo'))}</small><input type="file" hidden accept=".csv,.xlsx,text/csv,image/*,application/pdf,.pdf" data-file="${k}"></label>
          <div class="uc-a">
            <label class="btn only-touch">${icon('camera')}<span>${esc(t('data.takePhoto'))}</span><input type="file" hidden accept="image/*" capture="environment" data-file="${k}"></label>
            <button type="button" class="btn" data-paste="${k}">${icon('spark')}<span>${esc(t('gem.paste'))}</span></button>
            <button type="button" class="btn ghost" data-sample="${k}">${icon('play')}<span>${esc(t('data.trySample'))}</span></button>
          </div>
          <button type="button" class="link" data-template="${k}">${icon('download')} ${esc(t('data.template'))}</button>
        </section>`).join('')}</div>
      <section class="sec">
        <div class="sec-h"><h2>${esc(t('data.history'))}</h2><span class="muted">${imports.length}</span></div>
        <div class="tbl-wrap"><table class="tbl hist"><thead><tr><th>${esc(t('data.h.file'))}</th><th>${esc(t('data.h.kind'))}</th><th class="num">${esc(t('data.h.rows'))}</th><th>${esc(t('data.h.when'))}</th><th>${esc(t('data.h.by'))}</th></tr></thead><tbody>
          ${imports.map((i) => `<tr><td>${icon(/\.(jpe?g|png|heic)$/i.test(i.file) ? 'camera' : /\.xlsx?$/i.test(i.file) ? 'sheet' : 'file')} <b>${esc(i.file)}</b></td><td>${esc(t(`data.kind.${i.kind}`))}</td><td class="num">${i.accepted}/${i.rows}</td><td>${esc(fmtDate(i.at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</td><td>${esc(i.createdBy === 'seed' ? t('meta.planner') : i.createdBy === currentUser().id ? currentUser().name : i.createdBy)}</td></tr>`).join('')}
        </tbody></table></div>
      </section>
    </div>`;
}

// ---------------- reading files ----------------
function fromSample(kind, source, file = '', imageUrl = '') {
  const s = sampleExtraction(kind);
  return { kind, source, sample: true, file: file || t(`data.sampleFile.${kind}`), imageUrl, columns: [...s.columns], rows: s.rows.map((r) => [...r]), issues: structuredClone(s.issues || {}), off: new Set() };
}
function parseCsv(text, forced = '') {
  const first = text.split(/\r?\n/)[0] || '';
  const delim = forced || ((first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : first.includes('\t') ? '\t' : ',');
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell.trim()); if (row.some(Boolean)) rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  row.push(cell.trim()); if (row.some(Boolean)) rows.push(row);
  return rows;
}
const GUESS = {
  firstName: /^(ime|first|given)/i, lastName: /(prezime|last|surname|family)/i, age: /(god|age|starost)/i, gender: /^(pol|gender|sex)(\s|$)/i, phone: /(tel|phone|mob)/i,
  pickup: /(polaz|pickup|ukrc|mesto)/i, group: /(grup|group)/i, note: /(napom|note|komentar)/i,
  name: /(vozilo|naziv|vehicle|model|name)/i, kind: /(tip|vrsta|type|kind)/i, plate: /(tablic|reg|plate)/i, seats: /(mest|sedi|seats|kapac)/i, driver: /(vozač|vozac|driver)/i,
  birthDate: /(datum ro|rodjen|rođen|birth)/i, guardianName: /(roditelj|staratelj|guardian|parent)/i, guardianPhone: /(tel.*(roditelj|staratelj|kontakt)|(parent|guardian|contact).*phone)/i, health: /(zdravl|alergij|ishran|health|diet)/i,
  hotel: /hotel/i, room: /^(soba|room|br)/i, roomType: /(tip sobe|room ?type|tip)/i, guest1: /(gost|guest).*1|^gost$/i, guest2: /(gost|guest).*2/i, guest3: /(gost|guest).*3/i, guest4: /(gost|guest).*4/i,
};
/** Which list a pasted table is: the kind whose columns the header names match best (passengers when unsure). */
function guessKind(head) {
  let best = 'passengers', n = 0;
  for (const k of Object.keys(FIELDS)) { const c = FIELDS[k].filter((f) => GUESS[f] && head.some((h) => GUESS[f].test(String(h)))).length; if (c > n) { n = c; best = k; } }
  return best;
}
function fromCsv(kind, file, text) { return fromRows(kind, file.name, parseCsv(text), 'csv'); }
/** Table rows (first row = header) → review. Columns are guessed from the header. With `ordered`, rows are already in FIELDS order (Gemini). */
function fromRows(kind, name, rows, source, ordered = false) {
  if (!ordered && rows.length < 2) return null;
  if (ordered && !rows.length) return null;
  const fields = FIELDS[kind], head = ordered ? fields : rows[0];
  const used = new Set();
  const exact = !ordered && kind === 'passengers' ? mapHeaders(head, DICTS) : []; // headers of our own form questions map exactly (N5)
  exact.forEach((f) => f && used.add(f));
  const SPECIFIC = ['guardianPhone', 'guardianName', 'birthDate', 'health']; // before the loose guesses ('telefon roditelja' is not the traveler's phone)
  const guessOrder = [...SPECIFIC.filter((x) => fields.includes(x)), ...fields.filter((x) => !SPECIFIC.includes(x))];
  const columns = ordered ? [...fields] : head.map((hd, j) => { if (exact[j]) return exact[j]; if (!ordered && isConsentHeader(hd)) return ''; const f = guessOrder.find((x) => !used.has(x) && GUESS[x]?.test(toLatin(hd))); if (f) used.add(f); return f || ''; });
  const body = (ordered ? rows : rows.slice(1)).map((r) => head.map((_, i) => r[i] ?? ''));
  const issues = {};
  const req = { passengers: ['firstName', 'lastName', 'phone'], fleet: ['plate', 'seats', 'driver'], rooming: ['room', 'guest1'] }[kind];
  body.forEach((r, i) => columns.forEach((c, j) => { if (req.includes(c) && !r[j]) (issues[i] = issues[i] || []).push([c, c === 'phone' ? 'missingPhone' : 'missingValue']); }));
  return { kind, source, file: name, columns, rows: body, issues, off: new Set() };
}
/** The status line of a running read: Šaljem… → Gemini čita… → Probam drugi model… → Čekam N s (on the busy sheet; the paste sheet's own button). */
const stepLine = (sh) => (step, arg) => { const el = sh?.body?.querySelector?.('[data-step]') || sh?.el?.querySelector?.('.sheet-f .primary'); if (el) el.textContent = t('gs.' + step, { n: arg }); };
async function readFile(kind, file) {
  const isImg = file.type.startsWith('image/'), isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  const ai = (isImg || isPdf) && geminiKey();
  if (ai && !hasConsent('file') && !(await geminiConsentSheet('file'))) return; // children's data goes to Google only after the notice (N6)
  const busy = ai ? sheet({ title: t('gem.reading'), size: 'sm', body: `<div class="reading"><div class="spin"></div><p><b>${esc(file.name)}</b><br><span class="muted" data-step>${esc(t('gem.readingSub'))}</span></p></div>`, actions: [{ label: t('common.cancel'), onClick: () => ctl.abort() }] }) : null;
  const ctl = new AbortController();
  let r = null;
  try {
    if (/\.csv$/i.test(file.name) || file.type === 'text/csv') r = fromCsv(kind, file, await file.text());
    else if (/\.xlsx$/i.test(file.name)) r = fromRows(kind, file.name, await readXlsx(await file.arrayBuffer()), 'xlsx');
    else if (ai) { const prep = isImg ? await prepareImage(file) : null; /* a photo is cropped to the paper, grey, ≤ 1600 px, ≤ 500 KB first; if that fails the original goes */ r = fromRows(kind, file.name, await extract(kind, prep ? { mime: prep.mime, base64: prep.base64 } : { mime: isPdf ? 'application/pdf' : file.type, base64: await fileToBase64(file) }, { signal: ctl.signal, onStatus: stepLine(busy) }), isPdf ? 'pdf' : 'photo', true); }
    else if (isImg || isPdf) { r = fromSample(kind, 'photo', file.name, isImg ? URL.createObjectURL(file) : ''); toast(t('gem.noKeyHint'), { ms: 6000 }); }
    else r = fromSample(kind, 'xlsx', file.name);
    if (r && isImg && ai) r.imageUrl = URL.createObjectURL(file);
  } catch (e) { busy?.close(); if (e.code !== 'cancelled') toast(e.code ? gemErr(e, 'import') : t('data.readFailed'), { kind: 'bad', ms: 6000 }); return; }
  busy?.close();
  if (!r) { toast(t('data.readFailed'), { kind: 'bad' }); return; }
  review = r; show = 'all';
  app.go(`#/podaci/pregled/${kind}`);
}
/** Paste text (an e-mail, a message, a table copied from anywhere) → Gemini → review. */
function pasteSheet(kind) {
  if (geminiKey() && !hasConsent('paste')) { geminiConsentSheet('paste').then((ok) => ok && pasteSheet(kind)); return; }
  if (!geminiKey()) { sheet({ title: t('gem.title'), size: 'sm', body: `<p>${esc(t('gem.needKey'))}</p>`, actions: [{ label: t('common.close') }, { label: t('gem.setUp'), kind: 'primary', onClick: () => app.go('#/podesavanja/gemini') }] }); return; }
  const ctl = new AbortController();
  const s = sheet({
    title: t('gem.pasteTitle'), sub: t(`data.kind.${kind}`), size: 'md',
    body: `<textarea class="gem-text" data-gem-text rows="10" placeholder="${esc(t('gem.pastePh'))}"></textarea><p class="hint">${esc(t('gem.pasteHint'))}</p>`,
    actions: [{ label: t('common.cancel'), onClick: () => ctl.abort() }, { label: t('gem.read'), kind: 'primary', onClick: async (api) => {
      const text = api.body.querySelector('[data-gem-text]').value.trim();
      if (!text) return false;
      const btn = api.el.querySelector('.sheet-f .primary'); btn.disabled = true; btn.textContent = t('gem.readingShort');
      try { const rows = await extract(kind, { text }, { signal: ctl.signal, onStatus: stepLine(api) }); review = fromRows(kind, t('gem.pasted'), rows, 'paste', true); show = 'all'; api.close(); app.go(`#/podaci/pregled/${kind}`); }
      catch (e) { btn.disabled = false; btn.textContent = t('gem.read'); if (e.code !== 'cancelled') toast(gemErr(e, 'import'), { kind: 'bad', ms: 6000 }); }
      return false;
    } }],
  });
  requestAnimationFrame(() => s.body.querySelector('[data-gem-text]')?.focus());
}

// ---------------- review ----------------
const issueCount = () => Object.entries(review.issues).filter(([i, list]) => list.length && !review.off.has(+i)).reduce((s, [, l]) => s + l.length, 0);
const included = () => review.rows.length - review.off.size;
function reviewHtml() {
  const src = { csv: ['file', 'CSV'], xlsx: ['sheet', 'Excel'], photo: ['camera', t('data.photo')], pdf: ['file', 'PDF · Gemini'], paste: ['spark', t('gem.pasted')], sample: ['play', t('data.sample')] }[review.source] || ['file', ''];
  return `
    <header class="vh">
      <button type="button" class="icon-btn back" data-act="back" aria-label="${esc(t('common.back'))}">${icon('chevL')}</button>
      <div class="vh-t"><h1>${esc(t('data.review'))}</h1><p class="sub">${icon(src[0])} ${esc(review.file)} · ${esc(t(`data.kind.${review.kind}`))}</p></div>
      <div class="vh-a"><button type="button" class="btn ghost" data-act="back">${esc(t('data.discard'))}</button><button type="button" class="btn primary" data-act="import" title="${esc(t('data.import'))} (Ctrl+Enter)">${icon('check')}<span data-slot="importLabel"></span></button></div>
    </header>
    <div class="panes review">
      ${review.imageUrl ? `<aside class="pane side photo-pane"><div class="pane-scroll"><img src="${esc(review.imageUrl)}" alt="${esc(review.file)}"><p class="hint">${esc(t('data.photoHint'))}</p></div></aside>` : ''}
      <div class="pane main-pane"><div class="pane-scroll page">
        <div class="rv-sum" data-slot="sum"></div>
        ${review.sample && review.source !== 'sample' ? `<p class="note">${icon('info')} ${esc(t('data.stage1Note'))}</p>` : ''}
        <div class="rv-tools">${seg('show', [['all', t('data.show.all')], ['issues', t('data.show.issues')], ['off', t('data.show.off')]], show)}</div>
        <div data-slot="table"></div>
      </div></div>
    </div>`;
}
function drawTable() {
  const slot = root.querySelector('[data-slot=table]'); if (!slot) return;
  const { skip, flags, dupes } = analyse(), n = issueCount(), inc = included() - skip.size;
  root.querySelector('[data-slot=sum]').innerHTML = `<div class="kpi"><span class="kpi-t"><small>${esc(t('data.rows'))}</small><b>${review.rows.length}</b></span></div><div class="kpi good"><span class="kpi-t"><small>${esc(t('data.willImport'))}</small><b>${inc}</b></span></div><div class="kpi ${n ? 'warn' : 'good'}"><span class="kpi-t"><small>${esc(t('data.toCheck'))}</small><b>${n}</b></span></div>${dupes.size ? `<div class="kpi warn"><span class="kpi-t"><small>${esc(t('imp.dupes'))}</small><b>${dupes.size}</b></span></div>` : ''}${skip.size ? `<div class="kpi bad"><span class="kpi-t"><small>${esc(t('imp.willSkip'))}</small><b>${skip.size}</b></span></div>` : ''}`;
  root.querySelector('[data-slot=importLabel]').textContent = t('data.importN', { n: Math.max(0, inc) });
  const fields = FIELDS[review.kind];
  const rows = review.rows.map((r, i) => ({ r, i, iss: review.issues[i] || [] })).filter(({ i, iss }) => show === 'all' || (show === 'issues' && iss.length && !review.off.has(i)) || (show === 'off' && review.off.has(i)));
  const cellIssue = (iss, col) => iss.find(([c]) => c === col);
  const colSel = (c, j) => `<select data-col="${j}" aria-label="${esc(t('data.column'))}"><option value="">${esc(t('data.skipCol'))}</option>${fields.map((f) => `<option value="${f}" ${f === c ? 'selected' : ''}>${esc(t(`field.${f}`))}</option>`).join('')}</select>`;
  if (layout() === 'phone') {
    slot.innerHTML = `<div class="rv-cards">${rows.map(({ r, i, iss }) => `<div class="rv-card ${review.off.has(i) ? 'off' : ''} ${iss.length ? 'has-issue' : ''} ${skip.has(i) ? 'will-skip' : ''}">
      <label class="rv-ck"><input type="checkbox" data-row="${i}" ${review.off.has(i) ? '' : 'checked'}><b>${esc(t('data.rowN', { n: i + 1 }))}</b>${skip.has(i) ? `<span class="tag bad">${icon('x')}${esc(t('imp.skipBecause', { r: reasonText(skip.get(i)[0]) }))}</span>` : iss.length ? `<span class="tag warn">${icon('warn')}${iss.length}</span>` : `<span class="tag good">${icon('check')}</span>`}</label>
      ${review.columns.map((c, j) => { if (!c) return ''; const fl = flagAt(flags.get(i), c); return `<label class="fld ${fl ? (fl.level === 'bad' ? 'bad' : 'warn') : cellIssue(iss, c) ? 'warn' : ''}"><span>${esc(t(`field.${c}`))}</span><input data-cell="${i}:${j}" value="${esc(r[j])}">${fl ? `<em>${esc(flagText(fl))}</em>` : cellIssue(iss, c) ? `<em>${esc(t(`issue.${cellIssue(iss, c)[1]}`))}</em>` : ''}</label>`; }).join('')}
      ${dupes.has(i) ? dupChips(i, dupes.get(i)) : ''}
    </div>`).join('') || `<p class="hint">${esc(t('common.noResults'))}</p>`}</div>`;
    return;
  }
  slot.innerHTML = `<div class="tbl-wrap"><table class="tbl rv-tbl"><thead><tr><th class="ck"><input type="checkbox" data-all ${review.off.size ? '' : 'checked'} aria-label="${esc(t('data.all'))}"></th><th class="num">#</th>${review.columns.map((c, j) => `<th>${colSel(c, j)}</th>`).join('')}<th></th></tr></thead><tbody>
    ${rows.map(({ r, i, iss }) => `<tr class="${review.off.has(i) ? 'off' : ''} ${skip.has(i) ? 'will-skip' : ''}"><td class="ck"><input type="checkbox" data-row="${i}" ${review.off.has(i) ? '' : 'checked'} aria-label="${esc(t('data.rowN', { n: i + 1 }))}"></td><td class="num muted">${i + 1}</td>
      ${r.map((v, j) => { const ci = cellIssue(iss, review.columns[j]), fl = flagAt(flags.get(i), review.columns[j]); return `<td class="${fl ? (fl.level === 'bad' ? 'bad' : 'warn') : ci ? 'warn' : ''}" data-flag="${fl ? fl.code : ''}" ${fl ? `title="${esc(flagText(fl))}"` : ci ? `title="${esc(t(`issue.${ci[1]}`))}"` : ''}><input data-cell="${i}:${j}" value="${esc(v)}" aria-label="${esc(t(`field.${review.columns[j] || 'skip'}`))}"></td>`; }).join('')}
      <td class="st">${dupes.has(i) ? dupChips(i, dupes.get(i)) : ''}${skip.has(i) ? `<span class="tag bad" title="${esc(skip.get(i).map(reasonText).join('\n'))}">${icon('x')}${esc(t('imp.skipBecause', { r: reasonText(skip.get(i)[0]) }))}</span>` : iss.length ? `<span class="tag warn" title="${esc(iss.map(([, k]) => t(`issue.${k}`)).join('\n'))}">${icon('warn')}${esc(t(`issue.${iss[0][1]}`))}${iss.length > 1 ? ` +${iss.length - 1}` : ''}</span>` : `<span class="tag good">${icon('check')}${esc(t('data.ok'))}</span>`}</td></tr>`).join('')}
  </tbody></table></div>${rows.length ? '' : `<p class="hint">${esc(t('common.noResults'))}</p>`}`;
}
/** The hotel catalogue tab redraws its filters, list and selection bar (not the whole screen: the search keeps focus). */
function redrawCat() {
  pruneSel(pq.trim()); // rows hidden by a filter or the search are no longer selected
  const set = (sel, html) => { const el = root.querySelector(sel); if (el) el.innerHTML = html; };
  set('[data-slot=catfil]', catFiltersHtml()); set('[data-slot=pflist]', catalogListHtml(pq.trim())); set('[data-slot=catbar]', catBarHtml());
}
function onInput(e) {
  if (e.target.matches('[data-prof-q]')) { pq = e.target.value; if (ptab === 'katalog') { redrawCat(); return; } const type = TABS.find(([k]) => k === ptab)[1]; root.querySelector('[data-slot=pflist]').innerHTML = listHtml(type, pq.trim().toLowerCase()); return; }
  const c = e.target.closest('[data-cell]'); if (!c || !review) return;
  const [i, j] = c.dataset.cell.split(':').map(Number);
  review.rows[i][j] = c.value;
  const col = review.columns[j];
  if (review.issues[i]?.some(([x]) => x === col)) {
    review.issues[i] = review.issues[i].filter(([x]) => x !== col); // edited → considered checked
    c.closest('td, .fld')?.classList.remove('warn');
  }
}
function onChange(e) {
  if (copyChange(e, () => view.render())) return;
  if (e.target.matches('[data-cell]') && review) { drawTable(); return; } // after editing a cell: recount what will be imported / skipped
  const f = e.target.closest('[data-file]');
  if (f && f.files?.[0]) { readFile(f.dataset.file, f.files[0]); f.value = ''; return; }
  if (!review) return;
  if (e.target.matches('[data-row]')) { const i = +e.target.dataset.row; e.target.checked ? review.off.delete(i) : review.off.add(i); drawTable(); }
  if (e.target.matches('[data-all]')) { review.off = e.target.checked ? new Set() : new Set(review.rows.map((_, i) => i)); drawTable(); }
  if (e.target.matches('[data-col]')) { review.columns[+e.target.dataset.col] = e.target.value; drawTable(); }
}
function onClick(e) {
  if (ptab === 'katalog' && catClick(e, redrawCat, pq.trim())) return;
  const pt = e.target.closest('[data-prof-tab],[data-prof],[data-prof-new]');
  if (pt) {
    if (pt.dataset.profTab) { ptab = pt.dataset.profTab; pq = ''; app.go(`#/podaci/profili/${ptab}`); }
    else openProfile(pt.dataset.prof || pt.dataset.profNew, app.go);
    return;
  }
  if (docsClick(e, () => { const c = root.querySelector('[data-docs]'); if (c) c.outerHTML = docsCardHtml(); })) return;
  if (copyClick(e, () => view.render())) return;
  if (intakeClick(e, { go: app.go, redraw: () => view.render(), readFile })) return;
  const dc = e.target.closest('[data-dup]');
  if (dc && review) { const [i, m] = dc.dataset.dup.split(':'); (review.dup ||= new Map()).set(+i, m); drawTable(); return; }
  const mb = e.target.closest('[data-missing]'); if (mb) { missingSheet({ go: app.go }); return; }
  const pz = e.target.closest('[data-paste]'); if (pz) { pasteSheet(pz.dataset.paste); return; }
  const b = e.target.closest('[data-act],[data-sample],[data-template]'); if (!b) return;
  if (b.dataset.act === 'back') app.go('#/podaci');
  else if (b.dataset.act === 'import') doImport();
  else if (b.dataset.sample) { review = fromSample(b.dataset.sample, 'sample'); show = 'all'; app.go(`#/podaci/pregled/${b.dataset.sample}`); }
  else if (b.dataset.template) downloadTemplate(b.dataset.template);
}
const importCtx = (idx = []) => ({ dupMode: new Map(idx.map((o, pos) => [pos, review.dup?.get(o)]).filter(([, m]) => m)),  vehicles: all('vehicle'), staff: all('staff'), places: all('place'), groups: all('group'), passengers: all('passenger'), hotels: all('hotel'), rooms: all('room'), roomTypes: all('roomType'), planId: all('plan')[0]?.id, refDate: all('plan')[0]?.date, importGroup: t('imp.group', { file: review.file }) });
const reasonText = (r) => t('imp.r.' + (r.includes('/') ? r.split('/')[1] : r));
/** What the import will do with each checked row — so the review shows it before, not after. → Map(rowIndex → reasons) */
function analyse() {
  const idx = review.rows.map((_, i) => i).filter((i) => !review.off.has(i));
  const planned = planImport(review.kind, review.columns, idx.map((i) => review.rows[i]), importCtx(idx));
  const skip = new Map(), flags = new Map(), dupes = new Map();
  for (const x of planned.skipped) if (!x.partial) skip.set(idx[x.row], x.reasons);
  for (const f of planned.flags) { const o = idx[f.row]; flags.set(o, [...(flags.get(o) || []), f]); }
  for (const d of planned.dupes) dupes.set(idx[d.row], d);
  return { skip, flags, dupes, planned };
}
const preview = () => analyse().skip;
const flagText = (f) => (['dupe', 'new', 'duplicate', 'ambiguous', 'repeat'].includes(f.code) ? t(`imp.f.${f.code}`) : reasonText(f.code));
const flagAt = (list, col) => (list || []).find((f) => f.field === col);
const dupChips = (i, d) => {
  const modes = d.same ? ['update', 'add'] : ['skip', 'update', 'add'], old = get(d.id);
  const where = get(d.groupId)?.name || '';
  return `<div class="rv-dup" data-dup-row="${i}"><small class="muted">${esc(old ? `${old.firstName} ${old.lastName}${where ? ' · ' + where : ''}` : '')} — ${esc(t(d.same ? 'imp.dup.same' : 'imp.dup.other'))}</small><div class="chips">${modes.map((m) => `<button type="button" class="chip ${d.mode === m ? 'on' : ''}" data-dup="${i}:${m}">${esc(t(`imp.dup.${m}`))}</button>`).join('')}</div></div>`;
};
function doImport() {
  const n = included();
  if (!n) { toast(t('data.nothing')); return; }
  const idx = review.rows.map((_, i) => i).filter((i) => !review.off.has(i));
  const rows = idx.map((i) => review.rows[i]);
  const planned = planImport(review.kind, review.columns, rows, importCtx(idx)); // the same choices the preview showed (add / update / skip)
  const before = new Set(all('place').map((x) => x.id));
  const res = applyImport(planned, { create, update, get });
  const fresh = all('place', (x) => !before.has(x.id) && !Number.isFinite(x.lat));
  const skipped = planned.skipped.filter((x) => !x.partial).length;
  const newPlaces = planned.creates.filter((c) => c.type === 'place').length; // unknown pickups: created without a location → pin them
  create('import', { kind: review.kind, file: review.file, rows: review.rows.length, accepted: n - skipped, at: Date.now(), order: all('import').length });
  const kind = review.kind;
  if (review.imageUrl) URL.revokeObjectURL(review.imageUrl);
  review = null;
  app.go('#/podaci');
  const reasons = planned.skipped.flatMap((x) => x.reasons.map((r) => `${t('data.row')} ${idx[x.row] + 1}: ${reasonText(r)}`)).slice(0, 6);
  const miss = missingData(all('passenger', live()));
  const done = sheet({
    title: t('imp.title'), sub: t(`data.kind.${kind}`), size: 'sm',
    body: `<div class="opt-kpis"><div><small>${esc(t('imp.created'))}</small><b>${res.created}</b></div><div><small>${esc(t('imp.updated'))}</small><b>${res.updated}</b></div><div class="${skipped ? 'bad' : ''}"><small>${esc(t('imp.skipped'))}</small><b>${skipped}</b></div></div>
      ${kind === 'passengers' && miss.total ? `<p class="hint warn" data-after-missing>${esc(t('mi.after', { n: miss.total }))}</p>` : ''}
      ${reasons.length ? `<ul class="imp-why">${reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
      ${newPlaces ? `<p class="hint warn" data-new-places>${esc(tn('imp.newPlaces', newPlaces))}</p><div class="geo-prog" data-geo-prog hidden></div>` : `<p class="hint">${esc(t(kind === 'rooming' ? 'imp.nextRooms' : 'imp.nextRoutes'))}</p>`}`,
    actions: [{ label: t('common.close') }, ...(kind === 'passengers' && miss.total ? [{ label: t('mi.open'), onClick: () => { missingSheet({ go: app.go }); return false; } }] : []), newPlaces ? { label: t('imp.pinPlaces'), kind: 'primary', onClick: () => app.go('#/podaci/profili/mesta') } : kind === 'rooming'
      ? { label: t('rooms.auto'), kind: 'primary', onClick: () => app.go('#/sobe?a=1') }
      : { label: t('routes.optimize'), kind: 'primary', onClick: () => app.go('#/rute?o=1') }],
  });
  if (fresh.length) lookupPlaces(fresh, done.body.querySelector('[data-geo-prog]'));
}

/** Plan 4.1: look up the new pickup places one per second (OpenStreetMap's rule) and pin the ones found. Only the place text is sent. */
async function lookupPlaces(places, box) {
  if (!box || navigator.onLine === false) { if (box) { box.hidden = false; box.innerHTML = `<p class="hint">${esc(t('geo.offline'))}</p>`; } return; }
  const st = new Map(places.map((p) => [p.id, 'wait']));
  const draw = () => {
    if (!box.isConnected) return;
    const n = [...st.values()].filter((v) => v !== 'wait').length;
    box.hidden = false;
    box.innerHTML = `<b>${esc(t('geo.progress', { n, of: places.length }))}</b><span class="bar"><i style="transform:scaleX(${(n / places.length).toFixed(3)})"></i></span>
      <ul>${places.map((p) => { const v = st.get(p.id); return `<li class="${v}" data-geo-row="${p.id}" data-st="${v}">${icon(v === 'found' ? 'check' : v === 'wait' ? 'clock' : 'warn')}<span>${esc(p.name)}</span>${v === 'wait' ? `<span class="tag">${esc(t('geo.wait'))}</span>` : `<span class="tag ${v === 'found' ? '' : 'warn'}">${esc(t('geo.st.' + v))}</span>`}</li>`; }).join('')}</ul>
      ${n === places.length ? `<p class="hint">${esc(t('geo.checkHint'))}</p>` : ''}`;
  };
  draw();
  for (const p of places) {
    try {
      const [r] = await searchPlaces(p.name);
      if (r) { const cur = get(p.id); if (cur && !Number.isFinite(cur.lat)) update(p.id, { lat: r.lat, lng: r.lng, ...(cur.city ? {} : { city: r.city }), ...(cur.address ? {} : { address: r.street }) }); st.set(p.id, 'found'); } else st.set(p.id, 'none');
    } catch (e) {
      if (e.code === 'rate' || e.code === 'offline') { for (const q of places) if (st.get(q.id) === 'wait') st.set(q.id, 'later'); draw(); return; }
      st.set(p.id, 'none');
    }
    draw();
  }
}
function downloadTemplate(kind) {
  const head = FIELDS[kind].map((f) => t(`field.${f}`));
  const ex = (TEMPLATE_ROWS[kind] || sampleExtraction(kind).rows).slice(0, 3);
  const csv = [head, ...ex].map((r) => r.map((v) => (/[;"\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v)).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `TOMA-${t(`data.kind.${kind}`)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
