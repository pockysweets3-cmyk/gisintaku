// Wild Rally — ぶっとび必殺技 (one per character, fired with the Fever button, costs one gauge stock).
// Gameplay runs on the host (main.js calls wildStep / wildOnHit / wildBounce); every visual is drawn
// from state (wildVisual) so an online guest sees the same thing from the snapshot (wildSnap / wildApply).
//   instant : happens at once (clones, quake, ice, slow time, giant)
//   shot    : armed, changes the next return (meteor, decoys, three balls)
//   catch   : armed, grabs the next ball that comes near and lets the player choose when to send it back
import * as THREE from '../vendor/three.module.min.js';
import { fx } from './fx.js';
import { CHAR_SCALE, REACH_BONUS } from './characters.js';

export const WILD = {
  mike:   { name: '九つ身の分身',   kind: 'instant', color: 0xffb05a, ink: 0x2a1a10, dur: 7,  snd: 'thunder' },
  pyon:   { name: '月までジャンプ', kind: 'shot',    color: 0xfff0a0, ink: 0x2a1f3a, snd: 'twister' },
  goro:   { name: '大地震',         kind: 'instant', color: 0xff6a2a, ink: 0x2a0a04, dur: 1.7, snd: 'flame' },
  penta:  { name: '氷河期',         kind: 'instant', color: 0x9fe8ff, ink: 0x0a2236, dur: 8,  snd: 'ice' },
  kon:    { name: '化け玉',         kind: 'shot',    color: 0x6ad0ff, ink: 0x10123a, snd: 'shrink' },
  kame:   { name: 'のろのろ時間',   kind: 'instant', color: 0x9be36a, ink: 0x10260a, dur: 6,  snd: 'mud' },
  kero:   { name: 'ベロキャッチ',   kind: 'catch',   color: 0xff7aa8, ink: 0x2a0a1a, dur: 8,  snd: 'twister' },
  pao:    { name: '超巨大化',       kind: 'instant', color: 0xc9b6ff, ink: 0x1a1040, dur: 9,  snd: 'flame' },
  hacchi: { name: '八本腕ラッシュ', kind: 'shot',    color: 0x3ec1c9, ink: 0x062a2e, snd: 'shrink' },
  pokke:  { name: 'おなかポケット', kind: 'catch',   color: 0xffb347, ink: 0x2a1604, dur: 8,  snd: 'thunder' },
};
export const GIANT = 1.85;     // 超巨大化: scale (on top of CHAR_SCALE)
const CLONE_R = 1.35;          // 分身: how near the ball must pass a clone
const KERO_R = 6.5;            // ベロキャッチ: tongue reach
const HOLD_KERO = 0.9, HOLD_POKKE = 2.6;

let C = null;                  // context from main.js
const V = { clones: new Map(), ice: [], slow: new Map(), marker: null, tongue: null, extras: [], decoys: [], pouchGlow: null };
const r3 = (v) => Math.round(v * 1000) / 1000;

export function initWild(ctx) {
  C = ctx;
  const { scene, COURT } = C;
  // ice sheets over each half
  for (let s of [1, -1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(COURT.DHW * 2 + 1.5, COURT.HL + 1.2), new THREE.MeshBasicMaterial({ color: 0xc8f4ff, transparent: true, opacity: 0, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(0, 0.02, s * (COURT.HL + 1.2) / 2); m.visible = false; m.renderOrder = 1; scene.add(m); V.ice.push(m);
  }
  // meteor landing mark
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 40), new THREE.MeshBasicMaterial({ color: 0xfff0a0, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.visible = false; scene.add(ring); V.marker = ring;
  // tongue
  V.tongue = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 1, 10, 1, true), new THREE.MeshStandardMaterial({ color: 0xff7aa8, roughness: 0.4 }));
  V.tongue.visible = false; scene.add(V.tongue);
  // extra balls (八本腕) and decoys (化け玉)
  const ballGeo = new THREE.SphereGeometry(0.1, 18, 12);
  for (let i = 0; i < 2; i++) {
    const m = new THREE.Mesh(ballGeo, new THREE.MeshStandardMaterial({ color: 0xe6ff3a, emissive: 0x3ec1c9, emissiveIntensity: 0.45, roughness: 0.5 }));
    const sh = new THREE.Mesh(new THREE.CircleGeometry(0.1, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; m.visible = sh.visible = false; m.renderOrder = 20; m.material.transparent = true; m.userData.styled = true; scene.add(m); scene.add(sh); V.extras.push({ m, sh });
  }
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(ballGeo, ctx.ballMaterial);
    const sh = new THREE.Mesh(new THREE.CircleGeometry(0.1, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; m.visible = sh.visible = false; m.renderOrder = 20; m.userData.styled = true; scene.add(m); scene.add(sh); V.decoys.push({ m, sh });
  }
}

// ---------- state helpers ----------
const W = (p) => WILD[p.charId];
export function wildFresh(p) {
  Object.assign(p, { wArm: 0, cloneT: 0, giant: 0, slowT: 0, iceT: 0, pouchT: 0, liftT: 0, clones: null, gScale: 1 });
}
export const isGiant = (p) => p.giant > 0;
// multipliers main.js applies
export function moveMul(p) {
  let m = 1;
  if (p.slowT > 0) m *= 0.4;
  if (p.giant > 0) m *= 0.95;
  if (p.pouchT > 0) m *= 2.1;
  return m;
}
export function reachMul(p) { return (p.giant > 0 ? 2.3 : 1) * REACH_BONUS; }
export function yMaxAdd(p) { return 0.15 + (p.giant > 0 ? 2.6 : 0) + (p.ch.trait === 'hop' ? 0.9 : 0); } // +0.15: bigger bodies reach a little higher
export function powerMul(p) { return p.giant > 0 ? 1.25 : 1; }

// ---------- using the move ----------
// returns true if something happened (main.js plays no "can't" sound then)
export function useWild(p) {
  const { G } = C, w = W(p);
  if (!w || p.fv < 1 || G.mode !== 'rally' || G.pointOver) return false;
  if (w.kind === 'shot') {
    if (p.wArm || !C.ballIncomingTo(p)) return false;
    p.wArm = 1; C.snd.arm(); C.calloutMine(p, w.name, '', 700, w.color);
    if (!p.prep) p.prep = { type: 'flat', power: false, lastKey: 'X', keyT: G.time, t0: G.time, charge: 0.5, combo: 1 };
    return true;
  }
  if (w.kind === 'catch') {
    if (p.wArm) return false;
    p.wArm = w.dur; C.snd.arm(); C.calloutMine(p, w.name, '', 700, w.color);
    return true;
  }
  // instant
  if (p.charId === 'mike' && p.cloneT > 0) return false;
  if (p.charId === 'pao' && p.giant > 0) return false;
  spend(p);
  if (p.charId === 'mike') { p.cloneT = w.dur; p.clones = [{ x: -p.x, z: p.z, sw: 0 }, { x: p.x * 0.4, z: p.side * 3.2, sw: 0 }]; }
  else if (p.charId === 'goro') quake(p);
  else if (p.charId === 'penta') for (const o of C.oppsOf(p.team)) { o.iceT = tough(o, w.dur); }
  else if (p.charId === 'kame') for (const o of C.oppsOf(p.team)) { o.slowT = tough(o, w.dur); }
  else if (p.charId === 'pao') { p.giant = w.dur; C.G.shake = Math.max(C.G.shake, 0.3); C.playFx('shockwave_orange', { x: p.x, z: p.z, size: 4 }); }
  return true;
}
const tough = (o, t) => (o.ch.trait === 'tough' ? t * 0.5 : t);
function spend(p) {
  const w = W(p), { G } = C;
  p.fv = Math.max(0, p.fv - 1); G.stats.fevers++;
  C.cut(w, p);
  C.cap('wd', p.idx);
  C.snd.wild(w.snd); C.snd.special('heavy');
  G.slowT = Math.max(G.slowT, 0.45);
  C.burst(p.x, 1, p.z, w.color, 30, 6, 0.8, 2, 1.4);
}
function quake(p) {
  const { G } = C;
  G.shake = Math.max(G.shake, 0.75);
  C.playFx('shockwave_orange', { x: p.x, z: p.z, size: 5 });
  C.playFx('dust_landing', { x: p.x, z: p.z, size: 4 });
  for (const o of C.oppsOf(p.team)) {
    o.stun = Math.max(o.stun, tough(o, 1.6)); o.prep = null; o.vx = o.vz = 0; o.dive = 0;
    C.playFx('dust_landing', { x: o.x, z: o.z, size: 2.4 });
    C.burst(o.x, 0.2, o.z, 0x8a5a3b, 16, 4, 0.6, 9);
  }
  C.callout('グラグラ!', '', 700, 0xff6a2a);
}

// a shot with the move armed (called from doHit after launch). tgt: where the shot was aimed.
export function wildOnHit(p, b, tgt, type) {
  const { G, L, COURT } = C;
  if (!p.wArm || W(p).kind !== 'shot') return false;
  p.wArm = 0; spend(p);
  const recvSide = -p.side;
  if (p.charId === 'pyon') {   // straight up into the sky, then down like a meteor on the aimed spot
    const g = 58, T = 2.0;
    b.v = { x: (tgt.x - b.p.x) / T, y: (0.5 * g * T * T - (b.p.y - 0.07)) / T, z: (tgt.z - b.p.z) / T };
    b.acc = { x: 0, y: -g, z: 0 };
    b.wild = { id: 'meteor', x: tgt.x, z: tgt.z };
    p.liftT = 1.6;
  } else if (p.charId === 'kon') {   // four fake balls fly to other spots and vanish when they land
    G.decoys = [];
    for (let i = 0; i < 4; i++) {
      const tx = C.clamp((i / 3 - 0.5) * 2 * (COURT.HW - 0.6) + (C.R() - 0.5) * 0.8, -(COURT.HW - 0.4), COURT.HW - 0.4);
      const tz = recvSide * C.clamp(COURT.HL * (0.35 + C.R() * 0.55), 1.6, COURT.HL - 0.5);
      const sol = L.solveShot(b.p, { x: tx, z: tz }, { type: type === 'lob' || type === 'drop' ? type : 'top', speedMul: p.ch.power * 1.05, curveDir: 0, curveMul: 0, magnusMul: 1 });
      G.decoys.push({ p: { ...b.p }, v: sol.v, acc: sol.acc, e: 0.7, h: 0.86, alive: true, held: false, netted: false, bounces: 0 });
    }
    for (const o of C.oppsOf(p.team)) o.ai.fooled = C.R() < 0.65 ? 1 + Math.floor(C.R() * 4) : 0;
    C.playFx('smoke', { x: b.p.x, y: b.p.y + 0.4, z: b.p.z + p.side * 0.6, size: 1.0, opacity: 0.6 });
  } else if (p.charId === 'hacchi') {   // two more real balls: every one must be reached
    G.extras = [];
    for (const dx of [-1, 1]) {
      const tx = C.clamp(tgt.x + dx * (2.4 + C.R() * 0.8), -(COURT.HW - 0.5), COURT.HW - 0.5);
      const tz = recvSide * C.clamp(Math.abs(tgt.z) + (C.R() - 0.5) * 4, 2.0, COURT.HL - 0.6);
      const from = { x: b.p.x + dx * 0.35, y: b.p.y, z: b.p.z };
      const sol = L.solveShot(from, { x: tx, z: tz }, { type: 'top', speedMul: p.ch.power * 0.95, curveDir: 0, curveMul: 0, magnusMul: 1 });
      G.extras.push({ p: from, v: sol.v, acc: sol.acc, e: 0.8, h: 0.9, alive: true, held: false, netted: false, bounces: 0, team: p.team, hitter: p.idx });
    }
  }
  return true;
}

// main ball bounce (host): meteor impact, icy court
export function wildBounce(b, e) {
  const { G } = C;
  const landSide = e.z >= 0 ? 1 : -1;
  if (b.wild && b.wild.id === 'meteor' && b.bounces === 0) {
    b.v.y = 6.2; b.v.x *= 0.5; b.v.z *= 0.35; b.acc = { x: 0, y: -C.L.G, z: 0 }; b.wild = null;
    G.shake = Math.max(G.shake, 0.5); G.hitstop = Math.max(G.hitstop, 0.08);
    C.playFx('shockwave_orange', { x: e.x, z: e.z, size: 3.4 }); C.playFx('dust_landing', { x: e.x, z: e.z, size: 2.6 });
    C.burst(e.x, 0.2, e.z, 0xfff0a0, 26, 6, 0.6, 6, 1.3);
    for (const o of C.oppsOf(b.team)) if (Math.hypot(o.x - e.x, o.z - e.z) < 1.4) o.stun = Math.max(o.stun, tough(o, 0.5));
  }
  const iced = G.players.some((q) => q.iceT > 0 && q.side === landSide);
  if (iced && b.hitter !== -1) { b.v.y *= 0.45; b.v.x *= 1.12; b.v.z *= 1.15; C.burst(e.x, 0.05, e.z, 0xdff8ff, 8, 3, 0.4, 3); }
}

// ---------- per-step gameplay (host) ----------
export function wildStep(dt) {
  const { G, L, COURT } = C, b = G.ball;
  for (const p of G.players) {
    p.cloneT = Math.max(0, p.cloneT - dt); p.giant = Math.max(0, p.giant - dt); p.slowT = Math.max(0, p.slowT - dt);
    p.iceT = Math.max(0, p.iceT - dt); p.liftT = Math.max(0, p.liftT - dt);
    if (p.pouchT > 0 && !(b.carry && b.carry.idx === p.idx)) p.pouchT = 0;
    if (W(p).kind === 'catch' && p.wArm > 0) { p.wArm = Math.max(0, p.wArm - dt); }
    if (p.cloneT <= 0) p.clones = null;
    if (p.giant > 0 && Math.hypot(p.vx, p.vz) > 1.5) {   // heavy footsteps
      p.stepT = (p.stepT || 0) - dt;
      if (p.stepT <= 0) { p.stepT = 0.42; G.shake = Math.max(G.shake, 0.08); C.burst(p.x, 0.1, p.z, 0xd9d2b8, 6, 2, 0.35, 5, 1.2); }
    }
  }
  if (G.mode !== 'rally' || G.pointOver) return;
  // clones return the ball
  if (b.alive && !b.held && b.hitter !== -1) {
    for (const p of G.players) {
      if (!p.clones || b.team === p.team || (b.serve && b.bounces === 0) || b.bounces >= 2) continue;
      if (b.p.z * p.side < 0.3 || b.p.y > 2.5) continue;
      for (const c of p.clones) {
        if (Math.hypot(b.p.x - c.x, b.p.z - c.z) < CLONE_R) { c.sw = 0.3; autoShot(p, R2() < 0.5 ? 'top' : 'slice', 1.0); C.snd.swing(0.4, 0); C.snd.hit('top', 0.4, 0); C.burst(b.p.x, b.p.y, b.p.z, 0xffb05a, 10, 3, 0.4, 2); break; }
      }
    }
    // catch
    for (const p of G.players) {
      if (W(p).kind !== 'catch' || !(p.wArm > 0) || b.team === p.team || b.held || (b.serve && b.bounces === 0) || b.bounces >= 2) continue;
      if (b.p.z * p.side < 0.2 || p.stun > 0) continue;
      const m = mouth(p), d = Math.hypot(b.p.x - m.x, b.p.y - m.y, b.p.z - m.z);
      const range = p.charId === 'kero' ? KERO_R : 1.35 * p.ch.reach;
      if (d < range) {
        spend(p); p.wArm = 0;
        b.held = true; b.carry = { idx: p.idx, t: 0, fx: b.p.x, fy: b.p.y, fz: b.p.z };
        b.v = { x: 0, y: 0, z: 0 }; p.prep = null;
        if (p.charId === 'pokke') { p.pouchT = HOLD_POKKE; C.playFx('sparkle_gold', { x: p.x, y: 0.7, z: p.z, size: 1.6 }); }
        C.calloutMine(p, 'キャッチ!', p.charId === 'kero' ? 'ショットで投げる' : 'ショットで飛び出す', 900, W(p).color);
        C.snd.hit('drop', 0.2, 0);
        break;
      }
    }
  }
  // held ball
  if (b.carry) {
    const p = G.players[b.carry.idx];
    if (!p) { b.carry = null; b.held = false; }
    else {
      b.carry.t += dt;
      const m = holdPos(p), k = p.charId === 'kero' ? Math.min(1, b.carry.t / 0.16) : 1;
      b.p = { x: b.carry.fx + (m.x - b.carry.fx) * k, y: b.carry.fy + (m.y - b.carry.fy) * k, z: b.carry.fz + (m.z - b.carry.fz) * k };
      const hold = p.charId === 'kero' ? HOLD_KERO : HOLD_POKKE;
      const cpuGo = C.isCpu(p) && (p.charId === 'kero' ? b.carry.t > 0.55 : (Math.abs(p.z) < 2.9 || b.carry.t > 1.5));
      if (b.carry.t > hold || cpuGo) wildRelease(p);
    }
  }
  // extra balls
  if (G.extras) {
    for (const x of G.extras) {
      if (!x.alive) continue;
      const ev = L.stepBall(x, dt);
      for (const e of ev) {
        if (e.kind === 'net') { x.alive = false; C.burst(x.p.x, x.p.y, x.p.z, 0x3ec1c9, 8, 2, 0.4, 3); }
        else if (e.kind === 'bounce') {
          x.bounces++;
          const ownSide = C.teamSide(x.team), landSide = e.z >= 0 ? 1 : -1;
          if (x.bounces === 1 && (landSide === ownSide || !L.inCourtSide(e.x, e.z, landSide, 0.07, C.isDoubles() ? COURT.DHW : COURT.HW))) { x.alive = false; poof(x); }
          else if (x.bounces >= 2) { x.alive = false; poof(x); if (!G.pointOver) { C.callout('タコ足!', '', 800, 0x3ec1c9); C.endPoint({ winner: x.team, reason: 'winner' }); } }
        }
      }
      if (!x.alive) continue;
      for (const o of C.oppsOf(x.team)) {   // reached = returned (a soft pop that leaves play)
        if (x.p.z * o.side < 0.3 || x.p.y > 2.4 || o.stun > 0) continue;
        if (Math.hypot(x.p.x - o.x, x.p.z - o.z) < o.ch.reach * reachMul(o) * 1.05) {
          x.alive = false; o.swing = 0.3; o.swingFore = true; C.snd.hit('slice', 0.2, 0); C.burst(x.p.x, x.p.y, x.p.z, 0xe6ff3a, 12, 3, 0.4, 3); break;
        }
      }
    }
    if (G.extras && !G.extras.some((x) => x.alive)) G.extras = null;
  }
  // decoys vanish when they land
  if (G.decoys) {
    for (const d of G.decoys) {
      if (!d.alive) continue;
      const ev = L.stepBall(d, dt);
      if (ev.length) { d.alive = false; poof(d); }
    }
    if (G.decoys && !G.decoys.some((d) => d.alive)) { G.decoys = null; for (const o of G.players) if (o.ai.fooled) { o.ai.fooled = 0; o.ai.planFor = -1; } }
  }
}
const R2 = () => C.R();
function poof(x) { C.playFx('smoke', { x: x.p.x, y: Math.max(0.3, x.p.y), z: x.p.z, size: 1.2 }); }
function mouth(p) { const s = (p.gScale || 1) * CHAR_SCALE; return { x: p.x, y: 0.95 * s * (p.ch.size || 1), z: p.z - p.side * 0.3 }; }
function holdPos(p) {
  if (p.charId === 'kero') return mouth(p);
  return { x: p.x, y: 0.5 * (p.ch.size || 1) * CHAR_SCALE, z: p.z - p.side * 0.33 };   // the pouch
}
// a return made without the normal swing (clones, throws)
function autoShot(p, type, speedMul, target) {
  const { G, L, COURT } = C, b = G.ball, recvSide = -p.side;
  const tx = target ? target.x : (C.R() * 2 - 1) * (COURT.HW - 0.9);
  const tz = target ? target.z : recvSide * (COURT.HL - 1.6 - C.R() * 3);
  const sol = L.solveShot(b.p, { x: tx, z: tz }, { type, speedMul: p.ch.power * speedMul, curveDir: 0, curveMul: 0, magnusMul: 1 });
  C.launch(b, p, type, sol, false);
  G.rally++;
}
export function wildRelease(p) {
  const { G, COURT } = C, b = G.ball;
  if (!b.carry || b.carry.idx !== p.idx) return false;
  const recvSide = -p.side;
  const aim = C.isCpu(p) ? C.aiAim(p) : C.getAim(p);
  let tx = aim.x * (COURT.HW - 0.6), tz = recvSide * C.clamp(COURT.HL - 2 + aim.z * 1.4, 2, COURT.HL - 0.5);
  if (aim.target) { tx = C.clamp(aim.target.x, -(COURT.HW - 0.4), COURT.HW - 0.4); tz = recvSide * C.clamp(aim.target.z * recvSide, 1.6, COURT.HL - 0.5); }
  b.carry = null; b.held = false; b.alive = true;
  if (p.charId === 'kero') {   // spit it out like a bullet
    b.p = mouth(p);
    autoShot(p, 'flat', 1.6, { x: tx, z: tz });
    C.playFx('hit_orange', { x: b.p.x, y: b.p.y, z: b.p.z, size: 1.6 }); C.G.hitstop = Math.max(C.G.hitstop, 0.1);
  } else {                     // jump out of the pouch and spike it
    p.jump = 0.55; p.pouchT = 0;
    b.p = { x: p.x, y: 2.3, z: p.z - p.side * 0.2 };
    const nearNet = Math.abs(p.z) < 4.5;
    autoShot(p, 'flat', nearNet ? 1.45 : 1.25, { x: tx, z: tz });
    C.playFx('hit_orange', { x: b.p.x, y: b.p.y, z: b.p.z, size: 1.8 }); C.G.shake = Math.max(C.G.shake, 0.2);
  }
  p.swing = 0.3; p.swingFore = true;
  C.snd.hit('flat', 1, 0); C.impact(b.p.x, b.p.y, b.p.z, W(p).color, 1);
  return true;
}

// point boundaries
export function wildPointReset() {
  const { G } = C;
  G.extras = null; G.decoys = null;
  if (G.ball) G.ball.carry = null;
  for (const p of G.players) { p.wArm = 0; p.pouchT = 0; p.liftT = 0; p.cloneT = 0; p.clones = null; p.ai.fooled = 0; }
}

// clones follow their owner: one mirrors across the centre line, one guards the net
export function wildClones(dt) {
  const { G, COURT } = C, b = G.ball;
  for (const p of G.players) {
    if (!p.clones) continue;
    const want = [{ x: -p.x, z: p.z }, { x: p.x * 0.4, z: p.side * 3.2 }];
    if (b.alive && b.team !== p.team && b.p.z * p.side > 0) { want[1].x = C.clamp(b.p.x, -COURT.HW, COURT.HW); want[0].x = C.clamp(b.p.x * 0.5 - p.x * 0.5, -COURT.HW - 1, COURT.HW + 1); }
    p.clones.forEach((c, i) => { const k = 1 - Math.exp(-3.5 * dt); c.x += (want[i].x - c.x) * k; c.z += (want[i].z - c.z) * k; c.sw = Math.max(0, c.sw - dt); });
  }
}

// AI: when to use the move
export function aiWild(p, moment) {
  const { G } = C, w = W(p);
  if (!w || p.fv < 1 || G.forceSpecial) return;
  const pr = C.DIFF.fever * (p.fv >= 2 ? 1.6 : 0.7) * (G.wildBoost || 1);
  if (moment === 'shot' && w.kind === 'shot' && !p.wArm && C.R() < pr) useWild(p);
  else if (moment === 'incoming' && (w.kind === 'catch' || p.charId === 'mike' || p.charId === 'pao') && C.R() < pr * 0.5) useWild(p);
  else if (moment === 'sent' && ['goro', 'penta', 'kame'].includes(p.charId) && C.R() < pr * 0.45) useWild(p);
}
// a CPU fooled by 化け玉 plans for a decoy until the decoys vanish
export function aiBall(p) {
  const { G } = C;
  if (!p.ai.fooled || !G.decoys) return G.ball;
  const d = G.decoys[p.ai.fooled - 1];
  return d && d.alive ? { ...G.ball, p: d.p, v: d.v, acc: d.acc, bounces: d.bounces, e: d.e, h: d.h } : G.ball;
}

// ---------- visuals (host and guest) ----------
export function wildVisual(rdt, t) {
  const { G, COURT } = C, b = G.ball;
  const live = G.mode === 'rally' || G.mode === 'serve';
  // ice
  for (const [i, s] of [[0, 1], [1, -1]]) {
    const on = live && G.players.some((q) => q.iceT > 0 && q.side === s);
    const m = V.ice[i]; m.visible = on || m.material.opacity > 0.01;
    m.material.opacity += ((on ? 0.38 : 0) - m.material.opacity) * Math.min(1, rdt * 5);
    if (on && Math.random() < 0.3) C.burstRaw((Math.random() - 0.5) * COURT.HW * 2, 0.1, s * Math.random() * COURT.HL, 0xffffff, 1, 0.6, 0.6, -0.5, 0.8);
  }
  // meteor marker
  const met = b.wild && b.wild.id === 'meteor' && b.alive;
  V.marker.visible = !!met;
  if (met) { V.marker.position.set(b.wild.x, 0.03, b.wild.z); V.marker.scale.setScalar(1 + Math.sin(t * 14) * 0.15); V.marker.rotation.z = t * 3; if (Math.random() < 0.4) C.burstRaw(b.p.x, b.p.y, b.p.z, 0xffe08a, 1, 1.2, 0.4, 0, 0.8); }
  // tongue
  const c = b.carry, kp = c && G.players[c.idx] && G.players[c.idx].charId === 'kero' ? G.players[c.idx] : null;
  V.tongue.visible = !!kp && c.t < 0.22;
  if (V.tongue.visible) {
    const m = mouth(kp), a = new THREE.Vector3(m.x, m.y, m.z), e = new THREE.Vector3(b.p.x, b.p.y, b.p.z), d = e.clone().sub(a), L = Math.max(0.05, d.length());
    V.tongue.position.copy(a).addScaledVector(d, 0.5); V.tongue.scale.set(1, L, 1);
    V.tongue.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  }
  // extras / decoys
  V.extras.forEach((v, i) => { const x = G.extras && G.extras[i]; const on = !!(x && x.alive && live); v.m.visible = v.sh.visible = on; if (on) { v.m.position.set(x.p.x, x.p.y, x.p.z); v.sh.position.set(x.p.x, 0.016, x.p.z); if (Math.random() < 0.5) C.burstRaw(x.p.x, x.p.y, x.p.z, 0x3ec1c9, 1, 0.5, 0.3, 0, 1); } });
  V.decoys.forEach((v, i) => { const x = G.decoys && G.decoys[i]; const on = !!(x && x.alive && live); v.m.visible = v.sh.visible = on; if (on) { v.m.position.set(x.p.x, x.p.y, x.p.z); v.sh.position.set(x.p.x, 0.016, x.p.z); } });
  for (const p of G.players) {
    // giant: grow / shrink smoothly
    const want = p.giant > 0 ? GIANT : 1;
    p.gScale = (p.gScale || 1) + (want - (p.gScale || 1)) * Math.min(1, rdt * 6);
    // moon jump: off the top of the screen and back
    if (p.liftT > 0) { const k = p.liftT / 1.6, h = Math.sin(Math.min(1, (1 - k) * 1.25) * Math.PI) * 9; p.root.position.y += Math.max(0, h); }
    // clones
    let cl = V.clones.get(p.idx);
    if (p.clones && live) {
      if (!cl) { cl = p.clones.map(() => C.ghostModel(p)); V.clones.set(p.idx, cl); for (const g of cl) { C.scene.add(g); C.playFx('smoke', { x: p.x, z: p.z, size: 1.6 }); } }
      cl.forEach((g, i) => { const d = p.clones[i]; if (!d) return; g.visible = true; g.position.set(d.x, Math.abs(Math.sin(t * 9 + i)) * 0.06, d.z); g.rotation.y = p.root.rotation.y; g.scale.setScalar((p.ch.size || 1) * CHAR_SCALE); const arm = g.userData.arm; if (arm) arm.rotation.x = d.sw > 0 ? -2.2 * Math.sin((0.3 - d.sw) / 0.3 * Math.PI) : 0; });
    } else if (cl) { for (const g of cl) { C.scene.remove(g); } V.clones.delete(p.idx); }
    // slow clocks: a ring of ticks around the slowed player
    let sr = V.slow.get(p.idx);
    if (p.slowT > 0 && live) {
      if (!sr) { sr = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 12, 1), new THREE.MeshBasicMaterial({ color: 0x9be36a, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide, wireframe: true })); sr.rotation.x = -Math.PI / 2; C.scene.add(sr); V.slow.set(p.idx, sr); }
      sr.visible = true; sr.position.set(p.x, 0.05 + Math.sin(t * 3) * 0.02, p.z); sr.rotation.z = -t * 0.8; sr.scale.setScalar((p.ch.size || 1) * p.gScale * CHAR_SCALE);
    } else if (sr) sr.visible = false;
    // armed glow
    if (p.parts.aura) { const w = W(p); if (p.wArm || p.pouchT > 0) { p.parts.aura.material.color.setHex(w.color); p.parts.aura.material.opacity = Math.max(p.parts.aura.material.opacity, 0.22 + Math.sin(t * 16) * 0.07); } }
  }
}
export function wildClear() {
  for (const cl of V.clones.values()) for (const g of cl) C.scene.remove(g);
  V.clones.clear();
  for (const sr of V.slow.values()) sr.visible = false;
}

// ---------- online ----------
// guest: extra balls and decoys fly on between snapshots
export function wildGuestStep(dt) {
  const { G, L } = C;
  for (const arr of [G.extras, G.decoys]) if (arr) for (const x of arr) if (x.alive && x.v) L.stepBall(x, dt);
}
export function wildSnapP(p) { return [p.wArm ? 1 : 0, p.cloneT, p.giant, p.slowT, p.iceT, p.pouchT, p.liftT].map(r3); }
export function wildApplyP(p, a) { if (!a) return; [p.wArm, p.cloneT, p.giant, p.slowT, p.iceT, p.pouchT, p.liftT] = a; }
export function wildSnap() {
  const { G } = C, b = G.ball;
  const pt = (x) => [x.p.x, x.p.y, x.p.z, x.alive ? 1 : 0, x.v.x, x.v.y, x.v.z, x.acc.x, x.acc.y, x.acc.z, x.e, x.h, x.bounces].map(r3);
  return {
    cr: b.carry ? [b.carry.idx, r3(b.carry.t), r3(b.carry.fx), r3(b.carry.fy), r3(b.carry.fz)] : 0,
    wm: b.wild ? [r3(b.wild.x), r3(b.wild.z)] : 0,
    ex: G.extras ? G.extras.map(pt) : 0, dc: G.decoys ? G.decoys.map(pt) : 0,
    cl: G.players.map((p) => (p.clones ? p.clones.map((c) => [r3(c.x), r3(c.z), r3(c.sw)]) : 0)),
  };
}
export function wildApply(s, mi, mx) {
  const { G } = C, b = G.ball; if (!s) return;
  b.carry = s.cr ? { idx: mi(s.cr[0]), t: s.cr[1], fx: mx(s.cr[2]), fy: s.cr[3], fz: mx(s.cr[4]) } : null;
  b.wild = s.wm ? { id: 'meteor', x: mx(s.wm[0]), z: mx(s.wm[1]) } : null;
  const back = (a) => (a ? a.map((q) => ({ p: { x: mx(q[0]), y: q[1], z: mx(q[2]) }, alive: !!q[3], v: { x: mx(q[4]), y: q[5], z: mx(q[6]) }, acc: { x: mx(q[7]), y: q[8], z: mx(q[9]) }, e: q[10], h: q[11], bounces: q[12], held: false, netted: false })) : null);
  G.extras = back(s.ex); G.decoys = back(s.dc);
  (s.cl || []).forEach((c, h) => { const p = G.players[mi(h)]; if (!p) return; p.clones = c ? c.map((q) => ({ x: mx(q[0]), z: mx(q[1]), sw: q[2] })) : null; });
}
