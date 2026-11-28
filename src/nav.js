// "Navigacija" (plan 5.1): open a stop, hotel or place in the driver's maps app, by its pin (exact corner, not address text).
//  • Android: the standard geo: link → the phone opens its default maps app or asks which one.
//  • iPhone: iOS has no such chooser → TOMA asks once (Apple Mape / Google Maps / Waze) and remembers the choice.
//  • Desktop: Google Maps in a new tab (Waze in the menu).
import { local } from './store.js';

export const APPS = ['google', 'waze', 'apple'];

/** Map links for one point. */
export function navLinks({ lat, lng, name = '' }) {
  const ll = `${lat},${lng}`, n = encodeURIComponent(name);
  return {
    geo: `geo:${ll}?q=${ll}(${n})`,
    google: `https://www.google.com/maps/dir/?api=1&destination=${ll}`,
    waze: `https://waze.com/ul?ll=${ll}&navigate=yes`,
    apple: `https://maps.apple.com/?daddr=${ll}${name ? `&q=${n}` : ''}`,
  };
}

/** 'android' | 'ios' | 'desktop' (iPad with a desktop browser string counts as iOS). */
export function platform(nav = typeof navigator !== 'undefined' ? navigator : {}) {
  const ua = nav.userAgent || '';
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && (nav.maxTouchPoints || 0) > 1)) return 'ios';
  return 'desktop';
}

/** Address text to paste into a message. */
export const addressText = (p) => [p.name, p.address, p.city].filter(Boolean).join(', ') || `${p.lat}, ${p.lng}`;

export const navApp = () => local.get('nav-app', ''); // '' = ask (iPhone) / phone decides (Android)
export const setNavApp = (v) => (v ? local.set('nav-app', v) : local.del('nav-app'));

/** Opens a URL — new tab for web links on desktop. Tests watch through window.__tomaNavSpy. */
export function go(url, newTab = false) {
  if (typeof window !== 'undefined' && window.__tomaNavSpy) return window.__tomaNavSpy(url);
  if (newTab) window.open(url, '_blank', 'noopener'); else location.href = url;
}

/**
 * The one "Navigacija" action. `choose()` asks on iPhone (resolves to { app, remember } or null).
 * Returns the URL it opened (or null).
 */
export async function openNav(p, { choose, os = platform() } = {}) {
  const L = navLinks(p), saved = navApp();
  if (os === 'android' && !saved) { go(L.geo); return L.geo; }
  if (os === 'desktop') { const url = L[saved && saved !== 'apple' ? saved : 'google']; go(url, true); return url; }
  let app = saved;
  if (!app && os === 'ios') { const c = await choose?.(); if (!c) return null; app = c.app; if (c.remember) setNavApp(app); }
  const url = L[app] || L.google;
  go(url);
  return url;
}
