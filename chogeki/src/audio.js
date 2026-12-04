// Procedural match audio, layered the way the lumina-sfx cookbook stages a cue:
// contact first, body under it, short tail after; small per-play variation; a crowd bed that
// ducks for techniques and swells for chances and goals. All synthesized — no files, no keys.
export function createAudio(config) {
  let AC = null, master = null, sfxBus = null, crowd = null, crowdBase = config.crowdVolume, noise = null;

  function unlock() {
    if (!AC) {
      try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
      master = AC.createGain(); master.gain.value = 0.9; master.connect(AC.destination);
      const comp = AC.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(master);
      sfxBus = AC.createGain(); sfxBus.connect(comp);
      noise = makeNoise(2);
      startCrowd(comp);
    }
    if (AC.state === 'suspended') AC.resume();
  }
  function makeNoise(sec) {
    const b = AC.createBuffer(1, AC.sampleRate * sec, AC.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  const now = () => AC.currentTime;
  const vary = (v, amt) => v * (1 + (Math.random() * 2 - 1) * amt);
  function env(g, t0, a, peak, d, end = 0.0001) {
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + a); g.gain.exponentialRampToValueAtTime(end, t0 + a + d);
  }
  function noiseHit({ t = 0, type = 'bandpass', f = 1000, q = 1, f2 = null, a = 0.002, d = 0.1, vol = 0.3 }) {
    if (!AC) return;
    const t0 = now() + t, s = AC.createBufferSource(); s.buffer = noise; s.playbackRate.value = vary(1, 0.1);
    const fl = AC.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t0); fl.Q.value = q;
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t0 + a + d);
    const g = AC.createGain(); env(g, t0, a, vol, d);
    s.connect(fl).connect(g).connect(sfxBus); s.start(t0, Math.random()); s.stop(t0 + a + d + 0.05);
  }
  function tone({ t = 0, f = 440, f2 = null, type = 'sine', a = 0.003, d = 0.2, vol = 0.1 }) {
    if (!AC) return;
    const t0 = now() + t, o = AC.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + a + d);
    const g = AC.createGain(); env(g, t0, a, vol, d);
    o.connect(g).connect(sfxBus); o.start(t0); o.stop(t0 + a + d + 0.05);
  }
  function modal(freqs, decay, vol, t = 0) { // struck metal: inharmonic partials with their own decays
    freqs.forEach((f, i) => tone({ t, f: vary(f, 0.01), type: 'sine', a: 0.001, d: decay / (1 + i * 0.6), vol: vol / (1 + i * 0.7) }));
  }

  // crowd bed: two band-limited noise layers with slow swells
  function startCrowd(out) {
    const s = AC.createBufferSource(); s.buffer = makeNoise(5); s.loop = true;
    const bp = AC.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 650; bp.Q.value = 0.5;
    const hi = AC.createBiquadFilter(); hi.type = 'peaking'; hi.frequency.value = 1800; hi.gain.value = 4;
    const lfo = AC.createOscillator(), lfoG = AC.createGain(); lfo.frequency.value = 0.13; lfoG.gain.value = 0.25;
    const mod = AC.createGain(); mod.gain.value = 1; lfo.connect(lfoG).connect(mod.gain); lfo.start();
    crowd = AC.createGain(); crowd.gain.value = crowdBase;
    s.connect(bp).connect(hi).connect(mod).connect(crowd).connect(out); s.start();
  }
  function crowdTo(level, attack, hold, release) {
    if (!crowd) return;
    const t = now(), g = crowd.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(crowdBase * level, t + attack);
    if (hold != null) { g.setValueAtTime(crowdBase * level, t + attack + hold); g.linearRampToValueAtTime(crowdBase, t + attack + hold + release); }
  }

  const sfx = {
    unlock,
    kick(power = 0.4) { // contact click + leather body + low thump
      const p = Math.min(1, power);
      noiseHit({ f: vary(2600, 0.08), q: 2.5, d: 0.025, vol: 0.18 + p * 0.25 });
      noiseHit({ type: 'lowpass', f: 900 + p * 900, d: 0.07 + p * 0.05, vol: 0.25 + p * 0.35 });
      tone({ f: vary(95, 0.06), f2: 48, d: 0.09 + p * 0.06, vol: 0.12 + p * 0.25 });
      if (p > 0.55) noiseHit({ t: 0.02, f: 1400, f2: 500, q: 0.8, a: 0.02, d: 0.25, vol: 0.06 * p }); // air past the ear
    },
    shot(power = 0.8) { sfx.kick(Math.max(0.6, power)); crowdTo(1.8, 0.25, 0.5, 1.2); },
    tackle() { noiseHit({ type: 'lowpass', f: 600, d: 0.09, vol: 0.32 }); noiseHit({ t: 0.015, f: 1800, q: 1.2, d: 0.05, vol: 0.12 }); },
    steal() { sfx.tackle(); tone({ t: 0.03, f: 660, f2: 880, type: 'triangle', d: 0.08, vol: 0.05 }); },
    post() { modal([523, 1347, 2219, 3433], 0.9, 0.12); noiseHit({ type: 'lowpass', f: 1500, d: 0.05, vol: 0.3 }); crowdTo(2.2, 0.1, 0.4, 1.4); },
    net() { noiseHit({ type: 'highpass', f: 2500, a: 0.02, d: 0.45, vol: 0.22 }); noiseHit({ t: 0.05, f: 900, q: 0.7, a: 0.05, d: 0.35, vol: 0.12 }); },
    save() { noiseHit({ f: 1500, q: 1.5, d: 0.04, vol: 0.3 }); tone({ f: 120, f2: 60, d: 0.12, vol: 0.2 }); crowdTo(2.4, 0.1, 0.6, 1.5); },
    whistle(n = 2) {
      for (let i = 0; i < n; i++) {
        const t = i * 0.28, d = i === n - 1 ? 0.42 : 0.2;
        tone({ t, f: 2350, type: 'sine', a: 0.01, d, vol: 0.06 }); tone({ t, f: 2380, type: 'sine', a: 0.01, d, vol: 0.04 });
        noiseHit({ t, f: 2350, q: 6, a: 0.01, d, vol: 0.05 });
      }
    },
    charge() { // technique start: crowd ducks, riser builds
      crowdTo(0.35, 0.15);
      tone({ f: 110, f2: 880, type: 'sawtooth', a: 0.05, d: 1.0, vol: 0.05 });
      tone({ f: 165, f2: 1320, type: 'triangle', a: 0.05, d: 1.0, vol: 0.04 });
      noiseHit({ f: 300, f2: 4000, q: 1.5, a: 0.6, d: 0.5, vol: 0.12 });
    },
    launch() { // technique release: boom + rushing air, crowd back up
      tone({ f: 70, f2: 35, d: 0.35, vol: 0.35 }); noiseHit({ type: 'lowpass', f: 2500, f2: 300, d: 0.5, vol: 0.4 });
      noiseHit({ t: 0.05, f: 3000, f2: 600, q: 0.7, a: 0.05, d: 0.6, vol: 0.15 });
      crowdTo(2.4, 0.3, 0.8, 1.5);
    },
    clash() { noiseHit({ f: vary(1800, 0.2), q: 3, d: 0.04, vol: 0.12 }); tone({ f: vary(90, 0.1), d: 0.05, vol: 0.08 }); },
    goal() {
      sfx.net();
      [523, 659, 784, 1046].forEach((f, i) => tone({ t: 0.1 + i * 0.09, f, type: 'triangle', d: 0.35, vol: 0.05 }));
      crowdTo(5, 0.25, 2.5, 3);
    },
    deny() { tone({ f: 160, f2: 120, type: 'square', d: 0.08, vol: 0.03 }); },
    confirm() { noiseHit({ f: 3500, q: 3, d: 0.012, vol: 0.12 }); tone({ t: 0.03, f: 1200, type: 'triangle', d: 0.05, vol: 0.05 }); },
  };
  return sfx;
}
