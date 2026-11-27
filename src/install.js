// Install as an app (PWA): Android/desktop Chrome & Edge get the browser's install prompt; iPhone/iPad get
// "Share → Add to Home Screen" steps; in-app browsers (Instagram, Viber, WhatsApp…) are told to open Safari/Chrome.
let deferred = null;
const listeners = new Set();
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; listeners.forEach((f) => f()); });
addEventListener('appinstalled', () => { deferred = null; listeners.forEach((f) => f()); });

export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches || navigator.standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const canPromptInstall = () => !!deferred;
export const onInstallChange = (f) => { listeners.add(f); return () => listeners.delete(f); };
export function inAppBrowser() {
  const u = navigator.userAgent || '';
  if (/FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\/|Viber|Snapchat|MicroMessenger|TikTok|Twitter/i.test(u)) return true;
  if (/Android/i.test(u) && /; wv\)/.test(u)) return true;
  return isIOS() && /AppleWebKit/i.test(u) && !/Safari\//i.test(u) && !/CriOS|FxiOS|EdgiOS/i.test(u);
}
export async function promptInstall() {
  if (!deferred) return false;
  const d = deferred; deferred = null;
  d.prompt();
  const r = await d.userChoice.catch(() => null);
  listeners.forEach((f) => f());
  return r?.outcome === 'accepted';
}
