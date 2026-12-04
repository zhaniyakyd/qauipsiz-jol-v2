/* Qauipsiz Jol — карта адаптері.
   2GIS MapGL (ресми API: Map, Polyline, Polygon, HtmlMarker, GeoJsonSource) — кілт бар болса.
   Әйтпесе / қате болса — Leaflet + OSM. Екеуінде де бірдей интерфейс:
   setView, fitBounds, onClick, setHexes, setRoutes, setPoints, setMarker, removeMarker, showInfo, setEvening, kind
   Барлық сыртқы координаталар [lat, lon] (MapGL ішінде [lon, lat]-қа айналдырылады). */
(function (root) {
  'use strict';
  const COLORS = { green: '#10b981', yellow: '#f59e0b', red: '#ef4444' };

  function loadScript(src, ms) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script'); s.src = src; s.async = true;
      const tm = setTimeout(() => reject(new Error('timeout ' + src)), ms || 12000);
      s.onload = () => { clearTimeout(tm); resolve(); }; s.onerror = () => { clearTimeout(tm); reject(new Error('load error ' + src)); };
      document.head.appendChild(s);
    });
  }
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------------- Leaflet ----------------
  function leafletAdapter(el, center) {
    const map = L.map(el, { preferCanvas: true, zoomControl: true }).setView([center.lat, center.lon], 14);
    const day = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
    const eve = L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', { maxZoom: 19, attribution: '© OpenStreetMap © CARTO' });
    const hexL = L.layerGroup().addTo(map), routeL = L.layerGroup().addTo(map), groups = {}, markers = {};
    let clickCb = null, popup = null;
    map.on('click', e => clickCb && clickCb(e.latlng.lat, e.latlng.lng));
    const divIcon = (html, size) => L.divIcon({ html, className: 'qj-mk', iconSize: [size || 28, size || 28], iconAnchor: [(size || 28) / 2, (size || 28) / 2] });
    return {
      kind: 'leaflet', raw: map,
      setView(lat, lon, z) { map.setView([lat, lon], z || map.getZoom()); },
      fitBounds(pts) { if (pts.length) map.fitBounds(L.latLngBounds(pts), { padding: [50, 50] }); },
      onClick(cb) { clickCb = cb; },
      setHexes(cells, visible) {
        hexL.clearLayers();
        if (!visible) return;
        for (const c of cells) L.polygon(c.boundary, { stroke: false, fillColor: COLORS[c.level], fillOpacity: 0.32, interactive: false }).addTo(hexL);
      },
      setRoutes(short, safe) {
        routeL.clearLayers();
        if (short) L.polyline(short, { color: '#64748b', weight: 5, opacity: .85, dashArray: '8 9', interactive: false }).addTo(routeL);
        if (safe) { L.polyline(safe, { color: '#ffffff', weight: 11, opacity: .95, interactive: false }).addTo(routeL); L.polyline(safe, { color: '#059669', weight: 6, interactive: false }).addTo(routeL); }
      },
      setPoints(group, pts, visible) {
        if (groups[group]) { map.removeLayer(groups[group]); }
        const g = L.layerGroup();
        for (const p of pts) { const m = L.marker([p.lat, p.lon], { icon: divIcon(p.html, p.size), title: p.title || '', keyboard: false }); if (p.onClick) m.on('click', ev => { L.DomEvent.stopPropagation(ev); p.onClick(); }); g.addLayer(m); }
        groups[group] = g; if (visible !== false) g.addTo(map);
      },
      showGroup(group, visible) { const g = groups[group]; if (!g) return; if (visible) g.addTo(map); else map.removeLayer(g); },
      setMarker(id, p) {
        if (markers[id]) { markers[id].setLatLng([p.lat, p.lon]); return; }
        const m = L.marker([p.lat, p.lon], { icon: divIcon(p.html, p.size), draggable: !!p.onDrag, zIndexOffset: p.z || 500, keyboard: false }).addTo(map);
        if (p.onDrag) m.on('drag', () => { const ll = m.getLatLng(); p.onDrag(ll.lat, ll.lng); });
        if (p.onClick) m.on('click', ev => { L.DomEvent.stopPropagation(ev); p.onClick(); });
        markers[id] = m;
      },
      removeMarker(id) { if (markers[id]) { map.removeLayer(markers[id]); delete markers[id]; } },
      showInfo(lat, lon, html) { popup = L.popup({ maxWidth: 300 }).setLatLng([lat, lon]).setContent(html).openOn(map); },
      closeInfo() { if (popup) map.closePopup(popup); },
      setEvening(ev) { if (ev) { map.removeLayer(day); eve.addTo(map); } else { map.removeLayer(eve); day.addTo(map); } eve.bringToBack(); day.bringToBack(); },
      invalidate() { map.invalidateSize(); }
    };
  }

  // ---------------- 2GIS MapGL ----------------
  function mapglAdapter(el, center, key) {
    const mg = root.mapgl;
    const map = new mg.Map(el, { key, center: [center.lon, center.lat], zoom: 14 });
    const toLL = pts => pts.map(p => [p[1], p[0]]);
    let clickCb = null, hexObjs = [], routeObjs = [], styleReady = false, hexSources = [], info = null;
    const groups = {}, markers = {};
    const HEX_ATTR = { green: 'qj-hex-green', yellow: 'qj-hex-yellow', red: 'qj-hex-red' };
    const useGeoJson = typeof mg.GeoJsonSource === 'function';
    const addHexLayers = () => {
      if (!useGeoJson) return;
      for (const lv of ['green', 'yellow', 'red']) {
        try { map.addLayer({ id: 'qj-hex-layer-' + lv, type: 'polygon', filter: ['match', ['sourceAttr', 'qj'], [HEX_ATTR[lv]], true, false], style: { color: COLORS[lv] + '55' } }); } catch (e) { console.warn('addLayer', e); }
      }
    };
    map.on('styleload', () => { styleReady = true; addHexLayers(); });
    map.on('click', e => { if (clickCb && e && e.lngLat) clickCb(e.lngLat[1], e.lngLat[0]); });
    // HtmlMarker басуларын контейнерде ұстаймыз (data-mk атрибуты)
    const handlers = {};
    el.addEventListener('click', ev => { const t = ev.target.closest && ev.target.closest('[data-mk]'); if (t && handlers[t.dataset.mk]) { ev.stopPropagation(); handlers[t.dataset.mk](); } }, true);
    let seq = 0;
    const html = (p, extra) => { const id = 'm' + (++seq); if (p.onClick) handlers[id] = p.onClick; return '<div class="qj-mk qj-mk-gl" data-mk="' + id + '" title="' + esc(p.title || '') + '" style="transform:translate(-50%,-50%)">' + p.html + '</div>'; };
    const destroyAll = arr => { for (const o of arr) { try { o.destroy(); } catch (e) {} } arr.length = 0; };
    return {
      kind: '2gis', raw: map,
      setView(lat, lon, z) { map.setCenter([lon, lat]); if (z) map.setZoom(z); },
      fitBounds(pts) {
        if (!pts.length) return;
        let s = 90, w = 180, n = -90, e = -180; for (const p of pts) { s = Math.min(s, p[0]); n = Math.max(n, p[0]); w = Math.min(w, p[1]); e = Math.max(e, p[1]); }
        try { map.fitBounds({ southWest: [w, s], northEast: [e, n] }, { padding: { top: 60, bottom: 60, left: 60, right: 60 } }); }
        catch (err) { map.setCenter([(w + e) / 2, (s + n) / 2]); }
      },
      onClick(cb) { clickCb = cb; },
      setHexes(cells, visible) {
        destroyAll(hexSources); destroyAll(hexObjs);
        if (!visible) return;
        if (useGeoJson) {
          const by = { green: [], yellow: [], red: [] };
          for (const c of cells) { const ring = toLL(c.boundary); ring.push(ring[0]); by[c.level].push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }); }
          for (const lv in by) { if (!by[lv].length) continue; try { hexSources.push(new mg.GeoJsonSource(map, { data: { type: 'FeatureCollection', features: by[lv] }, attributes: { qj: HEX_ATTR[lv] } })); } catch (e) { console.warn('GeoJsonSource', e); } }
          if (styleReady === false) { /* қабаттар styleload кезінде қосылады */ }
        } else {
          for (const c of cells) hexObjs.push(new mg.Polygon(map, { coordinates: [toLL(c.boundary)], color: COLORS[c.level] + '55', strokeWidth: 0 }));
        }
      },
      setRoutes(short, safe) {
        destroyAll(routeObjs);
        if (short) routeObjs.push(new mg.Polyline(map, { coordinates: toLL(short), width: 5, color: '#64748b', dashLength: 10, gapLength: 8, zIndex: 3 }));
        if (safe) { routeObjs.push(new mg.Polyline(map, { coordinates: toLL(safe), width: 11, color: '#ffffff', zIndex: 4 })); routeObjs.push(new mg.Polyline(map, { coordinates: toLL(safe), width: 6, color: '#059669', zIndex: 5 })); }
      },
      setPoints(group, pts, visible) {
        if (groups[group]) destroyAll(groups[group].objs);
        groups[group] = { pts, objs: [], visible: visible !== false };
        if (visible !== false) for (const p of pts) groups[group].objs.push(new mg.HtmlMarker(map, { coordinates: [p.lon, p.lat], html: html(p) }));
      },
      showGroup(group, visible) { const g = groups[group]; if (!g) return; this.setPoints(group, g.pts, visible); },
      setMarker(id, p) {
        if (markers[id]) { try { markers[id].setCoordinates([p.lon, p.lat]); return; } catch (e) { try { markers[id].destroy(); } catch (e2) {} } }
        markers[id] = new mg.HtmlMarker(map, { coordinates: [p.lon, p.lat], html: html(p), zIndex: p.z || 500 });
      },
      removeMarker(id) { if (markers[id]) { try { markers[id].destroy(); } catch (e) {} delete markers[id]; } },
      showInfo(lat, lon, h) { this.closeInfo(); info = new mg.HtmlMarker(map, { coordinates: [lon, lat], html: '<div class="qj-gl-popup">' + h + '</div>' }); },
      closeInfo() { if (info) { try { info.destroy(); } catch (e) {} info = null; } },
      setEvening() { /* 2GIS базалық стилі өзгеріссіз, тек біздің қабаттар қайта есептеледі */ },
      invalidate() { try { map.invalidateSize(); } catch (e) {} }
    };
  }

  /* create(el, {center, mapglKey}) -> Promise<adapter>; adapter.status: '2gis' | 'osm_nokey' | 'osm_fail' */
  async function create(el, opts) {
    const center = opts.center;
    if (opts.mapglKey) {
      try {
        if (!root.mapgl) await loadScript('https://mapgl.2gis.com/api/js/v1', 12000);
        if (!root.mapgl || typeof root.mapgl.Map !== 'function') throw new Error('mapgl global missing');
        const a = mapglAdapter(el, center, opts.mapglKey); a.status = '2gis'; return a;
      } catch (e) { console.warn('2GIS MapGL failed, falling back to Leaflet:', e); el.innerHTML = ''; const a = leafletAdapter(el, center); a.status = 'osm_fail'; a.error = String(e.message || e); return a; }
    }
    const a = leafletAdapter(el, center); a.status = 'osm_nokey'; return a;
  }

  const api = { create, COLORS, esc };
  root.QJ = root.QJ || {}; root.QJ.map = api;
})(window);
