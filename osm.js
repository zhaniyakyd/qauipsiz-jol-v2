/* GET /api/osm — Overpass сұранысын СЕРВЕРДЕН жібереді (пайдаланушы желісі Overpass-ты бұғаттаса да жұмыс істейді).
   Жауап ықшам форматта (qj1) және Vercel CDN-де 1 тәулік кэштеледі. */
'use strict';
const loader = require('../js/data-loader.js');

const MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

async function overpass(q) {
  let last;
  for (const u of MIRRORS) {
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 25000);
    try {
      const r = await fetch(u, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'QauipsizJol/1.0 (hackathon prototype)' }, signal: ctl.signal });
      if (!r.ok) throw new Error(u + ' HTTP ' + r.status);
      const j = await r.json();
      if (!Array.isArray(j.elements)) throw new Error(u + ' bad JSON');
      return j;
    } catch (e) { last = e; } finally { clearTimeout(tm); }
  }
  throw last;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') { res.statusCode = 405; return res.end(JSON.stringify({ error: 'GET only' })); }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const [roads, poi] = await Promise.all([overpass(loader.Q_ROADS), overpass(loader.Q_POI).catch(() => ({ elements: [] }))]);
    const osm = { elements: roads.elements.concat(poi.elements) };
    loader.validate(osm, 50);
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    res.statusCode = 200;
    res.end(JSON.stringify(loader.compact(osm)));
  } catch (e) {
    res.statusCode = 502;
    res.end(JSON.stringify({ error: 'overpass_unavailable', detail: String(e && e.message || e).slice(0, 200) }));
  }
};
