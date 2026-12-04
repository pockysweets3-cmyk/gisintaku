// Feedback tiers (awesome-gamedev game-feel + Sakurai's hit-stop / shake / flash rules).
// Hit-stop freezes the simulation for a short REAL-time window; shake is trauma² on summed sines
// and decays in real time; flash alternates light and dark so it reads on bright and dark frames.
export const TIERS = {
  small: { trauma: 0.15, stop: 0, flash: 0 },
  medium: { trauma: 0.38, stop: 0.05, flash: 0 },
  large: { trauma: 0.8, stop: 0.12, flash: 0.14 },
};
export function createFeel(config) {
  const st = { trauma: 0, stopUntil: 0, flashT: 0, flashCol: '#ffffff', t: 0 };
  return {
    st,
    fire(tier, opts = {}) {
      const T = TIERS[tier];
      st.trauma = Math.min(1, st.trauma + (opts.trauma ?? T.trauma));
      const stop = opts.stop ?? T.stop;
      if (stop > 0) st.stopUntil = Math.max(st.stopUntil, performance.now() + stop * 1000);
      const fl = opts.flash ?? T.flash;
      if (fl > 0 && config.flashes) { st.flashT = fl; st.flashMax = fl; st.flashCol = opts.col || '#ffffff'; }
    },
    stopped() { return performance.now() < st.stopUntil; },
    update(realDt) { st.trauma = Math.max(0, st.trauma - realDt * 1.4); st.flashT = Math.max(0, st.flashT - realDt); st.t += realDt; },
    // camera offset in metres; summed sines at unrelated rates, never per-frame random
    shake() {
      const s = st.trauma * st.trauma * config.shakeScale, t = st.t * 30;
      return { x: 0.9 * s * Math.sin(t * 1.7), y: 0.55 * s * Math.sin(t * 2.3 + 1), roll: 0.02 * s * Math.sin(t * 1.1 + 2) };
    },
    drawFlash(ctx, W, H) {
      if (st.flashT <= 0) return;
      const k = st.flashT / st.flashMax;
      // first half light, second half a dark beat (Sakurai 221: mix light and dark)
      if (k > 0.5) { ctx.fillStyle = st.flashCol; ctx.globalAlpha = (k - 0.5) * 0.9; }
      else { ctx.fillStyle = '#000000'; ctx.globalAlpha = k * 0.35; }
      ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
    },
  };
}
