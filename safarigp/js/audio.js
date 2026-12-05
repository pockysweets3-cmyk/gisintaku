'use strict';
/* 音: 効果音は WebAudio で重ねて合成(ノイズ+共鳴+鋭い立ち上がり)。BGM は 152BPM のループ。 */
const SND = {
  ctx: null, muted: false, bgm: false, step: 0, next: 0, level: 1,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = 0.85;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.18;
    this.master.connect(comp); comp.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.gain.value = 0.9; this.sfx.connect(this.master);
    this.mus = c.createGain(); this.mus.gain.value = 0.42; this.mus.connect(this.master);
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.nb = nb;
    const loop = (type, f, q) => { const s = c.createBufferSource(); s.buffer = nb; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(this.sfx); s.start(); return { fl, g }; };
    this.wind = loop('lowpass', 500, 0.5); this.skid = loop('bandpass', 2400, 3);
    if (c.state === 'suspended') c.resume().catch(() => {});
  },
  tone(o) {
    const c = this.ctx; if (!c) return; const t = c.currentTime + (o.delay || 0), os = c.createOscillator(), g = c.createGain();
    os.type = o.type || 'sine'; os.frequency.setValueAtTime(o.f, t);
    if (o.f2) os.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t + o.dur * (o.bend || 1));
    if (o.f3) os.frequency.exponentialRampToValueAtTime(Math.max(20, o.f3), t + o.dur);
    if (o.vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = o.vib; lg.gain.value = o.f * 0.03; l.connect(lg); lg.connect(os.frequency); l.start(t); l.stop(t + o.dur + 0.05); }
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.vol || 0.2, t + (o.att || 0.005)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    let out = os;
    if (o.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; os.connect(f); out = f; }
    out.connect(g); g.connect(o.bus || this.sfx); os.start(t); os.stop(t + o.dur + 0.05);
  },
  noise(o) {
    const c = this.ctx; if (!c) return; const t = c.currentTime + (o.delay || 0), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.nb; s.loop = true; f.type = o.type || 'bandpass'; f.Q.value = o.q || 1; f.frequency.setValueAtTime(o.f, t);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(Math.max(30, o.f2), t + o.dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.vol || 0.2, t + (o.att || 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    s.connect(f); f.connect(g); g.connect(o.bus || this.sfx); s.start(t, Math.random()); s.stop(t + o.dur + 0.05);
  },
  duck(db, dur) { const c = this.ctx; if (!c) return; const t = c.currentTime, v = 0.42 * Math.pow(10, -db / 20); this.mus.gain.cancelScheduledValues(t); this.mus.gain.setTargetAtTime(v, t, 0.02); this.mus.gain.setTargetAtTime(0.42, t + dur, 0.15); },
  last: {},
  play(n, a) {
    if (!this.ctx) return; const now = this.ctx.currentTime, v = (a && a.vol) || 1;
    if (this.last[n] && now - this.last[n] < (SND.gapMs[n] || 0.03)) return; this.last[n] = now;
    const T = (o) => this.tone(o), N = (o) => this.noise(o), r = (x) => x * (0.94 + Math.random() * 0.12);
    switch (n) {
      case 'hoof': N({ f: r(a.heavy ? 380 : 900), dur: 0.05, vol: 0.1 * v, q: 2 }); T({ f: r(a.heavy ? 70 : 110), f2: 45, dur: 0.07, vol: (a.heavy ? 0.3 : 0.14) * v }); break;
      case 'step': N({ f: r(1500), dur: 0.03, vol: 0.06, q: 2 }); break;
      case 'boost': N({ f: 500, f2: 4200, dur: 0.55, vol: 0.3 * v, q: 0.8 }); T({ f: 120, f2: 420, dur: 0.45, type: 'sawtooth', vol: 0.14 * v, lp: 1800 }); break;
      case 'pad': N({ f: 900, f2: 5000, dur: 0.3, vol: 0.22, q: 1 }); T({ f: 520, f2: 1040, dur: 0.16, type: 'triangle', vol: 0.18 }); break;
      case 'apple': { const k = Math.min(12, a.n || 0); T({ f: 880 * 2 ** (k / 12), dur: 0.09, type: 'triangle', vol: 0.16 }); T({ f: 1320 * 2 ** (k / 12), dur: 0.12, type: 'triangle', vol: 0.13, delay: 0.05 }); break; }
      case 'box': [1047, 1319, 1568, 1976, 2349].forEach((f, i) => T({ f, dur: 0.14, type: 'triangle', vol: 0.14, delay: i * 0.045 })); N({ f: 6000, dur: 0.2, vol: 0.08, type: 'highpass' }); break;
      case 'tick': T({ f: r(1500), dur: 0.03, type: 'square', vol: 0.05 }); break;
      case 'itemGet': T({ f: 1319, dur: 0.1, type: 'triangle', vol: 0.2 }); T({ f: 1760, dur: 0.25, type: 'triangle', vol: 0.2, delay: 0.08 }); break;
      case 'hit': T({ f: 170, f2: 48, dur: 0.22, vol: 0.55 * v }); N({ f: 1400, f2: 300, dur: 0.14, vol: 0.4 * v, type: 'lowpass' }); N({ f: 3200, dur: 0.03, vol: 0.3 * v, q: 0.7 }); this.duck(4, 0.3); break;
      case 'bump': T({ f: 140, f2: 70, dur: 0.1, vol: 0.3 * v }); N({ f: 800, dur: 0.05, vol: 0.14 * v, q: 1 }); break;
      case 'thrown': T({ f: 1100, f2: 240, dur: 0.6, vol: 0.2, vib: 9 }); T({ f: 210, f2: 420, f3: 150, bend: 0.4, dur: 0.3, type: 'triangle', vol: 0.25, delay: 0.02 }); break;
      case 'whistle': T({ f: 2200, f2: 3100, dur: 0.16, vol: 0.22, vib: 30 }); T({ f: 3100, f2: 2500, dur: 0.24, vol: 0.22, delay: 0.17, vib: 30 }); break;
      case 'mount': T({ f: 392, f2: 784, dur: 0.11, type: 'triangle', vol: 0.25 }); T({ f: 784, f2: 1175, dur: 0.18, type: 'triangle', vol: 0.22, delay: 0.09 }); N({ f: 500, dur: 0.08, vol: 0.15, type: 'lowpass' }); break;
      case 'explosion': N({ f: 1200, f2: 70, dur: 1.0, vol: 0.75 * v, type: 'lowpass' }); T({ f: 95, f2: 28, dur: 0.7, vol: 0.6 * v }); N({ f: 4000, dur: 0.05, vol: 0.4 * v, q: 0.5 }); this.duck(5, 0.5); break;
      case 'splash': N({ f: 2400, f2: 500, dur: 0.6, vol: 0.35 * v, q: 0.8 }); T({ f: 300, f2: 90, dur: 0.2, vol: 0.2 * v }); break;
      case 'geyser': N({ f: 700, f2: 5200, dur: 0.7, vol: 0.3 * v, type: 'highpass' }); break;
      case 'count': T({ f: 523, dur: 0.16, type: 'triangle', vol: 0.3 }); break;
      case 'go': T({ f: 1047, dur: 0.5, type: 'triangle', vol: 0.32 }); T({ f: 1568, dur: 0.5, type: 'triangle', vol: 0.2 }); N({ f: 3000, f2: 8000, dur: 0.3, vol: 0.12, type: 'highpass' }); break;
      case 'rail': N({ f: r(1800), dur: 0.12, vol: 0.2, q: 3 }); T({ f: 110, f2: 60, dur: 0.08, vol: 0.2 }); break;
      case 'slip': T({ f: 700, f2: 300, f3: 800, bend: 0.5, dur: 0.5, vol: 0.2, vib: 12 }); break;
      case 'tornado': N({ f: 300, f2: 1600, dur: 0.9, vol: 0.35, q: 1.5 }); break;
      case 'lvl': T({ f: 660 + (a.n || 0) * 330, dur: 0.07, type: 'square', vol: 0.09, lp: 3000 }); break;
      case 'warn': T({ f: 1900, f2: 420, dur: 1.2, vol: 0.09 * v, vib: 14 }); break;
      case 'rescue': [523, 659, 784, 1047].forEach((f, i) => T({ f, dur: 0.2, type: 'triangle', vol: 0.14, delay: i * 0.06 })); break;
      case 'drum': T({ f: r(130), f2: 62, dur: 0.11, vol: 0.5 }); N({ f: 500, dur: 0.04, vol: 0.15, type: 'lowpass' }); break;
      case 'shield': T({ f: 880, f2: 1760, dur: 0.3, vol: 0.16 }); T({ f: 1320, f2: 2640, dur: 0.3, vol: 0.1, delay: 0.05 }); break;
      case 'pop': T({ f: 900, f2: 200, dur: 0.12, type: 'triangle', vol: 0.25 }); N({ f: 5000, dur: 0.1, vol: 0.2, type: 'highpass' }); break;
      case 'drop': T({ f: 300, f2: 120, dur: 0.14, type: 'triangle', vol: 0.2 }); break;
      case 'buzz': T({ f: 210, dur: 0.5, type: 'sawtooth', vol: 0.12, vib: 40, lp: 1500 }); break;
      case 'stall': N({ f: 2600, dur: 0.5, vol: 0.2, q: 4 }); break;
      case 'ab_giraffe': T({ f: 260, f2: 1700, dur: 0.42, vol: 0.3 }); N({ f: 2500, dur: 0.07, vol: 0.4, q: 0.7, delay: 0.42 }); T({ f: 1700, f2: 300, dur: 0.6, vol: 0.2, delay: 0.45 }); this.duck(4, 0.6); break;
      case 'ab_elephant': T({ f: 400, f2: 640, f3: 520, bend: 0.3, dur: 0.85, type: 'sawtooth', vol: 0.3, lp: 1600, vib: 16 }); T({ f: 604, f2: 962, f3: 780, bend: 0.3, dur: 0.85, type: 'sawtooth', vol: 0.14, lp: 2200, vib: 16 }); N({ f: 400, f2: 2500, dur: 1.4, vol: 0.4, q: 0.6, delay: 0.3 }); this.duck(5, 0.9); break;
      case 'ab_cheetah': N({ f: 5000, f2: 120, dur: 0.9, vol: 0.6, type: 'lowpass' }); T({ f: 70, f2: 30, dur: 0.6, vol: 0.6 }); T({ f: 200, f2: 1800, dur: 0.35, type: 'sawtooth', vol: 0.12, lp: 2600 }); this.duck(5, 0.7); break;
      case 'ab_kangaroo': T({ f: 140, f2: 1300, dur: 0.5, vol: 0.32 }); T({ f: 210, f2: 1950, dur: 0.5, type: 'triangle', vol: 0.14 }); N({ f: 800, f2: 4000, dur: 0.5, vol: 0.2 }); this.duck(4, 0.6); break;
      case 'ab_penguin': [2093, 2637, 3136, 3951, 4186].forEach((f, i) => T({ f, dur: 0.5, vol: 0.1, delay: i * 0.05 })); N({ f: 7000, dur: 0.9, vol: 0.2, type: 'highpass' }); this.duck(4, 0.6); break;
      case 'ab_rhino': T({ f: 90, f2: 45, dur: 0.9, type: 'sawtooth', vol: 0.32, lp: 500, vib: 9 }); for (let i = 0; i < 6; i++) T({ f: 120, f2: 55, dur: 0.1, vol: 0.4, delay: 0.1 + i * 0.12 }); N({ f: 400, f2: 2000, dur: 0.8, vol: 0.25, type: 'lowpass' }); this.duck(4, 0.6); break;
      case 'ab_turtle': T({ f: 300, f2: 1500, dur: 0.6, type: 'square', vol: 0.08, lp: 2200, vib: 30 }); N({ f: 900, f2: 3000, dur: 0.9, vol: 0.25, q: 2 }); T({ f: 150, f2: 600, dur: 0.6, vol: 0.25 }); this.duck(4, 0.6); break;
      case 'ab_chameleon': T({ f: 200, f2: 1400, dur: 0.18, type: 'triangle', vol: 0.3 }); T({ f: 1400, f2: 180, dur: 0.22, type: 'triangle', vol: 0.25, delay: 0.3 }); N({ f: 6000, dur: 0.35, vol: 0.12, type: 'highpass', delay: 0.32 }); this.duck(4, 0.6); break;
      case 'ab_ostrich': T({ f: 520, f2: 380, f3: 600, bend: 0.4, dur: 0.35, type: 'sawtooth', vol: 0.18, lp: 1800, vib: 22 }); N({ f: 700, f2: 2600, dur: 1.2, vol: 0.32, q: 0.8, delay: 0.15 }); this.duck(4, 0.6); break
      case 'ab_gorilla': for (let i = 0; i < 7; i++) { T({ f: 150 - (i % 2) * 30, f2: 60, dur: 0.1, vol: 0.5, delay: i * 0.075 }); } T({ f: 180, f2: 110, dur: 0.5, type: 'sawtooth', vol: 0.2, lp: 700, delay: 0.1, vib: 20 }); this.duck(4, 0.6); break;
      case 'goal': [[784, 0], [988, 0.1], [1175, 0.2], [1568, 0.3], [1760, 0.5], [1976, 0.6], [2349, 0.72]].forEach(([f, d]) => T({ f, dur: 0.5, type: 'triangle', vol: 0.2, delay: d })); [392, 494, 587, 740].forEach((f) => T({ f, dur: 1.6, type: 'sawtooth', vol: 0.06, lp: 1600, delay: 0.72 })); break;
      case 'ui': T({ f: 660, dur: 0.06, type: 'triangle', vol: 0.14 }); break;
      case 'ok': T({ f: 660, dur: 0.08, type: 'triangle', vol: 0.18 }); T({ f: 990, dur: 0.14, type: 'triangle', vol: 0.18, delay: 0.07 }); break;
    }
  },
  gapMs: { hoof: 0.05, step: 0.08, apple: 0.04, rail: 0.25, bump: 0.15, tick: 0.05, hit: 0.08, explosion: 0.12, splash: 0.15, geyser: 0.4, warn: 0.5, tornado: 0.6, drum: 0.06 },
  /* 走行中に鳴り続ける音 */
  drive(speed01, skid) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.wind.g.gain.setTargetAtTime(0.03 + speed01 * 0.13, t, 0.1); this.wind.fl.frequency.setTargetAtTime(350 + speed01 * 1900, t, 0.1);
    this.skid.g.gain.setTargetAtTime(skid ? 0.1 : 0, t, 0.05); this.skid.fl.frequency.setTargetAtTime(1900 + skid * 500, t, 0.05);
  },
  setMute(m) { this.muted = m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.02); },
  /* ---- BGM ---- */
  startBgm() { if (!this.ctx) return; this.bgm = true; this.step = 0; this.next = this.ctx.currentTime + 0.06; },
  stopBgm() { this.bgm = false; },
  tick() {
    if (!this.ctx || !this.bgm) return; const sd = 60 / 152 / 4;
    if (this.next < this.ctx.currentTime - 0.3) this.next = this.ctx.currentTime + 0.05;
    while (this.next < this.ctx.currentTime + 0.14) { this.sched(this.step, this.next, sd); this.next += sd; this.step = (this.step + 1) % 128; }
  },
  sched(step, t, sd) {
    const c = this.ctx, bar = step >> 4, s = step & 15, B = BGM, d = t - c.currentTime, bus = this.mus, f = (m) => 440 * 2 ** ((m - 69) / 12), lv = this.level;
    // ドラム: 走る動物のリズム
    if ([0, 6, 8, 11].includes(s)) this.tone({ f: 150, f2: 44, dur: 0.15, vol: 0.5, delay: d, bus });
    if (s === 4 || s === 12) { this.noise({ f: 1900, dur: 0.13, vol: 0.26, q: 0.8, delay: d, bus }); this.tone({ f: 200, f2: 150, dur: 0.07, vol: 0.2, delay: d, bus }); }
    if (s % 2 === 0 || lv > 1) this.noise({ f: 8000, dur: s === 14 ? 0.12 : 0.03, vol: s % 4 === 2 ? 0.1 : 0.06, type: 'highpass', delay: d, bus });
    if (bar === 7 && s >= 12) this.tone({ f: 190 - (s - 12) * 22, f2: 70, dur: 0.12, vol: 0.4, delay: d, bus });
    // ベース
    const root = B.bass[bar], nextRoot = B.bass[(bar + 1) % 8];
    const bn = s === 0 || s === 3 || s === 8 ? root : s === 6 ? root + 12 : s === 11 ? root + 7 : s === 14 ? nextRoot - 1 : null;
    if (bn !== null) this.tone({ f: f(bn), dur: sd * 2.2, type: 'sawtooth', vol: 0.26, lp: 620, delay: d, bus });
    // 和音の刻み(中低域で短く)
    if (s === 4 || s === 10 || s === 13) for (const m of B.stab[bar]) this.tone({ f: f(m), dur: 0.13, type: 'sawtooth', vol: 0.06, lp: 1900, delay: d, bus });
    // メロディ
    if (lv > 0) for (const nt of B.lead[bar]) if (nt[0] === s) this.tone({ f: f(nt[1]), dur: nt[2] * sd * 0.94, type: 'square', vol: 0.075, lp: 2500, delay: d, bus, vib: nt[2] >= 3 ? 6 : 0 });
  },
};
/* Em9 | A13 | Cmaj7(#11) | B7(#9) | Em9 | Gmaj9 | F#m7(b5) | B7(b13) */
const BGM = {
  bass: [40, 45, 36, 35, 40, 43, 42, 35],
  stab: [[55, 62, 66], [55, 61, 66], [52, 59, 66], [51, 57, 62], [55, 62, 66], [59, 66, 69], [52, 57, 60], [51, 57, 67]],
  lead: [
    [[0, 71, 2], [2, 74, 1], [3, 76, 2], [5, 78, 1], [6, 79, 3], [10, 81, 1], [11, 83, 4]],
    [[0, 85, 2], [2, 83, 1], [3, 81, 2], [6, 78, 2], [8, 79, 1], [9, 76, 3], [13, 75, 1], [14, 76, 2]],
    [[0, 79, 3], [3, 78, 1], [4, 76, 2], [6, 71, 2], [8, 72, 2], [10, 74, 1], [11, 76, 1], [12, 78, 4]],
    [[0, 75, 2], [2, 78, 1], [3, 81, 3], [6, 79, 1], [7, 78, 1], [8, 74, 2], [10, 72, 1], [11, 71, 3], [14, 71, 1], [15, 74, 1]],
    [[0, 76, 3], [3, 79, 1], [4, 78, 2], [6, 74, 2], [8, 71, 3], [11, 69, 1], [12, 71, 2], [14, 74, 2]],
    [[0, 81, 2], [2, 83, 2], [4, 86, 3], [7, 83, 1], [8, 81, 2], [10, 78, 2], [12, 76, 1], [13, 74, 3]],
    [[0, 84, 3], [3, 83, 1], [4, 81, 2], [6, 76, 2], [8, 78, 2], [10, 79, 1], [11, 81, 2], [13, 84, 3]],
    [[0, 83, 2], [2, 81, 1], [3, 79, 2], [5, 75, 3], [8, 76, 1], [9, 78, 1], [10, 79, 2], [12, 81, 1], [13, 82, 1], [14, 83, 2]],
  ],
};
