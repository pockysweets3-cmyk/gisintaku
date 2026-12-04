// Wild Rally — signature moves ("必殺技"). Presentation modelled on the *conventions* of tennis-battle manga
// (the move name is called out, time slows, speed lines, a physics-defying ball, the receiver is thrown back),
// with original names, mechanics and visuals. Gameplay physics live in main.js (makeSpecial/specialStep/specialBounce);
// this module owns the look: cut-in, aura, and one dedicated effect set per move.
import * as THREE from '../vendor/three.module.min.js';
import { fx } from './fx.js';

// id → move. `color` drives the cut-in, aura and trail; `ink` is the cut-in band colour.
export const MOVES = {
  late:   { name: '三毛幻影',     color: 0xffb05a, ink: 0x2a1a10, sfx: ['fever-thunder', 1.35] },
  hop:    { name: '月面ツイスト', color: 0xffc8e6, ink: 0x3a1a3a, sfx: ['fever-twister', 1.25] },
  heavy:  { name: '大地割り',     color: 0xff5a2a, ink: 0x2a0a04, sfx: ['fever-flame', 0.62] },
  skid:   { name: '氷河スライダー', color: 0x9fe8ff, ink: 0x0a2236, sfx: ['fever-ice', 1.0] },
  wobble: { name: '狐火隠れ',     color: 0x6ad0ff, ink: 0x10123a, sfx: ['fever-shrink', 0.8] },
  stop:   { name: 'もどり甲羅',   color: 0x9be36a, ink: 0x10260a, sfx: ['fever-mud', 1.3] },
  // the new athletes reuse a ball flight above (base) under their own name and colour
  frog:   { name: 'カエルとび',     color: 0x8fe06a, ink: 0x0e2a0a, sfx: ['fever-twister', 1.45], base: 'hop' },
  trunk:  { name: 'ゾウの足ぶみ',   color: 0xb7a6ff, ink: 0x1a1040, sfx: ['fever-flame', 0.55], base: 'heavy' },
  squid:  { name: 'タコおどり',     color: 0x3ec1c9, ink: 0x062a2e, sfx: ['fever-shrink', 0.9], base: 'wobble' },
  roo:    { name: 'しっぽスライダー', color: 0xffb347, ink: 0x2a1604, sfx: ['fever-ice', 1.15], base: 'skid' },
};
export const spBase = (id) => (MOVES[id] && MOVES[id].base) || id;

let scene, camera, R = Math.random;
const $ = (id) => document.getElementById(id);

// ---------- textures ----------
function canvasTex(size, draw) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  draw(cv.getContext('2d'), size); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const softTex = () => canvasTex(64, (x, s) => {
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
});
const flameTex = () => canvasTex(64, (x, s) => { // tear-drop flame, point up
  const g = x.createRadialGradient(s / 2, s * 0.66, 0, s / 2, s * 0.66, s * 0.34);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.beginPath(); x.moveTo(s / 2, s * 0.04);
  x.bezierCurveTo(s * 0.78, s * 0.4, s * 0.86, s * 0.66, s / 2, s * 0.98); x.bezierCurveTo(s * 0.14, s * 0.66, s * 0.22, s * 0.4, s / 2, s * 0.04); x.fill();
});
const crescentTex = () => canvasTex(64, (x, s) => {
  x.fillStyle = '#fff'; x.beginPath(); x.arc(s / 2, s / 2, s * 0.42, 0, Math.PI * 2); x.fill();
  x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.arc(s * 0.64, s * 0.4, s * 0.36, 0, Math.PI * 2); x.fill();
});
const crackTex = () => canvasTex(256, (x, s) => { // radial ground cracks
  x.strokeStyle = 'rgba(255,255,255,1)'; x.lineCap = 'round';
  const c = s / 2;
  for (let i = 0; i < 11; i++) {
    let a = (i / 11) * Math.PI * 2 + Math.random() * 0.3, r = 10, px = c, py = c;
    x.lineWidth = 6;
    while (r < c * 0.95) {
      r += 10 + Math.random() * 16; a += (Math.random() - 0.5) * 0.5;
      const nx = c + Math.cos(a) * r, ny = c + Math.sin(a) * r;
      x.beginPath(); x.moveTo(px, py); x.lineTo(nx, ny); x.stroke(); px = nx; py = ny; x.lineWidth = Math.max(1.5, x.lineWidth * 0.8);
      if (Math.random() < 0.25) { const b = a + (Math.random() < 0.5 ? 0.7 : -0.7); x.lineWidth *= 0.7; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(b) * 22, py + Math.sin(b) * 22); x.stroke(); }
    }
  }
});
const pillarTex = () => canvasTex(64, (x, s) => { // vertical fade for the aura column
  const g = x.createLinearGradient(0, s, 0, 0);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
});

// ---------- pools ----------
const SPR = []; let sprIdx = 0; // camera-facing additive sprites with simple physics
const FLAT = []; let flatIdx = 0; // ground decals / shock rings
const add = THREE.AdditiveBlending;
let TEX = {};
function sprite(map, color, x, y, z, { size = 0.4, grow = 0, life = 0.6, vx = 0, vy = 0, vz = 0, g = 0, spin = 0, alpha = 1, blend = add } = {}) {
  const p = SPR[sprIdx++ % SPR.length];
  p.s.material.map = map; p.s.material.blending = blend; p.s.material.needsUpdate = true;
  p.s.material.color.setHex(color); p.s.position.set(x, y, z); p.s.material.rotation = R() * Math.PI * 2;
  Object.assign(p, { size, grow, life, max: life, vx, vy, vz, g, spin, alpha }); p.s.visible = true;
  return p;
}
function flat(map, color, x, z, { size = 1, grow = 4, life = 0.6, alpha = 0.9, y = 0.03, blend = add, rot = R() * 6.28 } = {}) {
  const f = FLAT[flatIdx++ % FLAT.length];
  f.m.material.map = map; f.m.material.blending = blend; f.m.material.needsUpdate = true;
  f.m.material.color.setHex(color); f.m.position.set(x, y, z); f.m.rotation.z = rot;
  Object.assign(f, { size, grow, life, max: life, alpha }); f.m.visible = true;
  return f;
}

// ---------- per-hit state ----------
let ghosts = [], spin = [], pillar, pillarRing, ballAura;
const FX = { move: null, id: null, t: 0, side: 1, net: false, hiddenUntil: 0, bounced: false, color: 0xffffff, aura: 0, auraHost: null };
let ringTex;

export function initHissatsu(ctx) {
  scene = ctx.scene; camera = ctx.camera; if (ctx.R) R = ctx.R;
  TEX = { soft: softTex(), flame: flameTex(), moon: crescentTex(), crack: crackTex(), pillar: pillarTex() };
  ringTex = canvasTex(128, (x, s) => { x.strokeStyle = '#fff'; x.lineWidth = s * 0.07; x.beginPath(); x.arc(s / 2, s / 2, s * 0.42, 0, Math.PI * 2); x.stroke(); });
  TEX.ring = ringTex;
  for (let i = 0; i < 160; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.soft, transparent: true, blending: add, depthWrite: false }));
    s.visible = false; s.renderOrder = 5; scene.add(s); SPR.push({ s, life: 0 });
  }
  const fg = new THREE.PlaneGeometry(1, 1);
  for (let i = 0; i < 48; i++) {
    const m = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, blending: add, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 2; scene.add(m); FLAT.push({ m, life: 0 });
  }
  // phantom balls (三毛幻影)
  for (let i = 0; i < 2; i++) {
    const g = new THREE.Mesh(new THREE.SphereGeometry(0.115, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.soft, transparent: true, blending: add, depthWrite: false, opacity: 0 }));
    halo.scale.setScalar(1.5); g.scale.setScalar(1.5); g.add(halo); g.visible = false; scene.add(g); ghosts.push({ m: g, halo, off: 0 });
  }
  // backspin rings (もどり甲羅)
  for (let i = 0; i < 2; i++) {
    const r = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.25, 32, 1, 0, Math.PI * 1.4), new THREE.MeshBasicMaterial({ color: 0x9be36a, transparent: true, opacity: 0, blending: add, depthWrite: false, side: THREE.DoubleSide }));
    r.visible = false; scene.add(r); spin.push(r);
  }
  // aura column + floor ring at the hitter
  pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 3.2, 28, 1, true), new THREE.MeshBasicMaterial({ map: TEX.pillar, transparent: true, blending: add, depthWrite: false, side: THREE.DoubleSide, opacity: 0 }));
  pillar.visible = false; scene.add(pillar);
  pillarRing = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, blending: add, depthWrite: false, opacity: 0 }));
  pillarRing.rotation.x = -Math.PI / 2; pillarRing.visible = false; scene.add(pillarRing);
  ballAura = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.soft, transparent: true, blending: add, depthWrite: false, opacity: 0 }));
  ballAura.visible = false; ballAura.renderOrder = 4; scene.add(ballAura);
}

// ---------- cut-in (DOM) ----------
let cutTimer = 0;
function cutIn(move, sx, sy, side) {
  const el = $('hissatsu'); if (!el) return;
  const hex = (c) => '#' + c.toString(16).padStart(6, '0');
  el.style.setProperty('--mv', hex(move.color)); el.style.setProperty('--ink', hex(move.ink));
  el.style.setProperty('--fx', (sx * 100).toFixed(1) + '%'); el.style.setProperty('--fy', (sy * 100).toFixed(1) + '%');
  el.querySelector('.hs-name').textContent = move.name;
  el.classList.toggle('cpu', side < 0);
  el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  clearTimeout(cutTimer); cutTimer = setTimeout(() => el.classList.remove('on'), 1250);
}

// Called by main.js when a signature move is fired. Returns the move (for colours/sound).
export function fireMove(id, hitter, ball, { quiet = false } = {}) {
  const move = MOVES[id]; if (!move) return null;
  id = move.base || id;
  Object.assign(FX, { move, id, t: 0, side: hitter.side, net: false, bounced: false, color: move.color, aura: 1, auraHost: hitter });
  // aura column + shock ring at the hitter's feet
  pillar.material.color.setHex(move.color); pillar.position.set(hitter.x, 1.6, hitter.z); pillar.scale.set(0.4, 0.2, 0.4); pillar.visible = true;
  pillarRing.material.color.setHex(move.color); pillarRing.position.set(hitter.x, 0.04, hitter.z); pillarRing.visible = true;
  for (let i = 0; i < 18; i++) {
    const a = R() * 6.28, r = 0.4 + R() * 0.5;
    sprite(TEX.soft, move.color, hitter.x + Math.cos(a) * r, 0.2 + R() * 0.6, hitter.z + Math.sin(a) * r, { size: 0.35 + R() * 0.3, life: 0.9 + R() * 0.4, vy: 2.5 + R() * 2.5, grow: -0.2 });
  }
  flat(TEX.ring, move.color, hitter.x, hitter.z, { size: 0.6, grow: 9, life: 0.55, alpha: 0.9 });
  if (hitter.root) fx('aura_gold', { parent: hitter.root, y: 0.7, size: 2.3, life: 1.1, color: move.color });
  // move-specific launch flourish
  if (id === 'heavy') for (let i = 0; i < 14; i++) sprite(TEX.flame, 0xff7a2a, ball.p.x, ball.p.y, ball.p.z, { size: 0.5, life: 0.5, vx: (R() - 0.5) * 5, vy: R() * 4, vz: (R() - 0.5) * 5, grow: 0.6 });
  if (id === 'skid') for (let i = 0; i < 16; i++) sprite(TEX.soft, 0xdff8ff, ball.p.x, ball.p.y, ball.p.z, { size: 0.16, life: 0.8, vx: (R() - 0.5) * 6, vy: R() * 3, vz: (R() - 0.5) * 6, g: 4 });
  if (id === 'wobble') for (let i = 0; i < 6; i++) sprite(TEX.flame, 0x6ad0ff, hitter.x + (R() - 0.5) * 1.4, 0.6 + R() * 1.2, hitter.z + (R() - 0.5) * 1.4, { size: 0.45, life: 1.2, vy: 0.6 });
  if (id === 'hop') for (let i = 0; i < 8; i++) sprite(TEX.moon, 0xfff0a0, ball.p.x, ball.p.y, ball.p.z, { size: 0.3, life: 0.7, vx: (R() - 0.5) * 4, vy: 1 + R() * 3, vz: (R() - 0.5) * 4 });
  if (!quiet) {
    const v = new THREE.Vector3(hitter.x, 1.2, hitter.z).project(camera);
    cutIn(move, (v.x + 1) / 2, (1 - v.y) / 2, hitter.side);
  }
  return move;
}

// ぶっとび必殺技 (wild.js): cut-in + aura burst at the user, no ball tracking
export function wildCut(w, hitter, sx, sy, quiet) {
  for (let i = 0; i < 22; i++) {
    const a = R() * 6.28, r = 0.4 + R() * 0.6;
    sprite(TEX.soft, w.color, hitter.x + Math.cos(a) * r, 0.2 + R() * 0.8, hitter.z + Math.sin(a) * r, { size: 0.4 + R() * 0.3, life: 1 + R() * 0.4, vy: 3 + R() * 3, grow: -0.2 });
  }
  flat(TEX.ring, w.color, hitter.x, hitter.z, { size: 0.8, grow: 12, life: 0.6, alpha: 0.95 });
  if (hitter.root) fx('aura_gold', { parent: hitter.root, y: 0.7, size: 2.6, life: 1.3, color: w.color });
  if (!quiet) cutIn(w, sx, sy, hitter.side);
}

// Visual-only: is the ball hidden right now? (狐火隠れ)
export function ballHidden() { return FX.id === 'wobble' && FX.hidden; }

// Per-frame, after physics. `b` is the live ball, `recv` the receiving player.
export function updateHissatsu(dt, b, t, recv) {
  // pools
  for (const p of SPR) {
    if (p.life <= 0) continue;
    p.life -= dt; if (p.life <= 0) { p.s.visible = false; continue; }
    p.vy -= p.g * dt; p.s.position.x += p.vx * dt; p.s.position.y = Math.max(0.03, p.s.position.y + p.vy * dt); p.s.position.z += p.vz * dt;
    const k = p.life / p.max; p.size = Math.max(0.01, p.size + p.grow * dt);
    p.s.scale.setScalar(p.size); p.s.material.opacity = p.alpha * Math.min(1, k * 1.6); p.s.material.rotation += p.spin * dt;
  }
  for (const f of FLAT) {
    if (f.life <= 0) continue;
    f.life -= dt; if (f.life <= 0) { f.m.visible = false; continue; }
    f.size += f.grow * dt; f.m.scale.setScalar(f.size);
    const k = f.life / f.max; f.m.material.opacity = f.alpha * Math.min(1, k * 2.2);
  }
  // aura column
  if (pillar.visible) {
    FX.aura = Math.max(0, FX.aura - dt * 1.4);
    const e = 1 - FX.aura;
    pillar.scale.set(0.4 + e * 0.9, 0.2 + Math.min(1, e * 3) * 1.1, 0.4 + e * 0.9); pillar.rotation.y += dt * 3;
    pillar.material.opacity = 0.55 * FX.aura; pillarRing.scale.setScalar(1.2 + e * 2.5); pillarRing.material.opacity = 0.8 * FX.aura;
    if (FX.auraHost) { pillar.position.x = pillarRing.position.x = FX.auraHost.x; pillar.position.z = pillarRing.position.z = FX.auraHost.z; }
    if (FX.aura <= 0) pillar.visible = pillarRing.visible = false;
  }
  const sp = b && b.special;
  const live = !!(FX.id && sp && sp.id === FX.id && b.alive);
  for (const g of ghosts) if (!live || FX.id !== 'late') g.m.visible = false;
  for (const r of spin) if (!live || FX.id !== 'stop') r.visible = false;
  ballAura.visible = live;
  FX.hidden = false;
  if (!live) { if (b && !b.special) FX.id = null; return; }
  FX.t += dt;
  const crossed = b.p.z * FX.side < 0;
  const vlen = Math.hypot(b.v.x, b.v.y, b.v.z);
  ballAura.position.set(b.p.x, b.p.y, b.p.z); ballAura.material.color.setHex(FX.color);
  ballAura.material.opacity = 0.45 + Math.sin(t * 30) * 0.1; ballAura.scale.setScalar(FX.id === 'heavy' ? 0.7 : 0.5);

  switch (FX.id) {
    case 'late': { // three-colour phantoms split off after the net, the real ball is one of them
      if (crossed && b.bounces === 0) {
        if (!FX.net) { FX.net = true; FX.split = 0; burst3(b, [0xffb05a, 0x2a2a2a, 0xffffff]); fx('smoke', { x: b.p.x, y: b.p.y + 0.3, z: b.p.z, size: 1.0, color: 0xfff0e0, opacity: 0.55 }); }
        FX.split = Math.min(1, FX.split + dt * 2.2);
        const cols = [0x2a2a2a, 0xffffff];
        ghosts.forEach((g, i) => {
          const dir = i ? 1 : -1, near = Math.min(1, b.p.y / 0.9);
          g.m.visible = true; g.m.material.color.setHex(cols[i]); g.halo.material.color.setHex(i ? 0xfff2d8 : 0xffb05a);
          g.m.position.set(b.p.x + dir * 1.15 * FX.split * near, b.p.y + 0.12 * Math.sin(t * 9 + i), b.p.z - b.v.z * 0.02 * dir);
          g.m.material.opacity = 0.95 * near; g.halo.material.opacity = 0.6 * near;
          if (R() < 0.5) sprite(TEX.soft, i ? 0xfff2d8 : 0xffb05a, g.m.position.x, g.m.position.y, g.m.position.z, { size: 0.3, life: 0.4, alpha: 0.7 });
        });
      }
      if (R() < 0.7) sprite(TEX.soft, 0xffb05a, b.p.x, b.p.y, b.p.z, { size: 0.45, life: 0.4 });
      break;
    }
    case 'hop': { // moon sparkles; on the bounce a halo, a crescent and a vertical streak
      if (R() < 0.5) sprite(TEX.moon, 0xfff0a0, b.p.x, b.p.y, b.p.z, { size: 0.24, life: 0.5, vy: 0.4, spin: 3 });
      if (b.bounces > 0 && !FX.bounced) {
        FX.bounced = true; fx('sparkle_gold', { x: b.p.x, y: 0.7, z: b.p.z, size: 2.2, color: 0xffd8f0 });
        flat(TEX.ring, 0xffc8e6, b.p.x, b.p.z, { size: 0.4, grow: 6, life: 0.6 });
        flat(TEX.ring, 0xfff0a0, b.p.x, b.p.z, { size: 0.2, grow: 3.5, life: 0.8 });
        sprite(TEX.moon, 0xfff0a0, b.p.x, 0.6, b.p.z, { size: 1.6, life: 0.7, vy: 2, grow: 0.8 });
        for (let i = 0; i < 12; i++) sprite(TEX.soft, 0xffc8e6, b.p.x, 0.1, b.p.z, { size: 0.2, life: 0.7, vx: (R() - 0.5) * 2, vy: 4 + R() * 4, vz: (R() - 0.5) * 2, g: 6 });
      }
      if (b.bounces > 0) sprite(TEX.soft, 0xffc8e6, b.p.x, b.p.y, b.p.z, { size: 0.35, life: 0.45 });
      break;
    }
    case 'heavy': { // the ball burns; landing splits the ground and sends a shockwave
      sprite(TEX.flame, R() < 0.5 ? 0xff5a2a : 0xffb02a, b.p.x + (R() - 0.5) * 0.1, b.p.y, b.p.z, { size: 0.42, life: 0.32, vy: 1.2, grow: -0.6 });
      if (R() < 0.4) sprite(TEX.soft, 0x3a2a22, b.p.x, b.p.y, b.p.z, { size: 0.35, life: 0.8, vy: 0.8, grow: 0.8, blend: THREE.NormalBlending, alpha: 0.45 });
      if (b.bounces > 0 && !FX.bounced) {
        FX.bounced = true; fx('shockwave_orange', { x: b.p.x, z: b.p.z, size: 5, flat: true });
        flat(TEX.crack, 0xff7a2a, b.p.x, b.p.z, { size: 3.4, grow: 0.3, life: 2.4, alpha: 1 });
        flat(TEX.crack, 0x1a0a04, b.p.x, b.p.z, { size: 3.4, grow: 0.3, life: 3.2, alpha: 0.7, blend: THREE.NormalBlending, y: 0.028 });
        flat(TEX.ring, 0xff5a2a, b.p.x, b.p.z, { size: 0.5, grow: 12, life: 0.5 });
        flat(TEX.ring, 0xffd0a0, b.p.x, b.p.z, { size: 0.3, grow: 7, life: 0.7 });
        for (let i = 0; i < 22; i++) sprite(TEX.soft, 0x8a6a50, b.p.x, 0.1, b.p.z, { size: 0.18, life: 0.9, vx: (R() - 0.5) * 6, vy: 2 + R() * 5, vz: (R() - 0.5) * 6, g: 12, blend: THREE.NormalBlending });
      }
      break;
    }
    case 'skid': { // frost trail in the air, an ice streak along the court after the bounce
      if (R() < 0.8) sprite(TEX.soft, 0xdff8ff, b.p.x, b.p.y, b.p.z, { size: 0.2, life: 0.5, vy: -0.4, spin: 2 });
      if (b.bounces > 0) {
        if (!FX.bounced) { FX.bounced = true; flat(TEX.ring, 0x9fe8ff, b.p.x, b.p.z, { size: 0.4, grow: 5, life: 0.5 }); fx('ice_burst', { x: b.p.x, y: 0.3, z: b.p.z, size: 2.2 }); }
        const f = flat(TEX.soft, 0xbff2ff, b.p.x, b.p.z, { size: 0.55, grow: 0, life: 1.8, alpha: 0.75, rot: 0 });
        f.m.scale.set(0.55, 0.55, 1);
        if (R() < 0.6) sprite(TEX.soft, 0xffffff, b.p.x + (R() - 0.5) * 0.3, 0.08, b.p.z, { size: 0.14, life: 0.6, vy: 1 + R(), vx: (R() - 0.5), g: 3 });
      }
      break;
    }
    case 'wobble': { // fox-fires: the ball vanishes mid-flight; decoy flames drift around its path
      const T = sp.T || 1, k = (sp.t || 0) / T;
      FX.hidden = b.bounces === 0 && k > 0.38 && k < 0.84;
      if (b.bounces === 0 && R() < (FX.hidden ? 0.9 : 0.45)) {
        const off = FX.hidden ? (R() - 0.5) * 2.2 : 0;
        sprite(TEX.flame, R() < 0.3 ? 0xffffff : 0x6ad0ff, b.p.x + off, b.p.y + (FX.hidden ? (R() - 0.5) * 0.6 : 0), b.p.z + (R() - 0.5) * 0.6, { size: FX.hidden ? 0.75 : 0.35, life: 0.6, vy: 0.5, grow: -0.4 });
      }
      if (FX.hidden !== FX.wasHidden) { sprite(TEX.soft, 0x6ad0ff, b.p.x, b.p.y, b.p.z, { size: 1.2, life: 0.25, grow: 2 }); fx('smoke', { x: b.p.x, y: b.p.y + 0.3, z: b.p.z, size: 0.9, color: 0x9fd8ff, opacity: 0.6 }); FX.wasHidden = FX.hidden; }
      ballAura.visible = !FX.hidden;
      break;
    }
    case 'stop': { // backspin rings; on the bounce a shell-shaped ripple and the ball rolls home
      const ax = 0.25 * (b.v.z >= 0 ? 1 : -1);
      spin.forEach((r, i) => {
        r.visible = true; r.position.set(b.p.x, b.p.y, b.p.z); r.rotation.set(0, Math.PI / 2, 0);
        r.rotateZ((t * 14 + i * Math.PI) * Math.sign(ax)); r.scale.setScalar(1 + i * 0.35);
        r.material.opacity = 0.8 - i * 0.25; r.material.color.setHex(i ? 0xe8f5b0 : 0x9be36a);
      });
      if (b.bounces > 0 && !FX.bounced) {
        FX.bounced = true;
        for (let i = 0; i < 3; i++) flat(TEX.ring, 0x9be36a, b.p.x, b.p.z, { size: 0.2 + i * 0.15, grow: 2.5 + i * 1.5, life: 0.7 + i * 0.15 });
        for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.28; flat(TEX.soft, 0x6aa04a, b.p.x + Math.cos(a) * 0.5, b.p.z + Math.sin(a) * 0.5, { size: 0.45, grow: 0.6, life: 1.2, alpha: 0.7 }); }
      }
      if (R() < 0.4) sprite(TEX.soft, 0xc8f0a0, b.p.x, b.p.y, b.p.z, { size: 0.2, life: 0.35 });
      break;
    }
  }
  void vlen; void recv;
}

function burst3(b, cols) { for (let i = 0; i < 18; i++) sprite(TEX.soft, cols[i % 3], b.p.x, b.p.y, b.p.z, { size: 0.25, life: 0.5, vx: (R() - 0.5) * 5, vy: (R() - 0.5) * 3, vz: (R() - 0.5) * 2 }); }

// The receiver was hit by 大地割り: shock at their feet (called by main.js on the return).
export function heavyReturnFx(p) {
  flat(TEX.ring, 0xff5a2a, p.x, p.z, { size: 0.4, grow: 8, life: 0.45 });
  for (let i = 0; i < 10; i++) sprite(TEX.soft, 0x8a6a50, p.x, 0.15, p.z, { size: 0.22, life: 0.7, vx: (R() - 0.5) * 3, vy: 1 + R() * 2, vz: p.side * (1 + R() * 2), g: 6, blend: THREE.NormalBlending });
}

export function clearHissatsu() {
  FX.id = null; FX.hidden = false;
  for (const g of ghosts) g.m.visible = false; for (const r of spin) r.visible = false; ballAura.visible = false;
}
