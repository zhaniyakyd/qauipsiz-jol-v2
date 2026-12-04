/* Qauipsiz Jol — H3 алтыбұрышты жылу картасы.
   h3-js болса H3 (res 9, ~200 м қабырға), болмаса өзіміздің алтыбұрыш торы қолданылады. */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const geo = isNode ? require('./geo-core.js') : root.QJ.geo;
  const risk = isNode ? require('./risk-model.js') : root.QJ.risk;
  let H3 = isNode ? (function () { try { return require('h3-js'); } catch (e) { return null; } })() : (root.h3 || null);
  const RES = 10; // ~75 м қабырға

  // ---- Резервтік алтыбұрыш торы ----
  const HEX = 110, SQ3 = Math.sqrt(3);
  function hexKey(lat, lon) {
    const x = (lon - geo.LON0) * geo.KX, y = (lat - geo.LAT0) * geo.KY;
    const q = (SQ3 / 3 * x - y / 3) / HEX, r = (2 / 3 * y) / HEX;
    let cx = q, cz = r, cy = -cx - cz;
    let rx = Math.round(cx), ry = Math.round(cy), rz = Math.round(cz);
    const dx = Math.abs(rx - cx), dy = Math.abs(ry - cy), dz = Math.abs(rz - cz);
    if (dx > dy && dx > dz) rx = -ry - rz; else if (dy > dz) ry = -rx - rz; else rz = -rx - ry;
    return 'x' + rx + ',' + rz;
  }
  function hexBoundary(key) {
    const [q, r] = key.slice(1).split(',').map(Number);
    const cx = HEX * (SQ3 * q + SQ3 / 2 * r), cy = HEX * 1.5 * r, out = [];
    for (let i = 0; i < 6; i++) { const a = Math.PI / 180 * (60 * i - 30); out.push([geo.LAT0 + (cy + HEX * Math.sin(a)) / geo.KY, geo.LON0 + (cx + HEX * Math.cos(a)) / geo.KX]); }
    return out;
  }

  function cellKey(lat, lon) { return H3 ? H3.latLngToCell(lat, lon, RES) : hexKey(lat, lon); }
  function cellBoundary(key) { return H3 && key[0] !== 'x' ? H3.cellToBoundary(key) : hexBoundary(key); } // [[lat, lon], ...]

  function build(G, incidents) {
    const cells = new Map();
    for (const e of G.edges) {
      const k = cellKey(e.mlat, e.mlon);
      let c = cells.get(k);
      if (!c) cells.set(k, c = { key: k, len: 0, sd: 0, sn: 0, maxd: 0, maxn: 0, known: 0, ind: { darkness: 0, construction: 0, garages: 0, alcohol: 0, street: 0, safePlaces: 0 }, inc: 0, incN: 0 });
      c.len += e.len; c.sd += e.rd * e.len; c.sn += e.rn * e.len;
      if (e.len >= 15) { c.maxd = Math.max(c.maxd, e.rd); c.maxn = Math.max(c.maxn, e.rn); }
      if (e.ind.lightKnown) c.known += e.len;
      for (const f in c.ind) c.ind[f] += e.ind[f] * e.len;
    }
    for (const p of incidents) { const c = cells.get(cellKey(p.lat, p.lon)); if (c) { c.inc++; if (p.night) c.incN++; } }
    for (const c of cells.values()) {
      // Ұяшық балы = 0.6 × орташа + 0.4 × ең қауіпті учаске (ұяшықтағы бір қауіпті көше жасырылмауы үшін)
      const md = c.sd / c.len, mn = c.sn / c.len;
      c.day = Math.round(0.6 * md + 0.4 * Math.max(md, c.maxd)); c.evening = Math.round(0.6 * mn + 0.4 * Math.max(mn, c.maxn));
      for (const f in c.ind) c.ind[f] /= c.len;
      c.lightConfidence = Math.round(100 * c.known / c.len);
    }
    return cells;
  }

  // Ұяшық себептері (аударма кілттері)
  function cellReasons(c, evening) {
    const out = [];
    if (evening && c.ind.darkness >= 0.5) out.push(c.lightConfidence >= 50 ? 'r_dark' : 'r_dark_unknown');
    if ((evening ? c.incN : c.inc - c.incN) > 0) out.push('r_incidents');
    if (c.ind.construction > 0.2) out.push('r_construction');
    if (c.ind.garages > 0.2) out.push('r_garages');
    if (c.ind.alcohol > 0.15) out.push('r_alcohol');
    if (c.ind.street >= 0.6) out.push('r_backstreet');
    if (c.ind.safePlaces > 0.2) out.push('r_safe_nearby');
    if (!out.length) out.push('r_none');
    return out;
  }

  const api = { build, cellKey, cellBoundary, cellReasons, usingH3: () => !!H3, setH3: h => { H3 = h; }, RES };
  if (isNode) module.exports = api; else { root.QJ = root.QJ || {}; root.QJ.heat = api; }
})(typeof window !== 'undefined' ? window : this);
