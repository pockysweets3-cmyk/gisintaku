// audio.js — WebAudio で作る効果音と曲。音声ファイルは使わない。
export function createAudio() {
  let ctx = null, master, sfx, mus, noiseBuf, vol = 0.7, musicOn = true, mode = null, timer = null, nextT = 0, stepI = 0;
  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = vol;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5;
    master.connect(comp); comp.connect(ctx.destination);
    sfx = ctx.createGain(); sfx.gain.value = 0.9; sfx.connect(master);
    mus = ctx.createGain(); mus.gain.value = 0.2; mus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  function out(o) {
    const g = ctx.createGain(); g.gain.value = o.vol ?? 1;
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan || 0)); g.connect(p); p.connect(o.dest || sfx); }
    else g.connect(o.dest || sfx);
    return g;
  }
  // アタックを強く、残響はほどほど
  function tone(dest, type, f0, f1, dur, gain, delay = 0, attack = 0.004) {
    const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.03);
  }
  function noise(dest, ftype, f0, f1, dur, gain, delay = 0, q = 0.8) {
    const t = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = ftype; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.03);
  }
  const S = {
    load: (d, o) => { tone(d, 'sine', [0, 520, 700, 930, 390][o.el] || 500, [0, 780, 1050, 1400, 560][o.el] || 700, 0.09, 0.35); noise(d, 'highpass', 5000, 5000, 0.03, 0.15); },
    // 溜め: 低い唸り + 上がっていく息 + 最後に集まる高い粒
    windup: (d, o) => { const D = o.dur || 0.3; tone(d, 'sawtooth', 110, 440, D, 0.11, 0, 0.05); tone(d, 'sine', 55, 110, D, 0.2, 0, 0.04); noise(d, 'bandpass', 400, 3400, D, 0.13, 0, 2.5); tone(d, 'triangle', 1400, 2800, D * 0.5, 0.07, D * 0.5, D * 0.3); },
    cast_FF: (d) => { noise(d, 'lowpass', 400, 2400, 0.32, 0.7); tone(d, 'sawtooth', 170, 70, 0.3, 0.35); },
    cast_II: (d) => { [0, 0.03, 0.06, 0.09, 0.12].forEach((t, i) => tone(d, 'triangle', 2300 - i * 120, 900, 0.11, 0.28, t)); noise(d, 'highpass', 4500, 7000, 0.2, 0.45); },
    cast_LL: (d) => { noise(d, 'bandpass', 2600, 1200, 0.2, 0.9, 0, 1.2); tone(d, 'square', 110, 55, 0.18, 0.4); for (let i = 1; i < 4; i++) noise(d, 'highpass', 3000, 3000, 0.03, 0.5, i * 0.045); },
    cast_FI: (d) => { noise(d, 'lowpass', 3200, 350, 0.5, 1.0); tone(d, 'sine', 130, 45, 0.32, 0.6); },
    cast_FL: (d) => { tone(d, 'sine', 1500, 320, 0.95, 0.2, 0, 0.1); noise(d, 'bandpass', 2400, 500, 0.95, 0.12, 0, 3); },
    cast_IL: (d) => { [1200, 1500, 1900].forEach((f, i) => tone(d, 'triangle', f, f * 1.01, 0.25, 0.3, i * 0.04)); noise(d, 'highpass', 6000, 6000, 0.12, 0.2); },
    cast_EE: (d) => { noise(d, 'lowpass', 500, 120, 0.4, 0.9); tone(d, 'sine', 95, 48, 0.3, 0.8); },
    cast_FE: (d) => { tone(d, 'square', 300, 180, 0.08, 0.3); noise(d, 'bandpass', 3000, 5000, 0.3, 0.25, 0.05, 2); },
    cast_IE: (d) => { [700, 880, 1100].forEach((f, i) => tone(d, 'triangle', f, f * 0.98, 0.3, 0.25, i * 0.05)); tone(d, 'sawtooth', 70, 110, 0.4, 0.3, 0, 0.1); noise(d, 'lowpass', 400, 150, 0.4, 0.6); },
    cast_LE: (d) => { tone(d, 'sawtooth', 160, 520, 0.2, 0.22, 0, 0.03); noise(d, 'bandpass', 1200, 3200, 0.2, 0.3, 0, 3); },
    cast_WW: (d) => { noise(d, 'bandpass', 300, 1800, 0.9, 0.8, 0, 1.2); noise(d, 'bandpass', 900, 400, 0.9, 0.4, 0.1, 2); },
    cast_FW: (d) => { noise(d, 'lowpass', 600, 3000, 0.5, 0.9); tone(d, 'sawtooth', 110, 60, 0.5, 0.4); },
    cast_IW: (d) => { noise(d, 'highpass', 2500, 6000, 0.8, 0.45); [1500, 1900, 2400].forEach((f, i) => tone(d, 'triangle', f, f * 0.97, 0.3, 0.16, i * 0.07)); },
    cast_LW: (d) => { noise(d, 'lowpass', 300, 700, 0.7, 0.7); tone(d, 'sine', 60, 85, 0.7, 0.5, 0, 0.1); noise(d, 'highpass', 3000, 3000, 0.04, 0.4, 0.3); },
    cast_aF: (d) => { noise(d, 'lowpass', 500, 2000, 0.16, 0.5); tone(d, 'sawtooth', 220, 110, 0.14, 0.25); },
    cast_aI: (d) => { tone(d, 'triangle', 2100, 900, 0.13, 0.4); noise(d, 'highpass', 4500, 7000, 0.09, 0.4); },
    cast_aL: (d) => { noise(d, 'bandpass', 2800, 1400, 0.12, 0.7, 0, 1.2); tone(d, 'square', 140, 70, 0.1, 0.3); },
    cast_aE: (d) => { noise(d, 'lowpass', 420, 140, 0.2, 0.8); tone(d, 'sine', 120, 60, 0.16, 0.6); },
    cast_aW: (d) => { noise(d, 'bandpass', 1400, 4200, 0.13, 0.5, 0, 2.2); },
    dodge_mF: (d) => { tone(d, 'sine', 170, 50, 0.3, 0.7); noise(d, 'lowpass', 2000, 300, 0.3, 0.7); },
    dodge_mI: (d) => { noise(d, 'highpass', 5000, 2500, 0.35, 0.3); tone(d, 'triangle', 1600, 2300, 0.3, 0.14); },
    dodge_mL: (d) => { noise(d, 'highpass', 3000, 3000, 0.05, 0.7); tone(d, 'square', 200, 900, 0.1, 0.3); noise(d, 'bandpass', 700, 2800, 0.2, 0.6, 0.03, 1.5); },
    dodge_mE: (d) => { noise(d, 'lowpass', 500, 200, 0.15, 0.6); tone(d, 'sine', 110, 70, 0.12, 0.5); },
    dodge_mW: (d) => { noise(d, 'bandpass', 700, 3600, 0.2, 0.5, 0, 1.4); },
    strike: (d) => { noise(d, 'lowpass', 600, 110, 0.6, 0.35, 0.06); noise(d, 'highpass', 2500, 2500, 0.04, 0.8); noise(d, 'bandpass', 900, 300, 0.25, 0.6, 0.02, 1); tone(d, 'square', 90, 50, 0.14, 0.3); },
    cast_EW: (d) => { noise(d, 'lowpass', 300, 900, 0.5, 0.8); tone(d, 'sine', 70, 130, 0.5, 0.6, 0, 0.1); },
    grab: (d) => { tone(d, 'sine', 380, 760, 0.16, 0.3); tone(d, 'square', 95, 140, 0.16, 0.12); },
    throw: (d) => { noise(d, 'bandpass', 500, 2600, 0.22, 0.7, 0, 1.2); tone(d, 'sine', 140, 60, 0.2, 0.6); },
    thud: (d) => { tone(d, 'sine', 130, 45, 0.18, 0.9, 0, 0.002); noise(d, 'lowpass', 900, 200, 0.14, 0.8); },
    crate: (d) => { noise(d, 'bandpass', 1400, 700, 0.12, 0.7, 0, 1.5); tone(d, 'square', 220, 90, 0.08, 0.3); },
    crumble: (d) => { noise(d, 'lowpass', 1100, 140, 0.9, 0.9); tone(d, 'sine', 85, 40, 0.5, 0.7); for (let i = 1; i < 6; i++) noise(d, 'bandpass', 700 + i * 150, 400, 0.07, 0.45, i * 0.09 + Math.random() * 0.04, 1.5); },
    meteorHit: (d) => { noise(d, 'highpass', 2500, 2500, 0.06, 0.8); tone(d, 'sine', 120, 28, 1.0, 1.0, 0, 0.002); tone(d, 'sine', 60, 22, 1.5, 0.8, 0.04, 0.01); noise(d, 'lowpass', 1500, 70, 1.1, 1.0); noise(d, 'lowpass', 340, 60, 2.2, 0.5, 0.12); for (let i = 0; i < 7; i++) noise(d, 'bandpass', 1700 + i * 380, 800, 0.06, 0.2, 0.35 + i * 0.14 + Math.random() * 0.07, 3); },
    // 溜め: 上がり続ける唸りと息。満ちた合図は明るい2音と低い一打ち
    charge: (d) => { tone(d, 'sawtooth', 90, 360, 0.75, 0.1, 0, 0.1); tone(d, 'sine', 180, 720, 0.75, 0.09, 0, 0.2); noise(d, 'bandpass', 600, 5200, 0.75, 0.12, 0, 3); },
    charged: (d) => { tone(d, 'triangle', 1320, 1320, 0.22, 0.32); tone(d, 'triangle', 1980, 1980, 0.3, 0.22, 0.05); tone(d, 'sine', 110, 60, 0.25, 0.5, 0, 0.002); noise(d, 'highpass', 6000, 6000, 0.05, 0.25); },
    // 強化技を放つ: 無音に近い吸い込みのあと、重い一撃と長い残り
    powCast: (d) => { noise(d, 'highpass', 3000, 3000, 0.04, 0.7); tone(d, 'sine', 150, 34, 0.7, 1.0, 0.02, 0.002); tone(d, 'sawtooth', 70, 35, 0.5, 0.35, 0.02); noise(d, 'lowpass', 2400, 120, 0.8, 0.8, 0.02); noise(d, 'bandpass', 1200, 4200, 0.4, 0.3, 0.1, 2); },
    // 爆発: 鋭い立ち上がり + 低い胴鳴り + 長く引く残り + ぱらぱら落ちる破片
    explode: (d) => { noise(d, 'highpass', 2600, 2600, 0.035, 0.6); tone(d, 'sine', 160, 40, 0.45, 0.95, 0, 0.002); noise(d, 'lowpass', 1900, 150, 0.55, 0.9); noise(d, 'lowpass', 420, 90, 1.1, 0.35, 0.08); for (let i = 0; i < 3; i++) noise(d, 'bandpass', 2200 + i * 500, 1200, 0.05, 0.18, 0.25 + i * 0.11 + Math.random() * 0.05, 3); },
    explodeBig: (d) => { noise(d, 'highpass', 2200, 2200, 0.05, 0.8); tone(d, 'sine', 130, 30, 0.9, 1.0, 0, 0.002); tone(d, 'sine', 65, 24, 1.3, 0.8, 0.03, 0.01); noise(d, 'lowpass', 1700, 80, 1.0, 1.0); noise(d, 'lowpass', 360, 60, 2.0, 0.45, 0.1); for (let i = 0; i < 6; i++) noise(d, 'bandpass', 1800 + i * 420, 900, 0.06, 0.2, 0.3 + i * 0.13 + Math.random() * 0.06, 3); },
    // 雷: 割れる音が2度(2度目の光に合わせる)+ 遠くへ転がる低い音
    thunder: (d) => { noise(d, 'highpass', 3200, 3200, 0.03, 0.7); noise(d, 'highpass', 2600, 2600, 0.04, 0.5, 0.1); noise(d, 'lowpass', 700, 120, 0.7, 0.4, 0.05); tone(d, 'sine', 70, 38, 0.5, 0.35, 0.05); },
    impact: (d) => { noise(d, 'highpass', 3500, 6000, 0.1, 0.5); tone(d, 'triangle', 1700, 700, 0.1, 0.25); },
    pillarBreak: (d) => { noise(d, 'highpass', 3000, 5000, 0.22, 0.45); [1700, 1300, 950].forEach((f, i) => tone(d, 'triangle', f, f * 0.9, 0.16, 0.2, i * 0.03)); },
    hit: (d, o) => { const k = 0.5 + 0.25 * (o.tier || 1); tone(d, 'sine', 240, 62, 0.13, 0.9 * k, 0, 0.002); noise(d, 'bandpass', 1500, 600, 0.06, 0.8 * k, 0, 1); if ((o.tier || 0) >= 2) tone(d, 'sine', 90, 38, 0.24, 0.8); },
    hurt: (d) => { tone(d, 'square', 150, 60, 0.2, 0.35); noise(d, 'lowpass', 700, 200, 0.2, 0.7); },
    item_hp: (d) => { [523, 659, 784, 1047].forEach((f, i) => tone(d, 'triangle', f, f, 0.16, 0.26, i * 0.055)); },
    item_mana: (d) => { [880, 1175, 1760].forEach((f, i) => tone(d, 'sine', f, f * 1.01, 0.2, 0.24, i * 0.05)); noise(d, 'highpass', 6000, 8000, 0.12, 0.15); },
    item_ult: (d) => { [392, 587, 784, 1175, 1568].forEach((f, i) => tone(d, 'triangle', f, f, 0.2, 0.24, i * 0.05)); tone(d, 'sine', 196, 392, 0.4, 0.3); },
    itemUp: (d) => { tone(d, 'sine', 1320, 1760, 0.14, 0.2); },
    buff: (d) => { [660, 880, 1320].forEach((f, i) => tone(d, 'triangle', f, f * 1.02, 0.22, 0.24, i * 0.05)); noise(d, 'highpass', 5000, 7000, 0.18, 0.2); tone(d, 'sine', 180, 240, 0.3, 0.3, 0, 0.02); },
    curse: (d) => { tone(d, 'sine', 220, 42, 0.7, 0.9, 0, 0.01); tone(d, 'sawtooth', 110, 40, 0.5, 0.3); noise(d, 'lowpass', 900, 90, 0.7, 0.7); },
    reflect: (d) => { tone(d, 'triangle', 900, 2200, 0.12, 0.5); noise(d, 'highpass', 4000, 4000, 0.06, 0.4); },
    dodge: (d) => { noise(d, 'bandpass', 800, 2600, 0.17, 0.35, 0, 1.5); },
    evade: (d) => { tone(d, 'sine', 1300, 1900, 0.09, 0.2); },
    nomana: (d) => { tone(d, 'square', 170, 170, 0.05, 0.14); tone(d, 'square', 130, 130, 0.07, 0.14, 0.07); },
    count: (d) => { tone(d, 'sine', 620, 620, 0.1, 0.4); },
    go: (d) => { tone(d, 'sine', 930, 930, 0.3, 0.45); tone(d, 'sine', 1395, 1395, 0.3, 0.25); },
    death: (d) => { tone(d, 'sawtooth', 320, 55, 0.5, 0.4); noise(d, 'lowpass', 1200, 200, 0.4, 0.5); },
    ringout: (d) => { tone(d, 'sine', 1000, 180, 0.9, 0.3, 0, 0.05); },
    win: (d) => { [587, 740, 880, 1109, 1319].forEach((f, i) => tone(d, 'triangle', f, f, 0.35, 0.3, i * 0.09)); },
    lose: (d) => { [466, 415, 349, 277].forEach((f, i) => tone(d, 'triangle', f, f, 0.4, 0.25, i * 0.14)); },
    round: (d) => { tone(d, 'triangle', 440, 440, 0.2, 0.25); tone(d, 'triangle', 660, 660, 0.3, 0.25, 0.12); },
    ui_move: (d) => { tone(d, 'sine', 880, 880, 0.04, 0.2); },
    ui_ok: (d) => { tone(d, 'sine', 660, 990, 0.12, 0.3); },
    shrink: (d) => { noise(d, 'lowpass', 300, 120, 0.8, 0.5); tone(d, 'sine', 70, 50, 0.8, 0.5); },
  };
  S.heal = (d) => { tone(d, 'sine', 660, 990, 0.16, 0.16); tone(d, 'sine', 990, 1320, 0.2, 0.1, 0.08); };
  S.root = (d) => { noise(d, 'lowpass', 500, 180, 0.22, 0.6); tone(d, 'triangle', 220, 110, 0.18, 0.25); };
  // 新しい属性の音は、近い手ざわりの音を借りる
  const ALIAS = { cast_aG: 'cast_aE', cast_aD: 'cast_aW', cast_aP: 'cast_aI', cast_GG: 'cast_LW', cast_FG: 'cast_FL', cast_IG: 'cast_FL', cast_LG: 'cast_LL', cast_EG: 'cast_EW', cast_WG: 'cast_FI',
    cast_DD: 'cast_LW', cast_GD: 'cast_FL', cast_FD: 'cast_FF', cast_ID: 'cast_II', cast_LD: 'cast_LL', cast_ED: 'cast_IL', cast_WD: 'cast_IW',
    cast_PP: 'cast_IW', cast_GP: 'cast_FW', cast_DP: 'cast_aI', cast_FP: 'cast_FW', cast_IP: 'cast_FI', cast_LP: 'cast_IE', cast_EP: 'cast_IE', cast_WP: 'cast_FI',
    dodge_mG: 'dodge_mE', dodge_mD: 'dodge_mW', dodge_mP: 'dodge_mW' };
  for (const k in ALIAS) if (!S[k]) S[k] = S[ALIAS[k]];
  function play(name, o = {}) {
    if (!ctx || ctx.state !== 'running' || !S[name]) return;
    if ((o.vol ?? 1) <= 0.02) return;
    S[name](out(o), o);
  }

  // ---- 曲: 低い音の動き+7th/9thの和音+和音外の音を使う旋律 ----
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const BARS = [
    { bass: 38, pad: [53, 57, 60, 64] },      // Dm9
    { bass: 34, pad: [50, 57, 62, 64] },      // Bbmaj7(#11)
    { bass: 43, pad: [53, 58, 62, 69] },      // Gm9
    { bass: 45, pad: [55, 58, 61, 65] },      // A7(b9,b13)
    { bass: 38, pad: [53, 57, 60, 64] },      // Dm9
    { bass: 39, pad: [50, 55, 58, 65] },      // Ebmaj7(9)
    { bass: 36, pad: [51, 55, 58, 65] },      // Cm11
    { bass: 45, pad: [49, 55, 60, 65] },      // A7alt
  ];
  // [小節, 16分, 音, 長さ(16分)] 掛留・経過音を混ぜる
  const MEL = [[0, 2, 69, 3], [0, 6, 67, 1], [0, 7, 64, 4], [0, 14, 65, 2], [1, 0, 64, 5], [1, 8, 62, 2], [1, 11, 57, 4],
    [2, 2, 62, 2], [2, 5, 65, 2], [2, 8, 69, 3], [2, 12, 70, 3], [3, 0, 68, 4], [3, 6, 65, 2], [3, 10, 61, 5],
    [4, 2, 72, 3], [4, 6, 69, 1], [4, 7, 67, 4], [4, 13, 65, 3], [5, 2, 67, 4], [5, 8, 62, 2], [5, 11, 63, 4],
    [6, 1, 65, 2], [6, 4, 67, 2], [6, 8, 63, 3], [6, 12, 60, 3], [7, 0, 61, 3], [7, 4, 65, 2], [7, 8, 68, 2], [7, 11, 64, 5]];
  const BASSPAT = [0, -1, -1, 0, -1, -1, 7, -1, 0, -1, 10, -1, -1, 12, -1, 11];
  function schedule() {
    if (!ctx || !mode) return;
    const bpm = mode === 'battle' ? 118 : 92, st = 60 / bpm / 4;
    while (nextT < ctx.currentTime + 0.25) {
      const bar = Math.floor(stepI / 16) % 8, s16 = stepI % 16, B = BARS[bar], t = nextT - ctx.currentTime;
      if (s16 === 0) for (const n of B.pad) { tone(mus, 'triangle', mtof(n), mtof(n), st * 15, 0.11, t, 0.25); }
      const bp = BASSPAT[s16];
      if (bp >= 0 && (mode === 'battle' || s16 % 8 === 0)) tone(mus, 'sawtooth', mtof(B.bass + bp) / 1, mtof(B.bass + bp), st * 1.8, 0.2, t, 0.01);
      if (mode === 'battle') {
        if (s16 % 4 === 0) { tone(mus, 'sine', 120, 45, 0.12, 0.5, t, 0.002); }
        if (s16 % 4 === 2) noise(mus, 'highpass', 7000, 7000, 0.04, 0.12, t);
        if (s16 === 4 || s16 === 12) noise(mus, 'bandpass', 1800, 1800, 0.09, 0.22, t, 0.7);
      }
      for (const m of MEL) if (m[0] === bar && m[1] === s16) tone(mus, 'sine', mtof(m[2]), mtof(m[2]), st * m[3] * 1.1, mode === 'battle' ? 0.16 : 0.2, t, 0.02);
      nextT += st; stepI++;
    }
  }
  function music(m) {
    if (m === mode && (timer || !m)) return;
    mode = musicOn ? m : null;
    if (timer) { clearInterval(timer); timer = null; }
    if (ctx && mode) { nextT = ctx.currentTime + 0.1; stepI = 0; timer = setInterval(schedule, 60); }
  }
  let wanted = null;
  return {
    init, play,
    music(m) { wanted = m; music(m); },
    setVolume(v) { vol = v; if (master) master.gain.value = v; },
    setMusic(on) { musicOn = on; mode = '_'; music(on ? wanted : null); },
    get volume() { return vol; }, get musicOn() { return musicOn; },
  };
}
