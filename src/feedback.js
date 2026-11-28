// Povratne informacije: "Pošalji utisak" and "Pošalji dijagnostiku" go to the author's Google Sheet (Apps Script web app,
// tools/feedback-apps-script.gs). Only what the user sends: their text, e-mail (prefilled, editable), a random device ID,
// screen, version and device; optionally the diagnostics report (no keys, no tokens, no traveler data).
// Offline or not set up yet: it waits in a queue on this device and goes out later (oldest first, never twice).
import { t, getLang } from './i18n.js';
import { APP_VERSION } from './version.js';
import { APP_URL, FEEDBACK_URL } from './config.js';
import { local, deviceId } from './store.js';
import { authState } from './auth.js';

const MAXQ = 20, TIMEOUT = 20000;
const url = () => local.get('fb-url-test', '') || FEEDBACK_URL; // tests: fake address
export const feedbackReady = () => !!url();

/** Short device name: "Android · Chrome · instalirana" (never the full user-agent). */
export function deviceLabel(ua = navigator.userAgent) {
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iPod/i.test(ua) ? 'iPhone/iPad' : /Windows/i.test(ua) ? 'Windows' : /Mac OS X|Macintosh/i.test(ua) ? 'Mac' : /Linux/i.test(ua) ? 'Linux' : '?';
  const br = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /OPR\//.test(ua) ? 'Opera' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '?';
  const inst = (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  return `${os} · ${br}${inst ? ' · ' + t('fb.installed') : ''}`;
}
/** E-mail to reply to: the one typed last time, else the Google account. */
export const userEmail = () => local.get('fb-email', '') || authState().email || '';

export const pending = () => local.get('fb-queue', []).length;
export function enqueue(item) {
  const q = local.get('fb-queue', []);
  q.push({ ...item, uid: deviceId(), version: APP_VERSION, lang: getLang(), device: deviceLabel(), screen: (location.hash || '#/').slice(0, 80), at: Date.now() });
  local.set('fb-queue', q.slice(-MAXQ));
  return flush();
}
let flushing = null;
/** Send everything waiting. → number sent. Offline / not set up / error: stays queued. */
export function flush() {
  if (flushing) return flushing;
  flushing = (async () => {
    let sent = 0;
    if (!url() || navigator.onLine === false) return 0;
    for (;;) {
      const q = local.get('fb-queue', []);
      if (!q.length) break;
      const it = q[0], body = JSON.stringify(it);
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), TIMEOUT);
      // no-cors: Apps Script answers with a redirect; it is enough that the request arrives (no resend → no duplicates)
      try { await fetch(url(), { method: 'POST', mode: 'no-cors', body, keepalive: body.length < 60000, signal: ctl.signal }); }
      catch { break; } finally { clearTimeout(tm); }
      local.set('fb-queue', local.get('fb-queue', []).filter((x) => x.at !== it.at));
      sent++;
    }
    return sent;
  })().finally(() => { flushing = null; });
  return flushing;
}
export function initFeedback() { if (pending()) flush(); addEventListener('online', () => { if (pending()) flush(); }); }

/** Share TOMA itself (a colleague installs it): system share sheet when available. → 'shared' | 'copied' | 'cancelled' */
export async function shareApp() {
  const data = { title: 'TOMA', text: t('fb.shareText'), url: APP_URL };
  if (navigator.share) { try { await navigator.share(data); return 'shared'; } catch (e) { if (e?.name === 'AbortError') return 'cancelled'; } }
  try { await navigator.clipboard.writeText(APP_URL); return 'copied'; } catch { return 'cancelled'; }
}
/** QR code (SVG) for a link — vendor/qrcode, loaded on first use. */
let qrp = null;
export async function qrSvg(text, cell = 5) {
  qrp = qrp || new Promise((res, rej) => { if (window.qrcode) return res(); const s = document.createElement('script'); s.src = 'vendor/qrcode/qrcode.js'; s.onload = res; s.onerror = () => { qrp = null; rej(new Error('qr')); }; document.head.append(s); });
  await qrp;
  const q = window.qrcode(0, 'M'); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: cell, margin: 2, scalable: true });
}
