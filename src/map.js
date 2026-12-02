// Leaflet (vendored, works offline) is loaded only when a map is first shown.
// Base map: MapLibre vector tiles from OpenFreeMap in TOMA's own style — labels always in Serbian Latin (see mapstyle.js).
// MapLibre (~1 MB, cached for offline) loads after the map and its pins are already on screen, so it never delays the screen.
import { mapStyle, ATTRIBUTION } from './mapstyle.js';

const loadScript = (src) => new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = src; s.onload = resolve; s.onerror = () => reject(new Error(src)); document.head.append(s); });
const loadCss = (href) => { if (document.querySelector(`link[href="${href}"]`)) return; const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.append(l); };

let pL = null, pGL = null;
export function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  pL = pL || (loadCss('vendor/leaflet/leaflet.css'), loadScript('vendor/leaflet/leaflet.js').then(() => window.L, (e) => { pL = null; throw e; }));
  return pL;
}
function loadGL() {
  if (window.maplibregl && window.L?.maplibreGL) return Promise.resolve();
  pGL = pGL || (loadCss('vendor/maplibre/maplibre-gl.css'), loadScript('vendor/maplibre/maplibre-gl.js').then(() => loadScript('vendor/maplibre/leaflet-maplibre-gl.js')).catch((e) => { pGL = null; throw e; }));
  return pGL;
}
/** Warm-up (speed): after start-up, while the phone is idle, fetch and compile the map libraries so the first visit to Rute / Podaci › Mesta does not stall for a second.
 *  Skipped on a data-saver connection; never while a map is already open. */
export function warmMap() {
  if (navigator.webdriver || navigator.connection?.saveData || (window.L && window.maplibregl)) return; // automated browsers keep their own, deterministic loading
  const idle = (f, ms) => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: ms }) : setTimeout(f, 1000));
  setTimeout(() => idle(() => { if (document.hidden) return; loadLeaflet().then(() => new Promise((r) => idle(r, 4000))).then(loadGL).catch(() => {}); }, 8000), 5000);
}
const isDark = () => document.documentElement.classList.contains('is-dark');

/** Adds the Serbian-Latin base map under the existing Leaflet layers. Resolves to the layer, or null when WebGL/MapLibre is unavailable
 *  (then the map simply shows routes and pins on a plain background — never a Cyrillic fallback). */
export async function addBaseMap(map) {
  try {
    await loadGL();
    let dark = isDark();
    const layer = window.L.maplibreGL({ style: mapStyle(dark), attributionControl: { customAttribution: ATTRIBUTION }, interactive: false }).addTo(map);
    const gl = layer.getMaplibreMap();
    gl.on('error', () => {}); // offline / tile hiccups: keep quiet, the routes stay visible
    // follow the app theme (light / dark) without reloading the map
    new MutationObserver(() => { if (isDark() !== dark) { dark = isDark(); gl.setStyle(mapStyle(dark)); } }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    map.getContainer().classList.add('has-basemap');
    return layer;
  } catch { return null; }
}
