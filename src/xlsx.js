// Minimal .xlsx reader (first worksheet → rows of strings). No library: an .xlsx is a zip of XML files;
// the browser's DecompressionStream('deflate-raw') unzips, DOMParser reads the XML. Shared strings, inline strings,
// numbers and booleans; dates stay as numbers (lists we import rarely need them).
async function inflate(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}
/** zip → Map(name → Uint8Array) for the entries we need. */
async function unzip(buf, want) {
  const v = new DataView(buf), u8 = new Uint8Array(buf), dec = new TextDecoder();
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a zip');
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const files = new Map();
  for (let k = 0; k < count; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), nlen = v.getUint16(p + 28, true), xlen = v.getUint16(p + 30, true), clen = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (!want(name)) continue;
    const lnl = v.getUint16(off + 26, true), lxl = v.getUint16(off + 28, true), start = off + 30 + lnl + lxl;
    const data = u8.subarray(start, start + csize);
    files.set(name, method === 0 ? data : await inflate(data));
  }
  return files;
}
const colIndex = (ref) => { let n = 0; for (const c of ref.replace(/\d+/g, '')) n = n * 26 + (c.charCodeAt(0) - 64); return n - 1; };

/** ArrayBuffer of an .xlsx → string[][] (first sheet, empty rows dropped). */
export async function readXlsx(buf) {
  const files = await unzip(buf, (n) => n === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet1\.xml$/.test(n) || n === 'xl/workbook.xml');
  const dec = new TextDecoder(), xml = (n) => (files.has(n) ? new DOMParser().parseFromString(dec.decode(files.get(n)), 'application/xml') : null);
  const ss = xml('xl/sharedStrings.xml');
  const shared = ss ? [...ss.getElementsByTagName('si')].map((si) => [...si.getElementsByTagName('t')].map((x) => x.textContent).join('')) : [];
  const sheet = xml('xl/worksheets/sheet1.xml');
  if (!sheet) throw new Error('no sheet');
  const rows = [];
  for (const r of sheet.getElementsByTagName('row')) {
    const row = [];
    for (const c of r.getElementsByTagName('c')) {
      const tp = c.getAttribute('t'), v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      const val = tp === 's' ? shared[Number(v)] ?? '' : tp === 'inlineStr' ? [...c.getElementsByTagName('t')].map((x) => x.textContent).join('') : tp === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : v;
      row[colIndex(c.getAttribute('r') || 'A')] = String(val).trim();
    }
    const full = Array.from({ length: row.length }, (_, i) => row[i] ?? '');
    if (full.some(Boolean)) rows.push(full);
  }
  return rows;
}
