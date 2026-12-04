// Dokumenti i izvoz (plans 5.2 / 5.3 / 6.2) — the card on Podaci: five lists from the plan, each printed (A4, ink only)
// or saved as a real Excel file. Rows come from src/docs.js; the .xlsx from src/xlsxw.js. Nothing leaves the device.
import { markName, markNote } from '../demomark.js';
import { live } from '../cancel.js';
import { all, get } from '../store.js';
import { t, tn } from '../i18n.js';
import { busyRun, esc, icon, menu, fmtDate } from '../ui.js';
import { routeInfo } from '../model.js';
import { manifest, stopList, rooming, kitchen, allTravelers } from '../docs.js';
import { writeXlsx, dateSerial } from '../xlsxw.js';
import { swatch, validLogo, initials } from '../brand.js';
import { AGENCY } from '../sampleagency.js';
import { DASH, dropEmptyColumns, dashEmpty } from '../docshape.js';
/** The sample agency's exact brand (hex, sharper logo, office contact) belongs to the sample agency only: once the agency name is changed, none of it is printed. */
export const isSampleAgency = (plan) => plan.agency === AGENCY.agency && plan.agencyLogo === AGENCY.agencyLogo; // name AND logo: a renamed or re-logoed agency keeps none of the sample's brand assets
/** The brand colour of a document header: the agency's own exact #rrggbb (documents only) or its swatch. */
export const docAccent = (plan) => (isSampleAgency(plan) && /^#[0-9a-fA-F]{6}$/.test(plan.agencyHex || '') ? plan.agencyHex : swatch(plan.agencyColor)?.l || '');
const hdLogo = (plan) => (isSampleAgency(plan) && /^img\/brand\/[\w.-]+\.png$/.test(plan.agencyLogoHd || '') ? plan.agencyLogoHd : '');
const contactOf = (plan) => (isSampleAgency(plan) ? String(plan.agencyContact || '').slice(0, 200) : '');

export const DOCS = [
  { k: 'manifest', ic: 'users', per: 'vehicle' },
  { k: 'stops', ic: 'route', per: 'vehicle' },
  { k: 'rooming', ic: 'bed', per: 'hotel' },
  { k: 'kitchen', ic: 'coffee', per: 'hotel' },
  { k: 'all', ic: 'users', per: '' },
];
const scope = {}; // doc → 'all' | vehicle id | hotel id (this session only)
const vNo = (v) => `V${(v.order ?? 0) + 1}`;
const vehicles = () => all('vehicle', (v) => all('passenger', live((p) => p.vehicleId === v.id)).length).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
const hotels = () => all('hotel', (h) => all('group', (g) => g.hotelId === h.id).length).sort((a, b) => a.name.localeCompare(b.name, 'sr'));
const items = (d) => (d.per === 'vehicle' ? vehicles() : d.per === 'hotel' ? hotels() : []);
const chosen = (d) => { const list = items(d), s = scope[d.k]; return s && s !== 'all' ? list.filter((x) => x.id === s) : list; };
const scopeLabel = (d) => {
  const list = chosen(d);
  if (!d.per) return tn('pax.count', all('passenger', live()).length);
  if (!list.length) return t('dx.none');
  if (d.per === 'vehicle') return list.length === 1 ? `${vNo(list[0])} · ${list[0].name}` : `${vNo(list[0])}–${vNo(list[list.length - 1])}`;
  return list.length === 1 ? list[0].name : `${t('dx.allHotels')} (${list.length})`;
};

/** The card (Podaci › Uvoz, above the upload cards). */
export function docsCardHtml() {
  return `<section class="sec dx-card" data-docs>
    <div class="sec-h"><h2>${esc(t('dx.title'))}</h2><span class="tag">${esc(t('dx.tag'))}</span></div>
    <div class="dx-list">${DOCS.map((d) => {
      const empty = d.per ? !items(d).length : !all('passenger', live()).length;
      return `<div class="dx-row" data-doc="${d.k}">
        <span class="dx-ic">${icon(d.ic)}</span>
        <div class="dx-t"><b>${esc(t(`dx.${d.k}`))}</b><small class="muted">${esc(t(`dx.${d.k}.d`))}</small></div>
        <div class="dx-a">
          ${d.per ? `<button type="button" class="chip dx-scope" data-dx-scope="${d.k}" ${empty ? 'disabled' : ''} aria-label="${esc(t('dx.choose'))}"><span class="dx-sl">${esc(scopeLabel(d))}</span>${icon('chevD')}</button>` : `<span class="chip dx-scope static"><span class="dx-sl">${esc(scopeLabel(d))}</span></span>`}
          <button type="button" class="btn small" data-dx-print="${d.k}" ${empty ? 'disabled' : ''}>${icon('file')}<span>${esc(t('dx.print'))}</span></button>
          <button type="button" class="btn small" data-dx-xlsx="${d.k}" ${empty ? 'disabled' : ''}>${icon('download')}<span>Excel</span></button>
        </div></div>`;
    }).join('')}</div></section>`;
}

/** Click handling for the card; returns true when the click was ours. `rerender` redraws the card after a scope change. */
export function docsClick(e, rerender) {
  const sc = e.target.closest('[data-dx-scope]'), pr = e.target.closest('[data-dx-print]'), xl = e.target.closest('[data-dx-xlsx]');
  if (sc) {
    const d = DOCS.find((x) => x.k === sc.dataset.dxScope), r = sc.getBoundingClientRect();
    const pick = (v) => { scope[d.k] = v; rerender(); };
    menu([{ label: t(d.per === 'vehicle' ? 'dx.allVehicles' : 'dx.allHotels'), icon: 'check', onClick: () => pick('all') }, '-',
      ...items(d).map((x) => ({ label: d.per === 'vehicle' ? `${vNo(x)} · ${x.name}` : x.name, icon: d.ic, onClick: () => pick(x.id) }))],
    { x: r.left, y: r.bottom + 4, title: t(`dx.${d.k}`) });
    return true;
  }
  if (pr) { printDoc(pr.dataset.dxPrint); return true; }
  if (xl) { busyRun(xl, () => saveXlsx(xl.dataset.dxXlsx)); return true; }
  return false;
}

// ---- what each document holds: [{ title, sub, side, columns, rows, foot }] — one entry per page / per Excel sheet ----
const pages = (k) => pagesRaw(k).map(dropEmptyColumns).map(dashEmpty);
function pagesRaw(k) {
  const d = DOCS.find((x) => x.k === k), plan = all('plan')[0] || {};
  const trip = [plan.name, plan.date && fmtDate(plan.date + 'T12:00', { weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric' })].filter(Boolean).join(' · ');
  if (k === 'all') { const a = allTravelers(); return [{ sheet: t('dx.all'), title: t('dx.all'), sub: trip, columns: a.columns, rows: a.rows, center: [1], foot: [tn('pax.count', a.rows.length)] }]; }
  return chosen(d).map((x) => {
    if (k === 'manifest' || k === 'stops') {
      const drv = get(x.driverId)?.name || '';
      const side = [[x.name, x.plate].filter(Boolean).join(' · '), drv && t('dx.driver', { n: drv })].filter(Boolean);
      if (k === 'manifest') {
        const m = manifest(x.id);
        return { sheet: vNo(x), title: m.title, sub: trip, side, columns: m.columns, rows: m.rows, sign: true,
          foot: [t('dx.total', { n: m.total, kids: m.kids, adults: m.adults }), m.missing ? tn('dx.missingDocs', m.missing) : ''].filter(Boolean) };
      }
      const s = stopList(x.id, routeInfo(all('route').find((r) => r.vehicleId === x.id) || { vehicleId: x.id, stops: [] }));
      return { sheet: vNo(x), title: t('dx.stopsTitle', { v: vNo(x) }), sub: trip, side, columns: s.columns, rows: s.rows, foot: s.rows.length ? [] : [t('dx.noRoute')] };
    }
    if (k === 'rooming') {
      const r = rooming(x.id), nights = tn('dx.nights', r.nights);
      return { sheet: x.name, title: r.title, kicker: x.name, sub: [trip, nights].join(' · '), columns: r.columns, rows: r.rows, portrait: true, minWidths: { 2: 26 }, blank: [0, 1], byRoom: true, /* the room and type cells of a room's 2nd guest stay empty: a room is a block */
        foot: [['free', 'half', 'full'].map((b) => `${t('doc.tax.' + b)}: ${r.count[b]}`).join(' · '), r.count[''] ? `${t('doc.missing')}: ${r.count['']}` : '', t('dx.guestNights', { g: r.guests, n: r.guestNights }), t('dx.eturista')].filter(Boolean) };
    }
    const kk = kitchen(x.id);
    return { sheet: x.name, title: t('dx.kitchenTitle'), kicker: x.name, sub: trip, portrait: true, columns: kk.columns, rows: [...kk.rows, [t('dx.totalRow'), kk.total, kk.veg, kk.allergy]],
      foot: [tn('dx.guests', kk.total), ...kk.allergic.map(([n, why]) => `${t('doc.c.allergy')}: ${n}${why ? ` — ${why}` : ''}`)] };
  });
}

/** The table body: one <tbody> per room in the rooming list (a room never splits across pages), else one for all rows. */
function bodies(p, num, tot) {
  const cell = (v, ci) => `<td class="${num[ci] ? 'n ' : ''}${v === DASH ? 'dim' : ''}">${esc(v)}</td>`;
  const row = (r, ri) => `<tr${ri === tot ? ' class="dx-tot"' : ''}>${r.map(cell).join('')}</tr>`;
  if (!p.byRoom) return `<tbody>${p.rows.map(row).join('')}</tbody>`;
  const groups = []; p.rows.forEach((r, ri) => { if (r[0] !== '' || !groups.length) groups.push([]); groups[groups.length - 1].push(row(r, ri)); });
  return groups.map((g) => `<tbody class="dx-room">${g.join('')}</tbody>`).join('');
}
const cssStr = (x) => String(x).replace(/[\\"\n<]/g, ' '); // a string for a CSS `content:` (the page footer)
async function printDoc(k) {
  const plan = all('plan')[0] || {}, ps = pages(k);
  if (!ps.length) return;
  document.querySelector('.print-doc')?.remove();
  const name = plan.agency || 'TOMA', lic = plan.agencyLicense ? t('trv.licence', { l: plan.agencyLicense }) : '';
  const hex = docAccent(plan), ac = hex || '#161616', when = fmtDate(Date.now(), { day: 'numeric', month: 'long', year: 'numeric' }), contact = contactOf(plan);
  const mark = hdLogo(plan) ? `<span class="dx-logobox dx-lockup"><img class="dx-logo" src="${esc(hdLogo(plan))}" alt=""><span class="dx-wm" aria-hidden="true"><i>SUPER</i><b>KAMP</b></span></span>` /* the sharp mark + the name as live text: razor-sharp at any print size */ : validLogo(plan.agencyLogo) ? `<img class="dx-logo" src="${esc(plan.agencyLogo)}" alt="">` : `<span class="dx-tile" ${hex ? `style="background:${hex}"` : ''}>${esc(initials(name))}</span>`;
  const doc = document.createElement('section');
  doc.className = 'print-doc dx-doc';
  doc.innerHTML = ps.map((p) => {
    const num = p.columns.map((_, ci) => { const v = p.rows.map((r) => String(r[ci] ?? '')).filter(Boolean); return v.length > 0 && v.every((x) => /^[\d.,\s%+-]+$/.test(x)); });
    const tot = p.rows.length && /^(Ukupno|Total)\b/i.test(String(p.rows[p.rows.length - 1][0] ?? '')) ? p.rows.length - 1 : -1;
    return `<article class="dx-page" style="--ac:${ac}">
    <header class="pd-h dx-h"><div class="dx-brand">${mark}<div><b>${esc(name)}</b>${lic ? `<small>${esc(lic)}</small>` : ''}${contact ? `<small>${esc(contact)}</small>` : ''}</div></div><div class="dx-made">${esc(t('dx.madeOn', { d: when }))}</div></header>
    <div class="dx-title"><div><small>${esc(p.kicker || '')}</small><h1>${esc(p.title)}</h1><p class="pd-trip">${esc(p.sub || '')}</p></div>${p.side?.length ? `<div class="dx-side">${p.side.map((x) => `<div>${esc(x)}</div>`).join('')}</div>` : ''}</div>
    <table class="pd-tbl"><thead><tr>${p.columns.map((c, ci) => `<th${num[ci] ? ' class="n"' : ''}>${esc(c)}</th>`).join('')}</tr></thead>${bodies(p, num, tot)}</table>
    ${p.foot.map((f) => `<p class="dx-foot">${esc(f)}</p>`).join('')}
    ${p.sign ? `<div class="dx-sign">${['dx.sign.driver', 'dx.sign.guide', 'dx.sign.agency'].map((x) => `<span>${esc(t(x))}</span>`).join('')}</div>` : ''}</article>`;
  }).join('') + `<style>@page { @bottom-left { content: "${cssStr(t('dx.madeIn'))}"; font: 8pt Geist, sans-serif; color: #777; } @bottom-center { content: "${cssStr(markNote())}"; font: 8pt Geist, sans-serif; color: #999; } }</style>`;
  document.body.append(doc);
  await Promise.all([...doc.querySelectorAll('img')].map((i) => i.decode().catch(() => {}))); // the logo is on the page before the print dialog
  const done = () => { doc.remove(); removeEventListener('afterprint', done); };
  addEventListener('afterprint', done);
  const oldTitle = document.title; document.title = [ps[0].title, ps.length === 1 ? ps[0].kicker : '', plan.name].filter(Boolean).join(' — '); // Save as PDF suggests this name
  const restore = () => { document.title = oldTitle; removeEventListener('afterprint', restore); }; addEventListener('afterprint', restore);
  try { window.print(); } catch {}
}

/** File names in plain ASCII: some browsers drop a download name with č, ć, š, ž, đ or a dash and save it as 'download'. */
export const fileName = (s) => String(s).replace(/[đĐ]/g, (c) => (c === 'đ' ? 'dj' : 'Dj')).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[—–]/g, '-').replace(/[^\x20-\x7e]/g, '').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim() || 'TOMA';

async function saveXlsx(k) {
  const ps = pages(k);
  if (!ps.length) return;
  const plan = all('plan')[0] || {}, agency = [plan.agency, plan.agencyLicense && t('trv.licence', { l: plan.agencyLicense })].filter(Boolean).join(' · ');
  const when = fmtDate(Date.now(), { day: 'numeric', month: 'long', year: 'numeric' }), accent = docAccent(plan), contact = contactOf(plan);
  const kind = (rows, ci) => { const v = rows.map((r) => r[ci]).filter((x) => x !== '' && x != null); return v.length && v.filter((x) => dateSerial(x) !== null).length >= Math.ceil(v.length / 2) ? 'date' : undefined; };
  const bytes = await writeXlsx(ps.map((p) => ({
    name: p.sheet, portrait: p.portrait, title: [p.title, p.kicker, p.sub].filter(Boolean).join(' — '), notes: p.foot || [], sub: [agency || 'TOMA', contact, markNote(), t('dx.madeOn', { d: when })].filter(Boolean).join(' · '), accent, footer: [t('dx.madeIn'), markNote()].filter(Boolean).join(' · '),
    formats: { ...Object.fromEntries(p.columns.map((_, ci) => [ci, kind(p.rows, ci)]).filter(([, f]) => f)), ...Object.fromEntries((p.center || []).map((ci) => [ci, 'center'])) }, minWidths: p.minWidths, total: p.rows.length > 0 && /^(Ukupno|Total)\b/i.test(String(p.rows[p.rows.length - 1][0] ?? '')),
    rows: [p.columns, ...p.rows], // (the sample note is in the grey line under the title, not a last row: a total stays the last row)
  })));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = fileName(markName(`${t(`dx.${k}`)} - ${plan.name || 'TOMA'}`)) + '.xlsx';
  a.click(); // not added to the page, so the app's link router never sees it
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
