// Minimal .xlsx writer (plan 5.3): sheets of rows → a real Excel file. No library: an .xlsx is a zip of a few XML files;
// the browser's CompressionStream('deflate-raw') packs them. Strings are written inline (no shared-strings table),
// numbers as numbers, the first row bold, column widths from the content.
// A sheet may also ask for the document look { title, sub, accent, formats, moneyUnit, total }: a title line (accent underline), a grey line, a filled header row with borders, frozen +
// autofilter, banded rows, real dates, money formats, a bold totals row, wrapped text, and A4 landscape print setup with the header row repeated on every page.
const enc = new TextEncoder();
const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const colName = (i) => { let s = ''; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
const safeName = (n, i) => (String(n || `List ${i + 1}`).replace(/[\[\]:*?/\\]/g, ' ').trim().replace(/^'+|'+$/g, '').trim().slice(0, 31) || `List ${i + 1}`); // Excel refuses a name that starts or ends with an apostrophe
const uniqueNames = (names) => { const seen = new Set(); return names.map((n) => { let k = n, i = 2; while (seen.has(k.toLowerCase())) { const suf = ` (${i++})`; k = n.slice(0, 31 - suf.length) + suf; } seen.add(k.toLowerCase()); return k; }); };

let CRC;
function crc32(u8) {
  if (!CRC) { CRC = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } }
  let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
async function deflate(u8) { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); }

const NF = { date: 164, money: 165, int: 166 };
const XF = { head: 1, text: 2, textZ: 3, num: 4, numZ: 5, date: 6, dateZ: 7, money: 8, moneyZ: 9, title: 10, sub: 11, totT: 12, totN: 13, dash: 14, ctr: 15, ctrZ: 16 }; // cellXfs indexes (0 = plain, 1 = the old bold header)
/** 'dd.mm.yyyy.' / 'yyyy-mm-dd' / a Date → an Excel date serial, or null. */
export function dateSerial(v) {
  let y, m, d;
  if (v instanceof Date && !isNaN(v)) { y = v.getFullYear(); m = v.getMonth() + 1; d = v.getDate(); }
  else { const x = /^\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\.?\s*$/.exec(String(v)) || null, iso = /^\s*(\d{4})-(\d{2})-(\d{2})\s*$/.exec(String(v)); if (x) { d = +x[1]; m = +x[2]; y = +x[3]; } else if (iso) { y = +iso[1]; m = +iso[2]; d = +iso[3]; } else return null; }
  const t = Date.UTC(y, m - 1, d); if (new Date(t).getUTCMonth() !== m - 1) return null;
  return Math.round(t / 86400000) + 25569;
}
function sheetXml(sheet, wbAccent) {
  const rows = sheet.rows || [], styled = !!(sheet.title || sheet.sub || sheet.styled);
  const top = styled ? 3 : 0; // title line, grey line, an empty line, then the table (header = row 4)
  const widths = [];
  rows.forEach((r) => r.forEach((v, i) => { if (styled && r.length > 1 && i === 0 && r.slice(1).every((x) => x === '' || x == null)) return; /* a one-cell note row (the sample marker) must not widen column A */ const L = Math.min(styled ? 48 : 60, String(v ?? '').split('\n').reduce((m, x) => Math.max(m, x.length), 0) + 2); widths[i] = Math.max(widths[i] || 6, L); }));
  for (const [ci, w] of Object.entries(sheet.minWidths || {})) widths[ci] = Math.max(widths[ci] || 6, w);
  const cols = widths.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
  const fm = sheet.formats || {}, nData = rows.length - 1, lastR = top + rows.length;
  const cell = (v, ci, ri) => {
    const ref = colName(ci) + (top + ri + 1);
    if (v === null || v === undefined || v === '') return styled && ri > 0 ? `<c r="${ref}" s="${sheet.total && ri === nData ? XF.totT : ri % 2 === 0 ? XF.textZ : XF.text}"/>` : ''; // an empty cell keeps its border and band
    if (!styled) { const st = ri === 0 ? ' s="1"' : ''; return typeof v === 'number' && Number.isFinite(v) ? `<c r="${ref}"${st}><v>${v}</v></c>` : `<c r="${ref}"${st} t="inlineStr"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`; }
    if (ri === 0) return `<c r="${ref}" s="${XF.head}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
    const total = sheet.total && ri === nData, z = !total && ri % 2 === 0; // data rows 2, 4 … are banded
    const kind = fm[ci];
    if (kind === 'date') { const ser = dateSerial(v); if (ser !== null) return `<c r="${ref}" s="${z ? XF.dateZ : XF.date}"><v>${ser}</v></c>`; }
    if (kind === 'center') return typeof v === 'number' && Number.isFinite(v) ? `<c r="${ref}" s="${z ? XF.ctrZ : XF.ctr}"><v>${v}</v></c>` : `<c r="${ref}" s="${z ? XF.ctrZ : XF.ctr}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
    if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}" s="${total ? XF.totN : kind === 'money' ? (z ? XF.moneyZ : XF.money) : (z ? XF.numZ : XF.num)}"><v>${v}</v></c>`;
    return `<c r="${ref}" s="${total ? XF.totT : v === '—' ? XF.dash : z ? XF.textZ : XF.text}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
  };
  const head = styled ? `<row r="1" ht="26" customHeight="1">${sheet.title ? `<c r="A1" s="${XF.title}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(sheet.title)}</t></is></c>` : ''}${Array.from({ length: Math.max(0, (widths.length || 1) - 1) }, (_, i) => `<c r="${colName(i + 1)}1" s="${XF.title}"/>`).join('')}</row><row r="2">${sheet.sub ? `<c r="A2" s="${XF.sub}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(sheet.sub)}</t></is></c>` : ''}</row>` : '';
  const noteRows = styled ? (sheet.notes || []).map((x, i) => `<row r="${lastR + 2 + i}"><c r="A${lastR + 2 + i}" s="${XF.sub}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(x)}</t></is></c></row>`).join('') : '';
  const body = rows.map((r, ri) => `<row r="${top + ri + 1}"${styled && ri === 0 ? ' ht="22" customHeight="1"' : ''}>${r.map((v, ci) => cell(v, ci, ri)).join('')}</row>`).join('');
  const ySplit = top + 1, view = rows.length ? `<sheetViews><sheetView workbookViewId="0"${styled ? ' showGridLines="0"' : ''}><pane ySplit="${ySplit - 0}" topLeftCell="A${ySplit + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';
  const lastCol = colName(Math.max(0, (widths.length || 1) - 1));
  const tail = styled && rows.length ? `<autoFilter ref="A${top + 1}:${lastCol}${lastR - (sheet.total ? 1 : 0)}"/><pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${sheet.portrait ? 'portrait' : 'landscape'}" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;L&amp;8${xmlEsc(sheet.footer || '')}&amp;R&amp;8&amp;P / &amp;N</oddFooter></headerFooter>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${styled ? '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' : ''}${view}${cols}<sheetData>${head}${body}${noteRows}</sheetData>${tail}</worksheet>`;
}
/** styles.xml: the plain / bold-header cells of the old export first (indexes 0, 1), then the document look. `accent` = #rrggbb of the agency colour (title underline). */
function stylesXml(accent, moneyUnit) {
  const acc = /^#[0-9a-fA-F]{6}$/.test(accent || '') ? 'FF' + accent.slice(1).toUpperCase() : 'FF161616';
  const bd = '<left style="thin"><color rgb="FFDAD9D3"/></left><right style="thin"><color rgb="FFDAD9D3"/></right><top style="thin"><color rgb="FFDAD9D3"/></top><bottom style="thin"><color rgb="FFDAD9D3"/></bottom><diagonal/>';
  const xf = (num, font, fill, border, al = '') => `<xf numFmtId="${num}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${al ? ' applyAlignment="1">' + al + '</xf>' : '/>'}`;
  const wrap = '<alignment vertical="top" wrapText="1"/>', right = '<alignment horizontal="right" vertical="top"/>', headAl = '<alignment vertical="center" wrapText="1"/>';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
    + `<numFmts count="3"><numFmt numFmtId="164" formatCode="dd\.mm\.yyyy\."/><numFmt numFmtId="165" formatCode="${moneyUnit ? `#,##0.00 &quot;${xmlEsc(moneyUnit)}&quot;` : '#,##0.00'}"/><numFmt numFmtId="166" formatCode="0"/></numFmts>`
    + `<fonts count="5"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="16"/><color rgb="FF161616"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF6B6B66"/><name val="Calibri"/></font><font><sz val="11"/><color rgb="FF161616"/><name val="Calibri"/></font></fonts>`
    + `<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEFEEE8"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF8F8F5"/><bgColor indexed="64"/></patternFill></fill></fills>`
    + `<borders count="4"><border><left/><right/><top/><bottom/><diagonal/></border><border>${bd}</border><border><left/><right/><top/><bottom style="medium"><color rgb="${acc}"/></bottom><diagonal/></border><border><left style="thin"><color rgb="FFDAD9D3"/></left><right style="thin"><color rgb="FFDAD9D3"/></right><top style="medium"><color rgb="FF161616"/></top><bottom style="thin"><color rgb="FFDAD9D3"/></bottom><diagonal/></border></borders>`
    + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>`
    + `<cellXfs count="17"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${headAl}</xf>`
    + [xf(0, 4, 0, 1, wrap), xf(0, 4, 3, 1, wrap), xf(NF.int, 4, 0, 1, right), xf(NF.int, 4, 3, 1, right), xf(NF.date, 4, 0, 1, right), xf(NF.date, 4, 3, 1, right), xf(NF.money, 4, 0, 1, right), xf(NF.money, 4, 3, 1, right), xf(0, 2, 0, 2, '<alignment vertical="center"/>'), xf(0, 3, 0, 0), xf(0, 1, 2, 3, wrap), xf(NF.int, 1, 2, 3, right), xf(0, 3, 0, 1, wrap), xf(0, 4, 0, 1, '<alignment horizontal="center" vertical="top"/>'), xf(0, 4, 3, 1, '<alignment horizontal="center" vertical="top"/>')].join('')
    + `</cellXfs></styleSheet>`;
}

/** sheets: [{ name, rows: (string|number)[][] }] → Uint8Array of an .xlsx file. */
export async function writeXlsx(sheets) {
  const S = sheets.length ? sheets : [{ name: 'List', rows: [] }];
  const names = uniqueNames(S.map((s, i) => safeName(s.name, i))), look = S.find((x) => x.title || x.sub || x.styled), accent = look?.accent || '', moneyUnit = look?.moneyUnit || '';
  const definedNames = S.map((x, i) => (x.title || x.sub || x.styled) && (x.rows || []).length ? `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${xmlEsc(names[i].replace(/'/g, "''"))}'!$4:$4</definedName><definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xmlEsc(names[i].replace(/'/g, "''"))}'!$A$4:$${colName(Math.max(0, Math.max(...x.rows.map((r) => r.length)) - 1))}$${3 + x.rows.length}</definedName>` : '').join(''), definedBlock = definedNames ? `<definedNames>${definedNames}</definedNames>` : '';
  const files = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${S.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${xmlEsc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${definedBlock}</workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${S.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${S.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', stylesXml(accent, moneyUnit)],
    ...S.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]),
  ];
  const parts = [], central = []; let off = 0;
  for (const [name, text] of files) {
    const raw = enc.encode(text), data = await deflate(raw), nm = enc.encode(name), crc = crc32(raw);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 8, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, raw.length, true); lh.setUint16(26, nm.length, true);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 8, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, raw.length, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
    parts.push(new Uint8Array(lh.buffer), nm, data); central.push(new Uint8Array(ch.buffer), nm);
    off += 30 + nm.length + data.length;
  }
  const cdSize = central.reduce((s, x) => s + x.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cdSize, true); end.setUint32(16, off, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)], out = new Uint8Array(all.reduce((s, x) => s + x.length, 0));
  let p = 0; for (const x of all) { out.set(x, p); p += x.length; }
  return out;
}

/** A CSV (semicolon, UTF-8 with BOM so Excel shows Serbian letters) — for tools that prefer plain text. */
export const toCsv = (rows) => '﻿' + rows.map((r) => r.map((v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(';')).join('\r\n');
