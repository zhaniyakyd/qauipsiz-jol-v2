/* Qauipsiz Jol — нақты уақыттағы байланыс (бала қосымшасы ↔ диспетчер/ата-ана панелі).
   1) Supabase Realtime (SUPABASE_URL + SUPABASE_ANON_KEY берілсе) — арна: qj-<бөлме коды>.
   2) Әйтпесе ДЕМО: ашық MQTT брокерлері + BroadcastChannel. Ашық арнада баланың НАҚТЫ координатасы жіберілмейді:
      GPS орны ~1 км-ге дейін дөңгелектенеді, демо-режимдегі (синтетикалық) орындар ғана дәл жіберіледі.
   Бөлме коды кездейсоқ, тек осы құрылғыларды байланыстырады. */
(function (root) {
  'use strict';
  function randomRoom() {
    const a = 'abcdefghjkmnpqrstuvwxyz23456789'; let s = '';
    const r = (root.crypto && root.crypto.getRandomValues) ? root.crypto.getRandomValues(new Uint32Array(10)) : Array.from({ length: 10 }, () => Math.random() * 4e9);
    for (let i = 0; i < 10; i++) s += a[r[i] % a.length];
    return s;
  }
  function loadScript(src, ms) {
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; const tm = setTimeout(() => rej(new Error('timeout')), ms || 10000); s.onload = () => { clearTimeout(tm); res(); }; s.onerror = () => { clearTimeout(tm); rej(new Error('load')); }; document.head.appendChild(s); });
  }

  /* privacy: публичная арнада GPS координатасын дөңгелектеу */
  function protectLocation(msg, transport) {
    if (msg.lat == null) return msg;
    if (transport === 'supabase') { msg.loc = msg.locSource === 'demo' ? 'demo' : 'exact'; return msg; }
    if (msg.locSource !== 'demo') { msg.lat = Math.round(msg.lat * 100) / 100; msg.lon = Math.round(msg.lon * 100) / 100; msg.loc = 'approx'; }
    else msg.loc = 'demo';
    return msg;
  }

  async function connect(opts) {
    const { room, onMessage, onStatus, config } = opts;
    const ME = 'u_' + randomRoom().slice(0, 7);
    const seen = new Set();
    let transport = 'local', sendFns = [];
    const deliver = m => { if (!m || !m.id || seen.has(m.id)) return; seen.add(m.id); if (m.from === ME) return; try { onMessage(m); } catch (e) { console.error(e); } };
    // BroadcastChannel — бір браузер ішінде әрқашан
    try { const bc = new BroadcastChannel('qj-' + room); bc.onmessage = e => deliver(e.data); sendFns.push(m => bc.postMessage(m)); } catch (e) {}

    const status = s => { transport = s.transport || transport; onStatus && onStatus(s); };
    if (config && config.supabaseUrl && config.supabaseAnonKey) {
      try {
        if (!root.supabase) await loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js', 10000);
        const client = root.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey);
        const ch = client.channel('qj-' + room, { config: { broadcast: { self: false } } });
        ch.on('broadcast', { event: 'alert' }, ({ payload }) => deliver(payload));
        await new Promise((resolve, reject) => {
          const tm = setTimeout(() => reject(new Error('timeout')), 8000);
          ch.subscribe(st => { if (st === 'SUBSCRIBED') { clearTimeout(tm); resolve(); } else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') { clearTimeout(tm); reject(new Error(st)); } });
        });
        sendFns.push(m => ch.send({ type: 'broadcast', event: 'alert', payload: m }));
        status({ transport: 'supabase', connected: true });
        return api();
      } catch (e) { console.warn('Supabase failed, demo transport', e); }
    }
    // Демо MQTT
    const clients = [];
    const mq = () => clients.some(c => c.connected);
    try {
      if (!root.mqtt) await loadScript('https://cdn.jsdelivr.net/npm/mqtt@5.10.1/dist/mqtt.min.js', 10000);
      const TOPIC = 'qauipsizjol/v2/' + room;
      for (const url of ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt']) {
        const c = root.mqtt.connect(url, { clientId: 'qj_' + randomRoom().slice(0, 8), reconnectPeriod: 4000, connectTimeout: 8000, clean: true });
        c.on('connect', () => { c.subscribe(TOPIC); status({ transport: 'demo', connected: true }); });
        c.on('close', () => status({ transport: 'demo', connected: mq() })); c.on('error', () => {});
        c.on('message', (t, p) => { try { deliver(JSON.parse(p.toString())); } catch (e) {} });
        clients.push(c);
      }
      sendFns.push(m => { const s = JSON.stringify(m); for (const c of clients) if (c.connected) c.publish(TOPIC, s); });
      transport = 'demo';
    } catch (e) { console.warn('MQTT unavailable', e); }
    status({ transport: clients.length ? 'demo' : 'local', connected: mq() });
    return api();

    function api() {
      return {
        me: ME, room, transport: () => transport,
        send(m) {
          m = Object.assign({}, m);
          m.id = ME + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6); m.from = ME; m.ts = Date.now(); m.demo = true;
          protectLocation(m, transport);
          seen.add(m.id);
          for (const f of sendFns) { try { f(m); } catch (e) {} }
          return m;
        }
      };
    }
  }

  root.QJ = root.QJ || {}; root.QJ.realtime = { connect, randomRoom, protectLocation };
})(window);
