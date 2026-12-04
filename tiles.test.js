/* OpenFreeMap векторлық тайл декодері: жасанды MVT тайлдарымен (geojson-vt + vt-pbf) */
'use strict';
const assert = require('assert');
const geojsonvt = require('geojson-vt'), vtpbf = require('vt-pbf');
const T = require('../js/vector-tiles.js'), geo = require('../js/geo-core.js');
const feats = [], pois = [], lat0 = 44.83, lon0 = 65.48;
for (let i = 0; i < 20; i++) {
  feats.push({ type: 'Feature', properties: { class: i % 3 ? 'minor' : 'primary', subclass: i % 3 ? 'residential' : '' }, geometry: { type: 'LineString', coordinates: Array.from({ length: 20 }, (_, j) => [lon0 + j * 0.0013, lat0 + i * 0.0009]) } });
  feats.push({ type: 'Feature', properties: { class: i % 4 ? 'path' : 'secondary', subclass: i % 4 ? 'footway' : '' }, geometry: { type: 'LineString', coordinates: Array.from({ length: 20 }, (_, j) => [lon0 + i * 0.0013, lat0 + j * 0.0009]) } });
}
for (let k = 0; k < 4; k++) pois.push({ type: 'Feature', properties: { class: 'school', subclass: 'school', name: 'Мектеп ' + k }, geometry: { type: 'Point', coordinates: [lon0 + k * 0.004, lat0 + k * 0.003] } });
const idx = { transportation: geojsonvt({ type: 'FeatureCollection', features: feats }, { maxZoom: 14, indexMaxZoom: 14, buffer: 64, tolerance: 0 }), poi: geojsonvt({ type: 'FeatureCollection', features: pois }, { maxZoom: 14, indexMaxZoom: 14 }) };
global.fetch = async url => {
  if (url === 'https://tiles.openfreemap.org/planet') return { ok: true, json: async () => ({ tiles: ['https://t/{z}/{x}/{y}.pbf'], maxzoom: 14 }) };
  const m = url.match(/(\d+)\/(\d+)\/(\d+)\.pbf/); const layers = {};
  for (const k in idx) { const tl = idx[k].getTile(+m[1], +m[2], +m[3]); if (tl) layers[k] = tl; }
  if (!Object.keys(layers).length) return { ok: false, status: 204 };
  const buf = vtpbf.fromGeojsonVt(layers, { version: 2 });
  return { ok: true, status: 200, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
};
(async () => {
  const r = await T.loadFromTiles(geo.BBOX);
  const { G, P } = geo.buildGraph(r);
  assert.ok(G.edges.length > 500, 'edges');
  assert.strictEqual(G.nodeIdx.pts.length, G.lat.length, 'graph connected across tile borders');
  assert.strictEqual(P.schools.length, 4, 'schools');
  console.log('tiles: ' + G.edges.length + ' edges, connected ' + G.nodeIdx.pts.length + '/' + G.lat.length + ', ' + P.schools.length + ' schools ✓');
})().catch(e => { console.error(e); process.exit(1); });
