// Document photos are prepared before they go to Gemini (crop to the paper, grey, contrast, ≤ 1600 px, ≤ 500 KB) — in the canvas, and in the real import flow.
import { t, expect, srv, DESK } from '../lib.mjs';

// a big noisy colour "phone photo": dark table, a bright paper in the middle (a third of the width), a few ink rows
const MAKE = () => {
  const W = 4000, H = 3000, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  x.fillStyle = '#3a3633'; x.fillRect(0, 0, W, H);
  const px = { x: 1100, y: 600, w: 1800, h: 1800 }; x.fillStyle = '#e8e2d4'; x.fillRect(px.x, px.y, px.w, px.h);
  x.fillStyle = '#222'; for (let y = px.y + 100; y < px.y + px.h - 100; y += 90) x.fillRect(px.x + 120, y, px.w - 240, 8);
  const id = x.getImageData(0, 0, W, H), d = id.data; for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 60; d[i] += n; d[i + 1] += n * 0.7; d[i + 2] += n * 1.2; }
  x.putImageData(id, 0, 0); return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.95));
};

await t('photo preparation: a 4000×3000 colour photo of a paper on a table comes out cropped to the paper, grey, ≤ 1600 px, ≤ 500 KB; a failure returns null (the original is sent)', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  const r = await page.evaluate(async (src) => {
    const blob = await (new Function(`return (${src})()`))(); const file = new File([blob], 'rooming.jpg', { type: 'image/jpeg' });
    const m = await import('./src/imageprep.js'), out = await m.prepareImage(file), bad = await m.prepareImage(new File([new Uint8Array([1, 2, 3])], 'x.png', { type: 'image/png' })), pdf = await m.prepareImage(new File([new Uint8Array([1])], 'a.pdf', { type: 'application/pdf' }));
    if (!out) return { out: null, bad, pdf, original: blob.size };
    const img = new Image(); img.src = 'data:image/jpeg;base64,' + out.base64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data;
    let colour = 0; for (let i = 0; i < d.length; i += 4 * 97) colour = Math.max(colour, Math.abs(d[i] - d[i + 1]), Math.abs(d[i + 1] - d[i + 2]));
    return { mime: out.mime, bytes: out.bytes, w: img.width, h: img.height, colour, original: blob.size, bad, pdf };
  }, MAKE.toString());
  expect(r.out !== null, 'prepared');
  expect(r.mime === 'image/jpeg' && r.bytes <= 500 * 1024, `a JPEG of at most 500 KB: ${r.bytes} (the original was ${r.original})`);
  expect(Math.max(r.w, r.h) <= 1600, `the long side is at most 1600 px: ${r.w}×${r.h}`);
  expect(r.w / r.h > 0.8 && r.w / r.h < 1.25, `cropped to the (square) paper, not the 4:3 photo: ${r.w}×${r.h}`);
  expect(r.colour <= 12, `grey (no colour left): ${r.colour}`);
  expect(r.original > r.bytes * 3, 'much smaller than the original');
  expect(r.bad === null && r.pdf === null, 'an undecodable image and a PDF are left to the original');
});

await t('photo import: what goes to Gemini is the prepared picture (grey JPEG, ≤ 500 KB), not the 4000×3000 original', { ...DESK }, async (page) => {
  let sent = null;
  await page.route('https://generativelanguage.googleapis.com/**', (r) => { const q = r.request(); if (q.method() === 'POST') { try { const part = JSON.parse(q.postData()).contents[0].parts.find((p) => p.inline_data); sent = part && { mime: part.inline_data.mime_type, b64: part.inline_data.data.length }; } catch { /* ignore */ } } r.abort(); });
  await page.addInitScript(() => { localStorage.setItem('toma-gemini-key', '"AIza-imageprep-key-0123456789"'); localStorage.setItem('toma-gemini-consent', JSON.stringify({ v: 4, at: 1 })); });
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  const buf = await page.evaluate(async (src) => { const blob = await (new Function(`return (${src})()`))(); return Array.from(new Uint8Array(await blob.arrayBuffer())); }, MAKE.toString());
  await page.locator('[data-file=passengers]').first().setInputFiles({ name: 'rooming.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(buf) });
  await page.waitForFunction(() => true); await page.waitForTimeout(2500);
  expect(sent !== null, 'a request with the picture was made');
  expect(sent.mime === 'image/jpeg' && sent.b64 * 0.75 <= 520 * 1024, `the picture is a JPEG of at most about 500 KB (${Math.round(sent.b64 * 0.75 / 1024)} KB), the original was ${Math.round(buf.length / 1024)} KB`);
  expect(buf.length > sent.b64 * 0.75 * 3, 'much smaller than the original');
});
