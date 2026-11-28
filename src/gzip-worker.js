// Worker for gzip.js: JSON + gzip work happens here, not on the main thread.
self.onmessage = async ({ data: { id, op, payload } }) => {
  try {
    if (op === 'gz') {
      const buf = await new Response(new Blob([JSON.stringify(payload)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
      self.postMessage({ id, out: buf }, [buf]);
    } else {
      const text = await new Response(payload.stream().pipeThrough(new DecompressionStream('gzip'))).text();
      self.postMessage({ id, out: JSON.parse(text) });
    }
  } catch (e) { self.postMessage({ id, error: String(e?.message || e) }); }
};
