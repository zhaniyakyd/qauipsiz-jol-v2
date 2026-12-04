/* POST /api/route — 2GIS Routing API арқылы ЖАЯУ маршрут баламаларын алады (кілт серверде).
   Ресми құжат: POST https://routing.api.2gis.com/routing/7.0.0/global?key=...
   { points:[{type:'walking', lat, lon}, ...], transport:'walking', alternative:N, output:'detailed' }
   Геометрия: result[].maneuvers[].outcoming_path.geometry[].selection (WKT LINESTRING). */
'use strict';
const { parseWKT } = require('../js/routing.js');
const { BBOX } = require('../js/geo-core.js');

function readBody(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  return new Promise((resolve, reject) => {
    let s = ''; req.on('data', c => { s += c; if (s.length > 4000) reject(new Error('too large')); });
    req.on('end', () => { try { resolve(JSON.parse(s || '{}')); } catch (e) { reject(e); } }); req.on('error', reject);
  });
}
const okPt = p => p && isFinite(p.lat) && isFinite(p.lon) && p.lat > BBOX[0] - 0.2 && p.lat < BBOX[2] + 0.2 && p.lon > BBOX[1] - 0.2 && p.lon < BBOX[3] + 0.2;

function extract(item) {
  const coords = [];
  const mans = item.maneuvers ? (Array.isArray(item.maneuvers) ? item.maneuvers : Object.values(item.maneuvers)) : [];
  for (const m of mans) {
    const op = m && m.outcoming_path; if (!op || !op.geometry) continue;
    const segs = Array.isArray(op.geometry) ? op.geometry : Object.values(op.geometry);
    for (const s of segs) for (const c of parseWKT(s.selection)) {
      const last = coords[coords.length - 1];
      if (!last || last[0] !== c[0] || last[1] !== c[1]) coords.push(c);
    }
  }
  return { coords, distance: item.total_distance, duration: item.total_duration };
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  const key = process.env.DGIS_ROUTING_KEY;
  if (!key) { res.statusCode = 501; return res.end(JSON.stringify({ error: 'routing_not_configured' })); }
  if (req.method !== 'POST') { res.statusCode = 405; return res.end(JSON.stringify({ error: 'POST only' })); }
  let body;
  try { body = await readBody(req); } catch (e) { res.statusCode = 400; return res.end(JSON.stringify({ error: 'bad_json' })); }
  if (!okPt(body.from) || !okPt(body.to)) { res.statusCode = 400; return res.end(JSON.stringify({ error: 'points_outside_kyzylorda' })); }
  const payload = {
    points: [{ type: 'walking', lat: +body.from.lat, lon: +body.from.lon }, { type: 'walking', lat: +body.to.lat, lon: +body.to.lon }],
    transport: 'walking', alternative: 2, output: 'detailed', locale: 'ru'
  };
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetch('https://routing.api.2gis.com/routing/7.0.0/global?key=' + encodeURIComponent(key), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: ctl.signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !Array.isArray(j.result)) { res.statusCode = 502; return res.end(JSON.stringify({ error: 'routing_failed', status: r.status, message: j.message || j.status || null })); }
    const routes = j.result.map(extract).filter(x => x.coords.length > 1);
    res.statusCode = 200; res.end(JSON.stringify({ routes }));
  } catch (e) {
    res.statusCode = 502; res.end(JSON.stringify({ error: 'routing_unreachable' }));
  } finally { clearTimeout(tm); }
};
module.exports.extract = extract;
