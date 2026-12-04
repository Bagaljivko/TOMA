// VB — "Bolje prepoznavanje govora": the planner's OWN voice is recorded next to the live dictation (MediaRecorder, chunks every ~5 s kept in memory), and on "Gotovo"
// the recording goes to Gemini (with the one consent) for a verbatim transcript plus the notes in one call; the live dictation text is the automatic fallback.
// Everything here is defensive: a refused microphone, a browser without MediaRecorder or a failed conversion never breaks dictation — the take simply has no audio.
import { levelDb } from './silence.js';
import { local } from './store.js';
import { realPersist, newSid } from './recovery.js';

export const MAX_AUDIO_BYTES = 14 * 1024 * 1024; // raw clip: base64 adds a third, and one request may carry about 20 MB inline
const MIMES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
export const betterSpeechOn = (store = local) => store.get('better-speech', true) !== false; // ON by default (the owner tests it); Settings can switch it off
export const setBetterSpeech = (on, store = local) => store.set('better-speech', !!on);
export const pickMime = (MR = globalThis.MediaRecorder) => MIMES.find((m) => MR?.isTypeSupported?.(m)) || '';
export const audioSupported = (nav = globalThis.navigator, MR = globalThis.MediaRecorder) => !!(nav?.mediaDevices?.getUserMedia && MR);

/** The recorder. start() → true when recording (false: no mic / not allowed / unsupported — dictation goes on without audio); stop() → { blob, mime, ms } | null. */
export function createRecorder({ nav = globalThis.navigator, MR = globalThis.MediaRecorder, timeslice = 5000, now = () => Date.now(), stopTimeout = 3000, persist = realPersist, onLevel = null } = {}) {
  let lvlT = null, actx = null, stream = null, mr = null, chunks = [], t0 = 0, mime = '', done = null, starting = null, aborted = false, sid = '', n = 0;
  // VA2: every chunk is also written to the audio store as it comes, so a page killed mid-call leaves the call recoverable (src/recovery.js)
  const live = (on) => { try { if (on) (globalThis.__tomaRecLive ||= new Set()).add(sid); else globalThis.__tomaRecLive?.delete(sid); } catch { /* no globals */ } };
  const drop = () => { if (!sid) return; const s = sid; live(false); sid = ''; try { return persist?.discard?.(s); } catch { /* ignore */ } };
  const release = () => { clearInterval(lvlT); lvlT = null; try { actx?.close(); } catch { /* gone */ } actx = null; try { stream?.getTracks().forEach((t) => t.stop()); } catch { /* gone */ } stream = null; };
  /** VM2: the sound level of the same stream every ~100 ms (silence prompt). Never breaks the recording: no AudioContext, no analyser or any error just means no levels. */
  const watchLevel = () => { if (!onLevel) return; try { const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC || !stream) return; actx = new AC(); const an = actx.createAnalyser(); an.fftSize = 1024; actx.createMediaStreamSource(stream).connect(an); const buf = new Float32Array(an.fftSize); lvlT = setInterval(() => { try { an.getFloatTimeDomainData(buf); onLevel(levelDb(buf)); } catch { /* skip this reading */ } }, 100); } catch { clearInterval(lvlT); lvlT = null; } };
  return {
    start() {
      aborted = false;
      starting = (async () => {
        if (!audioSupported(nav, MR)) return false;
        try {
          stream = await nav.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
          if (aborted) { release(); return false; } // stopped / aborted while the permission was pending: the microphone must not stay open
          mime = pickMime(MR); mr = new MR(stream, mime ? { mimeType: mime } : undefined); chunks = []; t0 = now();
          sid = newSid(); n = 0; live(true); try { persist?.begin?.({ sid, mime }); } catch { /* the recording goes on */ }
          mr.ondataavailable = (e) => { if (e.data && e.data.size) { chunks.push(e.data); const s = sid; if (s) try { Promise.resolve(persist?.chunk?.(s, n++, e.data)).catch(() => {}); } catch { /* ignore */ } } };
          mr.start(timeslice); watchLevel(); return true;
        } catch { release(); mr = null; return false; }
      })();
      return starting;
    },
    async stop() {
      if (starting) { aborted = !mr; if (!mr) { await starting; } else await starting; }
      if (!mr) { release(); return null; }
      if (done) return done;
      const rec = mr; mr = null;
      done = new Promise((res) => {
        let fin_ = false;
        const fin = () => { if (fin_) return; fin_ = true; release(); const blob = chunks.length ? new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' }) : null; const s = sid; live(false); if (!blob) { drop(); return res(null); } try { persist?.end?.(s); } catch { /* ignore */ } sid = ''; res({ blob, mime: blob.type, ms: now() - t0, discard: () => { try { return persist?.discard?.(s); } catch { /* ignore */ } }, failed: () => { try { return persist?.unend?.(s); } catch { /* ignore */ } } }); }; // failed(): the caller could not store the clip — the parts become recoverable again // the parts wait until the caller has stored the clip (discard) — or ten minutes (recovery.js)
        rec.onstop = fin;
        if (rec.state === 'inactive') return fin(); // it already stopped by itself (the track ended): no onstop will come
        setTimeout(fin, stopTimeout); // a stop that never answers must never hang "Gotovo"
        try { rec.stop(); } catch { fin(); }
      });
      return done.then((x) => { done = null; return x; });
    },
    /** The page is going away (pagehide): stop recording and let go of the microphone but KEEP the parts and the marker — the next launch recovers the call. */
    suspend() { aborted = true; const rec = mr; mr = null; try { rec?.stop(); } catch { /* ignore */ } release(); chunks = []; live(false); sid = ''; },
    /** Remember which take / group / trip this call belongs to, so a recovery joins the audio to the words already saved. */
    link(patch) { try { if (sid) persist?.link?.(sid, patch); } catch { /* ignore */ } },
    abort() { aborted = true; const rec = mr; mr = null; try { rec?.stop(); } catch { /* ignore */ } release(); chunks = []; drop(); }, // closed on purpose: nothing is kept
  };
}

/** Linear resampling of mono float samples (for the 16 kHz WAV fallback). Same rate → the same array. */
export function resampleLinear(samples, from, to = 16000) {
  if (from === to) return samples;
  const n = Math.round(samples.length * to / from), out = new Float32Array(n), k = from / to;
  for (let i = 0; i < n; i++) { const p = i * k, a = Math.floor(p), b = Math.min(a + 1, samples.length - 1), f = p - a; out[i] = samples[a] * (1 - f) + samples[b] * f; }
  return out;
}
/** 16-bit PCM mono WAV (RIFF) → ArrayBuffer. */
export function encodeWav(samples, rate = 16000) {
  const buf = new ArrayBuffer(44 + samples.length * 2), v = new DataView(buf), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) { const s = Math.max(-1, Math.min(1, samples[i])); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  return buf;
}
/** Decode what the browser recorded and re-encode it as 16 kHz mono WAV — used only when Gemini refuses the original container. → Blob | null */
export async function toWav16k(blob, AC = globalThis.AudioContext || globalThis.webkitAudioContext) {
  if (!AC || !blob) return null;
  let ctx;
  try {
    ctx = new AC(); const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
    const mono = new Float32Array(audio.length); for (let c = 0; c < audio.numberOfChannels; c++) { const d = audio.getChannelData(c); for (let i = 0; i < d.length; i++) mono[i] += d[i] / audio.numberOfChannels; }
    return new Blob([encodeWav(resampleLinear(mono, audio.sampleRate, 16000), 16000)], { type: 'audio/wav' });
  } catch { return null; } finally { try { ctx?.close(); } catch { /* ignore */ } }
}
export const blobToBase64 = (blob) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] || ''); fr.onerror = rej; fr.readAsDataURL(blob); });
