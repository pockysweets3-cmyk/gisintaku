'use strict';
// ===== audio: Web Audio で合成する効果音 =====
(function () {
  const A = BB.A = { on: true, ctx: null };
  let ctx, master, noiseBuf, crowdGain;
  A.unlock = function () {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => { }); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ctx = A.ctx = new AC();
      master = ctx.createGain(); master.gain.value = A.on ? 0.8 : 0; master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // 観客のざわめき
      const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.5;
      crowdGain = ctx.createGain(); crowdGain.gain.value = 0.035; src.connect(bp); bp.connect(crowdGain); crowdGain.connect(master); src.start();
    } catch (e) { ctx = null; }
  };
  A.setOn = function (v) { A.on = v; if (master) master.gain.value = v ? 0.8 : 0; };
  function env(g, t, a, peak, dec) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
  function noise(freq, q, peak, dec, type, when) {
    if (!ctx) return; const t = ctx.currentTime + (when || 0); const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = q; const g = ctx.createGain(); env(g, t, 0.003, peak, dec);
    s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dec + 0.1);
  }
  function tone(freq, peak, dec, type, when, slide) {
    if (!ctx) return; const t = ctx.currentTime + (when || 0); const o = ctx.createOscillator(); o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dec);
    const g = ctx.createGain(); env(g, t, 0.004, peak, dec); o.connect(g); g.connect(master); o.start(t); o.stop(t + dec + 0.1);
  }
  A.bat = function (q) { // q 0..1 当たりの良さ
    noise(1800 + q * 1800, 1.2, 0.5 + q * 0.5, 0.05 + q * 0.04); tone(900 + q * 500, 0.3 + q * 0.4, 0.07, 'triangle', 0, 300); tone(170, 0.25 + q * 0.35, 0.12, 'sine', 0, 70);
    if (q > 0.8) { noise(5000, 0.7, 0.35, 0.18, 'highpass'); tone(2400, 0.12, 0.3, 'sine'); }
  };
  A.tip = function () { noise(3200, 2, 0.3, 0.03); };
  A.mitt = function (v) { noise(420, 1.1, 0.5 + v * 0.4, 0.09); tone(130, 0.5, 0.1, 'sine', 0, 60); };
  A.whoosh = function () { noise(900, 0.8, 0.22, 0.16, 'bandpass'); };
  A.catchBall = function () { noise(600, 1.3, 0.4, 0.06); };
  A.bounce = function () { noise(300, 1, 0.2, 0.05); };
  A.ui = function () { tone(880, 0.12, 0.05, 'square'); };
  A.ui2 = function () { tone(660, 0.12, 0.05, 'square'); tone(990, 0.12, 0.07, 'square', 0.05); };
  A.bad = function () { tone(180, 0.18, 0.16, 'sawtooth', 0, 110); };
  A.call = function (kind) {
    if (kind === 'strike') { tone(520, 0.2, 0.09, 'square'); tone(780, 0.2, 0.14, 'square', 0.09); }
    else if (kind === 'ball') tone(330, 0.16, 0.12, 'square');
    else if (kind === 'out') { tone(392, 0.2, 0.1, 'square'); tone(294, 0.2, 0.2, 'square', 0.1); }
    else if (kind === 'safe') { tone(523, 0.18, 0.08, 'square'); tone(659, 0.18, 0.08, 'square', 0.08); tone(784, 0.18, 0.16, 'square', 0.16); }
    else if (kind === 'k') { [659, 587, 523, 392].forEach((f, i) => tone(f, 0.2, 0.12, 'square', i * 0.09)); }
  };
  A.cheer = function (lv) { // 歓声
    if (!ctx) return; const t = ctx.currentTime; const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 0.4;
    const g = ctx.createGain(); const dur = 1.2 + lv * 2.2; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.12 + lv * 0.22, t + 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.1);
  };
  A.fanfare = function () { const n = [523, 659, 784, 1047, 784, 1047, 1319]; n.forEach((f, i) => { tone(f, 0.2, 0.22, 'square', i * 0.11); tone(f / 2, 0.14, 0.22, 'triangle', i * 0.11); }); };
  A.win = function () { [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, 0.2, 0.3, 'triangle', i * 0.14)); };
  A.lose = function () { [392, 370, 330, 262].forEach((f, i) => tone(f, 0.18, 0.4, 'triangle', i * 0.22)); };
  A.coin = function () { tone(1320, 0.12, 0.05, 'square'); tone(1760, 0.12, 0.1, 'square', 0.05); };
  A.up = function () { [523, 659, 784].forEach((f, i) => tone(f, 0.15, 0.1, 'square', i * 0.06)); };
  A.tick = function (u) { tone(300 + u * 500, 0.05, 0.03, 'sine'); };
})();
