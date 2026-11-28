// gzip / gunzip for sync files, off the main thread (a small worker) so weak devices stay responsive.
// Falls back to the browser's CompressionStream on the main thread if a worker cannot start.
let worker = null, seq = 0;
const waiting = new Map();
function getWorker() {
  if (worker !== null) return worker;
  try {
    worker = new Worker(new URL('./gzip-worker.js', import.meta.url));
    worker.onmessage = ({ data }) => { const p = waiting.get(data.id); if (!p) return; waiting.delete(data.id); data.error ? p.reject(new Error(data.error)) : p.resolve(data.out); };
    worker.onerror = () => { worker = false; for (const p of waiting.values()) p.reject(new Error('worker')); waiting.clear(); };
  } catch { worker = false; }
  return worker;
}
const call = (op, payload) => new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject }); getWorker().postMessage({ id, op, payload }); });

async function gzipHere(obj) { return new Response(new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream('gzip'))).blob(); }
async function gunzipHere(blob) { return JSON.parse(await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text()); }

export async function gzip(obj) { if (getWorker()) { try { return new Blob([await call('gz', obj)], { type: 'application/gzip' }); } catch {} } return gzipHere(obj); }
export async function gunzip(blob) { if (getWorker()) { try { return await call('gunz', blob); } catch (e) { if (e.message !== 'worker') throw e; } } return gunzipHere(blob); }
