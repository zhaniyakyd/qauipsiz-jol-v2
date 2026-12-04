/* Qauipsiz Jol — geo-core: геометрия, кеңістіктік индекс, OSM -> жаяу жүргінші графы, Дейкстра.
   Браузерде window.QJ.geo, Node.js-те module.exports. */
(function (root) {
  'use strict';
  const LAT0 = 44.845, LON0 = 65.50;
  const KX = 111320 * Math.cos(LAT0 * Math.PI / 180);
  const KY = 110574;
  const CENTER = { lat: 44.8488, lon: 65.5093 };
  const BBOX = [44.795, 65.42, 44.89, 65.585]; // s, w, n, e

  function dist(a1, o1, a2, o2) { const dx = (o2 - o1) * KX, dy = (a2 - a1) * KY; return Math.sqrt(dx * dx + dy * dy); }

  // Нүктеден кесіндіге дейінгі қашықтық (метр)
  function distToSeg(lat, lon, a1, o1, a2, o2) {
    const px = (lon - LON0) * KX, py = (lat - LAT0) * KY;
    const ax = (o1 - LON0) * KX, ay = (a1 - LAT0) * KY, bx = (o2 - LON0) * KX, by = (a2 - LAT0) * KY;
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0; t = Math.max(0, Math.min(1, t));
    const qx = ax + t * dx - px, qy = ay + t * dy - py;
    return Math.sqrt(qx * qx + qy * qy);
  }

  class PIdx {
    constructor(pts, cell) {
      this.cell = cell || 150; this.pts = pts; this.m = new Map();
      pts.forEach((p, i) => { const k = this.k(p.lat, p.lon); let a = this.m.get(k); if (!a) this.m.set(k, a = []); a.push(i); });
    }
    k(lat, lon) { return Math.floor(lon * KX / this.cell) + ',' + Math.floor(lat * KY / this.cell); }
    near(lat, lon, r) {
      const cx = Math.floor(lon * KX / this.cell), cy = Math.floor(lat * KY / this.cell), n = Math.ceil(r / this.cell), out = [];
      for (let x = cx - n; x <= cx + n; x++) for (let y = cy - n; y <= cy + n; y++) {
        const a = this.m.get(x + ',' + y); if (!a) continue;
        for (const i of a) { const p = this.pts[i]; const d = dist(lat, lon, p.lat, p.lon); if (d <= r) out.push([i, d]); }
      }
      return out;
    }
    nearest(lat, lon, maxR) {
      maxR = maxR || 3000;
      for (let r = this.cell; r <= maxR * 2; r *= 2) { const a = this.near(lat, lon, r); if (a.length) { a.sort((x, y) => x[1] - y[1]); return a[0]; } }
      return null;
    }
  }

  const HW_OK = /^(primary|secondary|tertiary|unclassified|residential|living_street|pedestrian|footway|path|service|steps|cycleway|primary_link|secondary_link|tertiary_link|track)$/;
  function centroid(g) { let a = 0, o = 0; for (const p of g) { a += p.lat; o += p.lon; } return { lat: a / g.length, lon: o / g.length }; }

  /* OSM элементтері -> граф G және нысандар P */
  function buildGraph(osm) {
    const G = { lat: [], lon: [], adj: [], edges: [], idOf: new Map() };
    const P = { lamps: [], schools: [], alcohol: [], construction: [], garages: [], safe: [] };
    const nodeOf = (id, lat, lon) => {
      let i = G.idOf.get(id);
      if (i === undefined) { i = G.lat.length; G.idOf.set(id, i); G.lat.push(lat); G.lon.push(lon); G.adj.push([]); }
      return i;
    };
    for (const el of (osm.elements || [])) {
      const t = el.tags || {};
      if (el.type === 'way' && t.highway && HW_OK.test(t.highway) && Array.isArray(el.geometry) && Array.isArray(el.nodes) && el.nodes.length === el.geometry.length) {
        if (t.access === 'private' || t.foot === 'no') continue;
        for (let i = 0; i < el.nodes.length - 1; i++) {
          const g1 = el.geometry[i], g2 = el.geometry[i + 1];
          if (!g1 || !g2 || !isFinite(g1.lat) || !isFinite(g2.lat)) continue;
          const a = nodeOf(el.nodes[i], g1.lat, g1.lon), b = nodeOf(el.nodes[i + 1], g2.lat, g2.lon);
          const len = dist(g1.lat, g1.lon, g2.lat, g2.lon);
          if (len < 0.3 || a === b) continue;
          const e = G.edges.length;
          G.edges.push({ a, b, len, hw: t.highway, lit: t.lit || '', name: t.name || '', mlat: (g1.lat + g2.lat) / 2, mlon: (g1.lon + g2.lon) / 2 });
          G.adj[a].push(e); G.adj[b].push(e);
        }
        continue;
      }
      const pt = el.type === 'node' ? { lat: el.lat, lon: el.lon } : (Array.isArray(el.geometry) && el.geometry.length ? centroid(el.geometry.filter(Boolean)) : null);
      if (!pt || !isFinite(pt.lat) || !isFinite(pt.lon)) continue;
      const nm = t['name:kk'] || t.name || t['name:ru'] || '';
      if (t.highway === 'street_lamp') P.lamps.push(pt);
      else if (t.amenity === 'school') P.schools.push({ lat: pt.lat, lon: pt.lon, name: nm });
      else if (/^(alcohol|beverages)$/.test(t.shop || '') || /^(bar|pub|nightclub)$/.test(t.amenity || '')) P.alcohol.push(pt);
      else if (t.landuse === 'construction' || t.building === 'construction') P.construction.push(pt);
      else if (/^(garages|brownfield)$/.test(t.landuse || '') || t.building === 'garages') P.garages.push(pt);
      else if (/^(supermarket|convenience|mall)$/.test(t.shop || '') || /^(pharmacy|police|hospital|clinic|fuel)$/.test(t.amenity || '')) {
        P.safe.push({ lat: pt.lat, lon: pt.lon, name: nm, kind: t.amenity || t.shop });
      }
    }
    largestComp(G);
    G.edgeIdx = new PIdx(G.edges.map((e, i) => ({ lat: e.mlat, lon: e.mlon, i })), 80);
    return { G, P };
  }

  function largestComp(G) {
    const n = G.lat.length, comp = new Int32Array(n).fill(-1);
    let best = -1, bestSize = 0, c = 0;
    for (let s = 0; s < n; s++) {
      if (comp[s] !== -1) continue;
      let size = 0; const st = [s]; comp[s] = c;
      while (st.length) {
        const u = st.pop(); size++;
        for (const ei of G.adj[u]) { const e = G.edges[ei]; const v = e.a === u ? e.b : e.a; if (comp[v] === -1) { comp[v] = c; st.push(v); } }
      }
      if (size > bestSize) { bestSize = size; best = c; }
      c++;
    }
    G.comp = comp; G.main = best;
    const pts = [];
    for (let i = 0; i < n; i++) if (comp[i] === best) pts.push({ lat: G.lat[i], lon: G.lon[i], i });
    G.nodeIdx = new PIdx(pts, 120);
  }

  function snap(G, lat, lon) { const r = G.nodeIdx.nearest(lat, lon, 5000); return r ? G.nodeIdx.pts[r[0]].i : -1; }

  // Ең жақын қабырға (маршрутты бағалау үшін)
  function nearestEdge(G, lat, lon, maxR) {
    let best = -1, bd = maxR || 30;
    for (const [k] of G.edgeIdx.near(lat, lon, Math.max(bd, 60) + 60)) {
      const e = G.edges[G.edgeIdx.pts[k].i];
      const d = distToSeg(lat, lon, G.lat[e.a], G.lon[e.a], G.lat[e.b], G.lon[e.b]);
      if (d < bd) { bd = d; best = G.edgeIdx.pts[k].i; }
    }
    return best;
  }

  // ---------- Синтетикалық демо-оқиғалар (НАҚТЫ ЕМЕС) ----------
  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function gauss(r) { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  const INC_TYPES = ['vandalism', 'dogs', 'robbery_attempt', 'fight', 'suspicious', 'theft'];
  function makeIncidents(G, P, n, seed) {
    const r = mulberry32(seed || 2026), out = [];
    const jit = (p, sd) => ({ lat: p.lat + gauss(r) * sd / KY, lon: p.lon + gauss(r) * sd / KX });
    const dark = G.edges.filter(e => /^(service|path|footway|track|residential|unclassified)$/.test(e.hw));
    const hot = [].concat(P.alcohol, P.alcohol, P.garages, P.construction);
    const centres = [];
    for (let i = 0; i < 28 && dark.length; i++) { const e = dark[Math.floor(r() * dark.length)]; centres.push({ lat: e.mlat, lon: e.mlon }); }
    n = n || 450;
    for (let i = 0; i < n; i++) {
      const x = r(); let p;
      if (x < 0.35 && hot.length) p = jit(hot[Math.floor(r() * hot.length)], 70);
      else if (x < 0.8 && centres.length) p = jit(centres[Math.floor(r() * centres.length)], 90);
      else if (dark.length) { const e = dark[Math.floor(r() * dark.length)]; p = jit({ lat: e.mlat, lon: e.mlon }, 25); }
      else continue;
      out.push({ lat: p.lat, lon: p.lon, type: INC_TYPES[Math.floor(r() * INC_TYPES.length)], night: r() < 0.72, synthetic: true });
    }
    return out;
  }

  // ---------- Дейкстра ----------
  class Heap {
    constructor() { this.k = []; this.v = []; }
    get size() { return this.k.length; }
    push(key, val) {
      const k = this.k, v = this.v; let i = k.length; k.push(key); v.push(val);
      while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
      k[i] = key; v[i] = val;
    }
    pop() {
      const k = this.k, v = this.v; const rk = k[0], rv = v[0]; const lk = k.pop(), lv = v.pop(); const n = k.length;
      if (n) {
        let i = 0;
        while (true) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= lk) break; k[i] = k[c]; v[i] = v[c]; i = c; }
        k[i] = lk; v[i] = lv;
      }
      return [rk, rv];
    }
  }
  /* weightFn(edge) -> салмақ. null => жол жоқ */
  function dijkstra(G, src, dst, weightFn) {
    const n = G.lat.length, dd = new Float64Array(n).fill(Infinity), prevE = new Int32Array(n).fill(-1);
    dd[src] = 0; const h = new Heap(); h.push(0, src);
    while (h.size) {
      const [d, u] = h.pop();
      if (d > dd[u]) continue;
      if (u === dst) break;
      for (const ei of G.adj[u]) {
        const e = G.edges[ei], v = e.a === u ? e.b : e.a, nd = d + weightFn(e);
        if (nd < dd[v]) { dd[v] = nd; prevE[v] = ei; h.push(nd, v); }
      }
    }
    if (dd[dst] === Infinity) return null;
    const es = [], coords = [[G.lat[dst], G.lon[dst]]]; let u = dst;
    while (u !== src) { const ei = prevE[u]; es.push(ei); const e = G.edges[ei]; u = e.a === u ? e.b : e.a; coords.push([G.lat[u], G.lon[u]]); }
    es.reverse(); coords.reverse();
    return { es, coords };
  }

  const api = { LAT0, LON0, KX, KY, CENTER, BBOX, dist, distToSeg, PIdx, buildGraph, snap, nearestEdge, makeIncidents, mulberry32, Heap, dijkstra, INC_TYPES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.QJ = root.QJ || {}; root.QJ.geo = api; }
})(typeof window !== 'undefined' ? window : this);
