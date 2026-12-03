// Excel export groundwork (plan 5.3): the writer produces a valid zip that Excel can open — checked by unzipping it here
// with node's zlib (the app's own reader needs a browser; a browser round trip runs when the export screens exist).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync, crc32 } from 'node:zlib';
import { writeXlsx, toCsv } from '../src/xlsxw.js';

function unzip(u8) {
  const b = Buffer.from(u8), files = {};
  const eocd = b.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(eocd > 0, 'zip end record');
  let p = b.readUInt32LE(eocd + 16);
  for (let k = 0; k < b.readUInt16LE(eocd + 10); k++) {
    assert.equal(b.readUInt32LE(p), 0x02014b50, 'central directory entry');
    const csize = b.readUInt32LE(p + 20), usize = b.readUInt32LE(p + 24), nlen = b.readUInt16LE(p + 28), off = b.readUInt32LE(p + 42), crc = b.readUInt32LE(p + 16);
    const name = b.subarray(p + 46, p + 46 + nlen).toString('utf8');
    const start = off + 30 + b.readUInt16LE(off + 26) + b.readUInt16LE(off + 28);
    const data = inflateRawSync(b.subarray(start, start + csize));
    assert.equal(data.length, usize, name + ' size'); assert.equal(crc32(data) >>> 0, crc, name + ' checksum');
    files[name] = data.toString('utf8'); p += 46 + nlen + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return files;
}

test('a real .xlsx: all parts present, checksums right, Serbian letters and numbers kept, header bold, sheet names safe', async () => {
  const x = await writeXlsx([{ name: 'Putnička lista — V1', rows: [['Rb', 'Ime i prezime', 'Godine'], [1, 'Đorđe Šćekić', 14], [2, 'Ana <Ilić> & "Ćirić"', 15]] }, { name: 'Rooming: Hotel [A]/B?', rows: [['Soba'], ['301']] }]);
  const f = unzip(x);
  for (const n of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml']) assert.ok(f[n], n);
  const s1 = f['xl/worksheets/sheet1.xml'];
  assert.match(s1, /<c r="B2" t="inlineStr"><is><t xml:space="preserve">Đorđe Šćekić<\/t><\/is><\/c>/);
  assert.match(s1, /<c r="C2"><v>14<\/v><\/c>/, 'numbers stay numbers');
  assert.match(s1, /Ana &lt;Ilić&gt; &amp; &quot;Ćirić&quot;/, 'escaped');
  assert.match(s1, /<c r="A1" s="1"/, 'header row bold');
  assert.match(f['xl/workbook.xml'], /name="Putnička lista — V1"/);
  assert.match(f['xl/workbook.xml'], /name="Rooming  Hotel  A  B"/, 'characters Excel refuses in sheet names are replaced');
});

test('CSV: semicolons, quotes, UTF-8 mark so Excel shows Serbian letters', () => {
  assert.equal(toCsv([['Ime', 'Napomena'], ['Đurić', 'ima; tačku-zarez'], ['Ana', 'kaže "zdravo"']]), '﻿Ime;Napomena\r\nĐurić;"ima; tačku-zarez"\r\nAna;"kaže ""zdravo"""');
});

// ---- the document look (v0.70.1): title + grey line, filled header, borders, banding, real dates, money, totals, autofilter, print setup
test('the document look: title and grey line, header at row 4 (filled, frozen, autofilter), bands, real dates, money format, bold totals, A4 landscape fit-to-width with the header row repeated', async () => {
  const x = await writeXlsx([{ name: 'Rooming lista', title: 'Rooming lista — Zlatibor, 12–14. decembar', sub: 'Super Tours d.o.o. · Napravljeno: 2. 12. 2026.', accent: '#C9391C', moneyUnit: 'RSD', footer: 'Napravljeno u TOMI',
    formats: { 3: 'date', 4: 'money' }, total: true,
    rows: [['Soba', 'Tip', 'Gost', 'Datum rođenja', 'Iznos'], ['101', 'Dvokrevetna', 'Ana Ilić', '14.03.2012.', 1200.5], ['102', 'Trokrevetna', 'Marko Lazić', '2012-09-02', 3000], ['Ukupno', '', '', '', 4200.5]] }]);
  const f = unzip(x), s = f['xl/worksheets/sheet1.xml'], st = f['xl/styles.xml'], wb = f['xl/workbook.xml'];
  assert.match(s, /<c r="A1" s="10" t="inlineStr"><is><t xml:space="preserve">Rooming lista — Zlatibor, 12–14\. decembar<\/t>/, 'title line');
  assert.match(s, /<c r="A2" s="11" t="inlineStr"><is><t xml:space="preserve">Super Tours d\.o\.o\. · Napravljeno: 2\. 12\. 2026\.<\/t>/, 'grey line');
  assert.match(s, /<c r="A4" s="1" t="inlineStr"><is><t xml:space="preserve">Soba<\/t>/, 'header at row 4');
  assert.match(s, /<pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"\/>/, 'frozen under the header');
  assert.match(s, /<autoFilter ref="A4:E7"\/>/, 'autofilter over the table');
  assert.match(s, /<c r="D5" s="6"><v>40982<\/v><\/c>/, 'a date is a real date (14.03.2012. = 40982), banded row 1 plain');
  assert.match(s, /<c r="D6" s="7"><v>41154<\/v><\/c>/, 'an ISO date too, banded row 2 shaded');
  assert.match(s, /<c r="E5" s="8"><v>1200.5<\/v><\/c>/, 'money keeps its number with the money format');
  assert.match(s, /<c r="A7" s="12" t="inlineStr"><is><t xml:space="preserve">Ukupno<\/t>/, 'totals row bold'); assert.match(s, /<c r="E7" s="13"><v>4200.5<\/v><\/c>/);
  assert.match(s, /<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"\/>/, 'A4, fit to width'); assert.match(s, /<pageSetUpPr fitToPage="1"\/>/);
  assert.match(s, /<oddFooter>[^<]*Napravljeno u TOMI[^<]*&amp;P \/ &amp;N<\/oddFooter>/, 'footer with page X / Y');
  assert.match(wb, /<definedName name="_xlnm\.Print_Titles" localSheetId="0">'Rooming lista'!\$4:\$4<\/definedName>/, 'the header row repeats on every printed page');
  assert.match(st, /<numFmt numFmtId="164" formatCode="dd\.mm\.yyyy\."\/>/); assert.match(st, /formatCode="#,##0\.00 &quot;RSD&quot;"/, 'money with the moneyUnit');
  assert.match(st, /<fgColor rgb="FFEFEEE8"\/>/, 'light neutral header fill (no orange)'); assert.match(st, /<color rgb="FFC9391C"\/>/, 'the agency colour only as the title underline');
  assert.match(st, /<cellXfs count="14">/);
  assert.match(s, /showGridLines="0"/);
});
test('the old export (no title) is unchanged: header bold in row 1, nothing else added', async () => {
  const f = unzip(await writeXlsx([{ name: 'A', rows: [['x', 'y'], ['1', 2]] }])), s = f['xl/worksheets/sheet1.xml'];
  assert.match(s, /<c r="A1" s="1"/); assert.doesNotMatch(s, /autoFilter|pageSetup|sheetPr/); assert.doesNotMatch(f['xl/workbook.xml'], /definedName/);
});

test('sheet names: no leading / trailing apostrophe (Excel refuses it), duplicates (also after cutting to 31 characters) get (2), (3)', async () => {
  const f = unzip(await writeXlsx([{ name: "'Kod Mike'", rows: [['a']] }, { name: 'Hotel Palisad', rows: [['a']] }, { name: 'Hotel Palisad', rows: [['a']] }, { name: 'x'.repeat(40), rows: [['a']] }, { name: 'x'.repeat(40), rows: [['a']] }]));
  const names = [...f['xl/workbook.xml'].matchAll(/<sheet name="([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(names, ['Kod Mike', 'Hotel Palisad', 'Hotel Palisad (2)', 'x'.repeat(31), 'x'.repeat(31 - 4) + ' (2)']);
});
test('a styled sheet whose last row is "Ukupno" bolds that row (totals) and the autofilter covers exactly the table', async () => {
  const f = unzip(await writeXlsx([{ name: 'T', title: 'T', total: true, rows: [['a', 'b'], ['x', 1], ['Ukupno', 1]] }])), s = f['xl/worksheets/sheet1.xml'];
  assert.match(s, /<c r="A6" s="12" t="inlineStr"><is><t xml:space="preserve">Ukupno/); assert.match(s, /<autoFilter ref="A4:B6"\/>/);
});
