// The picture in a Povezivanja explanation: a JPEG of the real screen (made from the sample plan by scripts/connect-shots.mjs), 472 px wide, light or dark by the theme.
// Not precached: fetched the first time a sheet is opened and kept in its own cache (name starts with toma) — offline with no copy there is no picture, the sheet shows its drawing.
const CACHE = 'toma-explain-v1';
export const W = 472;
export const imgUrl = (id, dark, lang) => `img/explain/${id}-${dark ? 'd' : 'l'}-${lang === 'en' ? 'en' : 'sr'}.jpg`;
const urls = new Map();
/** A blob: URL of the picture, or null when it cannot be had (offline, not in the cache, no such file). Never throws. */
export async function explainImg(id, dark, lang) {
  const u = imgUrl(id, dark, lang);
  if (urls.has(u)) return urls.get(u);
  let out = null;
  try {
    const c = 'caches' in self ? await caches.open(CACHE) : null;
    let r = c ? await c.match(u) : null;
    if (!r) { const f = await fetch(u); if (f.ok && /^image\//.test(f.headers.get('content-type') || '')) { if (c) await c.put(u, f.clone()).catch(() => {}); r = f; } }
    if (r) out = URL.createObjectURL(await r.blob());
  } catch { /* offline or blocked: the drawing stays */ }
  if (out) urls.set(u, out); // a miss is not remembered: back online the next opening tries again
  return out;
}

/** Download one sample file (fetched once, then kept in the same cache so it also works offline). Resolves true when the download started. Never throws. */
export async function downloadSample(file) {
  const u = `img/explain/samples/${file}`;
  try {
    const c = 'caches' in self ? await caches.open(CACHE) : null;
    let r = c ? await c.match(u) : null;
    if (!r) { const f = await fetch(u); if (!f.ok) return false; if (c) await c.put(u, f.clone()).catch(() => {}); r = f; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = file;
    a.click(); // not added to the page, so the app's link router never sees it
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return true;
  } catch { return false; }
}
