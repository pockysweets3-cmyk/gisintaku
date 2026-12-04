// Wild Rally — sprite-sheet effects from GameFX Pack (CC0, the user's own pack).
// Sheets are stored half size (1024 wide, 8 columns of 128px) as WebP in assets/fx/.
import * as THREE from '../vendor/three.module.min.js';

// subset of GameFX Pack catalog.json for the sheets this game uses
const CAT = {
  hit_orange:       { frames: 16, rows: 2, loop: false, add: true,  place: 'center' },
  dust_landing:     { frames: 24, rows: 3, loop: false, add: false, place: 'ground' },
  stun_loop:        { frames: 24, rows: 3, loop: true,  add: true,  place: 'overhead' },
  confetti:         { frames: 32, rows: 4, loop: false, add: false, place: 'ground' },
  aura_gold:        { frames: 24, rows: 3, loop: true,  add: true,  place: 'center' },
  shockwave_orange: { frames: 16, rows: 2, loop: false, add: true,  place: 'center' },
  sparkle_gold:     { frames: 20, rows: 3, loop: false, add: true,  place: 'center' },
  ice_burst:        { frames: 24, rows: 3, loop: false, add: true,  place: 'center' },
  smoke:            { frames: 24, rows: 3, loop: false, add: false, place: 'center' },
  lightning:        { frames: 16, rows: 2, loop: false, add: true,  place: 'ground' },
  fire_pillar:      { frames: 24, rows: 3, loop: false, add: true,  place: 'ground' },
  tornado_loop:     { frames: 32, rows: 4, loop: true,  add: true,  place: 'ground' },
  charge_orange:    { frames: 24, rows: 3, loop: true,  add: true,  place: 'center' },
};
const FPS = 30;
let scene; const TEX = {}; const LIVE = [];

export function initFx(sc) {
  scene = sc;
  const loader = new THREE.TextureLoader();
  for (const id in CAT) {
    const t = loader.load(`assets/fx/${id}.webp`);
    t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
    TEX[id] = t;
  }
}

// Play an effect. opts:
//  x,y,z      world position (y = ground for 'ground' effects, = centre otherwise)
//  parent     Object3D to follow (position is then local to it)
//  size       world size of the 256px frame (default 1.6)
//  flat       lie on the ground (top-down rings such as shockwaves)
//  life       seconds for looping effects (Infinity until stop())
//  color, opacity, speed
export function fx(id, o = {}) {
  const c = CAT[id]; if (!c || !TEX[id] || !scene) return null;
  const tex = TEX[id].clone(); tex.needsUpdate = true;
  tex.repeat.set(1 / 8, 1 / c.rows);
  const blending = c.add ? THREE.AdditiveBlending : THREE.NormalBlending;
  const size = o.size ?? 1.6;
  let obj;
  if (o.flat) {
    obj = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending, side: THREE.DoubleSide }));
    obj.rotation.x = -Math.PI / 2;
  } else obj = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending }));
  obj.material.color.setHex(o.color ?? 0xffffff); obj.material.opacity = o.opacity ?? 1;
  obj.scale.set(size, size, 1); obj.renderOrder = 6;
  const y0 = o.y ?? 0;
  // 'ground' sheets draw the floor ~20% up the frame; 'overhead' ones in the top part
  const lift = o.flat ? 0.02 : c.place === 'ground' ? size * 0.3 : c.place === 'overhead' ? -size * 0.25 : 0;
  obj.position.set(o.x ?? 0, y0 + lift, o.z ?? 0);
  (o.parent || scene).add(obj);
  const h = { id, c, obj, tex, t: 0, life: c.loop ? (o.life ?? Infinity) : Infinity, speed: o.speed ?? 1, fade: o.fade ?? 0.25, base: o.opacity ?? 1, dead: false };
  h.stop = () => { if (h.life > h.t + h.fade) h.life = h.t + h.fade; };
  setFrame(h, 0); LIVE.push(h);
  return h;
}
function setFrame(h, i) { h.tex.offset.set((i % 8) / 8, 1 - (Math.floor(i / 8) + 1) / h.c.rows); }
function kill(h) { h.dead = true; h.obj.parent && h.obj.parent.remove(h.obj); h.obj.material.dispose(); h.tex.dispose(); if (h.obj.geometry && h.obj.isMesh) h.obj.geometry.dispose(); }

export function updateFx(dt) {
  for (let k = LIVE.length - 1; k >= 0; k--) {
    const h = LIVE[k];
    if (h.dead) { LIVE.splice(k, 1); continue; }
    h.t += dt * h.speed;
    let i = Math.floor(h.t * FPS);
    if (h.c.loop) i %= h.c.frames;
    else if (i >= h.c.frames) { kill(h); LIVE.splice(k, 1); continue; }
    if (h.t > h.life) { kill(h); LIVE.splice(k, 1); continue; }
    setFrame(h, i);
    if (h.c.loop && h.life !== Infinity) h.obj.material.opacity = h.base * Math.min(1, (h.life - h.t) / h.fade, h.t / 0.12);
  }
}
export function clearFx() { for (const h of LIVE) if (!h.dead) kill(h); LIVE.length = 0; }
