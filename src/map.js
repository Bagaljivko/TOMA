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
