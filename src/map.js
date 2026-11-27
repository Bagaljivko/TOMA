// Leaflet (vendored, works offline) is loaded only when a map is first shown. Tiles: OpenStreetMap (online only).
let p = null;
export function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  p = p || new Promise((resolve, reject) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = 'vendor/leaflet/leaflet.css';
    document.head.append(css);
    const s = document.createElement('script');
    s.src = 'vendor/leaflet/leaflet.js';
    s.onload = () => resolve(window.L);
    s.onerror = () => { p = null; reject(new Error('leaflet')); };
    document.head.append(s);
  });
  return p;
}
