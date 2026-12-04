/* node tests/core.test.js — ядро тесттері (граф, қауіп моделі, H3, маршрут, WKT) */
'use strict';
const assert = require('assert');
const geo = require('../js/geo-core.js'), risk = require('../js/risk-model.js'), heat = require('../js/heatmap.js'), routing = require('../js/routing.js');
const demo = require('../data/kyzylorda-demo.json');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ✓ ' + m); };

console.log('Qauipsiz Jol — core tests');
const { G, P } = geo.buildGraph(demo);
ok(G.edges.length > 500, 'graph built (' + G.edges.length + ' edges)');
ok(G.nodeIdx.pts.length / G.lat.length > 0.95, 'graph is connected (' + G.nodeIdx.pts.length + '/' + G.lat.length + ')');
ok(P.schools.length >= 3 && P.safe.length >= 3, 'schools & safe places parsed');
const inc = geo.makeIncidents(G, P, 450);
ok(inc.every(i => i.synthetic === true), 'incidents labelled synthetic');
const inc2 = geo.makeIncidents(G, P, 450);
ok(JSON.stringify(inc) === JSON.stringify(inc2), 'incidents deterministic');
risk.compute(G, P, inc);
ok(G.edges.every(e => e.rd >= 0 && e.rd <= 100 && e.rn >= 0 && e.rn <= 100), 'scores within 0–100');
const avgD = G.edges.reduce((a, e) => a + e.rd, 0) / G.edges.length, avgN = G.edges.reduce((a, e) => a + e.rn, 0) / G.edges.length;
ok(avgN > avgD, 'evening risk higher than day (' + avgD.toFixed(1) + ' → ' + avgN.toFixed(1) + ')');
const cells = heat.build(G, inc);
const dist = m => { const c = { green: 0, yellow: 0, red: 0 }; for (const x of cells.values()) c[risk.level(x[m])]++; return c; };
console.log('    day:', dist('day'), 'evening:', dist('evening'), 'H3:', heat.usingH3());
ok(dist('evening').red > dist('day').red, 'evening has more red cells');
ok(dist('day').green > 0 && dist('evening').yellow > 0, 'all categories present');
const c0 = cells.values().next().value;
ok(heat.cellBoundary(c0.key).length >= 6, 'cell boundary polygon');
ok(c0.lightConfidence >= 0 && c0.lightConfidence <= 100, 'cell data confidence');
const home = P.schools[0], school = P.schools[P.schools.length - 1];
for (const ev of [false, true]) {
  const r = routing.localRoutes(G, home, school, ev);
  ok(r && r.short.m.len > 0 && r.safe.m.len > 0, (ev ? 'evening' : 'day') + ' routes built: short ' + Math.round(r.short.m.len) + ' m (idx ' + r.short.m.index + '), safe ' + Math.round(r.safe.m.len) + ' m (idx ' + r.safe.m.index + ')');
  ok(r.safe.m.index <= r.short.m.index, 'safe route index ≤ short route index');
  ok(r.safe.m.highLen <= r.short.m.highLen, 'safe route has ≤ high-risk metres');
  const ext = routing.evalLine(G, r.short.coords, ev);
  ok(Math.abs(ext.len - r.short.m.len) < 5 && Math.abs(ext.index - r.short.m.index) <= 6, 'line evaluation matches edge evaluation (' + ext.index + ' vs ' + r.short.m.index + ')');
  const ch = routing.choose([r.short, r.safe]);
  ok(ch.short === r.short, 'choose(): shortest picked');
  const cmp = routing.compare(ch.short, ch.safe);
  ok(typeof cmp.extra === 'number', 'compare(): extra ' + cmp.extra + ' m, riskDiff ' + cmp.riskDiff);
}
ok(JSON.stringify(routing.parseWKT('LINESTRING(82.930722 54.943655 9200, 82.930815 54.943650 9220)')) === JSON.stringify([[54.943655, 82.930722], [54.94365, 82.930815]]), 'parseWKT (2GIS format lon lat alt → [lat, lon])');
console.log('\n' + pass + ' passed');
