/* Барлық тілде бірдей кілттер бар ма + HTML/JS қолданатын кілттер сөздікте бар ма */
'use strict';
const fs = require('fs'), path = require('path');
global.localStorage = { getItem: () => null, setItem: () => {} };
const I = require('../js/language.js');
const kk = Object.keys(I.D.kk), errs = [];
for (const l of ['ru', 'en']) { for (const k of kk) if (!(k in I.D[l])) errs.push(l + ' missing ' + k); for (const k of Object.keys(I.D[l])) if (!(k in I.D.kk)) errs.push('kk missing ' + k); }
const src = ['index.html', 'dispatcher.html', 'js/app.js', 'js/dispatcher.js', 'js/companion.js', 'js/watch.js', 'js/sos.js', 'js/routing.js', 'js/heatmap.js', 'js/risk-model.js'].map(f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).join('\n');
const used = new Set();
for (const m of src.matchAll(/data-i18n(?:-ph|-title)?="([a-z0-9_]+)"/g)) used.add(m[1]);
for (const m of src.matchAll(/\bt\('([a-z0-9_]+)'/g)) used.add(m[1]);
for (const m of src.matchAll(/'(r_[a-z_]+|w_[a-z_]+)'/g)) used.add(m[1]);
for (const k of used) if (!k.endsWith('_') && !(k in I.D.kk)) errs.push('used but undefined: ' + k);
// динамикалық кілттер
for (const p of ['src_local', 'src_server', 'src_overpass', 'src_tiles', 'src_demo', 'rt_supabase', 'rt_demo', 'rt_local', 'lvl_green', 'lvl_yellow', 'lvl_red', 'lvl_none', 't_SOS', 't_SECRET_SOS', 't_NO_RESPONSE_SOS', 't_ZONE', 't_STRESS', 't_CANCEL', 't_THREAT', 'inc_vandalism', 'inc_dogs', 'inc_robbery_attempt', 'inc_fight', 'inc_suspicious', 'inc_theft']) if (!(p in I.D.kk)) errs.push('dynamic missing ' + p);
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
console.log('i18n: ' + kk.length + ' keys × 3 languages, ' + used.size + ' used keys — all present ✓');
