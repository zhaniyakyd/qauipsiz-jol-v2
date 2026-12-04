/* Qauipsiz Jol — SOS батырмасы: 3 секунд басып тұру (ерте жіберсе — болдырылмайды), кейін «Мен қауіпсізбін» арқылы болдырмау. */
(function (root) {
  'use strict';
  /* ctx: { btn, overlay, ackEl, cancelBtn, toast(text), onFire() -> msg, onCancel(msg) } */
  function init(ctx) {
    const btn = ctx.btn; let t0 = 0, raf = 0, last = null;
    const reset = (early) => {
      if (t0 && early) ctx.toast(root.QJ.i18n.t('sos_cancelled'));
      cancelAnimationFrame(raf); t0 = 0; btn.style.setProperty('--p', '0%'); btn.classList.remove('holding');
    };
    const tick = () => {
      const p = Math.min(1, (performance.now() - t0) / 3000);
      btn.style.setProperty('--p', (p * 100).toFixed(1) + '%');
      if (p >= 1) { t0 = 0; reset(false); fire(); return; }
      raf = requestAnimationFrame(tick);
    };
    btn.addEventListener('pointerdown', e => { e.preventDefault(); t0 = performance.now(); btn.classList.add('holding'); raf = requestAnimationFrame(tick); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => btn.addEventListener(ev, () => { if (t0) reset(true); }));
    btn.addEventListener('contextmenu', e => e.preventDefault());
    btn.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !t0) { e.preventDefault(); t0 = performance.now(); btn.classList.add('holding'); raf = requestAnimationFrame(tick); } });
    btn.addEventListener('keyup', e => { if ((e.key === 'Enter' || e.key === ' ') && t0) reset(true); });
    function fire() {
      if (navigator.vibrate) try { navigator.vibrate(300); } catch (e) {}
      last = ctx.onFire();
      ctx.ackEl.textContent = root.QJ.i18n.t('sos_wait');
      ctx.overlay.classList.add('show');
    }
    ctx.cancelBtn.addEventListener('click', () => { ctx.overlay.classList.remove('show'); ctx.onCancel(last); });
    return { ack(eta) { ctx.ackEl.textContent = root.QJ.i18n.t('sos_ack', { m: eta }); } };
  }
  root.QJ = root.QJ || {}; root.QJ.sos = { init };
})(window);
