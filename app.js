/* Qauipsiz Jol — бала қосымшасының негізгі логикасы (модульдерді біріктіреді). */
(function () {
  'use strict';
  const Q = window.QJ, I = Q.i18n, t = I.t;
  const $ = s => document.querySelector(s);
  const store = {
    get(k, d) { try { const v = localStorage.getItem('qj_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('qj_' + k, JSON.stringify(v)); } catch (e) {} }
  };
  const S = {
    evening: false, config: {}, map: null, rt: null,
    data: null, src: null, log: [], G: null, P: null, inc: [], cells: null,
    home: null, homeMode: false, school: null, res: null, child: null, childSrc: null, walking: false, walkTimer: null, inRed: false, zoneAcked: false, lastSos: null,
    settings: { name: store.get('name', 'Айгерім'), codeword: store.get('codeword', 'көктем'), speechLang: store.get('speech', I.speechCode()), threshold: store.get('thr', 115) },
    room: store.get('room', null)
  };
  if (!S.room) { S.room = Q.realtime.randomRoom(); store.set('room', S.room); }
  const toast = (msg, ms) => { const el = $('#toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(toast.tm); toast.tm = setTimeout(() => el.classList.remove('show'), ms || 2600); };
  const fmtDist = m => m >= 1000 ? (m / 1000).toFixed(2) + ' ' + t('km') : Math.round(m) + ' ' + t('meters');
  const lvKey = s => s == null ? 'none' : Q.risk.level(s);
  const pill = (el, s) => { el.className = 'riskpill lv-' + lvKey(s); el.textContent = s == null ? '—' : s + '/100 · ' + t('lvl_' + lvKey(s)); };

  // ---------- Тілдер ----------
  $('#langSel').value = I.get();
  $('#langSel').addEventListener('change', e => I.set(e.target.value));
  I.onChange(() => { renderChips(); renderRoute(); renderHome(); fillSchools(); renderWeights(); updateZone(); renderAiMode(); if (S.cellOpen) showCell(S.cellOpen.lat, S.cellOpen.lon); });
  I.apply();

  // ---------- Қойындылар ----------
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('act', x === b));
    document.querySelectorAll('.pane').forEach(p => p.classList.toggle('act', p.id === 'p-' + b.dataset.t));
  }));

  // ---------- Чиптер ----------
  function renderChips() {
    const d = $('#chipData'); d.className = 'chip ' + (S.src === 'demo' ? 'synth' : S.src ? 'ok' : '');
    $('#chipDataT').textContent = S.src ? t('src_' + S.src) : t('src_loading');
    const m = $('#chipMap'); const ms = S.map ? S.map.status : null;
    m.className = 'chip ' + (ms === '2gis' ? 'ok' : ms ? 'warn' : '');
    $('#chipMapT').textContent = ms === '2gis' ? t('map_2gis') : ms === 'osm_fail' ? t('map_osm_fail') : ms ? t('map_osm') : '…';
    const tr = S.rt ? S.rt.transport() : null;
    const r = $('#chipRt'); r.className = 'chip ' + (tr === 'supabase' ? 'ok' : tr === 'demo' ? (S.rtConnected ? 'warn' : 'bad') : '');
    $('#chipRtT').textContent = tr ? t('rt_' + tr) : '…';
    $('#rtInfo').textContent = tr ? t('rt_' + tr) : '';
    $('#dataSrcInfo').textContent = S.src ? t('src_' + S.src) : '';
  }

  // ---------- Баптаулар ----------
  function renderSettings() {
    $('#setName').value = S.settings.name; $('#setCode').value = S.settings.codeword; $('#setSpeech').value = S.settings.speechLang; $('#setThr').value = S.settings.threshold;
    $('#thrVal').textContent = S.settings.threshold;
    $('#roomCode').textContent = S.room;
    $('#dispLink').href = 'dispatcher.html?room=' + encodeURIComponent(S.room);
  }
  $('#btnSave').addEventListener('click', () => {
    S.settings.name = $('#setName').value.trim().slice(0, 30) || 'Айгерім';
    S.settings.codeword = $('#setCode').value.trim().slice(0, 30) || 'көктем';
    S.settings.speechLang = $('#setSpeech').value;
    S.settings.threshold = Math.max(90, Math.min(160, +$('#setThr').value || 115));
    store.set('name', S.settings.name); store.set('codeword', S.settings.codeword); store.set('speech', S.settings.speechLang); store.set('thr', S.settings.threshold);
    renderSettings(); toast(t('saved'));
  });
  $('#btnNewRoom').addEventListener('click', () => { S.room = Q.realtime.randomRoom(); store.set('room', S.room); renderSettings(); connectRt(); });
  function renderWeights() {
    const W = Q.risk.CONFIG.weights, rows = Object.keys(W.day);
    $('#weightsTbl').innerHTML = '<tr><td></td><td><b>' + t('day').replace(/^\S+\s/, '') + '</b></td><td><b>' + t('evening').replace(/^\S+\s/, '') + '</b></td></tr>' +
      rows.map(k => '<tr><td>' + k + '</td><td>' + W.day[k] + '</td><td>' + W.evening[k] + '</td></tr>').join('');
  }

  // ---------- Карта ----------
  async function initMap() {
    const cfgP = fetch('/api/config', { cache: 'no-store' }).then(r => r.ok ? r.json() : {}).catch(() => ({}));
    S.config = await Promise.race([cfgP, new Promise(r => setTimeout(() => r({}), 3500))]) || {};
    if (window.QJ_CONFIG) Object.assign(S.config, window.QJ_CONFIG); // қосымша: js/config.local.js (міндетті емес)
    S.map = await Q.map.create($('#map'), { center: Q.geo.CENTER, mapglKey: S.config.mapglKey });
    S.map.onClick(onMapClick);
    renderChips(); renderAiMode();
  }
  function onMapClick(lat, lon) {
    if (S.walking) return;
    if (S.homeMode || !S.home) { setHome({ lat, lon }); return; }
    showCell(lat, lon);
  }
  function setHome(p) {
    S.home = p; S.homeMode = false; $('#btnSetHome').classList.remove('on');
    S.map.setMarker('home', { lat: p.lat, lon: p.lon, html: '<div class="mk-home">🏠</div>', size: 32, z: 600 });
    renderHome(); enableBuild();
    if (S.school) buildRoute();
  }
  function renderHome() { const el = $('#homeStatus'); el.textContent = S.homeMode ? t('home_click') : S.home ? '✓ ' + t('home_set') : t('home_none'); el.className = 'status-line' + (S.home && !S.homeMode ? ' ok' : ''); }
  $('#btnSetHome').addEventListener('click', () => { S.homeMode = !S.homeMode; $('#btnSetHome').classList.toggle('on', S.homeMode); renderHome(); });
  $('#btnGps').addEventListener('click', () => {
    if (!navigator.geolocation) return toast(t('gps_none'));
    navigator.geolocation.getCurrentPosition(p => { // бір рет, үнемі бақылау жоқ
      const pt = { lat: p.coords.latitude, lon: p.coords.longitude };
      setHome(pt); S.map.setView(pt.lat, pt.lon, 16);
    }, () => toast(t('gps_denied')), { enableHighAccuracy: true, timeout: 10000 });
  });

  // ---------- Деректер ----------
  async function loadData() {
    $('#loading').classList.remove('hidden'); $('#btnRetry').classList.add('hidden');
    const stMap = { local: 'st_local', server: 'st_server', overpass: 'st_overpass', tiles: 'st_tiles', demo: 'st_demo' };
    try {
      const r = await Q.data.load({ onStatus: k => { const base = k.split(':')[0]; $('#loadS').textContent = t(stMap[base] || 'src_loading') + (k.includes(':') ? ' ' + k.split(':')[1] : ''); }, useServer: location.protocol !== 'file:' });
      S.data = r.data; S.src = r.source; S.log = r.log;
      $('#loadS').textContent = t('st_risk');
      await new Promise(res => setTimeout(res, 20));
      const { G, P } = Q.geo.buildGraph(r.data);
      S.G = G; S.P = P;
      S.inc = Q.geo.makeIncidents(G, P, 450);
      Q.risk.compute(G, P, S.inc);
      S.cells = Q.heat.build(G, S.inc);
      drawStatic(); drawHexes(); fillSchools();
      $('#loading').classList.add('hidden');
      if (r.synthetic) toast(t('src_demo'), 4000);
    } catch (e) {
      S.log = e.log || [{ source: 'error', ok: false, info: e.message }];
      $('#loadT').textContent = t('load_fail'); $('#loadS').textContent = (S.log || []).map(l => l.source + ': ' + l.info).join(' · ');
      $('#btnRetry').classList.remove('hidden');
    }
    $('#dataLog').textContent = (S.log || []).map(l => (l.ok ? '✓ ' : '✗ ') + l.source + ' — ' + l.info).join('\n');
    renderChips(); enableBuild();
  }
  $('#btnRetry').addEventListener('click', loadData);

  function drawHexes() {
    if (!S.cells) return;
    const on = $('#lyHeat').checked, arr = [];
    if (on) for (const c of S.cells.values()) { if (c.len < 40) continue; const sc = S.evening ? c.evening : c.day; arr.push({ boundary: Q.heat.cellBoundary(c.key), level: Q.risk.level(sc) }); }
    S.map.setHexes(arr, on);
  }
  const KIND = k => t('kind_' + ({ supermarket: 'shop', convenience: 'shop', mall: 'mall', pharmacy: 'pharmacy', police: 'police', hospital: 'hospital', clinic: 'clinic', fuel: 'fuel' }[k] || 'shop'));
  function drawStatic() {
    S.map.setPoints('schools', S.P.schools.map((s, i) => ({ lat: s.lat, lon: s.lon, html: '<div class="mk-school">🏫</div>', size: 28, title: s.name || t('school_unnamed'), onClick: () => { $('#schoolSel').value = String(i); selectSchool(i); } })), $('#lySchools').checked);
    S.map.setPoints('safe', S.P.safe.map(s => ({ lat: s.lat, lon: s.lon, html: '<div class="mk-safe">' + (s.kind === 'pharmacy' ? '✚' : s.kind === 'police' ? '★' : '✓') + '</div>', size: 20, title: KIND(s.kind) + (s.name ? ': ' + s.name : '') })), $('#lySafe').checked);
    S.map.setPoints('inc', S.inc.map(p => ({ lat: p.lat, lon: p.lon, html: '<div class="mk-inc"></div>', size: 9, title: t('inc_' + p.type) + ' (' + t('synthetic') + ')' })), $('#lyInc').checked);
  }
  $('#lyHeat').addEventListener('change', drawHexes);
  $('#lySchools').addEventListener('change', e => S.map.showGroup('schools', e.target.checked));
  $('#lySafe').addEventListener('change', e => S.map.showGroup('safe', e.target.checked));
  $('#lyInc').addEventListener('change', e => S.map.showGroup('inc', e.target.checked));

  function fillSchools() {
    if (!S.P) return;
    const sel = $('#schoolSel'), cur = sel.value;
    sel.innerHTML = '<option value="">' + t('select_school') + '</option>';
    S.P.schools.map((s, i) => ({ i, name: s.name || t('school_unnamed') + ' #' + (i + 1) }))
      .sort((a, b) => a.name.localeCompare(b.name, 'kk', { numeric: true }))
      .forEach(s => { const o = document.createElement('option'); o.value = s.i; o.textContent = s.name; sel.appendChild(o); });
    sel.value = cur;
  }
  function selectSchool(i) { S.school = S.P.schools[i]; S.map.setView(S.school.lat, S.school.lon); enableBuild(); if (S.home) buildRoute(); }
  $('#schoolSel').addEventListener('change', e => { if (e.target.value === '') { S.school = null; enableBuild(); return; } selectSchool(+e.target.value); });
  function enableBuild() { $('#btnBuild').disabled = !S.G; }

  // ---------- Күн / кеш ----------
  function setEvening(ev) {
    S.evening = ev;
    for (const [d, e] of [['#btnDay', '#btnEve'], ['#btnDay2', '#btnEve2']]) { $(d).classList.toggle('act', !ev); $(e).classList.toggle('act', ev); }
    S.map && S.map.setEvening(ev);
    drawHexes();
    if (S.res) buildRoute();
    updateZone();
    if (S.cellOpen) showCell(S.cellOpen.lat, S.cellOpen.lon);
  }
  ['#btnDay', '#btnDay2'].forEach(s => $(s).addEventListener('click', () => setEvening(false)));
  ['#btnEve', '#btnEve2'].forEach(s => $(s).addEventListener('click', () => setEvening(true)));

  // ---------- Маршрут ----------
  function routeMsg(k) { const el = $('#routeMsg'); if (!k) { el.classList.add('hidden'); return; } el.textContent = t(k); el.classList.remove('hidden'); }
  async function buildRoute() {
    if (!S.G) return;
    if (!S.home) { routeMsg('need_home'); return; }
    if (!S.school) { routeMsg('need_school'); return; }
    routeMsg('building');
    const loc = Q.routing.localRoutes(S.G, S.home, S.school, S.evening);
    const cands = loc ? [loc.short, loc.safe] : [];
    if (S.config.routing) {
      try {
        const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 13000);
        const r = await fetch('/api/route', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal, body: JSON.stringify({ from: S.home, to: S.school }) });
        clearTimeout(tm);
        if (r.ok) { const j = await r.json(); for (const rt of (j.routes || [])) if (rt.coords.length > 1) cands.push({ source: '2gis', coords: rt.coords, m: Q.routing.evalLine(S.G, rt.coords, S.evening), apiDistance: rt.distance }); }
      } catch (e) { console.warn('2GIS routing failed', e); }
    }
    const ch = Q.routing.choose(cands);
    if (!ch) { S.res = null; routeMsg('no_route'); $('#routeRes').classList.add('hidden'); S.map.setRoutes(null, null); return; }
    S.res = { short: ch.short, safe: ch.safe, cmp: Q.routing.compare(ch.short, ch.safe) };
    routeMsg(null);
    S.map.setRoutes(ch.short.coords, ch.safe.coords);
    S.map.fitBounds(ch.short.coords.concat(ch.safe.coords));
    renderRoute();
  }
  $('#btnBuild').addEventListener('click', buildRoute);
  function renderRoute() {
    if (!S.res) { $('#routeRes').classList.add('hidden'); return; }
    $('#routeRes').classList.remove('hidden');
    const { short, safe, cmp } = S.res;
    const fill = (p, r) => {
      $('#' + p + 'Dist').textContent = fmtDist(r.m.len); $('#' + p + 'Time').textContent = '~' + r.m.minutes + ' ' + t('minutes');
      pill($('#' + p + 'Risk'), r.m.index); $('#' + p + 'High').textContent = r.m.high + ' (' + Math.round(r.m.highLen) + ' ' + t('meters') + ')';
      $('#' + p + 'Src').textContent = (r.source === '2gis' ? t('source_2gis') : t('source_local')) + ' · ' + t('coverage') + ' ' + r.m.coverage + '%';
    };
    fill('rs', short); fill('rf', safe);
    $('#sExtra').textContent = (cmp.extra >= 0 ? '+' : '') + cmp.extra + ' ' + t('meters');
    $('#sDiff').textContent = cmp.riskDiff == null ? '—' : (cmp.riskDiff > 0 ? '−' + cmp.riskDiff : cmp.riskDiff === 0 ? '0' : '+' + (-cmp.riskDiff));
    // Түсіндірме (нақты есептелген мәндерден)
    let txt;
    if (cmp.same) txt = t('exp_same');
    else {
      txt = t('exp_main', { extra: cmp.extra, a: short.m.index, b: safe.m.index });
      const parts = [];
      if (cmp.highAvoided > 20) parts.push(t('av_high', { m: cmp.highAvoided }));
      if (S.evening && cmp.darkAvoided > 30) parts.push(t('av_dark', { m: cmp.darkAvoided }));
      if (cmp.conAvoided > 25) parts.push(t('av_con'));
      if (cmp.alcAvoided > 25) parts.push(t('av_alc'));
      if (parts.length) txt += ' ' + t('exp_avoid', { list: parts.join(', ') });
    }
    $('#explainT').textContent = txt;
    $('#warns').innerHTML = cmp.warnings.map(([k, p]) => '<li>⚠️ ' + Q.map.esc(t(k, p)) + '</li>').join('');
  }

  // ---------- Аймақ ақпараты ----------
  function cellAt(lat, lon) { return S.cells && S.cells.get(Q.heat.cellKey(lat, lon)); }
  function showCell(lat, lon) {
    const c = cellAt(lat, lon); S.cellOpen = { lat, lon };
    const body = $('#cellBody');
    if (!c) { body.innerHTML = '<div class="hint">' + t('r_none') + '</div>'; }
    else {
      const sc = S.evening ? c.evening : c.day;
      body.innerHTML = '<div class="kv"><span>' + t('cell_score') + ' (' + (S.evening ? t('evening') : t('day')) + ')</span><span class="riskpill lv-' + lvKey(sc) + '">' + sc + '/100 · ' + t('lvl_' + lvKey(sc)) + '</span></div>' +
        '<ul>' + Q.heat.cellReasons(c, S.evening).map(k => '<li>' + t(k) + '</li>').join('') + '</ul>' +
        '<div class="hint">' + t('cell_conf', { p: c.lightConfidence }) + '<br>' + t('cell_inc', { n: S.evening ? c.incN : c.inc - c.incN }) + '</div><div class="note">' + t('cell_note') + '</div>';
    }
    $('#cellCard').classList.add('show');
  }
  $('#cellX').addEventListener('click', () => { $('#cellCard').classList.remove('show'); S.cellOpen = null; });

  // ---------- Бала орны, аймақ, демо ----------
  function setChild(p, src) {
    S.child = p; S.childSrc = src || 'demo';
    S.map.setMarker('child', { lat: p.lat, lon: p.lon, html: '<div class="mk-child">🧒</div>', size: 36, z: 1000, onDrag: (la, lo) => { S.child = { lat: la, lon: lo }; S.childSrc = 'demo'; updateZone(); } });
    updateZone();
  }
  function zoneScore(p) { const c = p && cellAt(p.lat, p.lon); return c ? (S.evening ? c.evening : c.day) : null; }
  function updateZone() {
    const sc = zoneScore(S.child); pill($('#zoneNow'), sc);
    const red = sc != null && Q.risk.level(sc) === 'red';
    if (red && !S.inRed) {
      S.inRed = true; S.zoneAcked = false;
      $('#zoneBanner').classList.add('show'); $('#sos').classList.add('big');
      if (navigator.vibrate) try { navigator.vibrate([200, 100, 200]); } catch (e) {}
      sendAlert('ZONE');
    } else if (!red && S.inRed) {
      S.inRed = false; $('#zoneBanner').classList.remove('show'); $('#sos').classList.remove('big');
    }
  }
  $('#zoneAck').addEventListener('click', () => { S.zoneAcked = true; $('#zoneBanner').classList.remove('show'); }); // SOS үлкен күйінде қалады
  function walk(route) {
    stopWalk(); const pts = route.coords; if (!pts || pts.length < 2) return;
    let i = 0, t0 = 0; S.walking = true;
    setChild({ lat: pts[0][0], lon: pts[0][1] }, 'demo');
    S.walkTimer = setInterval(() => {
      let step = 9; // м / 100 мс
      while (step > 0 && i < pts.length - 1) {
        const seg = Q.geo.dist(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) || 0.01, left = seg * (1 - t0);
        if (step < left) { t0 += step / seg; step = 0; } else { step -= left; i++; t0 = 0; }
      }
      if (i >= pts.length - 1) { setChild({ lat: pts[pts.length - 1][0], lon: pts[pts.length - 1][1] }, 'demo'); stopWalk(); return; }
      const A = pts[i], B = pts[i + 1];
      setChild({ lat: A[0] + (B[0] - A[0]) * t0, lon: A[1] + (B[1] - A[1]) * t0 }, 'demo');
    }, 100);
  }
  function stopWalk() { clearInterval(S.walkTimer); S.walkTimer = null; S.walking = false; }
  $('#walkShort').addEventListener('click', () => S.res && walk(S.res.short));
  $('#walkSafe').addEventListener('click', () => S.res && walk(S.res.safe));
  $('#walkStop').addEventListener('click', stopWalk);

  // ---------- Байланыс және дабылдар ----------
  async function connectRt() {
    S.rt = await Q.realtime.connect({
      room: S.room, config: S.config,
      onStatus: st => { S.rtConnected = st.connected; renderChips(); },
      onMessage: m => { if (m.type === 'ACK' && m.to === S.rt.me && !m.silent) sosUI.ack(m.eta || 5); }
    });
    renderChips();
  }
  function curPos() {
    if (S.child) return { p: S.child, src: S.childSrc };
    if (S.home) return { p: S.home, src: 'home' };
    return { p: Q.geo.CENTER, src: 'demo' };
  }
  function sendAlert(type, extra) {
    const { p, src } = curPos();
    const msg = Object.assign({ type, name: S.settings.name, lat: p.lat, lon: p.lon, locSource: src, risk: zoneScore(p), evening: S.evening }, extra || {});
    return S.rt ? S.rt.send(msg) : null;
  }
  function nearestSafe() {
    if (!S.P) return null;
    const { p } = curPos(); let best = null, bd = 800;
    for (const s of S.P.safe) { if (!/^(supermarket|convenience|mall|pharmacy|fuel)$/.test(s.kind)) continue; const d = Q.geo.dist(p.lat, p.lon, s.lat, s.lon); if (d < bd) { bd = d; best = s; } }
    return best;
  }
  const safeLabel = () => { const s = nearestSafe(); if (!s) return ''; return (s.name ? '«' + s.name + '» ' : '') + KIND(s.kind); };

  const sosUI = Q.sos.init({
    btn: $('#sos'), overlay: $('#sosOv'), ackEl: $('#sosAck'), cancelBtn: $('#sosCancel'), toast,
    onFire: () => (S.lastSos = sendAlert('SOS')),
    onCancel: last => sendAlert('CANCEL', { ref: last && last.id })
  });

  // ---------- AI серік ----------
  function renderAiMode() { $('#aiMode').textContent = S.config && S.config.llm ? t('ai_mode_llm') : t('ai_mode_local'); }
  const comp = Q.companion.init({
    chatEl: $('#chat'), statusEl: $('#aiStatus'),
    getSettings: () => S.settings, llmEnabled: () => !!(S.config && S.config.llm), nearestSafeLabel: safeLabel,
    onSecret: src => { const s = nearestSafe(); sendAlert('SECRET_SOS', { src, safe: safeLabel(), safeLat: s && s.lat, safeLon: s && s.lon }); }
  });
  $('#btnAi').addEventListener('click', () => {
    if (comp.isOn()) { comp.stop(); $('#btnAi').textContent = t('ai_start'); $('#btnAi').dataset.i18n = 'ai_start'; }
    else { comp.start(); $('#btnAi').textContent = t('ai_stop'); $('#btnAi').dataset.i18n = 'ai_stop'; }
  });
  const sendTxt = () => { const v = $('#aiTxt').value; $('#aiTxt').value = ''; comp.userSaid(v, false); };
  $('#aiSend').addEventListener('click', sendTxt);
  $('#aiTxt').addEventListener('keydown', e => { if (e.key === 'Enter') sendTxt(); });

  // ---------- Сағат ----------
  Q.watch.init({
    els: { hr: $('#hr'), hrVal: $('#hrVal'), moving: $('#moving'), state: $('#wState'), modal: $('#askOv'), text: $('#askText'), count: $('#askCount'), cancel: $('#askCancel'), answers: Array.from(document.querySelectorAll('#askOv [data-a]')) },
    getThreshold: () => S.settings.threshold, isWalking: () => S.walking,
    inRiskContext: () => S.evening || S.inRed, companion: comp,
    onAnswer: (kind, hr) => {
      if (kind === 'ok') comp.speak(t('c_check_ok'));
      else if (kind === 'dog') { comp.speak(t('c_dog')); sendAlert('STRESS', { hr, reason: 'dog', safe: safeLabel() }); }
      else if (kind === 'threat') { const s = nearestSafe(); sendAlert('THREAT', { hr, safe: safeLabel(), safeLat: s && s.lat, safeLon: s && s.lon }); comp.speak(t('c_threat', { place: safeLabel() || t('c_place_default') })); }
    },
    onNoResponse: hr => sendAlert('NO_RESPONSE_SOS', { hr })
  });

  // ---------- Экспорт ----------
  $('#btnExport').addEventListener('click', () => {
    if (!S.data) return;
    if (S.src === 'demo') { toast(t('src_demo')); return; }
    const blob = new Blob([JSON.stringify(Q.data.compact(S.data))], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'kyzylorda.json'; a.click();
  });

  // ---------- Іске қосу ----------
  renderSettings(); renderWeights(); renderHome(); renderChips();
  (async () => {
    await initMap();
    connectRt();
    await loadData();
  })();
  window.QJ_APP = S; // тест және отладка үшін
})();
