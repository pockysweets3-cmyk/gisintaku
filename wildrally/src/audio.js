// Web Audio: sampled SFX made with Lumina SFX (src/sfx-data.js), synthesized fallbacks, procedural BGM.
import SFX from './sfx-data.js';
const FEVER = { flame: 'fever-flame', ice: 'fever-ice', thunder: 'fever-thunder', twister: 'fever-twister', mud: 'fever-mud', shrink: 'fever-shrink' };
export class Sound {
  constructor() { this.surface = 'hard'; this.ctx = null; this.muted = false; this.bgmOn = false; this._next = 0; this._step = 0; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = 0.32; this.master.connect(this.ctx.destination);
    this.sfx = this.ctx.createGain(); this.sfx.gain.value = 1; this.sfx.connect(this.master);
    this.music = this.ctx.createGain(); this.music.gain.value = 0.38; this.music.connect(this.master);
    const len = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.buf = {};
    for (const [k, b64] of Object.entries(SFX)) {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      this.ctx.decodeAudioData(bin.buffer).then((ab) => { this.buf[k] = ab; }).catch(() => {});
    }
  }
  /** called on every real tap/click/key: start or resume audio inside the gesture (phones refuse otherwise).
   * iPhone: Web Audio is silenced by the ring/silent switch unless the page also plays a media element,
   * so a looping silent <audio> is started too, and the audio session is marked as playback where supported. */
  unlock() {
    this.init();
    const c = this.ctx; if (!c) return;
    if (c.state !== 'running') c.resume().catch(() => {});
    try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) {}
    if (!this._kick) { // one silent sample through the context, inside the gesture
      this._kick = true;
      try { const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, 22050); s.connect(c.destination); s.start(0); } catch (e) {}
    }
    if (!this._media && /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document) {
      const n = 4000, buf = new ArrayBuffer(44 + n), v = new DataView(buf); // 0.5 s of 8 kHz 8-bit silence
      const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
      w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
      for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
      const a = this._media = document.createElement('audio');
      a.src = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })); a.loop = true; a.setAttribute('playsinline', ''); a.setAttribute('x-webkit-airplay', 'deny');
    }
    if (this._media && this._media.paused) this._media.play().catch(() => {});
  }
  /** play a sample; small random pitch so repeats don't sound identical. false if not decoded yet */
  play(name, { vol = 0.8, rate = 1, vary = 0.04, pan = 0, when = 0 } = {}) {
    const b = this.ctx && this.buf && this.buf[name];
    if (!b) return false;
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain();
    s.buffer = b; s.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * vary);
    g.gain.value = vol;
    let node = g;
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); node = p; }
    s.connect(g); node.connect(this.sfx); s.start(c.currentTime + when);
    return true;
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.32, this.ctx.currentTime, 0.02); }

  _tone(freq, t, dur, { type = 'sine', vol = 0.3, to = null, dest = this.sfx, attack = 0.004 } = {}) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.02);
  }
  _noise(t, dur, { vol = 0.3, f = 2000, q = 1, type = 'bandpass', dest = this.sfx } = {}) {
    const c = this.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(dest); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  hit(type, charge = 0, pan = 0) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    const rate = { top: 1, flat: 1.08, slice: 0.92, lob: 0.97, drop: 0.9, star: 0.85 }[type] || 1;
    if (this.play('hit-normal', { vol: 0.55 + charge * 0.35, rate, pan })) {
      if (charge > 0.7 || type === 'star') this.play('hit-power', { vol: 0.5 + charge * 0.4, rate: rate * 0.95, pan });
      return;
    }
    const base = { top: 520, flat: 640, slice: 420, lob: 380, drop: 360 }[type] || 500;
    this._noise(t, 0.07, { vol: 0.5 + charge * 0.3, f: 3200, q: 0.8 });
    this._tone(base * (1 + charge * 0.3), t, 0.12, { type: 'triangle', vol: 0.35, to: base * 0.6 });
  }
  wild(kind) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    if (this.play(FEVER[kind] || 'fever-shrink', { vol: kind === 'thunder' ? 0.75 : 0.65, vary: 0.02 })) return;
    const f = { flame: 220, ice: 880, thunder: 140, mirage: 330 }[kind] || 300;
    this._tone(f, t, 0.5, { type: 'sawtooth', vol: 0.18, to: f * 3 });
    this._noise(t, 0.45, { vol: 0.35, f: kind === 'ice' ? 6000 : 1200, q: 0.6 });
  }
  arm() { if (!this.ctx) return; if (this.play('arm', { vol: 0.5 })) return; const t = this.ctx.currentTime; [0, 0.06, 0.12].forEach((d, i) => this._tone(660 * (1 + i * 0.26), t + d, 0.16, { type: 'square', vol: 0.12 })); }
  bounce(v = 1, pan = 0) { if (!this.ctx) return; if (this.play(this.surface === 'clay' ? 'bounce-clay' : 'bounce', { vol: Math.min(0.6, 0.18 + v * 0.025), rate: this.surface === 'grass' ? 0.85 : 1, pan })) return; const t = this.ctx.currentTime; this._tone(190, t, 0.08, { vol: Math.min(0.35, 0.08 + v * 0.02), to: 90 }); }
  net() { if (!this.ctx) return; if (this.play('net', { vol: 0.6 })) return; const t = this.ctx.currentTime; this._noise(t, 0.25, { vol: 0.3, f: 500, q: 0.5, type: 'lowpass' }); }
  whistle() { if (!this.ctx) return; if (this.play('fault', { vol: 0.5, vary: 0 })) return; const t = this.ctx.currentTime; this._tone(1900, t, 0.22, { type: 'square', vol: 0.06 }); }
  cheer(big = false) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.play('point', { vol: 0.42, vary: 0 });
    this._noise(t, big ? 2.2 : 1.3, { vol: big ? 0.28 : 0.18, f: 1400, q: 0.35 });
    for (let i = 0; i < (big ? 14 : 6); i++) this._noise(t + Math.random() * 0.8, 0.05, { vol: 0.12, f: 2500 + Math.random() * 2000, q: 2 });
  }
  shock() { if (!this.ctx) return; if (this.play('stun-zap', { vol: 0.45 })) return; const t = this.ctx.currentTime; for (let i = 0; i < 4; i++) this._tone(80 + Math.random() * 60, t + i * 0.05, 0.06, { type: 'square', vol: 0.12 }); }

  swing(power = 0, pan = 0) { if (this.ctx) this.play('swing', { vol: 0.25 + power * 0.25, rate: 1.05 - power * 0.15, pan }); }
  squeak(pan = 0) { if (this.ctx) this.play('squeak', { vol: 0.22, vary: 0.1, pan }); }
  dive(pan = 0) { if (this.ctx) this.play('dive', { vol: 0.45, pan }); }
  star() { if (this.ctx) this.play('star', { vol: 0.4 }); }
  // signature move: rising charge, the move's own sound, then a low hit
  special(id) {
    if (!this.ctx) return;
    const m = { late: ['fever-thunder', 1.35], hop: ['fever-twister', 1.25], heavy: ['fever-flame', 0.62], skid: ['fever-ice', 1.0], wobble: ['fever-shrink', 0.8], stop: ['fever-mud', 1.3] }[id];
    this.play('arm', { vol: 0.45, rate: 0.8 });
    if (m) this.play(m[0], { vol: 0.55, rate: m[1], when: 0.06 });
    this.play('hit-power', { vol: 0.6, rate: 0.7, when: 0.02 });
    if (id === 'heavy') this.play('fever-mud', { vol: 0.5, rate: 0.6, when: 0.1 });
  }
  ui(kind) { if (this.ctx) this.play({ hover: 'ui-hover', open: 'ui-open', ok: 'ui-confirm' }[kind] || 'ui-hover', { vol: kind === 'hover' ? 0.18 : 0.35, vary: 0.02 }); }

  // ---- BGM: 104 BPM groove. 8-bar loop, extended chords, syncopated bass, sparse lead with passing tones.
  startBgm() { if (!this.ctx || this.bgmOn) return; this.bgmOn = true; this._next = this.ctx.currentTime + 0.1; this._step = 0; this._tick(); }
  stopBgm() { this.bgmOn = false; clearTimeout(this._timer); }
  _tick() {
    if (!this.bgmOn) return;
    const c = this.ctx, spb = 60 / 104 / 4; // 16th
    while (this._next < c.currentTime + 0.15) { this._play16(this._step, this._next, spb); this._next += spb; this._step = (this._step + 1) % 128; }
    this._timer = setTimeout(() => this._tick(), 40);
  }
  _play16(s, t, spb) {
    const m = this.music, mid = (n) => 440 * Math.pow(2, (n - 69) / 12);
    const bar = Math.floor(s / 16), b = s % 16;
    // chords (MIDI): Em9, Cmaj9#11, Am11, F#m7b5 -> Gmaj9/B, Cmaj7#11, Am9, B7(b9)sus -> B7(b9)
    const CH = [
      [52, 55, 59, 62, 66], [48, 52, 55, 59, 62, 66], [45, 52, 55, 60, 62], [42, 52, 57, 60, 64],
      [47, 55, 59, 62, 66], [48, 52, 59, 62, 66], [45, 52, 55, 59, 60], [47, 51, 57, 60, 64],
    ];
    const ch = CH[bar];
    // drums
    if (b === 0 || b === 7 || b === 10) this._tone(120, t, 0.18, { vol: 0.5, to: 45, dest: m });
    if (b === 4 || b === 12) this._noise(t, 0.14, { vol: 0.22, f: 1800, q: 0.7, dest: m });
    if (b % 2 === 0) this._noise(t, 0.03, { vol: b % 4 === 2 ? 0.08 : 0.045, f: 8000, q: 1, type: 'highpass', dest: m });
    if (b === 15 && bar % 2 === 1) this._noise(t, 0.05, { vol: 0.1, f: 2400, q: 1.2, dest: m });
    // bass: root with octave pops and chromatic approach into next bar
    const root = ch[0] - 12;
    const nextRoot = CH[(bar + 1) % 8][0] - 12;
    const bassPat = { 0: root, 3: root + 12, 6: root, 8: root + 7, 10: root, 14: nextRoot + (nextRoot > root ? -1 : 1) };
    if (bassPat[b] !== undefined) this._tone(mid(bassPat[b]), t, spb * (b === 0 ? 2.5 : 1.6), { type: 'triangle', vol: 0.32, dest: m });
    // chord stabs (upper extensions, offbeat)
    if (b === 2 || b === 9 || (b === 13 && bar % 2 === 0)) for (const n of ch.slice(1)) this._tone(mid(n), t, spb * 1.6, { type: 'sine', vol: 0.05, dest: m, attack: 0.01 });
    // lead: sparse motif every 2 bars, includes passing/neighbor tones
    const LEAD = [
      { 0: 71, 2: 74, 3: 73, 4: 71, 10: 66, 12: 67 },
      { 6: 69, 7: 70, 8: 71, 14: 64 },
      { 0: 72, 3: 74, 4: 76, 8: 74, 11: 72, 12: 71 },
      { 2: 69, 4: 67, 5: 66, 6: 64, 12: 63 },
    ];
    const ln = LEAD[Math.floor(bar / 2) % 4][b + (bar % 2) * 0];
    if (bar % 2 === 0 && ln) this._tone(mid(ln), t, spb * 2.2, { type: 'square', vol: 0.035, dest: m, attack: 0.01 });
    if (bar % 2 === 1) { const l2 = LEAD[(Math.floor(bar / 2) + 1) % 4][b]; if (l2 && b > 5) this._tone(mid(l2 - 12), t, spb * 2, { type: 'triangle', vol: 0.05, dest: m }); }
  }
}
