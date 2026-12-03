// Branding (N8): the agency's logo and colour on the guide's list, the parents' page and (if the planner switches it on) the driver's sheet.
// Colours come from a fixed set — each with a light and a dark variant checked for contrast (white text on the light fill, near-black text
// on the dark fill, both >= 4.5:1 against the page) — so an agency colour can never make a page unreadable. A link carries only the swatch id.
// The logo is a small picture made on this device (<= 64 px, <= LOGO_MAX characters as a data URI). Only the guide's encrypted list carries it:
// the parents' link is also a QR code and must stay short. Both are checked again when a link / file is read.

export const SWATCHES = [
  { id: 'toma', l: '#C9391C', d: '#FF6A4D' },
  { id: 'crimson', l: '#C42B4B', d: '#FF6B88' },
  { id: 'plum', l: '#9333B8', d: '#C98BF0' },
  { id: 'indigo', l: '#4F46C8', d: '#9A94FF' },
  { id: 'blue', l: '#1D6FD1', d: '#6AAEFF' },
  { id: 'teal', l: '#0B7A83', d: '#3CC6D0' },
  { id: 'green', l: '#2B7A3D', d: '#5CCB7A' },
  { id: 'slate', l: '#475569', d: '#A9B6C8' },
];
export const swatch = (id) => (typeof id === 'string' ? SWATCHES.find((s) => s.id === id) || null : null);
/** Fill + text colour for the page's main button and tile, for the light or the dark page. */
export const brandColors = (id, dark) => { const s = swatch(id); return s ? { fill: dark ? s.d : s.l, on: dark ? '#0A0A0B' : '#ffffff' } : null; };

export const LOGO_MAX = 2800;
export const validLogo = (v) => typeof v === 'string' && v.length <= LOGO_MAX && /^data:image\/(png|webp);base64,[A-Za-z0-9+/]{16,}={0,2}$/.test(v);

/** The brand name for the pages people see: "Super Tours d.o.o. — SUPER KAMP, Beograd" → "SUPER KAMP" (the legal name and the city stay on documents). */
export const brandName = (ag) => {
  let n = String(ag || '').trim(); const dash = n.split(/\s[—–-]\s/); if (dash.length > 1) n = dash[dash.length - 1].trim();
  const comma = n.indexOf(','); if (comma > 1) n = n.slice(0, comma).trim();
  return n;
};

/** One or two capital letters for the tile shown when the agency has a colour but no logo. */
export const initials = (name) => {
  const w = String(name || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || '').slice(0, 2)).toLocaleUpperCase('sr-Latn');
};

// WCAG contrast of two #rrggbb colours (used by the tests and the colour checks)
const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

/** A picked picture → a small data URI (png or webp, transparent background kept) that fits LOGO_MAX, or null when it cannot be made small enough. */
export async function makeLogo(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { return null; }
  try { return await shrink(bmp); } finally { bmp.close?.(); }
}
async function shrink(bmp) {
  for (const side of [64, 48, 40, 32]) {
    const k = Math.min(1, side / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(bmp, 0, 0, w, h);
    for (const [type, q] of [['image/webp', 0.9], ['image/png']]) {
      const uri = c.toDataURL(type, q);
      if (uri.startsWith('data:' + type) && validLogo(uri)) return uri;
    }
  }
  return null;
}
