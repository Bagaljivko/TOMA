// How an export fills a table: pure functions (unit-tested). Used by the print view and the Excel export (views/docsui.js).
/** A column that is empty in every row of a document is not printed or exported (the sample has no birth dates yet). */
export function dropEmptyColumns(p) {
  const keep = p.columns.map((_, ci) => p.rows.length === 0 || p.rows.some((r) => String(r[ci] ?? '').trim() !== ''));
  if (keep.every(Boolean)) return p;
  const pick = (r) => r.filter((_, ci) => keep[ci]);
  return { ...p, columns: pick(p.columns), rows: p.rows.map(pick) };
}

/** A partly empty column shows a light "—" in its empty cells, never a blank (a column of block continuations, like room / type in the rooming list, stays blank on purpose). */
export const DASH = '—';
export function dashEmpty(p) {
  const skip = new Set(p.blank || []);
  const part = p.columns.map((_, ci) => !skip.has(ci) && p.rows.some((r) => String(r[ci] ?? '').trim() !== '') && p.rows.some((r) => String(r[ci] ?? '').trim() === ''));
  if (!part.some(Boolean)) return p;
  return { ...p, rows: p.rows.map((r) => r.map((v, ci) => (part[ci] && String(v ?? '').trim() === '' ? DASH : v))) };
}

