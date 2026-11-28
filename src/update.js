// Manual "check for updates" (Settings). → 'updating' | 'latest' | 'offline' | 'unsupported'
export async function checkForUpdate() {
  if (!('serviceWorker' in navigator)) return 'unsupported';
  if (navigator.onLine === false) return 'offline';
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return 'unsupported';
  if (!reg.waiting) {
    try { await reg.update(); } catch { return 'offline'; }
    const w = reg.installing;
    if (w) await new Promise((res) => { const done = () => { if (w.state !== 'installing') { w.removeEventListener('statechange', done); res(); } }; w.addEventListener('statechange', done); setTimeout(res, 60000); });
  }
  const w = reg.waiting;
  if (!w) return navigator.serviceWorker.controller && reg.active ? 'latest' : 'unsupported';
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  w.postMessage('SKIP_WAITING');
  setTimeout(() => location.reload(), 3000); // never stuck on "loading the new version"
  return 'updating';
}
