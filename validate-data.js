/* node scripts/validate-data.js [файл] — Қызылорда деректер файлын тексереді (схема, көше саны, координаталар, граф байланысы). */
'use strict';
const fs = require('fs'), path = require('path');
const loader = require('../js/data-loader.js'), geo = require('../js/geo-core.js');
const files = process.argv[2] ? [process.argv[2]] : ['data/kyzylorda.json', 'data/kyzylorda-demo.json'].map(f => path.join(__dirname, '..', f)).filter(f => fs.existsSync(f));
let bad = 0;
for (const f of files) {
  try {
    const j = loader.normalize(JSON.parse(fs.readFileSync(f, 'utf8')));
    const v = loader.validate(j, 50);
    const { G, P } = geo.buildGraph(j);
    console.log('✓', path.basename(f), '—', v.ways, 'streets,', G.edges.length, 'edges, connected', Math.round(100 * G.nodeIdx.pts.length / G.lat.length) + '%,', P.schools.length, 'schools,', P.safe.length, 'safe places', j.meta && j.meta.synthetic ? '(SYNTHETIC)' : '');
  } catch (e) { bad++; console.error('✗', path.basename(f), '—', e.message); }
}
process.exit(bad ? 1 : 0);
