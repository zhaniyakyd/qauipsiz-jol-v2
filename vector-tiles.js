/* Qauipsiz Jol — vector-tiles: резервтік дереккөз: OpenFreeMap векторлық тайлдары (OpenMapTiles схемасы).
   Overpass ашылмаса, көшелер мен орындар осы жерден алынып, Overpass форматына айналдырылады. */
(function (root) {
  'use strict';

  // ---- Шағын protobuf оқушы ----
  class PB {
    constructor(u8) { this.b = u8; this.p = 0; }
    varint() { let r = 0, s = 1, b; do { b = this.b[this.p++]; r += (b & 0x7f) * s; s *= 128; } while (b >= 0x80); return r; }
    skip(t) { if (t === 0) this.varint(); else if (t === 2) this.p += this.varint(); else if (t === 5) this.p += 4; else if (t === 1) this.p += 8; else throw new Error('wire type ' + t); }
    bytes() { const l = this.varint(); const s = this.b.subarray(this.p, this.p + l); this.p += l; return s; }
    string() { return dec.decode(this.bytes()); }
    f32() { const v = new DataView(this.b.buffer, this.b.byteOffset + this.p, 4).getFloat32(0, true); this.p += 4; return v; }
    f64() { const v = new DataView(this.b.buffer, this.b.byteOffset + this.p, 8).getFloat64(0, true); this.p += 8; return v; }
    packed() { const end = this.varint() + this.p, out = []; while (this.p < end) out.push(this.varint()); return out; }
  }
  const dec = new TextDecoder();
  const zz = n => (n % 2 === 1 ? (n + 1) / -2 : n / 2);

  function readValue(u8) {
    const pb = new PB(u8); let v = null;
    while (pb.p < u8.length) {
      const tag = pb.varint(), f = tag >> 3, t = tag & 7;
      if (f === 1) v = pb.string(); else if (f === 2) v = pb.f32(); else if (f === 3) v = pb.f64();
      else if (f === 4 || f === 5) v = pb.varint(); else if (f === 6) v = zz(pb.varint()); else if (f === 7) v = !!pb.varint();
      else pb.skip(t);
    }
    return v;
  }

  function decodeTile(buf) {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const pb = new PB(u8), layers = {};
    while (pb.p < u8.length) {
      const tag = pb.varint(), f = tag >> 3, t = tag & 7;
      if (f !== 3) { pb.skip(t); continue; }
      const lb = pb.bytes(), lp = new PB(lb);
      const L = { name: '', extent: 4096, keys: [], values: [], raw: [] };
      while (lp.p < lb.length) {
        const tg = lp.varint(), ff = tg >> 3, tt = tg & 7;
        if (ff === 1) L.name = lp.string();
        else if (ff === 2) L.raw.push(lp.bytes());
        else if (ff === 3) L.keys.push(lp.string());
        else if (ff === 4) L.values.push(readValue(lp.bytes()));
        else if (ff === 5) L.extent = lp.varint();
        else lp.skip(tt);
      }
      L.features = L.raw.map(fb => {
        const fp = new PB(fb), F = { props: {}, type: 0, geom: [] };
        while (fp.p < fb.length) {
          const tg = fp.varint(), ff = tg >> 3, tt = tg & 7;
          if (ff === 2) { const tags = fp.packed(); for (let i = 0; i + 1 < tags.length; i += 2) F.props[L.keys[tags[i]]] = L.values[tags[i + 1]]; }
          else if (ff === 3) F.type = fp.varint();
          else if (ff === 4) F.geom = fp.packed();
          else fp.skip(tt);
        }
        return F;
      });
      delete L.raw;
      layers[L.name] = L;
    }
    return layers;
  }

  // Геометрия: тайл координаталарындағы сызықтар тізімі
  function geomLines(g) {
    const lines = []; let x = 0, y = 0, cur = null, i = 0;
    while (i < g.length) {
      const c = g[i++], id = c & 7, n = c >> 3;
      if (id === 1 || id === 2) {
        for (let k = 0; k < n; k++) {
          x += zz(g[i++]); y += zz(g[i++]);
          if (id === 1) { cur = [[x, y]]; lines.push(cur); } else if (cur) cur.push([x, y]);
        }
      } else if (id === 7) { if (cur && cur.length) cur.push(cur[0].slice()); }
    }
    return lines;
  }

  // Liang–Barsky: кесіндіні [0, ext] шаршысымен кесу
  function clip(a, b, ext) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    let t0 = 0, t1 = 1;
    const P = [-dx, dx, -dy, dy], Q = [a[0], ext - a[0], a[1], ext - a[1]];
    for (let i = 0; i < 4; i++) {
      if (P[i] === 0) { if (Q[i] < 0) return null; }
      else { const r = Q[i] / P[i]; if (P[i] < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; } }
    }
    if (t1 - t0 < 1e-9) return null;
    return { t0, t1, p: [a[0] + t0 * dx, a[1] + t0 * dy], q: [a[0] + t1 * dx, a[1] + t1 * dy] };
  }

  const lon2x =(lon, z) => (lon + 180) / 360 * Math.pow(2, z);
  const lat2y = (lat, z) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, z); };

  // OpenMapTiles -> OSM highway
  function hwOf(p) {
    const c = p.class, s = p.subclass;
    if (c === 'path') return /^(footway|pedestrian|steps|cycleway|path)$/.test(s) ? s : 'footway';
    if (c === 'minor') return /^(residential|living_street|unclassified)$/.test(s) ? s : 'residential';
    if (c === 'trunk' || c === 'primary') return 'primary';
    if (c === 'secondary') return 'secondary';
    if (c === 'tertiary') return 'tertiary';
    if (c === 'service') return 'service';
    if (c === 'track') return 'track';
    return null; // motorway, rail, ferry және т.б. — жаяу жүргінші үшін емес
  }
  const SHOP_SAFE = /^(supermarket|convenience|mall|grocery)$/;

  /* Тайлдарды жүктеп, Overpass форматындағы { elements } қайтарады.
     bbox = [s, w, n, e] */
  async function loadFromTiles(bbox, onProgress) {
    const tj = await (await fetch('https://tiles.openfreemap.org/planet')).json();
    const tpl = (tj.tiles && tj.tiles[0]) || 'https://tiles.openfreemap.org/planet/{z}/{x}/{y}.pbf';
    const z = Math.min(14, tj.maxzoom || 14);
    const [s, w, n, e] = bbox;
    const x0 = Math.floor(lon2x(w, z)), x1 = Math.floor(lon2x(e, z));
    const y0 = Math.floor(lat2y(n, z)), y1 = Math.floor(lat2y(s, z));
    const jobs = [];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push([x, y]);
    const out = []; let done = 0;
    const ids = new Map(); let nextId = 1;
    const nodeId = (gx, gy) => { const k = gx + ':' + gy; let v = ids.get(k); if (!v) { v = nextId++; ids.set(k, v); } return v; };
    // Тайл шекарасындағы нүктелер: 3 пиксель ішіндегілер бір түйін болып саналады
    const border = new Map();
    const borderId = (gx, gy) => {
      const cx = Math.round(gx / 3), cy = Math.round(gy / 3);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const a = border.get((cx + dx) + ':' + (cy + dy));
        if (a) for (const o of a) if (Math.abs(o.gx - gx) <= 3 && Math.abs(o.gy - gy) <= 3) return o.id;
      }
      const id = nextId++, k = cx + ':' + cy;
      let a = border.get(k); if (!a) border.set(k, a = []); a.push({ gx, gy, id });
      return id;
    };
    let wid = 1e9;
    const run = async ([tx, ty]) => {
      const url = tpl.replace('{z}', z).replace('{x}', tx).replace('{y}', ty);
      let buf = null;
      for (let a = 0; a < 3 && !buf; a++) { try { const r = await fetch(url); if (r.ok) buf = await r.arrayBuffer(); else if (r.status === 204 || r.status === 404) return; } catch (err) {} }
      done++; onProgress && onProgress(done, jobs.length);
      if (!buf || !buf.byteLength) return;
      const layers = decodeTile(buf);
      const toLL = (L, px, py) => {
        const wx = (tx + px / L.extent) / Math.pow(2, z), wy = (ty + py / L.extent) / Math.pow(2, z);
        return { lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * wy))) * 180 / Math.PI, lon: wx * 360 - 180 };
      };
      const tr = layers.transportation;
      if (tr) for (const F of tr.features) {
        if (F.type !== 2) continue;
        const hw = hwOf(F.props); if (!hw) continue;
        if (F.props.brunnel === 'tunnel') continue;
        const ext = tr.extent;
        const mk = (p, onBorder) => {
          const gx = tx * ext + p[0], gy = ty * ext + p[1];
          return { id: onBorder ? borderId(gx, gy) : nodeId(gx, gy), ll: toLL(tr, p[0], p[1]) };
        };
        for (const line of geomLines(F.geom)) {
          let cur = null, lastKey = null;
          const flush = () => { if (cur && cur.length > 1) out.push({ type: 'way', id: wid++, nodes: cur.map(r => r.id), geometry: cur.map(r => r.ll), tags: { highway: hw } }); cur = null; lastKey = null; };
          for (let i = 0; i < line.length - 1; i++) {
            const c = clip(line[i], line[i + 1], ext);
            if (!c) { flush(); continue; }
            const A = mk(c.p, c.t0 > 0), B = mk(c.q, c.t1 < 1);
            if (cur && lastKey !== A.id) flush();
            if (!cur) cur = [A];
            if (B.id !== A.id) cur.push(B);
            lastKey = B.id;
            if (c.t1 < 1) flush();
          }
          flush();
        }
      }
      const poi = layers.poi;
      if (poi) for (const F of poi.features) {
        const l = geomLines(F.geom)[0]; if (!l || !l.length) continue;
        if (l[0][0] < 0 || l[0][0] > poi.extent || l[0][1] < 0 || l[0][1] > poi.extent) continue;
        const ll = toLL(poi, l[0][0], l[0][1]), p = F.props, sc = p.subclass || '', c = p.class || '';
        const name = p['name:kk'] || p.name || p['name:latin'] || '';
        let tags = null;
        if (sc === 'school') tags = { amenity: 'school', name };
        else if (/^(alcohol|beverages)$/.test(sc) || c === 'alcohol_shop') tags = { shop: 'alcohol' };
        else if (/^(bar|pub|nightclub)$/.test(sc)) tags = { amenity: sc };
        else if (/^(pharmacy|police|hospital|clinic|fuel)$/.test(sc)) tags = { amenity: sc, name };
        else if (SHOP_SAFE.test(sc) || c === 'grocery') tags = { shop: sc === 'grocery' ? 'convenience' : sc, name };
        if (tags) out.push({ type: 'node', id: wid++, lat: ll.lat, lon: ll.lon, tags });
      }
      const lu = layers.landuse;
      if (lu) for (const F of lu.features) {
        if (F.type !== 3 || F.props.class !== 'garages') continue;
        const ring = geomLines(F.geom)[0]; if (!ring || ring.length < 3) continue;
        let ax = 0, ay = 0; for (const p of ring) { ax += p[0]; ay += p[1]; }
        const ll = toLL(lu, ax / ring.length, ay / ring.length);
        out.push({ type: 'node', id: wid++, lat: ll.lat, lon: ll.lon, tags: { landuse: 'garages' } });
      }
    };
    const queue = jobs.slice(); const workers = [];
    for (let k = 0; k < 6; k++) workers.push((async () => { while (queue.length) await run(queue.shift()); })());
    await Promise.all(workers);
    // Мектептер тайлда екі рет кездесуі мүмкін (буфер) — қайталанғандарын алып тастау
    const seen = new Set();
    const elements = out.filter(el => { if (el.type !== 'node') return true; const k = (el.tags.amenity || el.tags.shop || el.tags.landuse) + (el.tags.name || '') + el.lat.toFixed(4) + el.lon.toFixed(4); if (seen.has(k)) return false; seen.add(k); return true; });
    return { elements, source: 'openfreemap' };
  }

  const api = { decodeTile, geomLines, loadFromTiles, hwOf, lon2x, lat2y };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else { root.QJ = root.QJ || {}; root.QJ.tiles = api; }
})(this);
