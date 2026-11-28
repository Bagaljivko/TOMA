// Base map style (MapLibre, OpenMapTiles schema via OpenFreeMap — free, no key).
// Mastilo colours for light and dark. Labels are ALWAYS Serbian Latin, never Cyrillic:
// name:sr-Latn (proper Serbian Latin, č ć š ž đ) → name:latin (automatic Latin) → name_en. The plain `name` (often Cyrillic in Serbia) is never used.
export const TILEJSON = 'https://tiles.openfreemap.org/planet';
export const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
export const ATTRIBUTION = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>';
export const LATIN_NAME = ['coalesce', ['get', 'name:sr-Latn'], ['get', 'name:latin'], ['get', 'name_en'], ''];

const C = {
  light: { bg: '#F2F1EE', water: '#D3DCE1', green: '#E2E7DA', urban: '#EBE9E4', building: '#E0DED8', border: '#B9B7B0', road: '#FFFFFF', casing: '#D9D6CF', major: '#FFFFFF', majorCasing: '#CFCBC2', rail: '#C9C6BF', text: '#3D3D3A', text2: '#6E6E69', halo: '#F2F1EE' },
  dark: { bg: '#111113', water: '#18212A', green: '#141815', urban: '#151517', building: '#1C1C1F', border: '#3A3A40', road: '#26262A', casing: '#1A1A1D', major: '#36363C', majorCasing: '#1A1A1D', rail: '#2C2C31', text: '#D6D6D1', text2: '#9A9A94', halo: '#111113' },
};
const zw = (pairs) => ['interpolate', ['exponential', 1.5], ['zoom'], ...pairs.flat()];

export function mapStyle(dark = false) {
  const k = dark ? C.dark : C.light, src = 'omt';
  const roads = (classes) => ['match', ['get', 'class'], classes, true, false];
  const label = (extra = {}) => ({ 'text-field': LATIN_NAME, 'text-font': ['Noto Sans Regular'], ...extra });
  return {
    version: 8,
    name: dark ? 'TOMA Mastilo dark' : 'TOMA Mastilo',
    glyphs: GLYPHS,
    sources: { [src]: { type: 'vector', url: TILEJSON } },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': k.bg } },
      { id: 'urban', type: 'fill', source: src, 'source-layer': 'landuse', filter: ['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'neighbourhood', 'commercial', 'industrial', 'retail']]], paint: { 'fill-color': k.urban } },
      { id: 'green', type: 'fill', source: src, 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass', 'farmland', 'scrub']]], paint: { 'fill-color': k.green, 'fill-opacity': 0.7 } },
      { id: 'park', type: 'fill', source: src, 'source-layer': 'park', paint: { 'fill-color': k.green } },
      { id: 'water', type: 'fill', source: src, 'source-layer': 'water', paint: { 'fill-color': k.water } },
      { id: 'waterway', type: 'line', source: src, 'source-layer': 'waterway', paint: { 'line-color': k.water, 'line-width': zw([[8, 0.5], [14, 2]]) } },
      { id: 'building', type: 'fill', source: src, 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': k.building } },
      { id: 'border', type: 'line', source: src, 'source-layer': 'boundary', filter: ['all', ['<=', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': k.border, 'line-width': 1.2, 'line-dasharray': [3, 2] } },
      { id: 'rail', type: 'line', source: src, 'source-layer': 'transportation', minzoom: 11, filter: roads(['rail']), paint: { 'line-color': k.rail, 'line-width': 1, 'line-dasharray': [4, 3] } },
      { id: 'road-minor-casing', type: 'line', source: src, 'source-layer': 'transportation', minzoom: 12, filter: roads(['minor', 'service', 'tertiary']), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': k.casing, 'line-width': zw([[12, 1.2], [16, 9]]) } },
      { id: 'road-minor', type: 'line', source: src, 'source-layer': 'transportation', minzoom: 12, filter: roads(['minor', 'service', 'tertiary']), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': k.road, 'line-width': zw([[12, 0.6], [16, 7]]) } },
      { id: 'road-major-casing', type: 'line', source: src, 'source-layer': 'transportation', minzoom: 6, filter: roads(['motorway', 'trunk', 'primary', 'secondary']), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': k.majorCasing, 'line-width': zw([[6, 1], [10, 2.6], [16, 14]]) } },
      { id: 'road-major', type: 'line', source: src, 'source-layer': 'transportation', minzoom: 6, filter: roads(['motorway', 'trunk', 'primary', 'secondary']), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': k.major, 'line-width': zw([[6, 0.5], [10, 1.6], [16, 11]]) } },
      { id: 'road-label', type: 'symbol', source: src, 'source-layer': 'transportation_name', minzoom: 13, layout: label({ 'symbol-placement': 'line', 'text-size': zw([[13, 10.5], [17, 13]]) }), paint: { 'text-color': k.text2, 'text-halo-color': k.halo, 'text-halo-width': 1.4 } },
      { id: 'water-label', type: 'symbol', source: src, 'source-layer': 'water_name', minzoom: 9, layout: label({ 'text-font': ['Noto Sans Italic'], 'text-size': 11.5 }), paint: { 'text-color': dark ? '#6F8796' : '#5F7A8A', 'text-halo-color': k.halo, 'text-halo-width': 1.2 } },
      { id: 'place-minor', type: 'symbol', source: src, 'source-layer': 'place', minzoom: 11, filter: ['in', ['get', 'class'], ['literal', ['village', 'suburb', 'neighbourhood', 'hamlet', 'quarter']]], layout: label({ 'text-size': zw([[11, 11], [15, 13]]) }), paint: { 'text-color': k.text2, 'text-halo-color': k.halo, 'text-halo-width': 1.4 } },
      { id: 'place-town', type: 'symbol', source: src, 'source-layer': 'place', minzoom: 7, filter: ['==', ['get', 'class'], 'town'], layout: label({ 'text-size': zw([[7, 11], [13, 15]]) }), paint: { 'text-color': k.text, 'text-halo-color': k.halo, 'text-halo-width': 1.5 } },
      { id: 'place-city', type: 'symbol', source: src, 'source-layer': 'place', minzoom: 4, filter: ['==', ['get', 'class'], 'city'], layout: label({ 'text-font': ['Noto Sans Bold'], 'text-size': zw([[4, 11], [12, 18]]) }), paint: { 'text-color': k.text, 'text-halo-color': k.halo, 'text-halo-width': 1.6 } },
    ],
  };
}
