/* Qauipsiz Jol — маршруттар: жергілікті граф (Дейкстра) + 2GIS баламаларын біздің қауіп моделімен бағалау. */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const geo = isNode ? require('./geo-core.js') : root.QJ.geo;
  const risk = isNode ? require('./risk-model.js') : root.QJ.risk;
  const heat = isNode ? require('./heatmap.js') : root.QJ.heat;

  const WALK_KMH = 4.5;

  function safeWeight(evening) {
    const red = risk.CONFIG.thresholds.red;
    return e => { const s = risk.scoreOf(e, evening) / 100; return e.len * (1 + 8 * s * s + (s * 100 >= red ? 4 : 0)); };
  }

  function localRoutes(G, from, to, evening) {
    const a = geo.snap(G, from.lat, from.lon), b = geo.snap(G, to.lat, to.lon);
    if (a < 0 || b < 0 || a === b) return null;
    const short = geo.dijkstra(G, a, b, e => e.len), safe = geo.dijkstra(G, a, b, safeWeight(evening));
    if (!short || !safe) return null;
    return {
      short: Object.assign({ source: 'local', kind: 'short' }, short, { m: evalEdges(G, short.es, evening) }),
      safe: Object.assign({ source: 'local', kind: 'safe' }, safe, { m: evalEdges(G, safe.es, evening) })
    };
  }

  function emptyM() { return { len: 0, wsum: 0, known: 0, highLen: 0, high: 0, darkLen: 0, unknownLightLen: 0, conLen: 0, garLen: 0, alcLen: 0, incLen: 0, safeLen: 0 }; }
  function addSeg(m, len, e, evening, state) {
    m.len += len;
    if (!e) { state.inHigh = false; return; }
    const s = risk.scoreOf(e, evening);
    m.wsum += s * len; m.known += len;
    const isHigh = s >= risk.CONFIG.thresholds.red;
    if (isHigh) { m.highLen += len; if (!state.inHigh) m.high++; }
    state.inHigh = isHigh;
    if (e.ind.darkness >= 0.6) { m.darkLen += len; }
    if (!e.ind.lightKnown) m.unknownLightLen += len;
    if (e.ind.construction) m.conLen += len;
    if (e.ind.garages) m.garLen += len;
    if (e.ind.alcohol > 0) m.alcLen += len;
    if ((evening ? e.ind.incidentsEve : e.ind.incidentsDay) > 0.25) m.incLen += len;
    if (e.ind.safePlaces > 0) m.safeLen += len;
  }
  function finish(m) {
    m.index = m.known ? Math.round(m.wsum / m.known) : null;
    m.minutes = Math.max(1, Math.round(m.len / 1000 / WALK_KMH * 60));
    m.coverage = m.len ? Math.round(100 * m.known / m.len) : 0;
    return m;
  }
  function evalEdges(G, es, evening) {
    const m = emptyM(), st = { inHigh: false };
    for (const ei of es) addSeg(m, G.edges[ei].len, G.edges[ei], evening, st);
    return finish(m);
  }
  /* Сыртқы (2GIS) сызықты бағалау: әр ~12 м сайын ең жақын көше қабырғасы (≤30 м) табылады.
     Табылмаса, ол бөлік «бағаланбаған» болып қалады (қауіпсіз деп есептелмейді). */
  function evalLine(G, coords, evening) {
    const m = emptyM(), st = { inHigh: false };
    for (let i = 0; i < coords.length - 1; i++) {
      const [a1, o1] = coords[i], [a2, o2] = coords[i + 1];
      const L = geo.dist(a1, o1, a2, o2); if (L < 0.1) continue;
      const n = Math.max(1, Math.ceil(L / 12));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n, la = a1 + (a2 - a1) * t, lo = o1 + (o2 - o1) * t;
        const ei = geo.nearestEdge(G, la, lo, 30);
        addSeg(m, L / n, ei >= 0 ? G.edges[ei] : null, evening, st);
      }
    }
    return finish(m);
  }

  /* Үміткерлерден: ең қысқасы және ең қауіпсізі (ұзындығы ≤ 1.6 × ең қысқа). */
  function choose(cands) {
    const ok = cands.filter(c => c && c.m && c.m.len > 0);
    if (!ok.length) return null;
    const short = ok.reduce((a, b) => (b.m.len < a.m.len ? b : a));
    const cost = c => (c.m.index == null ? 100 : c.m.index) + 60 * c.m.highLen / c.m.len + (100 - c.m.coverage) * 0.3;
    const safe = ok.filter(c => c.m.len <= short.m.len * 1.6).reduce((a, b) => (cost(b) < cost(a) ? b : a));
    return { short, safe };
  }

  function compare(short, safe) {
    const s = short.m, f = safe.m;
    const same = short === safe || (Math.abs(s.len - f.len) < 5 && s.index === f.index);
    const out = {
      same,
      extra: Math.round(f.len - s.len),
      riskDiff: (s.index != null && f.index != null) ? s.index - f.index : null,
      highAvoided: Math.round(s.highLen - f.highLen),
      darkAvoided: Math.round(s.darkLen - f.darkLen),
      conAvoided: Math.round((s.conLen + s.garLen) - (f.conLen + f.garLen)),
      alcAvoided: Math.round(s.alcLen - f.alcLen),
      warnings: []
    };
    if (f.high > 0) out.warnings.push(['w_high_left', { n: f.high, m: Math.round(f.highLen) }]);
    if (f.unknownLightLen / Math.max(f.len, 1) > 0.5) out.warnings.push(['w_light_unknown', { p: Math.round(100 * f.unknownLightLen / f.len) }]);
    if (f.conLen + f.garLen > 30) out.warnings.push(['w_construction', { m: Math.round(f.conLen + f.garLen) }]);
    if (f.coverage < 90) out.warnings.push(['w_coverage', { p: f.coverage }]);
    return out;
  }

  /* 2GIS жауабындағы WKT -> [[lat, lon]] (api/route.js сервері де қолданады) */
  function parseWKT(wkt) {
    const m = /LINESTRING\s*\(([^)]*)\)/i.exec(wkt || ''); if (!m) return [];
    return m[1].split(',').map(p => p.trim().split(/\s+/).map(Number)).filter(p => isFinite(p[0]) && isFinite(p[1])).map(p => [p[1], p[0]]);
  }

  const api = { localRoutes, evalEdges, evalLine, choose, compare, parseWKT, WALK_KMH };
  if (isNode) module.exports = api; else { root.QJ = root.QJ || {}; root.QJ.routing = api; }
})(typeof window !== 'undefined' ? window : this);
