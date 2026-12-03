// Document photos are prepared on the device BEFORE they go to Gemini (import by photo): crop to the paper, grey, a little contrast, long side ~1600 px, at most ~500 KB.
// A phone photo of a rooming list is 4–8 MB of colour that Gemini does not need to read the rows; smaller is faster, cheaper and fails less often.
// The pure parts (grey, contrast, paper box, size) work on plain arrays and are unit-tested; prepareImage() uses a canvas and never blocks the import: on any problem it returns the original file.
export const MAX_SIDE = 1600, MAX_BYTES = 500 * 1024, MIN_QUALITY = 0.4;

/** Scale a size so its long side is at most `max` (never up). */
export function fitSize(w, h, max = MAX_SIDE) { const k = Math.min(1, max / Math.max(w, h, 1)); return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }; }

/** RGBA → one grey byte per pixel (Rec. 601 luma). */
export function toGray(rgba, w, h) { const g = new Uint8ClampedArray(w * h); for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (rgba[j] * 299 + rgba[j + 1] * 587 + rgba[j + 2] * 114) / 1000; return g; }

/** Percentile contrast stretch of a grey image, in place: the darkest 1 % → 0, the brightest 1 % → 255 (a faint photo gets readable ink; an already contrasty one barely changes). */
export function stretch(g, lowPct = 0.01, highPct = 0.99) {
  const hist = new Uint32Array(256); for (let i = 0; i < g.length; i++) hist[g[i]]++;
  let lo = 0, hi = 255, acc = 0; const n = g.length;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * lowPct) { lo = v; break; } }
  acc = 0; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= n * (1 - highPct)) { hi = v; break; } }
  if (hi - lo < 24) return g; // flat image: nothing to stretch
  const k = 255 / (hi - lo); for (let i = 0; i < g.length; i++) g[i] = Math.max(0, Math.min(255, (g[i] - lo) * k));
  return g;
}

/** Otsu's threshold of a grey image (0–255): the level that best separates paper from the table / the floor. */
export function otsu(g) {
  const hist = new Float64Array(256); for (let i = 0; i < g.length; i++) hist[g[i]]++;
  const n = g.length; let sum = 0; for (let v = 0; v < 256; v++) sum += v * hist[v];
  let wB = 0, sB = 0, best = 0, thr = 128;
  for (let v = 0; v < 256; v++) { wB += hist[v]; if (!wB) continue; const wF = n - wB; if (!wF) break; sB += v * hist[v]; const mB = sB / wB, mF = (sum - sB) / wF, bt = wB * wF * (mB - mF) ** 2; if (bt > best) { best = bt; thr = v; } }
  return thr;
}

/** The paper: the bounding box of the bright region (rows / columns where at least `fill` of the pixels are above the Otsu level), with a small margin.
 *  → { x, y, w, h } in pixels, or the whole image when there is no clear paper (too small, or it already fills the picture). */
export function paperBox(g, w, h, { fill = 0.35, margin = 0.015, minArea = 0.2, maxArea = 0.94 } = {}) {
  const thr = otsu(g), rows = new Uint32Array(h), cols = new Uint32Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (g[y * w + x] > thr) { rows[y]++; cols[x]++; }
  const first = (arr, len, need) => { for (let i = 0; i < arr.length; i++) if (arr[i] >= len * need) return i; return 0; };
  const last = (arr, len, need) => { for (let i = arr.length - 1; i >= 0; i--) if (arr[i] >= len * need) return i; return arr.length - 1; };
  let x0 = first(cols, h, fill), x1 = last(cols, h, fill), y0 = first(rows, w, fill), y1 = last(rows, w, fill);
  if (x1 <= x0 || y1 <= y0) return { x: 0, y: 0, w, h };
  const mx = Math.round(w * margin), my = Math.round(h * margin);
  x0 = Math.max(0, x0 - mx); y0 = Math.max(0, y0 - my); x1 = Math.min(w - 1, x1 + mx); y1 = Math.min(h - 1, y1 + my);
  const area = ((x1 - x0 + 1) * (y1 - y0 + 1)) / (w * h);
  if (area < minArea || area > maxArea) return { x: 0, y: 0, w, h }; // no clear paper, or it is the whole picture already
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

const blobToBase64 = (blob) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] || ''); fr.onerror = rej; fr.readAsDataURL(blob); });
const toBlob = (canvas, q) => new Promise((res) => canvas.toBlob(res, 'image/jpeg', q));

/** A photo file → { mime: 'image/jpeg', base64, bytes, prepared: true }; anything that is not a decodable image (or any failure) → null, and the caller sends the original. */
export async function prepareImage(file, { maxSide = MAX_SIDE, maxBytes = MAX_BYTES } = {}) {
  try {
    if (!file || !/^image\//.test(file.type || '') || typeof createImageBitmap !== 'function') return null;
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    // 1) look at a small copy to find the paper
    const probe = fitSize(bmp.width, bmp.height, 480), pc = document.createElement('canvas'); pc.width = probe.w; pc.height = probe.h;
    const pctx = pc.getContext('2d', { willReadFrequently: true }); pctx.drawImage(bmp, 0, 0, probe.w, probe.h);
    const box = paperBox(stretch(toGray(pctx.getImageData(0, 0, probe.w, probe.h).data, probe.w, probe.h)), probe.w, probe.h);
    const sx = (box.x / probe.w) * bmp.width, sy = (box.y / probe.h) * bmp.height, sw = (box.w / probe.w) * bmp.width, sh = (box.h / probe.h) * bmp.height;
    // 2) crop + scale the real picture, grey, contrast
    const out = fitSize(sw, sh, maxSide), c = document.createElement('canvas'); c.width = out.w; c.height = out.h;
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, out.w, out.h);
    const img = ctx.getImageData(0, 0, out.w, out.h), g = stretch(toGray(img.data, out.w, out.h));
    for (let i = 0, j = 0; i < g.length; i++, j += 4) { img.data[j] = img.data[j + 1] = img.data[j + 2] = g[i]; img.data[j + 3] = 255; }
    ctx.putImageData(img, 0, 0); bmp.close?.();
    // 3) JPEG, lowering the quality until it is small enough
    let q = 0.85, blob = await toBlob(c, q);
    while (blob && blob.size > maxBytes && q > MIN_QUALITY) { q -= 0.1; blob = await toBlob(c, q); }
    if (!blob || !blob.size) return null;
    return { mime: 'image/jpeg', base64: await blobToBase64(blob), bytes: blob.size, prepared: true, w: out.w, h: out.h };
  } catch { return null; }
}
