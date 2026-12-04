/* GET /api/config — браузерге тек ЖАРИЯ баптауларды береді.
   Құпия кілттер (DGIS_ROUTING_KEY, LLM кілттері) ешқашан жіберілмейді, тек олардың бар-жоғы (true/false). */
'use strict';
module.exports = function handler(req, res) {
  const env = process.env;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({
    mapglKey: env.DGIS_MAPGL_KEY || '',            // MapGL кілті браузерде көрінеді — 2GIS кабинетінде доменмен шектеңіз
    routing: !!env.DGIS_ROUTING_KEY,               // кілттің өзі емес, тек бар екені
    llm: !!(env.GEMINI_API_KEY || env.OPENAI_API_KEY || env.ANTHROPIC_API_KEY),
    supabaseUrl: env.SUPABASE_URL || '',
    supabaseAnonKey: env.SUPABASE_ANON_KEY || ''   // anon кілт жария болуға арналған (RLS/Realtime ережелерімен қорғалады)
  }));
};
