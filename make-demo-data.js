/* node scripts/make-demo-data.js
   data/kyzylorda-demo.json жасайды: Қызылорда орталығы маңындағы ДЕТЕРМИНИСТІК СИНТЕТИКАЛЫҚ демо-қала.
   Бұл нақты көшелер ЕМЕС. Нақты деректер жоқ кезде қосымша бос қалмауы үшін ғана қолданылады. */
'use strict';
const fs = require('fs'), path = require('path');
const geo = require('../js/geo-core.js');
const r = geo.mulberry32(77);
const C = geo.CENTER, N = 34, STEP = 130; // 34×34 тор, ~130 м
const dLat = STEP / geo.KY, dLon = STEP / geo.KX;
const lat0 = C.lat - (N / 2) * dLat, lon0 = C.lon - (N / 2) * dLon;
const els = []; let id = 1;
const nid = {};
const node = (i, j) => { const k = i + ',' + j; if (!nid[k]) nid[k] = { id: id++, lat: lat0 + i * dLat + (r() - 0.5) * dLat * 0.25, lon: lon0 + j * dLon + (r() - 0.5) * dLon * 0.25 }; return nid[k]; };
for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) node(i, j);
const typeOf = (k, horiz) => (k % 8 === 0 ? 'primary' : k % 4 === 0 ? 'secondary' : k % 3 === 0 ? 'tertiary' : (horiz ? 'residential' : (k % 5 === 1 ? 'service' : 'residential')));
const addWay = (pts, hw, extra) => { els.push({ type: 'way', id: id++, nodes: pts.map(p => p.id), geometry: pts.map(p => ({ lat: p.lat, lon: p.lon })), tags: Object.assign({ highway: hw }, extra || {}) }); };
for (let i = 0; i < N; i++) {
  const hw = typeOf(i, true); const pts = [];
  for (let j = 0; j < N; j++) pts.push(node(i, j));
  addWay(pts, hw, hw === 'primary' || hw === 'secondary' ? { lit: 'yes', name: 'Демо көшесі ' + (i + 1) } : (r() < 0.25 ? { lit: 'no' } : {}));
}
for (let j = 0; j < N; j++) {
  const hw = typeOf(j + 2, false);
  // Кейбір вертикаль көшелер үзік (аулалар), олардың орнына жаяу жолдар
  let pts = [];
  for (let i = 0; i < N; i++) {
    if (hw === 'service' && r() < 0.15) { if (pts.length > 1) addWay(pts, hw); pts = []; continue; }
    pts.push(node(i, j));
  }
  if (pts.length > 1) addWay(pts, hw, hw === 'primary' ? { lit: 'yes' } : {});
}
// Диагональ жаяу жолдар (саябақтар, аулалар арқылы)
for (let k = 0; k < 40; k++) {
  const i = 1 + Math.floor(r() * (N - 3)), j = 1 + Math.floor(r() * (N - 3));
  addWay([node(i, j), node(i + 1, j + 1)], r() < 0.5 ? 'footway' : 'path', r() < 0.3 ? { lit: 'no' } : {});
}
const pt = (i, j) => { const a = node(i, j), b = node(Math.min(i + 1, N - 1), Math.min(j + 1, N - 1)); return { lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2 }; };
const addNode = (p, tags) => els.push({ type: 'node', id: id++, lat: p.lat, lon: p.lon, tags });
for (let k = 0; k < 9; k++) addNode(pt(3 + Math.floor(r() * (N - 6)), 3 + Math.floor(r() * (N - 6))), { amenity: 'school', name: 'Демо мектеп №' + (k + 1) });
for (let k = 0; k < 30; k++) addNode(pt(Math.floor(r() * (N - 1)), Math.floor(r() * (N - 1))), { shop: r() < 0.6 ? 'convenience' : 'supermarket', name: 'Демо дүкен ' + (k + 1) });
for (let k = 0; k < 8; k++) addNode(pt(Math.floor(r() * (N - 1)), Math.floor(r() * (N - 1))), { amenity: 'pharmacy', name: 'Демо дәріхана ' + (k + 1) });
addNode(pt(N / 2, N / 2), { amenity: 'police', name: 'Демо полиция бекеті' });
for (let k = 0; k < 14; k++) addNode(pt(Math.floor(r() * (N - 1)), Math.floor(r() * (N - 1))), { shop: 'alcohol' });
for (let k = 0; k < 6; k++) { const p = pt(Math.floor(r() * (N - 1)), Math.floor(r() * (N - 1))); els.push({ type: 'way', id: id++, geometry: [p, { lat: p.lat + dLat / 2, lon: p.lon }, { lat: p.lat + dLat / 2, lon: p.lon + dLon / 2 }, p], tags: { landuse: 'construction' } }); }
for (let k = 0; k < 6; k++) { const p = pt(Math.floor(r() * (N - 1)), Math.floor(r() * (N - 1))); els.push({ type: 'way', id: id++, geometry: [p, { lat: p.lat + dLat / 2, lon: p.lon }, { lat: p.lat + dLat / 2, lon: p.lon + dLon / 2 }, p], tags: { landuse: 'garages' } }); }
// Шамдар тек басты көшелерде
for (const w of els.filter(e => e.type === 'way' && e.tags.lit === 'yes')) for (let q = 0; q < w.geometry.length; q += 2) addNode(w.geometry[q], { highway: 'street_lamp' });
const out = { meta: { synthetic: true, generator: 'scripts/make-demo-data.js', note: 'SYNTHETIC demo city near Kyzylorda centre. Not real streets, lighting or places.' }, elements: els };
fs.writeFileSync(path.join(__dirname, '..', 'data', 'kyzylorda-demo.json'), JSON.stringify(out));
console.log('data/kyzylorda-demo.json:', els.length, 'elements');
