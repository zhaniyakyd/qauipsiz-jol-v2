/* Qauipsiz Jol — data-loader: сенімді деректер стратегиясы.
   Ретімен: 1) data/kyzylorda.json (нақты OSM экспорты)  2) /api/osm (Vercel сервері арқылы Overpass)
            3) Overpass тікелей  4) OpenFreeMap векторлық тайлдары  5) data/kyzylorda-demo.json (СИНТЕТИКА)
   Әр дереккөз тексеріледі (схема, көше саны, координаталар). Ешқашан шексіз күтпейді. */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const geo = isNode ? require('./geo-core.js') : root.QJ.geo;
  const BBOX = geo.BBOX;
  const BB = BBOX.join(',');

  const Q_ROADS = `[out:json][timeout:90];way["highway"~"^(primary|secondary|tertiary|unclassified|residential|living_street|pedestrian|footway|path|service|steps|cycleway|primary_link|secondary_link|tertiary_link)$"](${BB});out geom;`;
  const Q_POI = `[out:json][timeout:60];(node["highway"="street_lamp"](${BB});nw["amenity"~"^(school|bar|pub|nightclub|pharmacy|police|hospital|clinic|fuel)$"](${BB});nw["shop"~"^(alcohol|beverages|supermarket|convenience|mall)$"](${BB});way["landuse"~"^(construction|garages|brownfield)$"](${BB});way["building"~"^(construction|garages)$"](${BB}););out geom;`;

  /* Ықшам формат (api/osm қайтарады): { v:'qj1', w:[[highway, lit, name, [lat*1e5, lon*1e5, ...]]], p:[[tagsObj, lat*1e5, lon*1e5]] }
     Түйін ID-лері координатадан шығарылады (OSM-да ортақ түйіндердің координатасы бірдей). */
  function expandCompact(c) {
    const els = []; let wid = 1;
    for (const w of c.w || []) {
      const g = w[3], nodes = [], geom = [];
      for (let i = 0; i + 1 < g.length; i += 2) { nodes.push('c' + g[i] + '_' + g[i + 1]); geom.push({ lat: g[i] / 1e5, lon: g[i + 1] / 1e5 }); }
      const tags = { highway: w[0] }; if (w[1]) tags.lit = w[1]; if (w[2]) tags.name = w[2];
      els.push({ type: 'way', id: wid++, nodes, geometry: geom, tags });
    }
    for (const p of c.p || []) els.push({ type: 'node', id: 'p' + (wid++), lat: p[1] / 1e5, lon: p[2] / 1e5, tags: p[0] });
    return { elements: els };
  }
  function compact(osm) {
    const out = { v: 'qj1', w: [], p: [] };
    for (const el of osm.elements || []) {
      const t = el.tags || {};
      if (el.type === 'way' && t.highway && Array.isArray(el.geometry)) {
        const g = []; for (const q of el.geometry) if (q) g.push(Math.round(q.lat * 1e5), Math.round(q.lon * 1e5));
        out.w.push([t.highway, t.lit || '', t.name || '', g]);
      } else {
        let lat = el.lat, lon = el.lon;
        if (lat == null && Array.isArray(el.geometry) && el.geometry.length) { const gg = el.geometry.filter(Boolean); lat = gg.reduce((a, q) => a + q.lat, 0) / gg.length; lon = gg.reduce((a, q) => a + q.lon, 0) / gg.length; }
        if (lat == null) continue;
        const keep = {}; for (const k of ['highway', 'amenity', 'shop', 'landuse', 'building', 'name', 'name:kk', 'name:ru']) if (t[k]) keep[k] = t[k];
        out.p.push([keep, Math.round(lat * 1e5), Math.round(lon * 1e5)]);
      }
    }
    return out;
  }

  function normalize(j) {
    if (!j || typeof j !== 'object') throw new Error('not an object');
    if (j.v === 'qj1') return expandCompact(j);
    if (!Array.isArray(j.elements)) throw new Error('no "elements" array');
    return j;
  }
  /* Схеманы тексеру: көше саны және координаталар Қызылорда аймағында ма */
  function validate(j, minWays) {
    const els = j.elements;
    const ways = els.filter(e => e.type === 'way' && e.tags && e.tags.highway && Array.isArray(e.geometry));
    if (ways.length < (minWays || 50)) throw new Error('too few streets: ' + ways.length);
    const [s, w, n, e] = BBOX, pad = 0.15;
    let inside = 0, total = 0;
    for (const wy of ways.slice(0, 400)) for (const g of wy.geometry) { if (!g) continue; total++; if (g.lat > s - pad && g.lat < n + pad && g.lon > w - pad && g.lon < e + pad) inside++; }
    if (!total || inside / total < 0.8) throw new Error('coordinates are not in Kyzylorda');
    return { ways: ways.length, elements: els.length };
  }

  async function fetchJSON(url, opt, ms) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const tm = setTimeout(() => ctl && ctl.abort(), ms || 20000);
    try {
      const r = await fetch(url, Object.assign({ signal: ctl && ctl.signal }, opt || {}));
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const txt = await r.text();
      try { return JSON.parse(txt); } catch (e) { throw new Error('invalid JSON'); }
    } catch (e) { if (e.name === 'AbortError') throw new Error('timeout'); throw e; }
    finally { clearTimeout(tm); }
  }
  async function overpass(q, ms) {
    const mirrors = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
    let last;
    for (const u of mirrors) {
      try { return await fetchJSON(u, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }, ms); }
      catch (e) { last = e; }
    }
    throw last;
  }

  /* opts: { onStatus(text), config, useServer } -> { data, source, synthetic, log } */
  async function load(opts) {
    opts = opts || {};
    const log = [];
    const status = k => opts.onStatus && opts.onStatus(k);
    const attempt = async (source, fn, min) => {
      status(source);
      try { const j = normalize(await fn()); const v = validate(j, min); log.push({ source, ok: true, info: v.ways + ' streets' }); return j; }
      catch (e) { log.push({ source, ok: false, info: e.message }); return null; }
    };
    let j;
    if ((j = await attempt('local', () => fetchJSON('data/kyzylorda.json', { cache: 'no-store' }, 8000))))
      return { data: j, source: 'local', synthetic: false, log };
    if (opts.useServer !== false && (j = await attempt('server', () => fetchJSON('/api/osm', {}, 45000))))
      return { data: j, source: 'server', synthetic: false, log };
    if ((j = await attempt('overpass', async () => {
      const roads = await overpass(Q_ROADS, 25000);
      let poi = { elements: [] }; try { poi = await overpass(Q_POI, 20000); } catch (e) {}
      return { elements: roads.elements.concat(poi.elements || []) };
    })))
      return { data: j, source: 'overpass', synthetic: false, log };
    if (root.QJ && root.QJ.tiles && (j = await attempt('tiles', () => root.QJ.tiles.loadFromTiles(BBOX, (d, n) => status('tiles:' + d + '/' + n)))))
      return { data: j, source: 'tiles', synthetic: false, log };
    if ((j = await attempt('demo', () => fetchJSON('data/kyzylorda-demo.json', {}, 8000), 100)))
      return { data: j, source: 'demo', synthetic: true, log };
    throw Object.assign(new Error('all data sources failed'), { log });
  }

  const api = { load, normalize, validate, compact, expandCompact, Q_ROADS, Q_POI };
  if (isNode) module.exports = api; else { root.QJ = root.QJ || {}; root.QJ.data = api; }
})(typeof window !== 'undefined' ? window : this);
