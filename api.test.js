/* Serverless функциялар тесті (fetch жасанды): config, route, companion, osm */
'use strict';
const assert = require('assert');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ✓ ' + m); };
function mockRes() { const r = { statusCode: 200, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b || ''; } }; return r; }
const call = async (h, req) => { const res = mockRes(); await h(Object.assign({ method: 'GET', headers: {} }, req), res); return { status: res.statusCode, json: JSON.parse(res.body || '{}'), headers: res.headers }; };
(async () => {
  console.log('API tests');
  const ENV = { ...process.env };
  const reset = () => { for (const k of ['DGIS_MAPGL_KEY', 'DGIS_ROUTING_KEY', 'GEMINI_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'SUPABASE_URL', 'SUPABASE_ANON_KEY']) delete process.env[k]; };
  reset();
  const config = require('../api/config.js');
  let r = await call(config, {});
  ok(r.json.mapglKey === '' && r.json.routing === false && r.json.llm === false, 'config: no keys → all disabled');
  process.env.DGIS_MAPGL_KEY = 'pub-123'; process.env.DGIS_ROUTING_KEY = 'SECRET-ROUTE'; process.env.OPENAI_API_KEY = 'SECRET-LLM';
  r = await call(config, {});
  const raw = JSON.stringify(r.json);
  ok(r.json.mapglKey === 'pub-123' && r.json.routing === true && r.json.llm === true, 'config: public key exposed, flags true');
  ok(!raw.includes('SECRET-ROUTE') && !raw.includes('SECRET-LLM'), 'config: secret keys NOT exposed');

  // route
  const route = require('../api/route.js');
  let sent;
  global.fetch = async (url, opt) => { sent = { url, body: JSON.parse(opt.body) }; return { ok: true, status: 200, json: async () => ({ result: [{ total_distance: 900, total_duration: 700, maneuvers: [{ outcoming_path: { geometry: [{ selection: 'LINESTRING(65.50 44.84 0, 65.501 44.841 0)' }, { selection: 'LINESTRING(65.501 44.841 0, 65.502 44.842 0)' }] } }] }] }) }; };
  r = await call(route, { method: 'POST', body: { from: { lat: 44.84, lon: 65.50 }, to: { lat: 44.842, lon: 65.502 } } });
  ok(r.status === 200 && r.json.routes.length === 1 && r.json.routes[0].coords.length === 3, 'route: WKT parsed, duplicate joint removed');
  ok(sent.url.startsWith('https://routing.api.2gis.com/routing/7.0.0/global?key=') && sent.body.transport === 'walking' && sent.body.points[0].type === 'walking', 'route: official endpoint, transport=walking');
  r = await call(route, { method: 'POST', body: { from: { lat: 51.1, lon: 71.4 }, to: { lat: 44.84, lon: 65.5 } } });
  ok(r.status === 400, 'route: points outside Kyzylorda rejected');
  delete process.env.DGIS_ROUTING_KEY;
  r = await call(route, { method: 'POST', body: {} });
  ok(r.status === 501, 'route: 501 when key missing');

  // companion
  const comp = require('../api/companion.js');
  global.fetch = async (url, opt) => { sent = { url, body: JSON.parse(opt.body), headers: opt.headers }; return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'Жарайды, жарық көшемен жүр.' } }] }) }; };
  r = await call(comp, { method: 'POST', body: { lang: 'kk', mode: 'covert', safePlace: 'Magnum', messages: [{ role: 'user', text: 'сәлем' }] } });
  ok(r.status === 200 && r.json.reply.includes('Жарайды'), 'companion: LLM reply returned');
  ok(sent.body.messages[0].content.includes('SECRET MODE') && sent.body.messages[0].content.includes('Kazakh') && sent.headers.Authorization === 'Bearer SECRET-LLM', 'companion: covert system prompt, key only in server header');
  r = await call(comp, { method: 'POST', body: { messages: [] } });
  ok(r.status === 400, 'companion: invalid request rejected');
  delete process.env.OPENAI_API_KEY;
  r = await call(comp, { method: 'POST', body: { messages: [{ role: 'user', text: 'hi' }] } });
  ok(r.status === 501, 'companion: 501 when no LLM key (client uses local script)');

  // osm
  const osm = require('../api/osm.js');
  const demo = require('../data/kyzylorda-demo.json');
  const roadsOnly = { elements: demo.elements.filter(e => e.type === 'way' && e.tags.highway) }, poiOnly = { elements: demo.elements.filter(e => !(e.type === 'way' && e.tags.highway)) };
  global.fetch = async (u, o) => ({ ok: true, status: 200, json: async () => (decodeURIComponent(o.body).includes('street_lamp') ? poiOnly : roadsOnly) });
  r = await call(osm, {});
  ok(r.status === 200 && r.json.v === 'qj1' && r.json.w.length > 50, 'osm: compact qj1 payload (' + Math.round(JSON.stringify(r.json).length / 1024) + ' KB)');
  ok(/s-maxage=86400/.test(r.headers['Cache-Control']), 'osm: CDN cache header');
  const loader = require('../js/data-loader.js'), geo = require('../js/geo-core.js');
  const back = loader.normalize(r.json); const g1 = geo.buildGraph(demo).G, g2 = geo.buildGraph(back).G;
  ok(Math.abs(g1.edges.length - g2.edges.length) <= 2 && g2.nodeIdx.pts.length === g2.lat.length, 'osm: compact → expand keeps graph (' + g2.edges.length + ' edges, connected)');
  global.fetch = async () => { throw new Error('down'); };
  r = await call(osm, {});
  ok(r.status === 502, 'osm: 502 when Overpass unreachable');
  console.log('\n' + pass + ' passed');
})().catch(e => { console.error(e); process.exit(1); });
