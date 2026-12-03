// Reading a Gemini answer WHILE it arrives (streamGenerateContent?alt=sse), as plain logic over a ReadableStream so Node tests can drive it with fake streams.
// What it gives the caller: the text so far (thought parts are never part of it), the finish reason, and WHY it ended — a normal end, a silent stream (idle), a text that
// started repeating itself (loop), the caller's own abort, or an error event. It never keeps a half answer by itself: whoever needs a whole JSON treats everything but a normal end as "stuck".

/** A model that falls into a loop repeats the same stretch again and again: the last 80 characters recur 6+ times in the last 2400. */
export function looksLooping(text) {
  if (text.length < 600) return false;
  const tail = text.slice(-80), win = text.slice(-2400);
  let n = 0, i = -1;
  while ((i = win.indexOf(tail, i + 1)) >= 0) n++;
  return n >= 6;
}

/**
 * body: a ReadableStream of bytes (SSE). opts: { onText(textSoFar), onFirst(), idleMs, signal }
 * → { text, finishReason, usage, chunks, ended: 'done' | 'idle' | 'loop' | 'aborted' | 'error', error }
 */
export async function readSSE(body, { onText, onFirst, idleMs = 30000, signal } = {}) {
  const reader = body.getReader(), dec = new TextDecoder();
  let buf = '', text = '', finishReason = '', usage = null, blocked = null, chunks = 0, ended = 'done', error = null, idleT = 0, wake = null, first = false;
  const cancel = () => { try { reader.cancel(); } catch { /* already closed */ } };
  const arm = () => { clearTimeout(idleT); idleT = setTimeout(() => { ended = 'idle'; cancel(); wake && wake(); }, idleMs); };
  const onAbort = () => { ended = 'aborted'; cancel(); wake && wake(); };
  if (signal) { if (signal.aborted) onAbort(); else signal.addEventListener('abort', onAbort, { once: true }); }
  if (ended === 'done') arm();
  try {
    while (ended === 'done') {
      const r = await Promise.race([reader.read(), new Promise((res) => { wake = () => res({ done: true, woken: true }); })]);
      if (r.done) break;
      arm();
      buf += dec.decode(r.value, { stream: true });
      let k;
      while ((k = buf.search(/\r?\n\r?\n/)) >= 0) {
        const ev = buf.slice(0, k); buf = buf.slice(k).replace(/^\r?\n\r?\n/, '');
        const data = ev.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
        if (!data || data === '[DONE]') continue;
        let j; try { j = JSON.parse(data); } catch { continue; }
        if (j.error) { error = j.error; ended = 'error'; cancel(); break; }
        if (j.usageMetadata) usage = j.usageMetadata;
        if (j.promptFeedback) blocked = j.promptFeedback; // a refused prompt arrives as feedback without any candidate
        const c = j.candidates?.[0]; if (!c) continue;
        chunks++;
        const add = (c.content?.parts || []).map((p) => (p.thought ? '' : p.text || '')).join('');
        if (add) { text += add; if (!first) { first = true; onFirst?.(); } onText?.(text); }
        if (c.finishReason) finishReason = c.finishReason;
        if (looksLooping(text)) { ended = 'loop'; cancel(); break; }
      }
    }
  } catch (e) { if (ended === 'done') { ended = 'error'; error = { message: String(e?.message || e) }; } }
  finally { clearTimeout(idleT); if (signal) signal.removeEventListener('abort', onAbort); }
  return { text, finishReason, usage, blocked, chunks, ended, error };
}

/** The answer as the non-streaming API would have returned it, so everything downstream (parsers, diagnostics) stays the same. */
export const asResponse = (r) => (!r.text && !r.finishReason && r.blocked ? { promptFeedback: r.blocked } : { candidates: [{ content: { parts: [{ text: r.text }] }, finishReason: r.finishReason || 'STOP' }], ...(r.usage ? { usageMetadata: r.usage } : {}) });
