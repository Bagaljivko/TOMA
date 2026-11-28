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
