/* Qauipsiz Jol — ашық салмақты қауіп моделі (0–100 «Қауіп индексі»).
   Бұл қылмыс ықтималдығы ЕМЕС, қоршаған орта қауіпсіздігінің көрсеткіші.
   Белгісіз дерек «қауіпсіз» деп есептелмейді, ол UNKNOWN (0.5) болады. */
(function (root) {
  'use strict';
  const geo = (typeof module !== 'undefined' && module.exports) ? require('./geo-core.js') : root.QJ.geo;

  const CONFIG = {
    thresholds: { yellow: 35, red: 65 }, // 0–34 жасыл, 35–64 сары, 65–100 қызыл
    radius: { lamp: 35, construction: 90, garages: 90, alcohol: 120, safe: 70, incidents: 200, kdeSigma: 70 },
    // Индикаторлардың салмақтары (әрқайсысы 0..1). Соңғы балл = 100 × clamp(base + Σ w·x)
    weights: {
      day:     { base: 0.05, street: 0.35, darkness: 0.10, incidents: 0.40, construction: 0.15, garages: 0.12, alcohol: 0.12, safePlaces: -0.12 },
      evening: { base: 0.08, street: 0.30, darkness: 0.40, incidents: 0.45, construction: 0.20, garages: 0.20, alcohol: 0.20, safePlaces: -0.10 }
    },
    // Көше түрінің жаяу жүргінші үшін қаупі (0..1)
    street: { primary: .35, primary_link: .35, secondary: .3, secondary_link: .3, tertiary: .3, tertiary_link: .3, unclassified: .5, residential: .45, living_street: .35, pedestrian: .1, footway: .4, cycleway: .4, path: .75, track: .85, service: .7, steps: .55 },
    // Жарық туралы дерек болмаса: басты көшелер жарық болуы ықтимал, бірақ сенімділік төмен
    litPrior: { primary: .75, primary_link: .75, secondary: .7, secondary_link: .7, tertiary: .6, tertiary_link: .6, pedestrian: .6 }
  };

  const clamp01 = x => Math.max(0, Math.min(1, x));

  /* Әр қабырғаға индикаторлар мен day/evening баллдарын есептейді. */
  function compute(G, P, incidents, cfg) {
    cfg = cfg || CONFIG;
    const R = cfg.radius;
    const lampI = new geo.PIdx(P.lamps, 100), conI = new geo.PIdx(P.construction, 150), garI = new geo.PIdx(P.garages, 150);
    const alcI = new geo.PIdx(P.alcohol, 150), safeI = new geo.PIdx(P.safe, 100), incI = new geo.PIdx(incidents, 150);
    const hasLampData = P.lamps.length > 0;
    for (const e of G.edges) {
      // Жарық: 1 = жарық, 0 = жарықсыз, 0.5 = белгісіз
      let light, lightKnown;
      if (/^(yes|24\/7|automatic|limited|interval)$/.test(e.lit)) { light = 1; lightKnown = true; }
      else if (e.lit === 'no' || e.lit === 'disused') { light = 0; lightKnown = true; }
      else if (hasLampData && lampI.near(e.mlat, e.mlon, R.lamp).length) { light = 0.95; lightKnown = true; }
      else { light = cfg.litPrior[e.hw] != null ? cfg.litPrior[e.hw] : 0.5; lightKnown = false; }
      if (!lightKnown && cfg.litPrior[e.hw] == null) light = 0.5; // UNKNOWN
      let kd = 0, kn = 0, cnt = 0, cntN = 0;
      for (const [i, d] of incI.near(e.mlat, e.mlon, R.incidents)) {
        const w = Math.exp(-(d * d) / (2 * R.kdeSigma * R.kdeSigma));
        if (incidents[i].night) { kn += w; if (d < 120) cntN++; } else kd += w;
        if (d < 120) cnt++;
      }
      e.ind = {
        street: cfg.street[e.hw] != null ? cfg.street[e.hw] : 0.5,
        darkness: 1 - light, lightKnown,
        incidentsDay: clamp01((kd + kn * 0.4) / 2.5), incidentsEve: clamp01((kn + kd * 0.3) / 2.5),
        construction: conI.near(e.mlat, e.mlon, R.construction).length ? 1 : 0,
        garages: garI.near(e.mlat, e.mlon, R.garages).length ? 1 : 0,
        alcohol: clamp01(alcI.near(e.mlat, e.mlon, R.alcohol).length / 2),
        safePlaces: clamp01(safeI.near(e.mlat, e.mlon, R.safe).length / 2),
        incCount: cnt, incCountN: cntN
      };
      e.rd = score(e.ind, 'day', cfg); e.rn = score(e.ind, 'evening', cfg);
    }
    return G;
  }

  function score(ind, mode, cfg) {
    const w = (cfg || CONFIG).weights[mode];
    const inc = mode === 'day' ? ind.incidentsDay : ind.incidentsEve;
    const s = w.base + w.street * ind.street + w.darkness * ind.darkness + w.incidents * inc + w.construction * ind.construction + w.garages * ind.garages + w.alcohol * ind.alcohol + w.safePlaces * ind.safePlaces;
    return Math.round(100 * clamp01(s));
  }

  const scoreOf = (e, evening) => evening ? e.rn : e.rd;
  function level(s, cfg) { const t = (cfg || CONFIG).thresholds; return s >= t.red ? 'red' : s >= t.yellow ? 'yellow' : 'green'; }

  // Қабырғаның негізгі себептері (кілттер, аудармасы language.js-те)
  function reasons(ind, evening) {
    const out = [];
    if (evening && ind.darkness >= 0.6) out.push(ind.lightKnown ? 'r_dark' : 'r_dark_unknown');
    if ((evening ? ind.incidentsEve : ind.incidentsDay) > 0.25) out.push('r_incidents');
    if (ind.construction) out.push('r_construction');
    if (ind.garages) out.push('r_garages');
    if (ind.alcohol > 0) out.push('r_alcohol');
    if (ind.street >= 0.7) out.push('r_backstreet');
    if (ind.safePlaces > 0) out.push('r_safe_nearby');
    return out;
  }

  const api = { CONFIG, compute, score, scoreOf, level, reasons };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.QJ = root.QJ || {}; root.QJ.risk = api; }
})(typeof window !== 'undefined' ? window : this);
