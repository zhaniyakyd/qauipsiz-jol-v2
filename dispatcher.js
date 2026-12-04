/* Qauipsiz Jol — диспетчер / ата-ана панелі (ДЕМО-мониторинг, 102-ге қосылмаған). */
(function () {
  'use strict';
  const Q = window.QJ, I = Q.i18n, t = I.t, $ = s => document.querySelector(s);
  const TYPES = {
    SOS: { cls: 'em', em: true }, SECRET_SOS: { cls: 'em', em: true }, NO_RESPONSE_SOS: { cls: 'em', em: true }, THREAT: { cls: 'em', em: true },
    ZONE: { cls: 'warn', em: false }, STRESS: { cls: 'warn', em: false }, CANCEL: { cls: 'ok', em: false }
  };
  const D = { events: [], filter: 'all', sel: null, map: null, rt: null, audio: null, config: {} };
  const params = new URLSearchParams(location.search);
  $('#roomIn').value = (params.get('room') || '').trim();
  $('#langSel').value = I.get();
  $('#langSel').addEventListener('change', e => I.set(e.target.value));
  I.onChange(() => { renderAll(); renderChip(); });
  I.apply();

  const fmtT = ts => new Date(ts).toLocaleTimeString(I.get() === 'en' ? 'en-GB' : I.get() === 'ru' ? 'ru-RU' : 'kk-KZ', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const lv = r => r == null ? 'none' : r >= 65 ? 'red' : r >= 35 ? 'yellow' : 'green';
  const esc = Q.map.esc;

  function beep(em) {
    const a = D.audio; if (!a) return;
    const now = a.currentTime, n = em ? 6 : 2;
    for (let i = 0; i < n; i++) {
      const o = a.createOscillator(), g = a.createGain();
      o.type = em ? 'square' : 'sine'; o.frequency.setValueAtTime(em ? (i % 2 ? 660 : 880) : 740, now + i * .22);
      g.gain.setValueAtTime(.0001, now + i * .22); g.gain.exponentialRampToValueAtTime(em ? .18 : .1, now + i * .22 + .02); g.gain.exponentialRampToValueAtTime(.0001, now + i * .22 + .2);
      o.connect(g).connect(a.destination); o.start(now + i * .22); o.stop(now + i * .22 + .21);
    }
  }
  function renderChip() {
    const tr = D.rt ? D.rt.transport() : null;
    $('#chipRt').className = 'chip ' + (tr === 'supabase' ? 'ok' : tr === 'demo' ? (D.connected ? 'warn' : 'bad') : '');
    $('#chipRtT').textContent = tr ? t('rt_' + tr) : '…';
    const e = D.events.filter(x => TYPES[x.type].em).length, w = D.events.filter(x => TYPES[x.type].cls === 'warn').length;
    $('#counts').textContent = t('d_counts', { e, w });
  }
  function locText(m) { return m.loc === 'demo' ? t('d_coords_demo') : m.loc === 'approx' ? t('d_coords_approx') : t('d_coords_exact'); }

  function cardHTML(m) {
    const T = TYPES[m.type];
    const status = T.em ? (m.acked ? '<span class="st st-ack">' + t('d_acked') + '</span>' : '<span class="st st-new">' + t('d_new') + '</span>') : '<span class="st st-info">' + (T.cls === 'warn' ? t('d_parent') : '✓') + '</span>';
    let extra = '';
    if (m.type === 'SECRET_SOS' || m.type === 'THREAT') extra = '<div class="secret">🔇 ' + esc(t('d_secret_note', { place: m.safe || '—' })) + '</div>';
    if (m.hr) extra += '<div class="meta">' + t('d_hr') + ': <b>' + m.hr + '</b> ' + t('bpm') + (m.reason === 'dog' ? ' · ' + t('ans_dog') : '') + '</div>';
    return '<h4><span>' + esc(t('t_' + m.type)) + '</span>' + status + '</h4>' +
      '<div class="meta">👧 ' + esc(m.name || '—') + ' · ' + fmtT(m.ts) + ' · ' + (m.evening ? t('evening') : t('day')) +
      '<br>' + t('risk_index') + ': <span class="riskpill lv-' + lv(m.risk) + '">' + (m.risk == null ? '—' : m.risk + '/100') + '</span> · 📍 ' + locText(m) + '</div>' + extra +
      '<div class="acts">' + (T.em ? '<button class="btn sm pri" data-act="ack"' + (m.acked ? ' disabled' : '') + '>' + (m.acked ? t('d_acked') : t('d_ack')) + '</button><button class="btn sm" data-act="notify"' + (m.notified ? ' disabled' : '') + '>' + (m.notified ? t('d_notified') : t('d_notify')) + '</button>' : '') + '<button class="btn sm" data-act="show">' + t('d_show') + '</button></div>';
  }
  function renderAll() {
    const list = $('#list');
    if (!D.events.length) { list.innerHTML = '<div class="empty">' + t('d_empty') + '</div>'; return; }
    list.innerHTML = '';
    for (const m of D.events) {
      const T = TYPES[m.type], kind = T.em || m.type === 'CANCEL' ? 'em' : 'parent';
      if (D.filter !== 'all' && D.filter !== kind) continue;
      const el = document.createElement('div');
      el.className = 'ev ' + T.cls + (m._new ? ' new' : '') + (D.sel === m.id ? ' sel' : '');
      el.innerHTML = cardHTML(m);
      el.addEventListener('click', ev => {
        const b = ev.target.closest('button[data-act]');
        if (b) { ev.stopPropagation(); act(m, b.dataset.act); return; }
        select(m);
      });
      list.appendChild(el);
      m._new = false;
    }
    if (D.sel) { const m = D.events.find(x => x.id === D.sel); if (m) detail(m); }
  }
  function act(m, a) {
    if (a === 'ack' && !m.acked) {
      m.acked = true; const eta = 3 + Math.floor(Math.random() * 5);
      D.rt.send({ type: 'ACK', to: m.from, ref: m.id, eta, silent: m.type !== 'SOS' }); // жасырын SOS-қа экранда ештеңе көрсетілмейді
    }
    if (a === 'notify') m.notified = true;
    if (a === 'show') select(m);
    drawMarkers(); renderAll();
  }
  function select(m) { D.sel = m.id; if (m.lat != null) D.map.setView(m.lat, m.lon, 16); detail(m); renderAll(); }
  function detail(m) {
    const rows = [[t('d_type'), t('t_' + m.type)], [t('d_time'), fmtT(m.ts)], [t('d_status'), TYPES[m.type].em ? (m.acked ? t('d_acked') : t('d_new')) : '—'],
      [t('risk_index'), m.risk == null ? '—' : m.risk + '/100'], [t('d_location'), m.lat != null ? (+m.lat).toFixed(m.loc === 'approx' ? 2 : 5) + ', ' + (+m.lon).toFixed(m.loc === 'approx' ? 2 : 5) + '<br><small>' + locText(m) + '</small>' : '—']];
    if (m.hr) rows.push([t('d_hr'), m.hr + ' ' + t('bpm')]);
    if (m.safe) rows.push(['🛡', esc(m.safe)]);
    $('#detBody').innerHTML = '<table>' + rows.map(r => '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>').join('') + '</table><p class="hint">' + t('sos_demo_note') + '</p>';
    $('#detail').classList.add('show');
  }
  $('#detX').addEventListener('click', () => { $('#detail').classList.remove('show'); D.sel = null; renderAll(); });
  function drawMarkers() {
    const pts = D.events.filter(m => m.lat != null).map(m => {
      const T = TYPES[m.type], c = T.em ? (m.acked ? 'done' : '') : T.cls === 'warn' ? 'y' : 'g';
      return { lat: m.lat, lon: m.lon, html: '<div class="mk-alert ' + c + '"></div>', size: 22, title: t('t_' + m.type) + ' · ' + fmtT(m.ts), onClick: () => select(m) };
    });
    D.map.setPoints('alerts', pts, true);
    const safe = D.events.filter(m => m.safeLat != null).map(m => ({ lat: m.safeLat, lon: m.safeLon, html: '<div class="mk-safe">✓</div>', size: 20, title: m.safe || '' }));
    D.map.setPoints('safe', safe, true);
  }
  document.querySelectorAll('.filters [data-f]').forEach(b => b.addEventListener('click', () => {
    D.filter = b.dataset.f; document.querySelectorAll('.filters [data-f]').forEach(x => x.classList.toggle('on', x === b)); renderAll();
  }));

  function onMsg(m) {
    if (!TYPES[m.type]) return;
    if (m.type === 'CANCEL' && m.ref) { const o = D.events.find(x => x.id === m.ref); if (o) o.cancelled = true; }
    m._new = true; D.events.unshift(m);
    if (D.events.length > 200) D.events.length = 200;
    beep(TYPES[m.type].em);
    renderAll(); renderChip(); drawMarkers();
    if (TYPES[m.type].em && m.lat != null) D.map.setView(m.lat, m.lon, 16);
  }

  async function start() {
    const room = $('#roomIn').value.trim();
    if (!room) { $('#roomIn').focus(); return; }
    try { D.audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {}
    $('#startOv').classList.remove('show');
    $('#roomLbl').textContent = room;
    history.replaceState(null, '', '?room=' + encodeURIComponent(room));
    const cfgP = fetch('/api/config', { cache: 'no-store' }).then(r => r.ok ? r.json() : {}).catch(() => ({}));
    D.config = await Promise.race([cfgP, new Promise(r => setTimeout(() => r({}), 3500))]) || {};
    D.map = await Q.map.create($('#map'), { center: Q.geo.CENTER, mapglKey: D.config.mapglKey });
    D.map.setView(Q.geo.CENTER.lat, Q.geo.CENTER.lon, 13);
    D.rt = await Q.realtime.connect({ room, config: D.config, onMessage: onMsg, onStatus: st => { D.connected = st.connected; renderChip(); } });
    renderChip(); renderAll();
  }
  $('#btnStart').addEventListener('click', start);
  $('#roomIn').addEventListener('keydown', e => { if (e.key === 'Enter') start(); });
  window.QJ_DISP = D;
})();
