// Shared UI building blocks: icons, bottom sheets / dialogs, context menus, toasts, resizable panes, formatting.
import { local, currentUser } from './store.js';
import { planToast } from './toastlogic.js';
import { t, getLang } from './i18n.js';

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
/** SM: the small "Primer" tag on a record that belongs to the sample (invented data, this device only). Empty for a real record. `t` is passed in to keep ui.js free of the texts module. */
export const sampleTagHtml = (rec, label, hint = '') => (rec && rec.sample === true ? `<span class="tag soft sample-tag" data-sample-tag title="${esc(hint)}">${esc(label)}</span>` : '');
/** Attributes for a sample place photo: the small thumbnail where a small picture is enough, the WebP sizes for big ones; the original stays as `src` (any other picture: just src). */
export function pimg(src, sizes = '100vw') {
  const m = /^img\/places\/([\w-]+)\.jpg$/.exec(src || '');
  return m ? `src="${esc(src)}" srcset="img/places/t/${m[1]}-240.jpg 240w, img/places/${m[1]}-600.webp 600w, img/places/${m[1]}-1200.webp 1200w" sizes="${sizes}"` : `src="${esc(src)}"`;
}
export function h(html) { const tpl = document.createElement('template'); tpl.innerHTML = html.trim(); return tpl.content.firstElementChild; }

/** Screen class: phone (bottom tabs, sheets), tablet (rail, two panes), desktop (sidebar, three panes). */
let lay = ''; // cached: reading innerWidth between page updates can force a layout; it only changes on resize
addEventListener('resize', () => { lay = ''; });
export const layout = () => lay || (lay = innerWidth >= 1180 ? 'desktop' : innerWidth >= 760 ? 'tablet' : 'phone');
export const coarse = () => matchMedia('(pointer: coarse)').matches;
export const isTyping = (e) => { const el = e.target; return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)); };
export const haptic = (ms = 8) => { try { navigator.vibrate?.(ms); } catch {} };
export const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const modKey = () => (isMac() ? '⌘' : 'Ctrl');

// ---------------- icons (24px, stroke) ----------------
const I = {
  data: '<ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v6.2c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8V5.5M4.5 11.7v6.5c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8v-6.5"/>',
  users: '<circle cx="9" cy="8" r="3.4"/><path d="M2.8 20c.3-3.5 2.9-5.8 6.2-5.8s5.9 2.3 6.2 5.8"/><path d="M15.5 4.8a3.3 3.3 0 0 1 0 6.4M17.6 14.4c2 .7 3.3 2.7 3.6 5.6"/>',
  route: '<circle cx="6" cy="18.5" r="2.3"/><circle cx="18" cy="5.5" r="2.3"/><path d="M8.3 18.5h7.9a3.3 3.3 0 0 0 0-6.6H7.8a3.3 3.3 0 0 1 0-6.4h7.9"/>',
  bed: '<path d="M3 19V6.5M3 15h18v4M21 15v-3.2A2.8 2.8 0 0 0 18.2 9H11v6"/><circle cx="7" cy="11.2" r="1.9"/>',
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>', // a gear (phone and desktop match)
  rt: '<path d="M3.5 18.5V6h4.3a3.4 3.4 0 0 1 0 6.8H3.5M7.2 12.8l3 5.7M13 6h8M17 6v12.5"/>', // the Reci Tomi monogram
  sliders: '<path d="M4 6.5h9M17 6.5h3M4 12h3M11 12h9M4 17.5h11M19 17.5h1"/><circle cx="15" cy="6.5" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17.5" r="2"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  chevR: '<path d="m9.5 6 6 6-6 6"/>',
  docCheck: '<path d="M6.5 3.5h8L18 7v13.5H6.5z"/><path d="M14.5 3.5V7H18M9.5 14.2l2 2 3.5-3.7"/>',
  // simplified chat marks drawn for TOMA (not logo files): a phone in a speech bubble (Viber), a phone in a round bubble (WhatsApp), a plain speech bubble (SMS)
  viber: '<path d="M12 3.5c4.4 0 7.5 2.7 7.5 6.6s-3.1 6.6-7.5 6.6c-.8 0-1.5-.1-2.2-.3L6 19v-3.6c-1.5-1.2-1.5-2.9-1.5-5.3C4.5 6.2 7.6 3.5 12 3.5z"/><path d="M9.6 8.4c.2-.4.7-.5 1-.2l.8 1c.2.3.2.6 0 .9l-.4.5c.4.8 1 1.4 1.8 1.8l.5-.4c.3-.2.6-.2.9 0l1 .8c.3.3.2.8-.2 1-.7.6-1.6.6-2.6.1-1.5-.7-2.7-1.9-3.4-3.4-.4-1-.3-1.9.6-2.1z"/>',
  whatsapp: '<path d="M12 3.5a8.5 8.5 0 0 0-7.3 12.9L3.5 20.5l4.2-1.1A8.5 8.5 0 1 0 12 3.5z"/><path d="M9.6 8.4c.2-.4.7-.5 1-.2l.8 1c.2.3.2.6 0 .9l-.4.5c.4.8 1 1.4 1.8 1.8l.5-.4c.3-.2.6-.2.9 0l1 .8c.3.3.2.8-.2 1-.7.6-1.6.6-2.6.1-1.5-.7-2.7-1.9-3.4-3.4-.4-1-.3-1.9.6-2.1z"/>',
  sms: '<path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5H11l-4.5 3.5V16.5H5A1.5 1.5 0 0 1 3.5 15V7A1.5 1.5 0 0 1 5 5.5z"/><path d="M8 10h8M8 12.8h5"/>',
  chevL: '<path d="m14.5 6-6 6 6 6"/>',
  chevD: '<path d="m6 9.5 6 6 6-6"/>',
  more: '<circle cx="5.5" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="18.5" cy="12" r="1.2" fill="currentColor"/>',
  warn: '<path d="M10.3 4.3 2.8 17.6A2 2 0 0 0 4.5 20.6h15a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4.2M12 17h.01"/>',
  error: '<circle cx="12" cy="12" r="8.6"/><path d="M12 7.6v5.2M12 16.3h.01"/>',
  info: '<circle cx="12" cy="12" r="8.6"/><path d="M12 11v5.2M12 7.8h.01"/>',
  dot: '',
  check: '<path d="m5 12.5 4.4 4.4L19 7.3"/>',
  bus: '<rect x="4.5" y="3.5" width="15" height="14.5" rx="2.6"/><path d="M4.5 11h15M8 18v2.4M16 18v2.4M8 7h8"/><circle cx="8.2" cy="14.6" r=".7" fill="currentColor"/><circle cx="15.8" cy="14.6" r=".7" fill="currentColor"/>',
  clock: '<circle cx="12" cy="12" r="8.6"/><path d="M12 7.3V12l3.1 2"/>',
  pin: '<path d="M12 21s-6.6-5.9-6.6-11.2a6.6 6.6 0 0 1 13.2 0C18.6 15.1 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.4"/>',
  mobile: '<rect x="7" y="2.8" width="10" height="18.4" rx="2.2"/><path d="M11 17.8h2"/>',
  laptop: '<rect x="4.5" y="5" width="15" height="10" rx="1.5"/><path d="M2.5 19h19"/>',
  phone: '<path d="M6.2 3.8h2.9l1.6 4.2-2 1.3a10.5 10.5 0 0 0 5.9 5.9l1.3-2 4.2 1.6v2.9a2 2 0 0 1-2.2 2A15.6 15.6 0 0 1 4.2 6a2 2 0 0 1 2-2.2z"/>',
  user: '<circle cx="12" cy="8.2" r="3.8"/><path d="M4.6 20.5c.6-3.8 3.6-6.3 7.4-6.3s6.8 2.5 7.4 6.3"/>',
  family: '<path d="M3.5 11 12 4l8.5 7"/><path d="M5.5 9.6V20h13V9.6"/><path d="M10 20v-5h4v5"/>',
  child: '<circle cx="12" cy="6.5" r="2.6"/><path d="M7.5 11.5 12 10.6l4.5.9M12 10.6v4.4M9.5 20.5 12 15l2.5 5.5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 5.7 5.7l1-1"/>',
  grip: '<g fill="currentColor" stroke="none"><circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/></g>',
  undo: '<path d="M9 14.5 4 9.5l5-5"/><path d="M4 9.5h10.2a5.8 5.8 0 0 1 0 11.6H11"/>',
  sun: '<circle cx="12" cy="12" r="3.8"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
  moon: '<path d="M19.8 14.6A8 8 0 0 1 9.4 4.2a8 8 0 1 0 10.4 10.4z"/>',
  monitor: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8.5 20h7M12 16.5V20"/>',
  rain: '<path d="M7 14.5a4.8 4.8 0 0 1-.4-9.6A6 6 0 0 1 18 5.6a4.5 4.5 0 0 1-.5 8.9H7zM8 18l-1 2.4M12 18l-1 2.4M16 18l-1 2.4"/>',
  snow: '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5 12 6.5l2.5-2M9.5 19.5 12 17.5l2.5 2"/>',
  cloud: '<path d="M7 18.5a4.8 4.8 0 0 1-.4-9.6A6 6 0 0 1 18 9.6a4.5 4.5 0 0 1-.5 8.9H7z"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M7.5 14h9"/>',
  download: '<path d="M12 4v11M7.2 10.4 12 15.2l4.8-4.8M5 20h14"/>',
  upload: '<path d="M12 16V5M7.2 9.6 12 4.8l4.8 4.8M5 20h14"/>',
  refresh: '<path d="M19.6 11A7.7 7.7 0 0 0 5.6 7.2L4 9M4 4.5V9h4.5M4.4 13a7.7 7.7 0 0 0 14 3.8l1.6-1.8M20 19.5V15h-4.5"/>',
  file: '<path d="M14 3.5H7.2a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9.6a2 2 0 0 0 2-2V8.3z"/><path d="M14 3.5v4.8h4.8"/>',
  sheet: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9.5h16M4 14.5h16M10 4v16"/>',
  camera: '<path d="M4 8.2h3.2l1.9-2.7h5.8l1.9 2.7H20v11H4z"/><circle cx="12" cy="13.4" r="3.4"/>',
  filter: '<path d="M4 5.5h16l-6.2 7.2v5.6l-3.6 1.9v-7.5z"/>',
  trash: '<path d="M4.5 7h15M10 11v6M14 11v6M6.5 7l.9 12.6a1.6 1.6 0 0 0 1.6 1.4h6a1.6 1.6 0 0 0 1.6-1.4L17.5 7M9.5 7V4.5h5V7"/>',
  edit: '<path d="M4.5 19.5h4L19 9l-4-4L4.5 15.5z"/><path d="m13.5 6.5 4 4"/>',
  spark: '<path d="M12 3.5 13.9 10l6.6 2-6.6 2L12 20.5 10.1 14l-6.6-2 6.6-2z"/>',
  text: '<path d="M5 7V5h14v2M12 5v14M9 19h6"/>',
  mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5M9 20.5h6"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M4 7l8 6 8-6"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
  fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  list: '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.8" cy="6.5" r=".9" fill="currentColor"/><circle cx="4.8" cy="12" r=".9" fill="currentColor"/><circle cx="4.8" cy="17.5" r=".9" fill="currentColor"/>',
  map: '<path d="M9 4.5 3.5 6.5v13l5.5-2 6 2 5.5-2v-13l-5.5 2z"/><path d="M9 4.5v13M15 6.5v13"/>',
  rules: '<path d="M10 6.5h10M10 12h10M10 17.5h10"/><path d="m3.6 6.4 1.4 1.4 2.5-2.6M3.6 11.9l1.4 1.4 2.5-2.6M3.6 17.4l1.4 1.4 2.5-2.6"/>',
  globe: '<circle cx="12" cy="12" r="8.6"/><path d="M3.4 12h17.2M12 3.4a13 13 0 0 1 0 17.2M12 3.4a13 13 0 0 0 0 17.2"/>',
  hotel: '<rect x="5" y="3.5" width="14" height="17" rx="1.6"/><path d="M8.8 7.5h.01M15.2 7.5h.01M8.8 11.2h.01M15.2 11.2h.01M8.8 14.9h.01M15.2 14.9h.01M10.3 20.5v-2.8h3.4v2.8"/>',
  coffee: '<path d="M4.5 9.5h11.5v4.5a5 5 0 0 1-5 5H9.5a5 5 0 0 1-5-5zM16 10.5h1.5a2.4 2.4 0 0 1 0 4.8H16M8 3.5v3M12 3.5v3"/>',
  arrowUp: '<path d="M12 19V5.5M6.5 11 12 5.5 17.5 11"/>',
  arrowDown: '<path d="M12 5v13.5M6.5 13 12 18.5 17.5 13"/>',
  logout: '<path d="M14.5 4.5h4a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5h-4M10 8l-4 4 4 4M6 12h9.5"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8.5 3v4M15.5 3v4"/>',
  shield: '<path d="M12 3.5 5 6v5.5c0 4.3 3 7.6 7 9 4-1.4 7-4.7 7-9V6z"/>',
  home: '<path d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5H15v-6h-6v6H5.5A1.5 1.5 0 0 1 4 19z"/>',
  chat: '<path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V16.5H5A1.5 1.5 0 0 1 3.5 15V7A1.5 1.5 0 0 1 5 5.5z"/>',
  move: '<path d="M12 3.5v17M3.5 12h17M9 6.5l3-3 3 3M9 17.5l3 3 3-3M6.5 9l-3 3 3 3M17.5 9l3 3-3 3"/>',
  star: '<path d="m12 3.8 2.5 5.1 5.6.8-4 4 1 5.5L12 16.6l-5.1 2.6 1-5.5-4-4 5.6-.8z" fill="currentColor"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  unlock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.4a4 4 0 0 1 7.6-1.7"/>',
  wallet: '<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><rect x="3.5" y="7.5" width="17" height="12" rx="2.4"/><path d="M16 13.5h4.5v-3H16a1.5 1.5 0 0 0 0 3z"/>',
  drive: '<path d="M8.6 4h6.8l5.6 9.6-3.4 6H6.4L3 13.6z"/><path d="M8.6 4 15 15M15.4 4 9 15M3 13.6h18"/>',
};
export const icon = (name, cls = '') => `<svg class="ic${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true">${I[name] || ''}</svg>`;

// ---------------- formatting ----------------
const locale = () => (getLang() === 'en' ? 'en-GB' : 'sr-Latn-RS');
export const fmtNum = (n, d = 0) => new Intl.NumberFormat(locale(), { maximumFractionDigits: d, minimumFractionDigits: d }).format(n);
export const fmtClock = (min) => { const m = ((Math.round(min) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export const fmtDur = (min) => { const m = Math.round(min); const hh = Math.floor(m / 60), mm = m % 60; return hh ? t('fmt.hm', { h: hh, m: String(mm).padStart(2, '0') }) : t('fmt.m', { m: mm }); };
export const fmtDate = (d, opts = { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }) => new Intl.DateTimeFormat(locale(), opts).format(new Date(d));
export function fmtAgo(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return t('ago.now');
  if (s < 3600) return t('ago.min', { n: Math.round(s / 60) });
  if (s < 86400) return t('ago.h', { n: Math.round(s / 3600) });
  return fmtDate(ts, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
export const initials = (p) => `${(p.firstName || '?')[0]}${(p.lastName || '')[0] || ''}`;
export const fullName = (p) => `${p.firstName} ${p.lastName}`.trim();

// ---------------- toasts ----------------
// Never a stack of the same message: a toast whose text is already on screen only restarts its timer (and nudges, transform only); at most two at once.
let toastHost = null;
const live = new Map(); // text → { el, close, timer, acts: [fn], btn }
export function toast(msg, { action, onAction, ms = 3600, kind = '' } = {}) {
  if (!toastHost) { toastHost = h('<div class="toasts" role="status" aria-live="polite"></div>'); document.body.append(toastHost); }
  const key = String(msg);
  const plan = planToast([...live.keys()], key), same = plan.again ? live.get(key) : null;
  if (same && same.el.isConnected) {
    // the same message again: one toast, its timer restarts. Undo actions are kept, not replaced: one Undo takes back every one of them (two deletes → both come back).
    if (onAction) same.acts.push(onAction);
    if (action && !same.btn) { same.btn = h(`<button type="button" class="toast-act">${esc(action)}</button>`); same.btn.addEventListener('click', () => { const fs = same.acts.slice().reverse(); same.close(); fs.forEach((f) => f()); }); same.el.append(same.btn); }
    clearTimeout(same.timer); same.timer = setTimeout(same.close, ms);
    same.el.classList.remove('nudge'); void same.el.offsetWidth; same.el.classList.add('nudge'); // a small hop: "yes, again"
    return same.close;
  }
  for (const k of plan.evict) { live.get(k)?.close(true); live.delete(k); } // the oldest goes when a third arrives
  const el = h(`<div class="toast ${kind}"><span>${esc(msg)}</span>${action ? `<button type="button" class="toast-act">${esc(action)}</button>` : ''}</div>`);
  toastHost.append(el);
  requestAnimationFrame(() => el.classList.add('in'));
  const rec = { el, acts: onAction ? [onAction] : [], timer: 0, close: null, btn: el.querySelector('.toast-act') };
  rec.close = (now) => { clearTimeout(rec.timer); if (live.get(key) === rec) live.delete(key); el.classList.remove('in'); if (now) el.remove(); else setTimeout(() => el.remove(), 220); };
  live.set(key, rec);
  rec.btn?.addEventListener('click', () => { const fs = rec.acts.slice().reverse(); rec.close(); fs.forEach((f) => f()); });
  rec.timer = setTimeout(rec.close, ms);
  return rec.close;
}

// ---------------- repeated taps ----------------
/** One shared busy guard for a button that starts async work: ignored while it runs; disabled + aria-busy so it also looks busy. fn gets nothing, may throw. */
export async function busyRun(btn, fn) {
  if (!btn || btn.dataset.busy === '1') return;
  btn.dataset.busy = '1'; btn.setAttribute('aria-busy', 'true'); const was = btn.disabled; btn.disabled = true;
  try { return await fn(); } finally { delete btn.dataset.busy; btn.removeAttribute('aria-busy'); if (btn.isConnected) btn.disabled = was; }
}
// Primary / saving buttons ignore a second tap on the same button within 450 ms (a frantic tap sequence made two records or two toasts). Steppers and navigation are not covered on purpose.
const ONCE = '.btn.primary, .sheet-f .btn, button[type=submit], .btnrow, [data-once]';
let lastTap = { el: null, t: 0 };
for (const ev of ['input', 'change', 'keydown', 'pointerdown']) document.addEventListener(ev, (e) => { if (ev === 'pointerdown' ? !e.target.closest?.(ONCE) : true) lastTap.el = null; }, true); // typing, choosing or touching something else in between: the next tap is a new one
document.addEventListener('click', (e) => {
  const b = e.target?.closest?.(ONCE); if (!b || b.closest('.tour') || e.target.matches?.('input, select, textarea')) return; // a label's own click on the input it holds (a file chooser) is the same tap, not a second one · the walkthrough's Next / Back are meant to be tapped one after the other
  const now = performance.now();
  if (b === lastTap.el && b.isConnected && now - lastTap.t < 450) { e.stopImmediatePropagation(); e.preventDefault(); return; } // the very same button, again, at once
  lastTap = { el: b, t: now }; // a different button (even one that looks the same, e.g. in the next sheet) is a new tap
}, true);

// ---------------- sheets (phone: bottom sheet; tablet/desktop: dialog or side drawer) ----------------
const stack = [];
export const sheetOpen = () => stack.length > 0;
/** Navigation to another screen (back/forward, typed address) closes sheets that belong to the previous one. */
export function closeSheetsOffScreen(hash = location.hash) { for (const s of [...stack]) if (s.hash.split('?')[0] !== hash.split('?')[0]) s.close(); }
export function closeTopSheet() { const s = stack[stack.length - 1]; if (s) { s.close(); return true; } return false; }

/**
 * sheet({ title, sub, body (html | Node | (el) => void), actions: [{ label, kind, value, onClick }], size: 'sm'|'md'|'lg', onClose })
 * → { el, body, close(value), result: Promise<value> }.  An action's onClick may return false to keep the sheet open.
 */
// Android Back (and the browser's Back) closes the open sheet instead of leaving the screen: every sheet pushes one history entry with the same address; Back pops it and closes the top sheet.
// A sheet closed in any other way gives its entry back once nothing is open any more (and only while it is still the current entry — after a tab change it is left alone).
let navEntries = 0, navIgnore = 0, navTimer = 0, navTimerOn = false;
const navPush = () => { try { history.pushState({ tomaSheet: 1 }, ''); navEntries++; } catch { /* no history */ } };
const navSettle = () => {
  clearTimeout(navTimer);
  navTimerOn = true;
  navTimer = setTimeout(() => { navTimerOn = false; if (stack.length || !navEntries) return; if (history.state?.tomaSheet) { const n = navEntries; navEntries = 0; navIgnore++; try { history.go(-n); } catch { navIgnore--; } } else navEntries = 0; }, 80);
};
/** Resolves once no closed sheet still has to give its history entry back. That step is asynchronous (the 80 ms timer, then history.go, then popstate),
 *  and a page load started in the meantime is CANCELLED by it (QA2-B3: "Pogledaj kao roditelj" on a busy phone did nothing). */
export function sheetsSettled(max = 1500) {
  const t0 = performance.now();
  return new Promise((done) => { const tick = () => ((!navTimerOn && !navIgnore) || performance.now() - t0 > max ? done() : setTimeout(tick, 16)); tick(); });
}
/** Leave the app for another page (traveler / driver preview, a navigation app): always through here, after any closed sheet's history step. */
export async function leaveTo(url) { await sheetsSettled(); location.href = url; }
addEventListener('popstate', () => {
  if (navIgnore) { navIgnore--; return; }
  if (navEntries) navEntries--;
  const top = stack[stack.length - 1]; if (top) { top.viaBack = true; top.close(); }
  if (!stack.length && navEntries) navSettle(); // entries left behind by a sheet that opened from a sheet are given back too
});
export function sheet({ title = '', sub = '', body = '', actions = [], size = 'md', onClose, className = '', noBack = false } = {}) { // noBack: a sheet that rewrites the address itself (the traveler link ?p=) keeps the old Back behaviour
  const back = h(`<div class="sheet-back"><section class="sheet sheet-${size} ${className}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="sheet-grab" aria-hidden="true"></div>
    <header class="sheet-h"><div class="sheet-ttl"><h2>${esc(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}</div><button type="button" class="icon-btn" data-close aria-label="${esc(t('common.close'))}">${icon('x')}</button></header>
    <div class="sheet-b"></div>
    ${actions.length ? '<footer class="sheet-f"></footer>' : ''}
  </section></div>`);
  const panel = back.firstElementChild, bodyEl = panel.querySelector('.sheet-b');
  if (typeof body === 'function') body(bodyEl); else if (body instanceof Node) bodyEl.append(body); else bodyEl.innerHTML = body;
  let resolve;
  const result = new Promise((r) => { resolve = r; });
  let closed = false;
  const api = { el: panel, body: bodyEl, result, close: (v) => {
    if (closed) return; closed = true;
    const i = stack.indexOf(api); if (i >= 0) stack.splice(i, 1);
    if (!api.viaBack && !noBack) navSettle();
    if (panel.contains(document.activeElement)) document.activeElement.blur(); // don't leave keys going into a closing sheet
    back.classList.add('out');
    setTimeout(() => back.remove(), parseFloat(getComputedStyle(back).getPropertyValue('--out-ms')) || 200); // a sheet may ask for a longer exit (the recording panel collapses back into its pill)
    onClose?.(v); resolve(v);
    if (api.prevFocus && document.contains(api.prevFocus)) api.prevFocus.focus({ preventScroll: true });
  } };
  const foot = panel.querySelector('.sheet-f');
  actions.forEach((a) => {
    const b = h(`<button type="button" class="btn ${a.kind || ''}" ${a.disabled ? 'disabled' : ''}>${a.icon ? icon(a.icon) : ''}<span>${esc(a.label)}</span></button>`);
    // one click at a time: while the sheet is closing (200 ms) or the action is running, a second tap does nothing (a double tap on Save made two records)
    b.addEventListener('click', async () => { if (b.dataset.busy) return; b.dataset.busy = '1'; let keep; try { keep = a.onClick ? await a.onClick(api) : undefined; } catch (err) { delete b.dataset.busy; throw err; } if (keep === false) delete b.dataset.busy; else api.close(a.value ?? a.label); });
    foot.append(b);
  });
  back.addEventListener('pointerdown', (e) => { if (e.target === back) back.dataset.down = '1'; });
  back.addEventListener('click', (e) => { if (e.target === back && back.dataset.down) api.close(); delete back.dataset.down; });
  panel.querySelector('[data-close]').addEventListener('click', () => api.close());
  dragToClose(panel, api);
  api.prevFocus = document.activeElement;
  api.hash = location.hash; // a sheet belongs to the screen it was opened on (closeSheetsOffScreen)
  // keep keyboard focus inside the open sheet (aria-modal): Tab wraps from the last to the first control and back
  panel.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const f = [...panel.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled && x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) { last.focus(); e.preventDefault(); }
    else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
  });
  const top = stack[stack.length - 1];
  // The same sheet asked for again within a moment (a repeated tap) is already open: this one stays unattached and silent (closed, never resolves, so a repeated "delete?" never runs twice).
  if (title && top && top.title === title && performance.now() - (top.at || 0) < 700) { closed = true; queueMicrotask(() => { onClose?.(); resolve(undefined); }); return api; } // (onClose and the result come right after the caller's own set-up, so a listener it adds is removed again)
  api.title = title; api.at = performance.now();
  document.body.append(back);
  stack.push(api); if (!noBack) navPush();
  requestAnimationFrame(() => { if (closed) return; back.classList.add('in'); if (!coarse() && !panel.contains(document.activeElement)) (panel.querySelector('[autofocus]') || panel.querySelector('.sheet-b input, .sheet-b select, .sheet-b textarea') || panel)?.focus?.({ preventScroll: true }); });
  panel.tabIndex = -1;
  return api;
}
function dragToClose(panel, api) {
  const grab = panel.querySelector('.sheet-grab'), head = panel.querySelector('.sheet-h');
  let y0 = 0, dy = 0, t0 = 0, active = false;
  const down = (e) => { if (layout() !== 'phone' || e.target.closest('button')) return; active = true; y0 = e.clientY; t0 = performance.now(); dy = 0; panel.style.transition = 'none'; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const move = (e) => { if (!active) return; dy = Math.max(0, e.clientY - y0); panel.style.transform = `translateY(${dy}px)`; };
  const up = () => { if (!active) return; active = false; panel.style.transition = ''; const fast = dy / (performance.now() - t0) > 0.6; if (dy > 110 || (fast && dy > 30)) api.close(); else panel.style.transform = ''; };
  [grab, head].forEach((el) => { el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); });
}
/** Simple confirmation. */
export function confirmSheet({ title, text, ok, danger = false }) {
  return sheet({ title, size: 'sm', body: `<p class="muted">${esc(text)}</p>`, actions: [{ label: t('common.cancel'), kind: 'ghost', value: false }, { label: ok, kind: danger ? 'danger' : 'primary', value: true }] }).result;
}

// ---------------- context menus (desktop: floating menu; touch: action sheet) ----------------
let openMenu = null;
export function closeMenu() { if (openMenu) { openMenu.remove(); openMenu = null; } }
/** items: [{ label, icon, onClick, danger, disabled, hint }, '-' (separator)] */
export function menu(items, { x, y, title = '' } = {}) {
  closeMenu();
  const list = items.filter(Boolean);
  if (coarse() || x == null) {
    const s = sheet({ title: title || t('common.actions'), size: 'sm', className: 'menu-sheet', body: (el) => {
      el.innerHTML = `<div class="menu-list">${list.map((it, i) => (it === '-' ? '<hr>' : `<button type="button" class="menu-row ${it.danger ? 'danger' : ''}" data-i="${i}" ${it.disabled ? 'disabled' : ''}>${icon(it.icon || 'chevR')}<span>${esc(it.label)}</span></button>`)).join('')}</div>`;
      el.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (!b) return; s.close(); list[+b.dataset.i].onClick?.(); });
    } });
    return;
  }
  const m = h(`<div class="ctx" role="menu">${title ? `<div class="ctx-title">${esc(title)}</div>` : ''}${list.map((it, i) => (it === '-' ? '<hr>' : `<button type="button" role="menuitem" class="ctx-row ${it.danger ? 'danger' : ''}" data-i="${i}" ${it.disabled ? 'disabled' : ''}>${icon(it.icon || 'chevR')}<span>${esc(it.label)}</span>${it.hint ? `<kbd>${esc(it.hint)}</kbd>` : ''}</button>`)).join('')}</div>`);
  document.body.append(m);
  const r = m.getBoundingClientRect();
  m.style.left = `${Math.min(x, innerWidth - r.width - 8)}px`;
  m.style.top = `${Math.min(y, innerHeight - r.height - 8)}px`;
  openMenu = m;
  const rows = [...m.querySelectorAll('.ctx-row:not([disabled])')];
  rows[0]?.focus();
  m.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (!b) return; closeMenu(); list[+b.dataset.i].onClick?.(); });
  m.addEventListener('keydown', (e) => {
    const i = rows.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { rows[(i + 1) % rows.length]?.focus(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { rows[(i - 1 + rows.length) % rows.length]?.focus(); e.preventDefault(); }
  });
}
addEventListener('pointerdown', (e) => { if (openMenu && !openMenu.contains(e.target)) closeMenu(); }, true);
addEventListener('blur', closeMenu);
addEventListener('resize', closeMenu);

let touchDown = 0;
addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') touchDown = Date.now(); }, true);
/** Right-click (mouse) or long-press (touch) on `selector` inside root → menu(getItems(target)). */
export function bindMenu(root, selector, getItems, titleOf) {
  root.addEventListener('contextmenu', (e) => {
    const el = e.target.closest(selector);
    if (!el || !root.contains(el)) return;
    e.preventDefault();
    if (Date.now() - touchDown < 1500) return; // touch: handled by long-press below
    menu(getItems(el), { x: e.clientX, y: e.clientY, title: titleOf?.(el) });
  });
  longPress(root, selector, (el) => menu(getItems(el), { title: titleOf?.(el) }));
}
/** Long-press on touch (no movement) → fn(el); swallows the click that follows. */
export function longPress(root, selector, fn, ms = 480) {
  let timer = 0, x0 = 0, y0 = 0, fired = false;
  root.addEventListener('pointerdown', (e) => {
    fired = false; // a new press always starts clean: many phones send no click after a long press, and the NEXT tap must not be swallowed
    if (e.pointerType !== 'touch') return;
    const el = e.target.closest(selector); if (!el) return;
    x0 = e.clientX; y0 = e.clientY;
    timer = setTimeout(() => { fired = true; haptic(12); fn(el); }, ms);
  });
  const cancel = (e) => { if (timer && (!e || e.type !== 'pointermove' || Math.hypot(e.clientX - x0, e.clientY - y0) > 8)) { clearTimeout(timer); timer = 0; } };
  root.addEventListener('pointermove', cancel); root.addEventListener('pointerup', () => { clearTimeout(timer); timer = 0; }); root.addEventListener('pointercancel', cancel);
  root.addEventListener('click', (e) => { if (fired) { e.stopPropagation(); e.preventDefault(); fired = false; } }, true);
}

// ---------------- resizable panes ----------------
/** gutter between panes; pane = the side panel whose width changes; dir = +1 if pane is left of the gutter, -1 if right. */
export function resizer(gutter, pane, { key, min = 220, max = 640, dir = 1, fallback = 320 }) {
  const apply = (w) => { pane.style.flexBasis = `${w}px`; pane.style.width = `${w}px`; };
  apply(Math.max(min, Math.min(max, Number(local.get(`pane-${key}`, fallback)) || fallback))); // a width saved under older limits is brought inside today's
  gutter.setAttribute('role', 'separator'); gutter.setAttribute('aria-orientation', 'vertical'); gutter.tabIndex = 0;
  gutter.title = t('common.resize');
  let x0 = 0, w0 = 0;
  const clamp = (w) => Math.max(min, Math.min(max, w));
  gutter.addEventListener('pointerdown', (e) => {
    x0 = e.clientX; w0 = pane.getBoundingClientRect().width;
    gutter.setPointerCapture(e.pointerId); gutter.classList.add('drag'); document.body.classList.add('resizing');
    const mv = (ev) => { apply(clamp(w0 + dir * (ev.clientX - x0))); dispatchEvent(new Event('pane-resize')); };
    const up = () => { gutter.removeEventListener('pointermove', mv); gutter.classList.remove('drag'); document.body.classList.remove('resizing'); local.set(`pane-${key}`, Math.round(pane.getBoundingClientRect().width)); dispatchEvent(new Event('pane-resize')); };
    gutter.addEventListener('pointermove', mv); gutter.addEventListener('pointerup', up, { once: true }); gutter.addEventListener('pointercancel', up, { once: true });
  });
  gutter.addEventListener('dblclick', () => { apply(fallback); local.del(`pane-${key}`); dispatchEvent(new Event('pane-resize')); });
  gutter.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 48 : 16;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const w = clamp(pane.getBoundingClientRect().width + (e.key === 'ArrowRight' ? step : -step) * dir); apply(w); local.set(`pane-${key}`, w); dispatchEvent(new Event('pane-resize')); e.preventDefault(); }
  });
}

/** Segmented control html. */
export const seg = (name, options, value) => `<div class="seg" role="radiogroup" data-seg="${esc(name)}">${options.map(([v, label, ic, aria]) => `<button type="button" role="radio" aria-checked="${v === value}" ${aria ? `aria-label="${esc(aria)}"` : ''} class="${v === value ? 'on' : ''}" data-v="${esc(v)}">${ic ? icon(ic) : ''}<span>${esc(label)}</span></button>`).join('')}</div>`;
export function onSeg(root, name, fn) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest(`[data-seg="${name}"] [data-v]`); if (!b) return;
    b.parentElement.querySelectorAll('[data-v]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
    fn(b.dataset.v);
  });
}

// ---------------- edge fades: horizontal scrollers show where more content hides ----------------
const FADE_SEL = '.scroll-x, .tbl-wrap, .kpis, .map-chips, .strip, .dy-seg';
export function fadeOne(el) {
  const max = el.scrollWidth - el.clientWidth, more = max > 2;
  el.classList.toggle('fx-l', more && el.scrollLeft > 2);
  el.classList.toggle('fx-r', more && el.scrollLeft < max - 2);
}
export function initEdgeFades() {
  let raf = 0;
  const run = () => { // only scrollers that are on screen (not in a hidden tab), all measurements first, then all class changes (no read/write alternating)
    raf = 0;
    const els = [...document.querySelectorAll(FADE_SEL)].filter((e) => !e.closest('[hidden]'));
    const m = els.map((e) => { const max = e.scrollWidth - e.clientWidth, more = max > 2; return [more && e.scrollLeft > 2, more && e.scrollLeft < max - 2]; });
    els.forEach((e, i) => { e.classList.toggle('fx-l', m[i][0]); e.classList.toggle('fx-r', m[i][1]); });
  };
  const later = () => { if (!raf) raf = requestAnimationFrame(run); };
  document.addEventListener('scroll', (e) => { if (e.target instanceof Element && e.target.matches(FADE_SEL)) fadeOne(e.target); }, { capture: true, passive: true }); // passive: never holds up scrolling (P7)
  new MutationObserver(later).observe(document.getElementById('views') || document.body, { childList: true, subtree: true });
  addEventListener('resize', later);
  later();
}

// ---------------- phone: Settings from the gear (top right of every main screen); the amber dot shows only when something needs attention ----------------
/** The sync dot follows body[data-sync] (main.js), so headers never need re-rendering for it. */
export function meBtn() {
  return `<a class="me-btn only-phone" href="#/podesavanja" aria-label="${esc(t('nav.settings'))}">${icon('settings')}<i class="me-dot"></i></a>`;
}

// ---------------- pickers: custom on desktop (fine pointer), the phone's own picker elsewhere (restyled in CSS) ----------------
// The real <select> stays in the form (values, validation, keyboard); a button on top shows the choice and opens a menu.
function enhanceSelect(sel) {
  if (sel.closest('.csel') || sel.dataset.native != null || sel.multiple) return;
  const wrap = document.createElement('span'); wrap.className = 'csel';
  sel.parentNode.insertBefore(wrap, sel); wrap.append(sel);
  const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'csel-btn';
  const label = () => { const o = sel.options[sel.selectedIndex]; btn.innerHTML = `<span>${esc(o ? o.textContent : '')}</span>${icon('chevD')}`; };
  label(); wrap.append(btn); sel.tabIndex = -1;
  sel.addEventListener('change', label);
  btn.addEventListener('click', () => {
    const r = btn.getBoundingClientRect();
    menu([...sel.options].map((o) => ({ label: o.textContent, icon: o.selected ? 'check' : 'dot', disabled: o.disabled, onClick: () => { sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); sel.dispatchEvent(new Event('input', { bubbles: true })); btn.focus(); } })), { x: r.left, y: r.bottom + 4 });
  });
}
export function initPickers() {
  if (coarse()) return;
  let raf = 0;
  const run = () => { raf = 0; document.querySelectorAll('select').forEach(enhanceSelect); };
  new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(run); }).observe(document.body, { childList: true, subtree: true });
  run();
}
