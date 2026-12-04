/* Qauipsiz Jol — AI серік: дауыс тану (Web Speech API), құпия сөз -> жасырын демо-SOS,
   LLM (/api/companion) немесе жергілікті сценарий. Дауыс жазылмайды, құпия сөз ешқайда жіберілмейді. */
(function (root) {
  'use strict';
  const I = () => root.QJ.i18n;
  function norm(s) { return (s || '').toLowerCase().replace(/ё/g, 'е').replace(/[.,!?;:«»"()\-–—]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function lev(a, b) { const m = a.length, n = b.length; const d = Array.from({ length: m + 1 }, (_, i) => [i]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; }
  function hasCodeword(text, word) {
    const sw = norm(word); if (!sw) return false;
    const t = norm(text); if ((' ' + t + ' ').includes(' ' + sw) ) return true;
    return t.split(' ').some(w => w.length >= 4 && Math.abs(w.length - sw.length) <= 3 && lev(w.slice(0, sw.length + 1), sw) <= (sw.length >= 6 ? 2 : 1));
  }
  const rx = k => new RegExp('(^|\\s)(' + I().t(k) + ')', 'i');

  /* ctx: { chatEl, statusEl, getSettings(), onSecret(source), nearestSafeLabel(), llmEnabled() } */
  function init(ctx) {
    const C = { on: false, rec: null, covert: false, speakingUntil: 0, history: [], awaitCheck: null, interim: null };
    const bubble = (cls, text) => { const d = document.createElement('div'); d.className = 'msg ' + cls; d.textContent = text; ctx.chatEl.appendChild(d); ctx.chatEl.scrollTop = ctx.chatEl.scrollHeight; return d; };
    const pick = a => a[Math.floor(Math.random() * a.length)];
    const place = () => ctx.nearestSafeLabel() || I().t('c_place_default');

    function speak(text) {
      const sw = ctx.getSettings().codeword;
      if (sw && norm(text).includes(norm(sw))) text = text.split(new RegExp(sw, 'ig')).join('…');
      bubble('ai', text);
      C.history.push({ role: 'assistant', text });
      if (!('speechSynthesis' in root)) return;
      try {
        const u = new SpeechSynthesisUtterance(text);
        const lang = I().get(), vs = speechSynthesis.getVoices();
        const v = vs.find(x => x.lang && x.lang.toLowerCase().startsWith(lang)) || (lang === 'kk' ? vs.find(x => /^ru/i.test(x.lang)) : null);
        if (v) { u.voice = v; u.lang = v.lang; } else u.lang = I().speechCode();
        C.speakingUntil = Date.now() + 30000;
        u.onend = u.onerror = () => { C.speakingUntil = Date.now() + 700; };
        speechSynthesis.cancel(); speechSynthesis.speak(u);
      } catch (e) {}
    }

    function scripted(text, mode) {
      const t = norm(text);
      if (mode === 'covert') return pick(I().t('c_covert_more')).replace('{place}', place());
      if (rx('kw_dog').test(t)) return I().t('c_dog');
      if (rx('kw_fear').test(t)) return I().t('c_fear');
      if (rx('kw_tired').test(t)) return I().t('c_tired');
      if (rx('kw_hello').test(t)) return I().t('c_greet', { name: ctx.getSettings().name });
      if (rx('kw_school').test(t)) return I().t('c_school');
      if (rx('kw_ok').test(t)) return I().t('c_ok');
      return pick(I().t('c_small'));
    }

    async function reply(text) {
      const mode = C.covert ? 'covert' : 'normal';
      if (ctx.llmEnabled()) {
        try {
          const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 9000);
          const r = await fetch('/api/companion', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal, body: JSON.stringify({ lang: I().get(), mode, safePlace: place(), messages: C.history.slice(-8) }) });
          clearTimeout(tm);
          if (r.ok) { const j = await r.json(); if (j.reply) return speak(j.reply); }
        } catch (e) { console.warn('LLM fallback', e); }
      }
      speak(scripted(text, mode));
    }

    function secret(src) {
      if (C.covert) return;
      C.covert = true;
      ctx.onSecret(src || 'voice');
      setTimeout(() => speak(I().t('c_covert_first', { place: place() })), 1200);
    }

    function userSaid(text, fromVoice) {
      text = (text || '').trim(); if (!text) return;
      bubble('me', text);
      if (!C.covert && hasCodeword(text, ctx.getSettings().codeword)) { secret(fromVoice ? 'voice' : 'text'); return; } // құпия сөз тарихқа жазылмайды
      C.history.push({ role: 'user', text });
      if (C.awaitCheck) { const t = norm(text); const cb = C.awaitCheck; if (rx('kw_dog').test(t)) return cb('dog'); if (rx('kw_threat').test(t)) return cb('threat'); if (rx('kw_ok').test(t)) return cb('ok'); }
      setTimeout(() => reply(text), 400);
    }

    function startRec() {
      const SR = root.SpeechRecognition || root.webkitSpeechRecognition;
      if (!SR) { bubble('sys', I().t('ai_no_speech')); return false; }
      const r = new SR(); r.continuous = true; r.interimResults = true; r.lang = ctx.getSettings().speechLang || I().speechCode();
      r.onresult = ev => {
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const tr = ev.results[i][0].transcript;
          if (!C.covert && hasCodeword(tr, ctx.getSettings().codeword)) { if (C.interim) { C.interim.remove(); C.interim = null; } bubble('me', tr); secret('voice'); continue; }
          if (ev.results[i].isFinal) { if (C.interim) { C.interim.remove(); C.interim = null; } if (Date.now() < C.speakingUntil) continue; userSaid(tr, true); }
          else if (Date.now() >= C.speakingUntil) { if (!C.interim) C.interim = bubble('me int', tr); else C.interim.textContent = tr; }
        }
      };
      r.onerror = e => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { bubble('sys', I().t('ai_mic_denied')); stop(); }
        else if (e.error === 'language-not-supported') { const alt = r.lang === 'ru-RU' ? 'en-US' : 'ru-RU'; bubble('sys', I().t('ai_lang_fallback', { l: alt })); r.lang = alt; }
      };
      r.onend = () => { if (C.on) { try { r.start(); } catch (e) {} } };
      try { r.start(); C.rec = r; return true; } catch (e) { bubble('sys', I().t('ai_no_speech')); return false; }
    }

    function start() {
      C.on = true; C.covert = false; C.history = [];
      ctx.statusEl.textContent = '🔴 ' + I().t('ai_listening');
      startRec();
      speak(I().t('c_greet', { name: ctx.getSettings().name }));
    }
    function stop() {
      C.on = false; try { C.rec && C.rec.stop(); } catch (e) {} C.rec = null;
      ctx.statusEl.textContent = I().t('ai_off');
      try { speechSynthesis.cancel(); } catch (e) {}
    }
    return {
      start, stop, isOn: () => C.on, userSaid, speak, secret, isCovert: () => C.covert, resetCovert: () => { C.covert = false; },
      setAwaitCheck(cb) { C.awaitCheck = cb; }
    };
  }
  root.QJ = root.QJ || {}; root.QJ.companion = { init, hasCodeword, norm };
})(window);
