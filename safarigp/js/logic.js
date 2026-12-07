'use strict';
/* 遊びの中身: 走行・ドリフト・落下と呼び戻し・能力・アイテム・コースの仕掛け・CPU。状態はすべて G に置く。 */

const TUNE = { // 手触りの調整値
  gravity: 30, assist: 0.9, driftMin: 13,
  miniTurbo: [[0.7, 0.6, 1.3], [1.5, 1.1, 1.38], [2.4, 1.8, 1.46]], // [溜め秒, 加速秒, 倍率]
  padBoost: [0.9, 1.42], carrot: [1.6, 1.5], gaugeTime: 24, footSpeed: 11, invMount: 2.2,
  shake: { small: 0.16, mid: 0.4, big: 0.78 }, hitstop: 0.09,
  camDist: 10.5, camH: 4.4, fov: 64, fovBoost: 82, racers: 6,
};
const G = {
  mode: 'title', t: 0, raceT: 0, cd: 0, racers: [], player: null, sel: 0, seed: 1, auto: false, timeScale: 1,
  keys: {}, press: { ability: false, item: false }, axis: { x: 0, y: 0, on: false }, touch: false, fx: [], parts: [], dungs: [], hives: [], meteors: [], waves: [], ices: [], sands: [], sandT: 0,
  trauma: 0, flash: 0, banner: null, toast: null, zoneT: 0, ev: [], resultT: 0, startHeld: -1, startPress: -1,
};
const rand = (a, b) => a + Math.random() * (b - a);
const isOn = (r) => r.state === 'ride';
const ridS = (r) => (r.state === 'thrown' || r.state === 'foot' ? r.rs : r.s);
const ridX = (r) => (r.state === 'thrown' || r.state === 'foot' ? r.rx : r.x);

function mkRacer(i, def, isPlayer) {
  return { id: i, def, isPlayer, local: true, owner: -1, net: null, col: hex(def.color), s: 0, x: 0, y: 0, vy: 0, v: 0, al: 0, air: false, onRamp: null,
    state: 'ride', rs: 0, rx: 0, ry: 0, rvs: 0, rvx: 0, rvy: 0, footT: 0, fph: 0, fdir: 1, call: null, wCool: 0, freeT: 0, faceBack: false, animalWash: 0,
    drift: { on: false, dir: 0, charge: 0, lvl: 0 }, driftPrev: false, boostT: 0, boostPow: 1, spinT: 0, washT: 0, stallT: 0, sandCool: 0, invT: 0, shieldT: 0, freezeT: 0, padCool: 0, railCool: 0, bumpCool: 0, onIce: false,
    gauge: 0, ab: null, item: null, itemRoll: 0, apples: 0, combo: 0, comboT: 0,
    ph: Math.random() * 6, squash: 0, lean: 0, vyaw: 0, slide: 0, steerS: 0, resT: 0, fallT: 0,
    rank: i + 1, fin: false, finT: 0, prog: 0,
    ai: { t: 0, tx: 0, lane: rand(-0.9, 0.9), skill: rand(0.93, 1.0), abT: -1, itT: -1, footT: 0 },
    in: { steer: 0, accel: false, brake: false, drift: false, ability: false, item: false } };
}

function newRace(sel, seed, auto, ro) { // ro: マルチプレイの並び [{a: 動物, o: 持ち主(-1はCPU)}]
  G.sel = sel; G.seed = seed; G.auto = !!auto;
  if (!TRK || TRK.seed !== seed) buildTrack(seed);
  for (const ic of G.ices) GFX.free(ic.mesh);
  G.fx = []; G.parts = []; G.dungs = []; G.hives = []; G.meteors = []; G.waves = []; G.ices = []; G.sands = []; G.sandT = 0; G.ev = [];
  for (const a of TRK.F.apples) a.taken = false; for (const b of TRK.F.boxes) b.t = 0;
  G.racers = []; const pool = ANIMALS.map((_, i) => i).filter((i) => i !== sel); for (let i = pool.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const order = pool.slice(0, TUNE.racers - 1); order.splice(3, 0, sel); // 相手は残りの動物からくじで5頭。プレイヤーは4番手から
  (ro || order.map((a) => ({ a, o: a === sel ? 0 : -1 }))).forEach((e, slot) => { const ai = e.a, mine = ro ? e.o === NET.me : ai === sel, r = mkRacer(ai, ANIMALS[ai], mine); r.owner = e.o; r.local = !ro || mine || (NET.host && e.o === -1); r.s = TRK.startS - 2 - (slot >> 1) * 7.5 - (slot & 1) * 2; r.x = (slot & 1 ? 1 : -1) * 4.2; G.racers.push(r); });
  G.player = G.racers.find((r) => r.isPlayer);
  G.raceT = 0; G.cd = 2.6; G.mode = 'count'; G.trauma = 0; G.banner = null; G.toast = null; G.resultT = 0; G.startHeld = -1; G.startPress = -1; G.lastCd = 3;
  G.cam = null; rankAll();
}

/* ---------- 効果 ---------- */
function fx(name, o) { const f = Object.assign({ name, t: 0, s: 0, x: 0, y: 0, size: 6, mode: 'bill', life: 0 }, o); G.fx.push(f); return f; }
function puff(pos, vel, o) { if (G.parts.length > 420) return; G.parts.push(Object.assign({ p: pos.slice(), v: vel, t: 0, life: 0.5, size: 0.5, col: [1, 1, 1, 1], add: 1, grav: 0 }, o)); }
function shakeAt(s, amt) { const p = G.player; if (!p) return; const d = Math.abs(s - ridS(p)); G.trauma = Math.min(1, G.trauma + amt * clamp(1.25 - d / 70, 0, 1)); }
function sndAt(name, s, a) { const p = G.player, d = p ? Math.abs(s - ridS(p)) : 0; if (d > 160) return; SND.play(name, Object.assign({ vol: clamp(1.1 - d / 150, 0.12, 1) }, a || {})); }
function boost(r, dur, pow) { if (r.boostT <= 0 || pow >= r.boostPow) r.boostPow = pow; r.boostT = Math.max(r.boostT, dur); }
function event(type, r, extra) { G.ev.push(Object.assign({ type, r, t: G.raceT }, extra || {})); }

/* ---------- 乗り手が落ちる ---------- */
function throwOff(r, src, pow) {
  if (!r.local) return false; // よその動物は、持ち主の画面で判定する
  if (r.state !== 'ride' || r.invT > 0 || r.fin) return false;
  if (r.ab && r.ab.inv) return false;
  if (r.shieldT > 0) { r.shieldT = 0; r.invT = 1.0; fx('ice_burst', { s: r.s, x: r.x, y: r.y + 2, size: 9 }); sndAt('pop', r.s); return false; }
  r.state = 'thrown'; r.rs = r.s; r.rx = r.x; r.ry = r.y + MODELS[r.def.id].seat[1];
  r.rvs = r.v * 0.55 + (pow || 0); r.rvx = rand(-5, 5); r.rvy = 14;
  r.drift.on = false; r.ab = null; r.boostT = 0; r.call = null; r.freeT = 0; r.footT = 0; r.spinT = 0; r.washT = 0;
  r.freezeT = TUNE.hitstop; if (src) src.freezeT = Math.max(src.freezeT, 0.04);
  r.gauge = Math.min(1, r.gauge + 0.12); r.ai.footT = rand(0.5, 1.3);
  fx('hit_orange', { s: r.s, x: r.x, y: r.y + 2.2, size: 9 }); shakeAt(r.s, TUNE.shake.big); sndAt('hit', r.s);
  if (r.isPlayer) { SND.play('thrown'); G.flash = 0.5; }
  event('thrown', r, { by: src });
  return true;
}
function mount(r) {
  r.state = 'ride'; r.call = null; r.faceBack = false; r.al = 0; r.air = false; r.vy = 0;
  const g = TRK.gapAt(r.s); if (g) r.s = g.s1 + 3;
  r.y = TRK.groundH(r.s); r.onRamp = TRK.rampAt(r.s);
  r.v = Math.max(r.def.top * 0.45, 12); boost(r, 0.55, 1.25); r.invT = TUNE.invMount; r.squash = 1;
  fx('dust_landing', { s: r.s, x: r.x, size: 7, mode: 'up' }); fx('sparkle_gold', { s: r.s, x: r.x, y: 3, size: 6 });
  sndAt('mount', r.s); event('mount', r);
}
function rescue(r, s) {
  r.state = 'rescue'; r.s = clamp(s, 2, TRK.len - 4); const g = TRK.gapAt(r.s); if (g) r.s = g.s1 + 8;
  r.x = 0; r.al = 0; r.y = 17; r.vy = 0; r.v = 0; r.air = false; r.drift.on = false; r.ab = null; r.spinT = 0; r.onRamp = null;
  fx('teleport', { s: r.s, x: 0, size: 16, mode: 'up' }); if (r.isPlayer) SND.play('rescue');
}

/* ---------- 上下の動き(ジャンプ台・すきま) ---------- */
function physY(r, dt, rider) {
  const gap = TRK.gapAt(r.s), rp = gap ? null : TRK.rampAt(r.s);
  if (r.air) {
    const strato = r.ab && r.ab.k === 'strato';
    const g = strato ? 16 : r.vy < 0 ? TUNE.gravity * 1.25 : TUNE.gravity;
    r.vy -= g * dt; r.y += r.vy * dt;
    if (strato && gap && r.vy < 0 && r.y < 5) r.vy = 9;
    const gh = gap ? -1e9 : TRK.groundH(r.s);
    if (r.y <= gh && r.vy <= 0) { r.y = gh; const imp = -r.vy; r.vy = 0; r.air = false; r.onRamp = rp; onLand(r, imp, rider); }
    else if (r.y < -28) return 'void';
  } else if (r.onRamp && (!rp || rp !== r.onRamp)) {
    r.air = true; r.y = r.onRamp.h; r.vy = r.onRamp.vy; r.onRamp = null;
    if (rider) { r.v = Math.max(r.v, 36); boost(r, 0.8, 1.22); r.gauge = Math.min(1, r.gauge + 0.04); if (r.isPlayer) SND.play('pad'); }
    else r.v = Math.max(r.v, 34);
  } else if (gap) { r.air = true; r.vy = 0; }
  else { if (rp && !r.onRamp && rider) r.v = Math.max(r.v, 30); r.onRamp = rp; r.y = TRK.groundH(r.s); }
  return null;
}
function onLand(r, imp, rider) {
  r.squash = Math.min(1, imp / 22);
  if (imp > 9) { fx('dust_landing', { s: r.s, x: r.x, size: 6 + r.def.weight * 2, mode: 'up' }); if (r.isPlayer) SND.play('bump'); }
  if (!rider) return;
  const a = r.ab;
  if (r.def.id === 'ostrich' && imp > 24 && !a && r.invT <= 0 && Math.random() < 0.35) { event('shaken', r); throwOff(r, null, 6); return; }
  if (a && (a.k === 'strato' || a.k === 'pound')) {
    const R = a.k === 'strato' ? 13 : 15;
    for (const o of G.racers) if (o !== r && isOn(o) && Math.abs(o.s - r.s) < R && Math.abs(o.x - r.x) < R && o.y < 5) throwOff(o, r, Math.sign(o.s - r.s) * 12);
    fx('shockwave_orange', { s: r.s, x: r.x, y: 0.2, size: R * 2.6, mode: 'ground' }); fx('dust_landing', { s: r.s, x: r.x, size: 16, mode: 'up' });
    shakeAt(r.s, TUNE.shake.big); sndAt('explosion', r.s, { vol: 0.7 }); r.freezeT = 0.05; NET.ev({ e: 'sh', id: r.id, s: r.s, x: r.x, R });
    if (a.k === 'pound') boost(r, 2.0, 1.5);
    r.ab = null;
  }
}

/* ---------- 能力 ---------- */
function useAbility(r, rem) { // rem: ほかの端末で発動した能力をこの画面に再現するとき
  r.gauge = 0; const k = r.def.id; sndAt('ab_' + k, r.s); shakeAt(r.s, TUNE.shake.mid); event('ability', r);
  if (r.isPlayer) G.banner = { text: r.def.ability, t: 0, id: r.id }; else if (Math.abs(r.s - ridS(G.player)) < 200) G.toast = { id: r.id, text: r.def.ability, t: 0 };
  fx('shockwave_orange', { s: r.s, x: r.x, y: 2, size: 12 });
  if (k === 'giraffe') r.ab = { k: 'neck', t: 0, len: 0, slung: false };
  else if (k === 'elephant') { r.ab = { k: 'flood', t: 0 }; G.waves.push({ s: r.s - 6, owner: r, t: 0, fxT: 0 }); if (!rem) boost(r, 2.6, 1.6); }
  else if (k === 'cheetah') r.ab = { k: 'mach', t: 0, inv: true, speed: 1.72, fxT: 0 };
  else if (k === 'kangaroo') { r.ab = { k: 'strato', t: 0, inv: true, speed: 1.85 }; if (!rem) { r.air = true; r.vy = 25; r.onRamp = null; r.drift.on = false; } }
  else if (k === 'penguin') { r.ab = { k: 'ice', t: 0 }; addIce(r); }
  else if (k === 'gorilla') {
    let tg = null, bd = 90;
    if (rem) tg = rem.tg >= 0 ? G.racers.find((o) => o.id === rem.tg) || null : null;
    else for (const o of G.racers) { const d = o.s - r.s; if (o !== r && isOn(o) && !o.fin && d > 3 && d < bd) { bd = d; tg = o; } }
    if (tg) r.ab = { k: 'throw', t: 0, inv: true, tg, s0: r.s, x0: r.x, done: false };
    else { r.ab = { k: 'pound', t: 0, inv: true }; if (!rem) { r.air = true; r.vy = 15; r.onRamp = null; } }
    r.drift.on = false;
  }
  else if (k === 'rhino') { r.ab = { k: 'charge', t: 0, inv: true, speed: 1.75, fxT: 0 }; r.drift.on = false; }
  else if (k === 'turtle') { r.ab = { k: 'shell', t: 0, inv: true, speed: 2.05, fxT: 0 }; r.drift.on = false; }
  else if (k === 'chameleon') {
    let tg = null, bd = 160;
    if (rem) tg = rem.tg >= 0 ? G.racers.find((o) => o.id === rem.tg) || null : null;
    else for (const o of G.racers) { const d = o.s - r.s; if (o !== r && isOn(o) && !o.fin && d > 4 && d < bd) { bd = d; tg = o; } }
    r.ab = { k: 'tongue', t: 0, inv: true, tg, s0: r.s, x0: r.x, swapped: !tg };
  }
  else if (k === 'ostrich') { r.ab = { k: 'sand', t: 0, speed: 1.65, fxT: 0 }; if (!rem) boost(r, 0.6, 1.3); }
  if (rem) r.ab.ghost = true; else NET.ev({ e: 'ab', id: r.id, s: r.s, x: r.x, tg: r.ab.tg ? r.ab.tg.id : -1 });
}
function addIce(r) {
  const s0 = Math.max(4, r.s - 12), s1 = Math.min(TRK.goalS + 40, r.s + 300), g = new Geo(), S = TRK.S;
  g.mat = 7;
  for (let i = TRK.idx(s0); i < TRK.idx(s1); i++) {
    if (S.gap[i] || S.gap[i + 1]) continue; const W = S.W[i] - 0.4, W2 = S.W[i + 1] - 0.4;
    const p = (k, x) => V3.mad(V3.mad(S.P[k], S.R[k], x), S.U[k], 0.09);
    g.quad(p(i, -W), p(i, W), p(i + 1, W2), p(i + 1, -W2), i & 1 ? hex(0x9FE3FF) : hex(0xC4F0FF), V3.mad(S.P[i], S.U[i], -3));
  }
  const m = GFX.dynMesh(); GFX.setDyn(m, g);
  G.ices.push({ s0, s1, t: 0, life: 9.5, owner: r, mesh: m });
  fx('ice_burst', { s: r.s, x: r.x, y: 2, size: 26 }); for (let d = 20; d < 300; d += 34) fx('ice_burst', { s: r.s + d, x: rand(-6, 6), y: 1.5, size: 12, delay: d / 500 });
}
const iceAt = (s) => { for (const ic of G.ices) if (s >= ic.s0 && s <= ic.s1) return ic; return null; };

function updAbility(r, dt) { // 戻り値 true = この能力が位置を直接動かした
  const a = r.ab; a.t += dt;
  if (a.ghost && a.t > 4.5) { r.ab = null; return false; }
  if (a.k === 'neck') {
    if (a.t < 0.4) {
      a.len = 68 * smooth(a.t / 0.4);
      for (const o of G.racers) { const d = o.s - r.s; if (o !== r && isOn(o) && d > 3 && d < a.len + 2 && Math.abs(o.x - r.x) < 3.4 && o.y < 6) { if (throwOff(o, r, 8)) o.rvx = (o.x >= r.x ? 1 : -1) * 12; } }
    } else {
      if (!a.slung) { a.slung = true; a.inv = true; if (!a.ghost) { boost(r, 0.95, 1.95); r.v = Math.max(r.v, r.def.top * 1.5); if (r.isPlayer) SND.play('boost'); } }
      a.len = 68 * (1 - smooth((a.t - 0.4) / 0.85));
      if (a.t > 1.25) r.ab = null;
    }
  } else if (a.k === 'flood') { if (a.t > 1.5) r.ab = null; }
  else if (a.k === 'charge' || a.k === 'shell') { // サイの突進 / カメの甲羅: ぶつかった相手を全部はね飛ばす
    const ch = a.k === 'charge';
    for (const o of G.racers) { const d = o.s - r.s; if (o !== r && isOn(o) && (ch ? d > -1.5 && d < 6 && Math.abs(o.x - r.x) < 3.4 : Math.abs(d) < 4.5 && Math.abs(o.x - r.x) < 4)) { if (throwOff(o, r, ch ? 30 : 22)) o.rvx = (o.x >= r.x ? 1 : -1) * (ch ? 14 : 18); } }
    a.fxT -= dt; if (a.fxT <= 0) { a.fxT = ch ? 0.09 : 0.12; if (ch) puff(TRK.pos(r.s - 1.5, r.x + rand(-1.2, 1.2), 0.4), [rand(-4, 4), rand(3, 7), rand(-4, 4)], { life: 0.45, size: 1.4, col: [0.75, 0.62, 0.45, 0.8], add: 0, grav: 4 }); else fx('shockwave_orange', { s: r.s, x: r.x, y: 0.8, size: 7 }); }
    if (a.t > (ch ? 3.3 : 3.4)) r.ab = null;
  } else if (a.k === 'tongue') { // カメレオン: 舌で前の相手をつかみ、居場所を入れ替える。そのあと姿を消す
    const tg = a.tg;
    if (!a.swapped && a.t >= 0.32) {
      a.swapped = true;
      if (tg && isOn(tg) && !(tg.ab && tg.ab.k === 'tongue')) {
        const ts = tg.s, tx = tg.x, safe = (s) => { const g = TRK.gapAt(s); return g ? g.s1 + 4 : s; };
        if (!a.ghost) { r.s = safe(ts); r.x = tx; r.y = TRK.groundH(r.s); r.air = false; r.vy = 0; r.onRamp = null; r.v = Math.max(r.v, r.def.top); boost(r, 0.8, 1.3); }
        if (tg.local) { tg.s = safe(a.s0); tg.x = a.x0; tg.y = TRK.groundH(tg.s); tg.air = false; tg.vy = 0; tg.onRamp = null; tg.v *= 0.6; tg.drift.on = false; tg.spinT = Math.max(tg.spinT, 0.5); if (tg.ab && !tg.ab.ghost && tg.ab.k !== 'neck') tg.ab = null; event('swapped', tg, { by: r }); }
        fx('teleport', { s: a.s0, x: a.x0, size: 10, mode: 'up' }); fx('teleport', { s: ts, x: tx, size: 10, mode: 'up' }); sndAt('pop', ts); shakeAt(ts, TUNE.shake.mid);
      }
    }
    if (a.t > 3.0) r.ab = null;
  } else if (a.k === 'sand') { // ダチョウ: 後ろに砂嵐を残しながら走る
    a.fxT -= dt; if (a.fxT <= 0) { a.fxT = 0.1; const c = { s: r.s - 2.5, x: r.x + rand(-1, 1), t: 0, owner: r }; G.sands.push(c); fx('dust_landing', { s: c.s, x: c.x, size: 10, mode: 'up' }); }
    if (a.t > 2.6) r.ab = null;
  }
  else if (a.k === 'mach') {
    for (const o of G.racers) if (o !== r && isOn(o) && Math.abs(o.s - r.s) < 5 && Math.abs(o.x - r.x) < 4.4) throwOff(o, r, 26);
    a.fxT -= dt; if (a.fxT <= 0) { a.fxT = 0.11; fx('shockwave_orange', { s: r.s - 2, x: r.x, y: 1.6, size: 9 }); }
    if (a.t > 2.8) r.ab = null;
  } else if (a.k === 'strato') { if (!r.air && a.t > 0.3) r.ab = null; }
  else if (a.k === 'ice') { if (a.t > 0.6) r.ab = null; }
  else if (a.k === 'throw') {
    const tg = a.tg;
    if (!a.done) {
      const u = clamp(a.t / 0.42, 0, 1), e = smooth(u);
      if (!a.ghost) { r.s = lerp(a.s0, Math.max(a.s0, ridS(tg) - 2.6), e); r.x = lerp(a.x0, tg.x, e); r.y = TRK.groundH(r.s) + Math.sin(u * Math.PI) * 6; r.air = false; r.al = 0; r.onRamp = null; }
      if (u >= 1) {
        a.done = true; if (!a.ghost) { r.y = TRK.gapAt(r.s) ? 0 : TRK.groundH(r.s); if (TRK.gapAt(r.s)) { r.air = true; r.vy = 8; } }
        if (throwOff(tg, r, 0)) { tg.rvs = -34; tg.rvy = 19; tg.rvx = rand(-8, 8); }
        fx('shockwave_orange', { s: r.s, x: r.x, y: 0.2, size: 26, mode: 'ground' }); shakeAt(r.s, TUNE.shake.big); sndAt('drum', r.s);
        if (!a.ghost) { boost(r, 1.3, 1.42); r.v = Math.max(r.v, r.def.top); }
      }
      return !a.ghost;
    }
    if (a.t > 1.0) r.ab = null;
  }
  return false;
}

/* ---------- アイテム ---------- */
const ITEMS = ['carrot', 'dung', 'hive', 'meteor', 'shield'];
function rollItem(r) {
  const k = (r.rank - 1) / (G.racers.length - 1);
  const w = k < 0.2 ? [3, 4, 0, 0, 3] : k > 0.75 ? [3, 0, 3, 3, 1] : [3, 1.5, 2.5, 1.5, 1.5];
  let t = Math.random() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < 5; i++) { t -= w[i]; if (t <= 0) return ITEMS[i]; } return 'carrot';
}
function useItem(r) {
  const it = r.item; r.item = null; event('item', r, { it });
  if (it === 'carrot') { boost(r, TUNE.carrot[0], TUNE.carrot[1]); if (r.isPlayer) SND.play('boost'); }
  else if (it === 'dung') { const d = { u: NET.uid(), s: r.s - 4, x: r.x, t: 0, owner: r }; G.dungs.push(d); NET.ev({ e: 'dg', u: d.u, s: d.s, x: d.x, by: r.id }); sndAt('drop', r.s); }
  else if (it === 'hive') {
    const h = { u: NET.uid(), s: r.s + 3, x: r.x, v: r.v + 26, t: 0, owner: r };
    if (NET.on) { let tg = null, bd = 90; for (const o of G.racers) { const d = o.s - r.s; if (o !== r && isOn(o) && d > 0 && d < bd) { bd = d; tg = o; } } h.tg = tg; } // マルチプレイでは狙う相手を先に決めて全員でそろえる
    G.hives.push(h); NET.ev({ e: 'hv', u: h.u, s: h.s, x: h.x, v: h.v, by: r.id, tg: h.tg ? h.tg.id : -1 }); sndAt('buzz', r.s);
  }
  else if (it === 'meteor') { let tg = null; for (const o of G.racers) if (o !== r && !o.fin && (!tg || o.rank < tg.rank)) tg = o; if (tg) { const m = { tg, s: ridS(tg), x: ridX(tg), t: 0, T: 1.8, id: Math.random() * 99 | 0 }; G.meteors.push(m); NET.ev({ e: 'mt', tg: tg.id, T: m.T, id: m.id, by: r.id }); } if (tg && tg.isPlayer) SND.play('warn'); }
  else if (it === 'shield') { r.shieldT = 10; sndAt('shield', r.s); }
}
function explode(m) {
  for (const o of G.racers) {
    if (isOn(o) && Math.abs(o.s - m.s) < 6.5 && Math.abs(o.x - m.x) < 6.5 && o.y < 8) throwOff(o, null, rand(-6, 10));
    else if (o.local && o.state === 'foot' && Math.abs(o.rs - m.s) < 6 && Math.abs(o.rx - m.x) < 6) o.footT = 0;
  }
  fx('explosion', { s: m.s, x: m.x, y: 4, size: 15 }); fx('shockwave_orange', { s: m.s, x: m.x, y: 0.2, size: 22, mode: 'ground' });
  shakeAt(m.s, TUNE.shake.big); sndAt('explosion', m.s);
}

/* ---------- 操作 ---------- */
function turnRate(r) { return r.def.turn * (r.v < 6 ? r.v / 6 : 1) * (1 - 0.22 * clamp((r.v - 24) / 30, 0, 1)); }
function playerCtrl(r, dt) {
  const K = G.keys, c = r.in, ax = G.axis, raw = clamp((K.left ? 1 : 0) - (K.right ? 1 : 0) - ax.x, -1, 1); // コース座標の+xは画面の左
  r.steerS += clamp(raw - r.steerS, -9 * dt, 9 * dt); c.steer = r.steerS;
  c.accel = !!K.up || G.touch; c.brake = !!K.down || (G.touch && ax.y > 0.8); c.drift = !!K.drift; /* タッチ操作は自動で走る */ c.ability = G.press.ability; c.item = G.press.item; G.press.ability = false; G.press.item = false;
  return c;
}
function aiCtrl(r, dt) {
  const a = r.ai, c = r.in, F = TRK.F; a.t -= dt; c.ability = false; c.item = false; c.accel = true; c.brake = false;
  const W = TRK.W(r.s + 14), safe = TRK.rail(r.s + 14) ? 0.72 : 0.48;
  if (a.t <= 0) {
    a.t = rand(0.7, 1.7); a.tx = (a.lane + rand(-0.25, 0.25)) * W * 0.6;
    let best = null, bd = 46; for (const ap of F.apples) { const d = ap.s - r.s; if (!ap.taken && ap.y < 3 && d > 12 && d < bd && Math.abs(ap.x) < W * safe) { bd = d; best = ap; } }
    if (best && Math.random() < 0.7) a.tx = best.x;
    if (!r.item && r.itemRoll <= 0) { let bb = null, bx2 = 99; for (const b of F.boxes) { const d = b.s - r.s; if (b.t <= 0 && d > 8 && d < 60 && Math.abs(b.x - r.x) < bx2) { bx2 = Math.abs(b.x - r.x); bb = b; } } if (bb) a.tx = bb.x; }
  }
  let tx = a.tx;
  for (const d of G.dungs) { const ds = d.s - r.s; if (ds > 0 && ds < 28 && Math.abs(d.x - r.x) < 2.8) tx = d.x + (r.x >= d.x ? 4.6 : -4.6); }
  for (const tn of F.tornados) { const ds = tn.s - r.s, X = tn.amp * Math.sin(tn.w * G.raceT + tn.ph); if (ds > 0 && ds < 34 && Math.abs(X - r.x) < 5.5) tx = X + (r.x >= X ? 7.5 : -7.5); }
  for (const m of G.meteors) { const ds = m.s - r.s; if (ds > -4 && ds < 34 && Math.abs(m.x - r.x) < 7.5 && (r.id + m.id) % 3 !== 0) tx = m.x + (r.x >= m.x ? 9.5 : -9.5); }
  tx = clamp(tx, -W * safe, W * safe);
  const kap = TRK.kappa(r.s + r.v * 0.3), turn = turnRate(r) || 0.01;
  const om = (clamp((tx - r.x) * 0.075, -0.5, 0.5) - r.al) * 3.2 + kap * r.v;
  const kf = TRK.kappa(r.s + 18);
  if (r.drift.on) {
    if (Math.abs(kap) < 0.005 || r.drift.charge > 2.6) c.drift = false;
    else { c.drift = true; c.steer = clamp(((om / (r.drift.dir * turn) - 0.72) / 0.6) * r.drift.dir, -1, 1); }
  } else if (!r.air && Math.abs(kf) > 0.0095 && r.v > 20 && TRK.rail(r.s + 20) && !r.driftPrev) { c.drift = true; c.steer = Math.sign(kf); }
  else { c.drift = false; c.steer = clamp(om / turn, -1, 1); }
  // 能力とアイテム(反応の遅れつき)
  if (r.gauge >= 1 && !r.ab && !r.fin) { if (a.abT < 0) a.abT = rand(0.6, 4.5); a.abT -= dt; if (a.abT <= 0 && !r.air && aiReady(r)) { c.ability = true; a.abT = -1; } }
  if (r.item && !r.fin) { if (a.itT < 0) a.itT = rand(1.0, 4.0); a.itT -= dt; if (a.itT <= 0) { c.item = true; a.itT = -1; } }
  return c;
}

function aiReady(r) { // CPUが能力を使ってよい場面か
  const k = r.def.id;
  if (k === 'rhino') { for (let d = 8; d < 110; d += 10) if (Math.abs(TRK.kappa(r.s + d)) > 0.006 || (!TRK.rail(r.s + d) && !TRK.gapAt(r.s + d) && Math.abs(r.x) > TRK.W(r.s + d) * 0.4)) return false; return true; }
  if (k === 'chameleon') { for (const o of G.racers) { const d = o.s - r.s; if (o !== r && isOn(o) && !o.fin && d > 15 && d < 160) return true; } return false; }
  return true;
}

/* ---------- 乗っているとき ---------- */
function updRide(r, dt) {
  const A = r.def, c = r.fin || !r.isPlayer || G.auto ? aiCtrl(r, dt) : playerCtrl(r, dt);
  if (r.ab) { if (updAbility(r, dt)) { r.ph += dt * 10; return; } }
  if (c.ability && r.gauge >= 1 && !r.ab && r.washT <= 0 && r.spinT <= 0) useAbility(r);
  if (c.item && r.item && r.itemRoll <= 0) useItem(r);
  const W = TRK.W(r.s), kap = TRK.kappa(r.s), grounded = !r.air;
  if (r.washT > 0) { // 洪水に流されている
    r.v = 0; r.drift.on = false; if (!TRK.gapAt(r.s - 1) && r.s > 6) r.s -= 15 * dt; r.x = clamp(r.x + Math.sin(G.t * 7 + r.id) * 3 * dt, -W + 1.2, W - 1.2);
    r.vyaw += dt * 13; physY(r, dt, true); return;
  }
  // 速さ
  let top = A.top;
  if (!r.isPlayer || G.auto) { const dp = r.prog - G.player.prog; top *= r.ai.skill * (G.player.isPlayer && !G.auto ? (dp > 150 ? 0.93 : dp > 60 ? 0.97 : dp < -150 ? 1.07 : dp < -60 ? 1.03 : 1) : 1); }
  const ice = grounded ? iceAt(r.s) : null, mine = ice && ice.owner === r;
  if (r.boostT > 0) top *= r.boostPow;
  if (mine) top = Math.max(top, A.top * 1.62);
  if (r.ab && r.ab.speed) top = A.top * r.ab.speed;
  if (r.fin) top = Math.min(top, Math.max(0, 18 - (G.raceT - r.finT) * 2.4));
  const pushing = c.accel || r.boostT > 0 || (r.ab && r.ab.speed) || mine;
  if (r.stallT > 0) r.v = Math.min(r.v, 2.5);
  else if (r.v < top && pushing) r.v = Math.min(top, r.v + A.acc * (r.boostT > 0 || (r.ab && r.ab.speed) ? 3.2 : 1.15 - 0.6 * (r.v / top)) * dt);
  else if (r.v > top) r.v = Math.max(top, r.v - 16 * dt);
  else if (!pushing) r.v = Math.max(0, r.v - 9 * dt);
  if (c.brake && grounded) r.v = Math.max(0, r.v - 34 * dt);
  // ドリフト
  const dEdge = c.drift && !r.driftPrev; r.driftPrev = c.drift;
  if (dEdge && grounded && r.v > TUNE.driftMin && r.spinT <= 0 && !(r.ab && (r.ab.k === 'mach' || r.ab.k === 'charge' || r.ab.k === 'shell'))) {
    r.air = true; r.vy = 4.4; r.onRamp = null;
    if (Math.abs(c.steer) > 0.15) { r.drift.on = true; r.drift.dir = Math.sign(c.steer); r.drift.charge = 0; r.drift.lvl = 0; r.drift.t = 0; } else r.drift.pend = 0.6;
  }
  if (r.drift.pend > 0) { r.drift.pend -= dt; if (!c.drift) r.drift.pend = 0; else if (Math.abs(c.steer) > 0.25) { r.drift.pend = 0; r.drift.on = true; r.drift.dir = Math.sign(c.steer); r.drift.charge = 0; r.drift.lvl = 0; r.drift.t = 0; } }
  if (r.drift.on) { r.drift.t = (r.drift.t || 0) + dt; if (r.drift.t < 0.3 && c.steer * r.drift.dir < -0.5) { r.drift.dir = -r.drift.dir; r.drift.t = 0.3; } }
  if (r.drift.on) {
    if (!c.drift || r.v < 10) {
      const lv = r.drift.lvl; r.drift.on = false;
      if (lv > 0) { const m = TUNE.miniTurbo[lv - 1]; boost(r, m[1], m[2]); r.gauge = Math.min(1, r.gauge + 0.04 * lv); if (r.isPlayer) SND.play('boost', { vol: 0.5 + lv * 0.2 }); }
    } else if (!r.air) {
      r.drift.charge += dt * (0.55 + 0.7 * Math.max(0, c.steer * r.drift.dir));
      const lv = r.drift.charge >= TUNE.miniTurbo[2][0] ? 3 : r.drift.charge >= TUNE.miniTurbo[1][0] ? 2 : r.drift.charge >= TUNE.miniTurbo[0][0] ? 1 : 0;
      if (lv > r.drift.lvl) { r.drift.lvl = lv; if (r.isPlayer) SND.play('lvl', { n: lv }); }
    }
  }
  // 向き
  const turn = turnRate(r);
  let om = r.drift.on ? r.drift.dir * turn * (0.72 + 0.6 * c.steer * r.drift.dir) : c.steer * turn;
  if (!grounded) om *= 0.45;
  if (r.ab && r.ab.k === 'mach') om *= 0.4;
  if (r.ab && r.ab.k === 'charge') om *= 0.12; // 突進中はほとんど曲がれない
  if (r.ab && r.ab.k === 'shell') om *= 0.75;
  if (ice && !mine) { om *= 0.42; r.al += Math.sin(G.t * 8 + r.id * 2.1) * 0.55 * dt; if (!r.onIce && r.v > 18 && Math.random() < 0.4 && r.invT <= 0) { r.spinT = 0.8; if (r.isPlayer) SND.play('slip'); } }
  r.onIce = !!ice;
  if (r.spinT > 0) { om = 0; r.vyaw += dt * 14; r.v = Math.max(8, r.v - 22 * dt); } else r.vyaw *= Math.exp(-8 * dt);
  const ds = (r.v * Math.cos(r.al)) / Math.max(0.35, 1 - kap * r.x) * dt;
  r.al += om * dt - kap * ds;
  if (r.isPlayer && !G.auto && !r.drift.on && Math.abs(c.steer) < 0.1) r.al *= Math.exp(-TUNE.assist * dt);
  r.al = clamp(r.al, -1.0, 1.0);
  r.s += ds; r.x += r.v * Math.sin(r.al) * dt - (r.drift.on && grounded ? r.drift.dir * r.v * 0.055 * dt : 0);
  if (r.ab && r.ab.k === 'strato') r.x += (clamp(r.x, -W + 3.5, W - 3.5) - r.x) * Math.min(1, 3 * dt);
  r.lean += ((r.drift.on ? r.drift.dir * 0.3 : c.steer * 0.16) - r.lean) * Math.min(1, 8 * dt);
  // 端: 柵に当たる / 柵がなければ落ちる
  const lim = W - 1.1;
  if (TRK.rail(r.s) || TRK.gapAt(r.s)) {
    if (Math.abs(r.x) > lim) {
      const sg = Math.sign(r.x); r.x = sg * lim;
      const hard = r.ab && (r.ab.k === 'shell' || r.ab.k === 'charge');
      if (r.al * sg > 0) { r.al *= hard ? -0.7 : -0.3; if (r.railCool <= 0) { if (!hard) r.v *= 0.9; r.railCool = 0.35; r.drift.charge *= 0.6; if (r.isPlayer) { SND.play('rail'); G.trauma = Math.min(1, G.trauma + TUNE.shake.small); } for (let i = 0; i < 5; i++) puff(TRK.pos(r.s, sg * (lim + 0.9), 0.6), [rand(-4, 4), rand(2, 7), rand(-4, 4)], { life: 0.3, size: 0.35, col: [1, 0.85, 0.3, 1], grav: 14 }); } }
    }
  } else if (Math.abs(r.x) > W + 0.5 && r.y < 0.6) { r.state = 'fall'; r.fallT = 0; r.drift.on = false; r.ab = null; if (r.isPlayer) SND.play('thrown'); event('fall', r); return; }
  // 上下
  if (physY(r, dt, true) === 'void') { const g = TRK.gapAt(r.s); rescue(r, g ? g.s1 + 8 : r.s); event('fall', r); return; }
  // 足音と土煙
  if (grounded) {
    const p0 = r.ph; r.ph += dt * (4 + r.v * 0.42);
    if (r.isPlayer && Math.floor(p0 / Math.PI) !== Math.floor(r.ph / Math.PI) && r.v > 3) SND.play('hoof', { heavy: A.weight > 1.5, vol: 0.6 });
    if (r.drift.on && r.drift.lvl > 0 && Math.random() < 0.6) { const col = [[0.4, 0.9, 1, 1], [1, 0.62, 0.15, 1], [1, 0.35, 0.6, 1]][r.drift.lvl - 1]; puff(TRK.pos(r.s - 1.4, r.x + r.drift.dir * 0.8, 0.3), [rand(-3, 3), rand(3, 8), rand(-3, 3)], { life: 0.32, size: 0.4, col, grav: 16 }); }
  } else r.ph += dt * 6;
  if (r.boostT > 0 && Math.random() < 0.3) { const f = TRK.frame(r.s); puff(V3.mad(TRK.pos(r.s - 2, r.x + rand(-1, 1), 1 + r.y + rand(0, 1.5)), f.T, 0), V3.scale(f.T, -12), { life: 0.26, size: 0.55, col: [1, 0.75, 0.3, 0.55] }); }
  // ゴール
  if (!r.fin && r.s >= TRK.goalS) { r.fin = true; r.finT = G.raceT; event('finish', r); }
}

/* ---------- 乗り手がいない動物 ---------- */
function animalFree(r, dt) {
  const W = TRK.W(r.s), ret = r.def.ret;
  if (r.animalWash > 0) { r.animalWash -= dt; if (!TRK.gapAt(r.s - 1) && r.s > 6) r.s -= 14 * dt; r.vyaw += dt * 12; return; }
  r.vyaw *= Math.exp(-8 * dt);
  if (r.call) {
    const c = r.call;
    if (c.chest > 0) { c.chest -= dt; r.v = 0; if (Math.random() < dt * 9) sndAt('drum', r.s); if (c.chest <= 0) { r.rs = r.s; r.rx = r.x; mount(r); } return; }
    if (c.phase === 'go') {
      c.dir = Math.sign(r.rs - r.s) || 1; r.faceBack = c.dir < 0;
      const tx = ret.over > 0 ? c.aimX : r.rx;
      r.s += c.dir * c.speed * dt; r.x += clamp(tx - r.x, -ret.lat * dt, ret.lat * dt); r.v = c.speed;
      const d = (r.rs - r.s) * c.dir;
      if (ret.chest && d < 3.6) { c.chest = 0.8; r.v = 0; return; }
      if (d <= 0) { if (ret.over > 0 && c.n < 5) { c.phase = 'over'; c.overMax = Math.max(1, ret.over * 0.55 ** c.n); c.overLeft = c.overMax; } else { r.s = r.rs; r.v = 0; } } // 通り過ぎるのは5回まで
    } else {
      const sp = Math.max(7, c.speed * (c.overLeft / c.overMax)); r.s += c.dir * sp * dt; c.overLeft -= sp * dt; r.v = sp;
      if (c.overLeft <= 0.4) { c.phase = 'go'; c.n++; c.speed = Math.max(11, c.speed * 0.72); c.aimX = r.rx + rand(-1, 1) * ret.err * 0.5 ** c.n; }
    }
    r.s = clamp(r.s, 2, TRK.len - 3); r.x = clamp(r.x, -W + 1.5, W - 1.5);
    r.y += ((TRK.gapAt(r.s) ? 5 : TRK.groundH(r.s)) - r.y) * Math.min(1, 10 * dt); r.air = false; r.vy = 0; r.onRamp = null;
    r.ph += dt * (4 + r.v * 0.42);
  } else {
    r.freeT += dt; r.faceBack = false;
    let target = r.freeT < 1.4 ? Math.max(8, r.def.top * 0.62) : 4;
    if (!r.air && r.v < 14 && (TRK.gapAt(r.s + 12) || TRK.rampAt(r.s + 5)) && !TRK.rampAt(r.s)) target = 0;
    if (r.s > TRK.len - 30) target = 0;
    r.v += (target - r.v) * Math.min(1, 2.5 * dt); if (target === 0 && r.v < 0.3) r.v = 0;
    r.al *= Math.exp(-4 * dt); r.x += (clamp(r.x, -W * 0.5, W * 0.5) - r.x) * Math.min(1, 1.5 * dt) + r.v * Math.sin(r.al) * dt;
    r.s += r.v * dt;
    if (physY(r, dt, false) === 'void') { const g = TRK.gapAt(r.s); r.s = (g ? g.s1 : r.s) + 6; r.y = 0; r.vy = 0; r.air = false; fx('teleport', { s: r.s, x: r.x, size: 12, mode: 'up' }); }
    r.ph += dt * (2 + r.v * 0.42);
  }
}
function tryMount(r) {
  const hop = r.call && r.def.ret.hop ? Math.abs(Math.sin(r.ph * 0.5)) : 0;
  const up = TRK.gapAt(r.s) ? 0 : r.y - TRK.groundH(r.s); // ジャンプ台の上でも乗れるように、地面からの高さで見る
  if (Math.abs(r.s - r.rs) < 2.8 && Math.abs(r.x - r.rx) < 2.6 && up < 1.3 && hop < 0.4 && !(r.call && r.call.chest > 0)) mount(r);
}
function updThrown(r, dt) {
  r.rvy -= 30 * dt; r.ry += r.rvy * dt; r.rs = clamp(r.rs + r.rvs * dt, 2, TRK.len - 3); r.rx += r.rvx * dt; r.rvs *= Math.exp(-0.7 * dt);
  const W = TRK.W(r.rs) - 1.2; if (Math.abs(r.rx) > W) { r.rx = Math.sign(r.rx) * W; r.rvx *= -0.4; }
  if (r.ry <= 0 && r.rvy < 0) {
    const g = TRK.gapAt(r.rs); if (g) { r.rs = g.s1 + 4; fx('teleport', { s: r.rs, x: r.rx, size: 9, mode: 'up' }); }
    r.ry = 0; r.state = 'foot'; r.footT = 0; fx('dust_landing', { s: r.rs, x: r.rx, size: 5, mode: 'up' }); if (r.isPlayer) SND.play('bump');
  }
  animalFree(r, dt);
}
function updFoot(r, dt) {
  r.footT += dt; const stun = r.footT < 0.45; let fwd = 0, lat = 0, wh = false;
  if (r.isPlayer && !G.auto && !r.fin) { const K = G.keys, ax = G.axis; fwd = clamp((K.up ? 1 : 0) - (K.down ? 1 : 0) - (Math.abs(ax.y) > 0.3 ? ax.y : 0), -1, 1); lat = clamp((K.left ? 1 : 0) - (K.right ? 1 : 0) - (Math.abs(ax.x) > 0.3 ? ax.x : 0), -1, 1); wh = G.press.ability; G.press.ability = false; G.press.item = false; }
  else { r.ai.footT -= dt; if (r.ai.footT <= 0 && !r.call) wh = true; const d = r.s - r.rs; if (!r.call) fwd = d > 3 ? 1 : d < -3 ? -1 : 0; else lat = clamp((r.x - r.rx) * 0.6, -1, 1); }
  if (r.washT > 0) { if (!TRK.gapAt(r.rs - 1) && r.rs > 6) r.rs -= 13 * dt; r.fph += dt * 20; }
  else if (!stun) {
    const sp = TUNE.footSpeed * (iceAt(r.rs) && iceAt(r.rs).owner !== r ? 0.55 : 1);
    r.rs += fwd * sp * dt; r.rx += lat * 9 * dt; if (fwd || lat) { r.fph += dt * 17; if (fwd) r.fdir = fwd; if (r.isPlayer && Math.sin(r.fph) > 0.95) SND.play('step'); }
    const g = TRK.gapAt(r.rs); if (g) r.rs = r.rs - g.s0 < g.s1 - r.rs ? g.s0 : g.s1;
    if (wh && r.wCool <= 0) {
      r.wCool = 0.8; const ret = r.def.ret;
      if (!r.call) r.call = { phase: 'go', n: 0, speed: ret.speed, aimX: r.rx + rand(-1, 1) * ret.err, chest: 0, dir: 1 }; else r.call.aimX = r.rx;
      sndAt('whistle', r.rs); fx('sparkle_gold', { s: r.rs, x: r.rx, y: 2.6, size: 3.5 }); event('whistle', r);
    }
  }
  const W = TRK.W(r.rs) - 1.2; r.rx = clamp(r.rx, -W, W); r.rs = clamp(r.rs, 2, TRK.len - 3);
  animalFree(r, dt); tryMount(r);
  if (r.state === 'foot' && r.footT > 25) { r.s = r.rs; r.x = r.rx; mount(r); } // 万一乗れないまま長く止まったときの救済
}

/* ---------- 1人ぶんの更新 ---------- */
function updRacer(r, dt) {
  if (!r.local) { ghostUpdate(r, dt); return; }
  for (const k of ['boostT', 'spinT', 'washT', 'stallT', 'sandCool', 'invT', 'shieldT', 'padCool', 'railCool', 'bumpCool', 'wCool', 'comboT']) if (r[k] > 0) r[k] -= dt;
  if (r.itemRoll > 0) { r.itemRoll -= dt; if (r.itemRoll <= 0) { r.item = rollItem(r); if (r.isPlayer) SND.play('itemGet'); } else if (r.isPlayer && Math.random() < dt * 16) SND.play('tick'); }
  r.squash *= Math.exp(-7 * dt);
  r.slide += ((r.def.id === 'penguin' && ((r.onIce && isOn(r)) || (r.ab && r.ab.k === 'ice')) ? 1 : 0) - r.slide) * Math.min(1, 7 * dt);
  if (r.state === 'ride') { if (!r.ab && !r.fin) r.gauge = Math.min(1, r.gauge + (dt / TUNE.gaugeTime) * (1 + (r.rank - 1) * 0.12) + (r.air ? dt * 0.03 : 0)); updRide(r, dt); }
  else if (r.state === 'thrown') updThrown(r, dt);
  else if (r.state === 'foot') updFoot(r, dt);
  else if (r.state === 'fall') { r.fallT += dt; r.y -= (6 + r.fallT * 40) * dt; r.x += Math.sign(r.x) * 6 * dt; r.s += r.v * 0.5 * dt; r.vyaw += dt * 9; if (r.fallT > 0.85) rescue(r, r.s); }
  else if (r.state === 'rescue') { r.y = Math.max(0, r.y - 24 * dt); r.vyaw *= Math.exp(-8 * dt); if (r.y <= 0) { r.state = 'ride'; r.v = 18; r.invT = 1.6; r.squash = 0.8; r.y = TRK.groundH(r.s); } }
}

/* ---------- コースの物と仕掛け ---------- */
function updWorld(dt) {
  const F = TRK.F, RS = G.racers;
  for (const r of RS) {
    if (!r.local || !isOn(r)) continue; // 自分の画面が受け持つ動物だけ判定する
    for (let ai = 0; ai < F.apples.length; ai++) { const a = F.apples[ai]; if (a.taken || Math.abs(a.s - r.s) >= 2.0 || Math.abs(a.x - r.x) >= 1.9 || Math.abs(a.y - r.y) >= 3.2) continue;
      a.taken = true; NET.ev({ e: 'ap', i: ai }); r.gauge = Math.min(1, r.gauge + 0.055); r.apples++; r.v += 0.4; fx('sparkle_gold', { s: a.s, x: a.x, y: a.y + 1.4, size: 3.2 });
      if (r.isPlayer) { r.combo = r.comboT > 0 ? r.combo + 1 : 0; r.comboT = 1.3; SND.play('apple', { n: r.combo }); }
    }
    for (let bi = 0; bi < F.boxes.length; bi++) { const b = F.boxes[bi]; if (b.t > 0 || Math.abs(b.s - r.s) >= 2.4 || Math.abs(b.x - r.x) >= 2.3 || r.y >= 4) continue;
      b.t = 3.5; NET.ev({ e: 'bx', i: bi }); fx('sparkle_gold', { s: b.s, x: b.x, y: 2, size: 7 }); if (!r.item && r.itemRoll <= 0) { r.itemRoll = 0.9; if (r.isPlayer) SND.play('box'); }
    }
    if (!r.air) {
      if (r.padCool <= 0) for (const p of F.pads) if (Math.abs(p.s + 3 - r.s) < 3.6 && Math.abs(p.x - r.x) < 3.1) { boost(r, TUNE.padBoost[0], TUNE.padBoost[1]); r.padCool = 0.7; if (r.isPlayer) SND.play('pad'); break; }
      for (const g of F.geysers) if (((G.raceT * 0.38 + g.ph) % 1) < 0.36 && Math.abs(g.s - r.s) < 3 && Math.abs(g.x - r.x) < 3.2) {
        r.air = true; r.vy = 27; r.onRamp = null; r.drift.on = false; boost(r, 1.2, 1.3); r.gauge = Math.min(1, r.gauge + 0.08); fx('splash', { s: g.s, x: g.x, size: 16, mode: 'up' }); sndAt('splash', r.s); event('geyser', r);
      }
      if (r.invT <= 0 && !(r.ab && r.ab.inv)) {
        for (const tn of F.tornados) { const X = tn.amp * Math.sin(tn.w * G.raceT + tn.ph); if (Math.abs(tn.s - r.s) < 3.2 && Math.abs(X - r.x) < 3.5) { r.air = true; r.vy = 21; r.onRamp = null; r.spinT = 1.4; r.v *= 0.55; r.drift.on = false; sndAt('tornado', r.s); event('tornado', r); } }
        for (let i = G.dungs.length - 1; i >= 0; i--) { const d = G.dungs[i]; if (d.t > 0.5 && Math.abs(d.s - r.s) < 2 && Math.abs(d.x - r.x) < 2) {
          G.dungs.splice(i, 1); NET.ev({ e: 'dx', u: d.u }); fx('dust_landing', { s: d.s, x: d.x, size: 7, mode: 'up' });
          if (r.shieldT > 0) { r.shieldT = 0; r.invT = 0.8; sndAt('pop', r.s); } else { r.spinT = 0.9; r.v *= 0.5; r.drift.on = false; sndAt('slip', r.s); event('slip', r); } } }
      }
    }
  }
  for (const b of F.boxes) if (b.t > 0) b.t -= dt;
  for (let i = G.dungs.length - 1; i >= 0; i--) { const d = G.dungs[i]; d.t += dt; if (d.t > 40) G.dungs.splice(i, 1); }
  // ハチの巣: 前の相手を追う
  for (let i = G.hives.length - 1; i >= 0; i--) {
    const h = G.hives[i]; h.t += dt; h.s += h.v * dt; let tg = null, bd = 90;
    if (h.tg !== undefined) tg = h.tg && isOn(h.tg) ? h.tg : null;
    else for (const o of RS) { const d = o.s - h.s; if (o !== h.owner && isOn(o) && d > -2 && d < bd) { bd = d; tg = o; } }
    if (tg) { h.x += clamp(tg.x - h.x, -15 * dt, 15 * dt); if (Math.abs(tg.s - h.s) < 2.4 && Math.abs(tg.x - h.x) < 2.2) { if (tg.local) { throwOff(tg, h.owner, 4); NET.ev({ e: 'hx', u: h.u }); } fx('hit_orange', { s: h.s, x: h.x, y: 2, size: 8 }); G.hives.splice(i, 1); continue; } }
    if (h.t > 6 || h.s > TRK.len - 5) G.hives.splice(i, 1);
  }
  // 隕石
  G.zoneT -= dt;
  if (G.zoneT <= 0) { G.zoneT = 0.5; if (!NET.on || NET.host) for (const r of RS) { const z = TRK.zoneAt(ridS(r) + 30, 'meteor'); if (z && !r.fin && G.meteors.length < 5 && Math.random() < 0.4) { const s = clamp(ridS(r) + r.v * 1.5 + rand(-6, 26), z.s0, z.s1), W = TRK.W(s); const m = { s, x: clamp(ridX(r) + rand(-8, 8), -W + 2, W - 2), t: 0, T: 1.5, id: (Math.random() * 99) | 0 }; G.meteors.push(m); NET.ev({ e: 'mt', tg: -1, s: m.s, x: m.x, T: m.T, id: m.id }); if (r.isPlayer) SND.play('warn', { vol: 0.6 }); } } }
  for (let i = G.meteors.length - 1; i >= 0; i--) { const m = G.meteors[i]; m.t += dt; if (m.tg && m.t < m.T - 0.75) { m.s = ridS(m.tg) + m.tg.v * 0.5; m.x = ridX(m.tg); } if (m.t >= m.T) { explode(m); G.meteors.splice(i, 1); } }
  // 洪水
  for (let i = G.waves.length - 1; i >= 0; i--) {
    const w = G.waves[i], prev = w.s; w.t += dt; w.s -= 48 * dt;
    for (const o of RS) { if (o === w.owner || !o.local) continue;
      if (isOn(o) && prev >= o.s && w.s < o.s && o.y < 5 && o.invT <= 0 && !(o.ab && o.ab.inv)) { if (o.shieldT > 0) { o.shieldT = 0; o.invT = 1; sndAt('pop', o.s); } else { o.washT = 1.3; o.drift.on = false; fx('splash', { s: o.s, x: o.x, size: 14, mode: 'up' }); sndAt('splash', o.s); event('wash', o); } }
      if ((o.state === 'foot' || o.state === 'thrown')) { if (prev >= o.rs && w.s < o.rs && o.state === 'foot') o.washT = 1.0; if (prev >= o.s && w.s < o.s && !o.call) o.animalWash = 1.0; } }
    w.fxT -= dt; if (w.fxT <= 0) { w.fxT = 0.07; fx('splash', { s: w.s + 1, x: rand(-10, 10), size: rand(8, 13), mode: 'up' }); }
    if (w.t > 3.3 || w.s < 6) G.waves.splice(i, 1);
  }
  for (let i = G.sands.length - 1; i >= 0; i--) {
    const c = G.sands[i]; c.t += dt; if (c.t > 3.2) { G.sands.splice(i, 1); continue; }
    for (const o of RS) { if (o === c.owner || !o.local || !isOn(o) || o.sandCool > 0 || o.invT > 0 || (o.ab && o.ab.inv) || o.y > 4) continue;
      if (Math.abs(o.s - c.s) < 3 && Math.abs(o.x - c.x) < 4.5) { o.sandCool = 1.2; o.v *= 0.55; o.spinT = Math.max(o.spinT, 0.45); o.drift.on = false; if (o.isPlayer) { G.sandT = 1.8; SND.play('slip'); } event('sand', o); } }
  }
  if (G.sandT > 0) G.sandT -= dt;
  for (let i = G.ices.length - 1; i >= 0; i--) { const ic = G.ices[i]; ic.t += dt; if (ic.t > ic.life) { GFX.free(ic.mesh); G.ices.splice(i, 1); } }
  // 体当たり
  for (let i = 0; i < RS.length; i++) for (let j = i + 1; j < RS.length; j++) {
    const a = RS[i], b = RS[j]; if (!isOn(a) || !isOn(b) || Math.abs(a.y - b.y) > 2.5) continue;
    const ds = a.s - b.s, dx = a.x - b.x; if (Math.abs(ds) < 2.8 && Math.abs(dx) < 2.1) {
      const ov = 2.1 - Math.abs(dx), sg = dx >= 0 ? 1 : -1, wa = a.def.weight, wb = b.def.weight;
      if (a.local) a.x += sg * ov * (wb / (wa + wb)); if (b.local) b.x -= sg * ov * (wa / (wa + wb));
      if (a.bumpCool <= 0 && b.bumpCool <= 0) { a.bumpCool = b.bumpCool = 0.4; if (a.local) a.al += sg * 0.12 * (wb / wa); if (b.local) b.al -= sg * 0.12 * (wa / wb); fx('hit_orange', { s: (a.s + b.s) / 2, x: (a.x + b.x) / 2, y: 2, size: 4 }); if (a.isPlayer || b.isPlayer) { SND.play('bump'); G.trauma = Math.min(1, G.trauma + TUNE.shake.small); } }
    }
  }
  // 効果の寿命
  for (let i = G.fx.length - 1; i >= 0; i--) { const f = G.fx[i]; if (f.delay > 0) { f.delay -= dt; continue; } f.t += dt; const d = FXD[f.name]; if (!d.loop ? f.t * 30 >= d.frames : f.t > f.life) G.fx.splice(i, 1); }
  for (let i = G.parts.length - 1; i >= 0; i--) { const p = G.parts[i]; p.t += dt; if (p.t > p.life) { G.parts.splice(i, 1); continue; } p.v[1] -= p.grav * dt; p.p[0] += p.v[0] * dt; p.p[1] += p.v[1] * dt; p.p[2] += p.v[2] * dt; }
}
const FXD = {
  explosion: { frames: 24, rows: 3, add: 1 }, hit_orange: { frames: 16, rows: 2, add: 1 }, shockwave_orange: { frames: 16, rows: 2, add: 1 }, dust_landing: { frames: 24, rows: 3, add: 0 },
  splash: { frames: 24, rows: 3, add: 1 }, sparkle_gold: { frames: 20, rows: 3, add: 1 }, stun_loop: { frames: 24, rows: 3, add: 1, loop: 1 }, tornado_loop: { frames: 32, rows: 4, add: 0, loop: 1 },
  target_marker_loop: { frames: 32, rows: 4, add: 1, loop: 1 }, barrier_cyan: { frames: 32, rows: 4, add: 1, loop: 1 }, ice_burst: { frames: 24, rows: 3, add: 1 }, teleport: { frames: 24, rows: 3, add: 1 },
  aura_gold: { frames: 24, rows: 3, add: 1, loop: 1 }, confetti: { frames: 32, rows: 4, add: 0 },
};

function rankAll() {
  for (const r of G.racers) r.prog = r.fin ? 1e6 - r.finT : ridS(r);
  let o = G.racers.slice().sort((a, b) => b.prog - a.prog || a.id - b.id);
  const rk = NET.on && !NET.host && NET.rk && G.t - NET.rk.t < 1.5 ? NET.rk.o : null;
  if (rk) { // マルチの参加者: ゴールした人はゴール時刻の順、走っている人はホストが決めた順にする(全員の画面で同じ順位になる)
    const pos = (r) => { const i = rk.indexOf(r.id); return i < 0 ? 99 : i; };
    o = G.racers.filter((r) => r.fin).sort((a, b) => a.finT - b.finT || a.id - b.id).concat(G.racers.filter((r) => !r.fin).sort((a, b) => pos(a) - pos(b)));
  }
  o.forEach((r, i) => (r.rank = i + 1));
}

/* ---------- 1ステップ ---------- */
function step(dt) {
  G.t += dt;
  if (G.mode === 'count') {
    G.cd -= dt; const n = Math.ceil(G.cd / 0.7);
    if (n !== G.lastCd && n >= 1 && n <= 3) SND.play('count'); G.lastCd = n;
    const up = G.keys.up || (G.touch && G.axis.on); if (up && G.startPress < 0) G.startPress = G.cd; if (!up) G.startPress = -1;
    for (const r of G.racers) r.ph += dt * 2;
    if (G.cd <= 0) {
      G.mode = 'race'; SND.play('go');
      for (const r of G.racers) {
        if (r.isPlayer && !G.auto) { if (G.startPress >= 0 && G.startPress <= 0.45) { boost(r, 1.3, 1.42); r.v = 16; SND.play('boost'); event('rocket', r); } else if (G.startPress > 0.45) { r.stallT = 0.75; SND.play('stall'); event('stall', r); } }
        else if (r.local && Math.random() < 0.35) { boost(r, 1.0, 1.35); r.v = 12; }
      }
    }
    return;
  }
  if (G.mode !== 'race' && G.mode !== 'result') return;
  G.raceT += dt;
  for (const r of G.racers) { if (r.freezeT > 0) { r.freezeT -= dt; continue; } updRacer(r, dt); }
  updWorld(dt); rankAll();
  const p = G.player;
  if (G.mode === 'race' && p.fin) { G.mode = 'result'; G.resultT = 0; SND.play('goal'); for (let i = -1; i <= 1; i++) fx('confetti', { s: p.s + 14, x: i * 7, size: 18, mode: 'up' }); }
  if (G.mode === 'result') G.resultT += dt;
}
