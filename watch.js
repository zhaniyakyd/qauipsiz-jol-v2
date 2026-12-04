/* Qauipsiz Jol Watch — смарт-сағат СИМУЛЯЦИЯСЫ.
   Шарт: пульс ≥ шек ЖӘНЕ қозғалыс жоқ (2.5 сек) -> «Бәрі жақсы ма?» -> жауап немесе кері санақ (болдырмауға болады) -> демо-сигнал.
   Пульс тарихы сақталмайды. Бұл медициналық диагноз емес. */
(function (root) {
  'use strict';
  const I = () => root.QJ.i18n;
  /* ctx: { els:{hr, hrVal, moving, state, modal, text, count, cancel, answers}, getThreshold(), isWalking(), inRiskContext(), companion, onAnswer(kind, hr), onNoResponse(hr) } */
  function init(ctx) {
    const W = { hr: 72, since: 0, cool: 0, timer: null, left: 0, open: false };
    const E = ctx.els;
    E.hr.addEventListener('input', () => { W.hr = +E.hr.value; render(); });
    function render() {
      E.hrVal.textContent = W.hr;
      E.hrVal.parentElement.classList.toggle('hi', W.hr >= ctx.getThreshold());
    }
    function stateText() {
      const moving = E.moving.checked || ctx.isWalking(), high = W.hr >= ctx.getThreshold();
      return { stressed: high && !moving, key: !high ? 'st_normal' : moving ? 'st_high_moving' : 'st_stress' };
    }
    setInterval(() => {
      const s = stateText();
      E.state.textContent = I().t(s.key); E.state.className = 'pill ' + (s.stressed ? 'pill-red' : W.hr >= ctx.getThreshold() ? 'pill-yellow' : 'pill-green');
      if (s.stressed) { if (!W.since) W.since = Date.now(); if (Date.now() - W.since > (ctx.inRiskContext() ? 1500 : 2500) && !W.open && Date.now() > W.cool) ask(); }
      else W.since = 0;
    }, 500);
    function ask() {
      W.open = true; W.left = 20;
      E.text.textContent = I().t('ask_text', { hr: W.hr });
      E.modal.classList.add('show');
      ctx.companion.speak(I().t('c_check'));
      ctx.companion.setAwaitCheck(answer);
      tick();
      W.timer = setInterval(() => { W.left--; tick(); if (W.left <= 0) answer('none'); }, 1000);
    }
    function tick() { E.count.textContent = I().t('countdown', { s: W.left }); }
    function close() { clearInterval(W.timer); W.open = false; W.since = 0; W.cool = Date.now() + 30000; ctx.companion.setAwaitCheck(null); E.modal.classList.remove('show'); }
    function answer(kind) {
      if (!W.open) return;
      close();
      if (kind === 'none') ctx.onNoResponse(W.hr); else ctx.onAnswer(kind, W.hr);
    }
    E.cancel.addEventListener('click', () => { if (!W.open) return; close(); ctx.companion.speak(I().t('alert_cancelled')); });
    E.answers.forEach(b => b.addEventListener('click', () => answer(b.dataset.a)));
    render();
    return { hr: () => W.hr };
  }
  root.QJ = root.QJ || {}; root.QJ.watch = { init };
})(window);
