// Original low-poly animal athletes (flat shading). Team color = shirt, headband, wristband, ground ring.
import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { rigSpellcast, animeRacket } from './rig-spellcast.js';
import { buildSafari } from './safari-chars.js';

// fb/lat: forward-back / lateral speed multipliers. hand: 1 right-handed, -1 left-handed.
// sp: the character's signature move (必殺技, src/hissatsu.js), fired by a full-charge shot. fever: the character's own Fever effect (no racket choice).
// every athlete is drawn this much bigger than the model (2026-12-04: 1.2, 12-05: 1.35, easier to read on the court)
export const CHAR_SCALE = 1.35;
// and reaches this much further than its reach stat (12-05: balls a little easier to get to)
export const REACH_BONUS = 1.15;
// size: drawn scale. trait: the athlete's own way of moving (main.js), traitName: shown on the menu.
export const CHARACTERS = {
  mike:   { name: 'ミケ',   animal: 'ねこ',       type: 'オールラウンド', speed: 7.0, power: 1.0,  control: 1.05, spin: 1.05, reach: 1.0,  fb: 1.0,  lat: 1.0,  charge: 1.0,  hand: 1,  size: 1.0,
            trait: 'cat',    traitName: '飛びついてもすぐ起きる', fur: 0xf2f0ea, accent: 0xe8913a, sp: { id: 'late',   name: '三毛幻影' }, fever: 'thunder' },
  pyon:   { name: 'ピョン', animal: 'うさぎ',     type: 'スピード',       speed: 8.6, power: 0.8,  control: 0.95, spin: 1.0,  reach: 0.92, fb: 1.08, lat: 1.1,  charge: 0.9,  hand: 1,  size: 0.9,
            trait: 'hop',    traitName: '高い球にジャンプで届く', fur: 0xf4efe6, accent: 0xffa8c2, sp: { id: 'hop',    name: '月面ツイスト' }, fever: 'twister' },
  goro:   { name: 'ゴロー', animal: 'くま',       type: 'パワー',         speed: 5.8, power: 1.4,  control: 0.85, spin: 0.85, reach: 1.12, fb: 0.85, lat: 1.0,  charge: 0.95, hand: 1,  size: 1.12,
            trait: 'push',   traitName: '強打で相手をのけぞらせる', fur: 0x8a5a3b, accent: 0xd9a57a, sp: { id: 'heavy',  name: '大地割り' }, fever: 'flame' },
  penta:  { name: 'ペンタ', animal: 'ペンギン',   type: 'テクニック',     speed: 6.6, power: 0.9,  control: 1.55, spin: 1.12, reach: 0.96, fb: 1.0,  lat: 1.0,  charge: 1.25, hand: 1,  size: 0.95,
            trait: 'slide',  traitName: '腹ばいで遠くまですべる', fur: 0x23262f, accent: 0xffffff, sp: { id: 'skid',   name: '氷河スライダー' }, fever: 'ice' },
  kon:    { name: 'コン',   animal: 'きつね',     type: 'トリッキー',     speed: 7.2, power: 0.92, control: 1.0,  spin: 1.8,  reach: 0.97, fb: 0.92, lat: 1.15, charge: 1.0,  hand: -1, size: 1.0,
            trait: 'curve',  traitName: 'スライスが大きく曲がる', fur: 0xf07a2c, accent: 0xfff3e0, sp: { id: 'wobble', name: '狐火隠れ' }, fever: 'shrink' },
  kame:   { name: 'ノロ',   animal: 'かめ',       type: 'ディフェンス',   speed: 5.6, power: 0.95, control: 1.15, spin: 0.95, reach: 1.38, fb: 1.0,  lat: 1.0,  charge: 0.95, hand: -1, size: 1.05,
            trait: 'tough',  traitName: 'よろけない・妨害が半分', fur: 0x7fbf6a, accent: 0x5a7a3a, sp: { id: 'stop',   name: 'もどり甲羅' }, fever: 'mud' },
  kero:   { name: 'ケロ',   animal: 'カエル',     type: 'ロングリーチ',   speed: 7.0, power: 0.88, control: 1.05, spin: 1.2,  reach: 0.95, fb: 1.0,  lat: 1.05, charge: 1.0,  hand: -1, size: 0.9,
            trait: 'tongue', traitName: '遠い球を舌で拾う',       fur: 0x6cc24a, accent: 0xeef4c0, sp: { id: 'frog',   name: 'カエルとび' }, fever: 'twister' },
  pao:    { name: 'パオ',   animal: 'ゾウ',       type: 'ヘビー',         speed: 5.0, power: 1.55, control: 0.88, spin: 0.8,  reach: 1.32, fb: 0.85, lat: 0.9,  charge: 0.85, hand: 1,  size: 1.25,
            trait: 'heavy',  traitName: '重い球で相手のミスを誘う', fur: 0x9aa5ba, accent: 0xf3b6c4, sp: { id: 'trunk',  name: 'ゾウの足ぶみ' }, fever: 'ice' },
  hacchi: { name: 'ハッチ', animal: 'タコ',       type: 'コントロール',   speed: 6.6, power: 0.95, control: 1.45, spin: 1.3,  reach: 1.08, fb: 1.0,  lat: 1.0,  charge: 1.1,  hand: 1,  size: 1.0,
            trait: 'ambi',   traitName: '飛びついても狙いが崩れない', fur: 0x3ec1c9, accent: 0xd8fbf7, sp: { id: 'squid',  name: 'タコおどり' }, fever: 'thunder' },
  pokke:  { name: 'ポッケ', animal: 'カンガルー', type: 'ハードヒッター', speed: 7.8, power: 1.15, control: 0.95, spin: 0.9,  reach: 1.0,  fb: 1.05, lat: 1.0,  charge: 1.2,  hand: 1,  size: 1.02,
            trait: 'boxer',  traitName: 'フラットが速い',         fur: 0xcd8d55, accent: 0xf3dfb8, sp: { id: 'roo',    name: 'しっぽスライダー' }, fever: 'flame' },
};

const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o }); // smooth shading
const ico = (r, d = 1) => new THREE.IcosahedronGeometry(r, d + 3); // fallback animals are smooth too
function add(parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; parent.add(m); return m;
}

export function buildRacket(color) {
  const g = new THREE.Group();
  const frame = add(g, new THREE.TorusGeometry(0.21, 0.03, 5, 16), M(color, { emissive: color, emissiveIntensity: 0.25 }), 0, 0.45, 0, 1, 1.28, 1);
  const str = new THREE.Mesh(new THREE.CircleGeometry(0.2, 14), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, side: THREE.DoubleSide }));
  str.position.y = 0.45; str.scale.set(1, 1.28, 1); g.add(str);
  add(g, new THREE.CylinderGeometry(0.026, 0.026, 0.22, 5), M(color), 0, 0.13, 0);
  add(g, new THREE.CylinderGeometry(0.034, 0.034, 0.18, 6), M(0x1d1d24), 0, -0.05, 0);
  g.userData.frame = frame;
  return g;
}

// ---- ForgeAX-made models (models/animals.glb, built by models/forgeax/build-glb.mjs). Falls back to the procedural builder.
const TEMPLATES = {};
export let modelsLoaded = false;
// Spellcast3D models (models/sc_chars.js: one textured GLB per character + a racket, base64).
// Each one-piece mesh is skinned to the part bones by rig-spellcast.js. Used only with ?sc.
export const SC_YAW = { mike: 0, pyon: 0, goro: 0, penta: 0, kon: 0, kame: 0, kero: 0, pao: 0, hacchi: 0, pokke: 0 }; // turn so the face looks at +z
export let modelSource = 'blender';
// Default: the Blender models (blender/make_chars.py -> models/animals.glb.js, each athlete in their own outfit).
// ?sc brings back the earlier Spellcast3D models (models/sc_chars.js) for comparison.
const USE_SC = typeof location !== 'undefined' && new URLSearchParams(location.search).has('sc');
async function loadSpellcast() {
  if (!USE_SC) return false;
  let mod; try { mod = await import('../models/sc_chars.js'); } catch (e) { return false; }
  const parse = async (b64) => (await new GLTFLoader().parseAsync(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer, '')).scene;
  const D = mod.default; if (!D) return false;
  for (const id of Object.keys(CHARACTERS)) {
    if (!D[id]) return false;
    const { body, limbs, handY, stats } = rigSpellcast(await parse(D[id]), { yaw: SC_YAW[id] || 0 });
    const tpl = new THREE.Group(); tpl.name = 'char_' + id; tpl.add(body);
    const racket = animeRacket(); racket.position.set(-0.03, handY + 0.02, 0.06); racket.rotation.set(0.95, 0, 0.42); limbs.armR.add(racket); // ready stance: head forward and a little outward
    tpl.userData.chibi = true; tpl.userData.spellcast = true; tpl.userData.rigStats = stats; console.debug('rig', id, JSON.stringify(stats));
    TEMPLATES[id] = tpl;
  }
  modelSource = 'spellcast';
  return true;
}
// which characters: by default the animals built in code the 暴走サファリGP way (safari-chars.js, nothing to download).
// ?models=code: the earlier smooth code animals. ?models=full: the Blender file (models/animals.glb.js), ?models=lite its half-triangle copy.
const MQ = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('models') : null;
export const modelSet = MQ === 'full' || MQ === 'lite' || MQ === 'code' ? MQ : 'safari';
export async function loadAnimalModels() {
  if ((modelSet === 'code' || modelSet === 'safari') && !USE_SC) { modelSource = modelSet; modelsLoaded = false; return true; }
  const sc = await loadSpellcast();
  const gltf = sc ? { scene: new THREE.Group() } : await (async () => {
    const { default: b64 } = await (modelSet === 'lite' ? import('../models/animals_lite.glb.js') : import('../models/animals.glb.js'));
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    return new GLTFLoader().parseAsync(bin.buffer, '');
  })();
  if (sc) for (const id in TEMPLATES) gltf.scene.add(TEMPLATES[id]);
  else gltf.scene.traverse((o) => { if (o.name && o.name.startsWith('char_')) TEMPLATES[o.name.slice(5)] = o; });
  // CG finish: every model material becomes physical: a clear coat for the glossy toy look,
  // sheen on fur so its edges catch the light, near-mirror eyes. Converted once, shared by clones.
  const done = new Map();
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    if (done.has(m)) { o.material = done.get(m); return; }
    const n = m.name || '';
    const fur = /^(fur|acc_|turtle|muzzle|white|ear_in)/.test(n);
    const eye = /^(eye|pupil)/.test(n);
    const p = new THREE.MeshPhysicalMaterial({
      name: n, color: m.color.clone(), map: m.map || null, transparent: m.transparent, opacity: m.opacity, side: m.side,
      roughness: eye ? 0.05 : Math.min(m.roughness ?? 0.5, fur ? 0.55 : 0.5), metalness: 0,
      clearcoat: eye ? 1 : m.clearcoat > 0 ? m.clearcoat : fur ? 0.25 : 0.35, clearcoatRoughness: eye ? 0.02 : 0.18,
      sheen: fur ? 0.6 : 0, sheenRoughness: 0.45, sheenColor: new THREE.Color(0xffffff),
      envMapIntensity: eye ? 1.4 : 1,
    });
    done.set(m, p); o.material = p;
  });
  for (const id in TEMPLATES) chibify(TEMPLATES[id]);
  modelsLoaded = Object.keys(TEMPLATES).length > 0; // a character missing from the file falls back to the procedural builder
  return modelsLoaded;
}
// ---- デフォルメ (chibi) proportions, applied once to each template so every clone inherits it ----
// Original: ~2.5 heads (head from y0.73 to 1.24). Target: ~1.9 heads — big head, short chunky legs,
// short torso, short arms with big hands/feet. Each part is scaled about its own joint and the joints
// are moved down so the shoes still touch the floor.
export const CHIBI = { head: 1.28, legY: 0.62, legXZ: 1.16, bodyY: 0.78, bodyXZ: 1.06, armY: 0.75, armXZ: 1.12, racket: 0.88 };
function scaleGeo(o, sx, sy, sz, py = 0) { // scale a mesh's geometry about local (0, py, 0)
  o.traverse((m) => {
    if (!m.isMesh || m.userData.chibi) return;
    m.geometry = m.geometry.clone(); m.geometry.translate(0, -py, 0); m.geometry.scale(sx, sy, sz); m.geometry.translate(0, py, 0);
    m.geometry.computeBoundingSphere(); m.geometry.computeBoundingBox(); m.userData.chibi = true;
  });
}
function chibify(tpl) {
  if (tpl.userData.chibi) return; tpl.userData.chibi = true;
  const P = {};
  tpl.traverse((o) => { const m = PART.exec(o.name || ''); if (m && !P[m[1]]) P[m[1]] = o; });
  if (!P.body || !P.head || !P.leg1) return;
  const C = CHIBI;
  const own = (node) => node.children.filter((c) => c.isMesh); // a part's own meshes (not child parts)
  const scaleOwn = (node, sx, sy, sz, py = 0) => { for (const m of own(node)) scaleGeo(m, sx, sy, sz, py); if (node.isMesh) scaleGeo(node, sx, sy, sz, py); };
  const hip0 = P.leg1.position.y, hip = hip0 * C.legY;                    // 0.34 -> 0.21
  const bodyBot0 = 0.26, bodyBot = bodyBot0 - (hip0 - hip);                // shorts follow the hips down
  // body: squash about its bottom, then slide down with the hips
  for (const m of own(P.body).concat(P.body.isMesh ? [P.body] : [])) {
    m.traverse((g) => { if (!g.isMesh || g.userData.chibi) return;
      g.geometry = g.geometry.clone(); g.geometry.translate(0, -bodyBot0, 0); g.geometry.scale(C.bodyXZ, C.bodyY, C.bodyXZ); g.geometry.translate(0, bodyBot, 0);
      g.geometry.computeBoundingSphere(); g.geometry.computeBoundingBox(); g.userData.chibi = true; });
  }
  const mapY = (y) => bodyBot + (y - bodyBot0) * C.bodyY;                  // where a point on the old torso lands
  for (const k of ['leg1', 'leg-1']) if (P[k]) { P[k].position.y = hip; scaleOwn(P[k], C.legXZ, C.legY, C.legXZ); P[k].position.x *= C.bodyXZ; }
  P.head.position.y = mapY(P.head.position.y) - 0.01; scaleOwn(P.head, C.head, C.head, C.head);
  for (const k of ['armR', 'armL']) if (P[k]) { P[k].position.y = mapY(P[k].position.y); P[k].position.x *= C.bodyXZ; scaleOwn(P[k], C.armXZ, C.armY, C.armXZ); }
  if (P.racket) { P.racket.position.y *= C.armY; P.racket.scale.setScalar(C.racket); }
  if (P.tail) P.tail.position.y = mapY(P.tail.position.y);
}
// repeated node names come back numbered: Blender "leg-1.002" -> "leg-1002", three.js "body" -> "body_1"
const PART = /^(body|head|armR|armL|leg1|leg-1|tail|racket|racket_frame)(\d{3}|_\d+)?$/;
// Clothes: the Blender models carry several outfits as child nodes "<part>__of<k>" (blender/wr_chars.build_all).
// 0 and 1 are street clothes, 2 is the tennis kit. Only the chosen one is kept on a player.
export const OUTFIT_NAMES = {
  mike: ['スタジャン', 'ビッグT', 'テニスウェア'], pyon: ['ジャージ', 'パーカー', 'テニスウェア'],
  goro: ['ビッグT', 'ジャージ', 'テニスウェア'], penta: ['ニット', 'パーカー', 'テニスウェア'],
  kon: ['ブルゾン', '重ね着', 'テニスウェア'], kame: ['オーバーオール', 'ビッグT', 'テニスウェア'],
  kero: ['レインジャケット', 'ビッグT', 'テニスウェア'], pao: ['パーカー', 'シャツ', 'テニスウェア'],
  hacchi: ['ニット', 'パーカー', 'テニスウェア'], pokke: ['オーバーオール', 'ジャージ', 'テニスウェア'],
};
const OUTFIT_NODE = /__of(\d+)_/; // Blender may append .001 (-> 001), so the index ends at the underscore
export function outfitCount(id) {
  const tpl = TEMPLATES[id]; if (!tpl) return 0;
  if (tpl.userData.outfits == null) { let n = 0; tpl.traverse((o) => { const m = OUTFIT_NODE.exec(o.name || ''); if (m) n = Math.max(n, +m[1] + 1); }); tpl.userData.outfits = n; }
  return tpl.userData.outfits;
}

function buildFromModel(id, racketColor, teamColor, outfit = 0) {
  const tpl = TEMPLATES[id];
  const model = tpl.clone(true);
  model.position.set(0, 0, 0);
  const n = outfitCount(id), keep = Math.min(Math.max(0, outfit | 0), Math.max(0, n - 1)), drop = [];
  model.traverse((o) => { const m = OUTFIT_NODE.exec(o.name || ''); if (m && +m[1] !== keep) drop.push(o); });
  for (const o of drop) o.parent && o.parent.remove(o);
  // clone() keeps a skinned mesh tied to the template's bones: tie it to this copy's own bones
  model.traverse((o) => { if (o.isSkinnedMesh) o.bind(new THREE.Skeleton(o.skeleton.bones.map((b) => model.getObjectByName(b.name))), o.bindMatrix); });
  const root = new THREE.Group(); root.add(model);
  const P = {};
  model.traverse((o) => {
    const m = PART.exec(o.name || '');
    if (m && !P[m[1]]) P[m[1]] = o;
    if (o.isMesh) {
      o.castShadow = true; o.receiveShadow = true;
      const mn = (o.material && o.material.name) || '';
      if (tpl.userData.spellcast && o.material && o.material.map) { o.material = o.material.clone(); o.material.userData.team = teamColor; }
      else if (mn.startsWith('team')) { o.material = o.material.clone(); o.material.color.setHex(teamColor); }
      else if (mn.startsWith('racket')) { o.material = o.material.clone(); o.material.color.setHex(racketColor); o.material.emissive = new THREE.Color(racketColor); o.material.emissiveIntensity = 0.25; }
    }
  });
  const parts = { body: P.body, head: P.head, armR: P.armR, armL: P.armL, leg1: P.leg1, 'leg-1': P['leg-1'], tail: P.tail, racket: P.racket };
  if (!parts.body || !parts.armR || !parts.leg1 || !parts['leg-1'] || !parts.racket || !P.racket_frame) return null;
  parts.racket.userData.frame = P.racket_frame;
  return { root, parts };
}

export function buildCharacter(id, racketColor, teamColor, outfit = 0) {
  const fromModel = TEMPLATES[id] ? buildFromModel(id, racketColor, teamColor, outfit) : null;
  if (fromModel) {
    const h = new THREE.Box3().setFromObject(fromModel.root).max.y; // model height (chibi models are shorter)
    addExtras(fromModel.root, fromModel.parts, racketColor, teamColor, h);
    return fromModel;
  }
  return buildProcedural(id, racketColor, teamColor);
}

// soft dark spot under the feet (contact shadow): keeps the player on the ground even when the sun's shadow is short
let BLOB_TEX = null;
function blobTexture() {
  if (BLOB_TEX) return BLOB_TEX;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.75)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  BLOB_TEX = new THREE.CanvasTexture(c); return BLOB_TEX;
}
// team ring, stun stars, fever aura (shared by both builders)
function addExtras(root, P, racketColor, teamColor, height = 1.8) {
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.75), new THREE.MeshBasicMaterial({ map: blobTexture(), color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false }));
  blob.name = 'contact_shadow'; blob.rotation.x = -Math.PI / 2; blob.position.y = 0.011; blob.renderOrder = -1; blob.userData.styled = true; root.add(blob); P.blob = blob;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.7, 24), new THREE.MeshBasicMaterial({ color: teamColor, transparent: true, opacity: 0.8, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.015; root.add(ring); P.ring = ring;
  const stars = new THREE.Group(); stars.position.y = height + 0.15; stars.visible = false;
  for (let i = 0; i < 3; i++) add(stars, new THREE.OctahedronGeometry(0.09, 0), new THREE.MeshBasicMaterial({ color: 0xfff27a }), Math.cos(i * 2.1) * 0.38, 0, Math.sin(i * 2.1) * 0.38);
  P.body.add(stars); P.stars = stars;
  const aura = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshBasicMaterial({ color: racketColor, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  aura.position.y = height * 0.5; aura.scale.set(0.85, height * 0.65, 0.85); root.add(aura); P.aura = aura;
}

const CODE_K = 0.66;
function buildProcedural(id, racketColor, teamColor) {
  const c = CHARACTERS[id];
  if (modelSet !== 'code') { // 暴走サファリGP-style animal (safari-chars.js)
    const { root, parts } = buildSafari(id, teamColor, c.hand);
    parts.fit.scale.setScalar(CODE_K); delete parts.fit;
    const racket = buildRacket(racketColor); racket.name = 'racket'; racket.position.set(0, -0.46, 0.08); racket.rotation.x = -0.4; parts.armR.add(racket); parts.racket = racket;
    addExtras(root, parts, racketColor, teamColor, 1.8 * CODE_K);
    return { root, parts };
  }
  const root = new THREE.Group(), body = new THREE.Group(), fit = new THREE.Group(); fit.scale.setScalar(CODE_K); fit.add(body); root.add(fit);
  root.name = 'char_' + id; body.name = 'body'; // names let the look pass (looks.js) treat it as a character: toon shading and ink lines
  const P = { body };
  const fur = M(c.fur), acc = M(c.accent), team = M(teamColor), dark = M(0x15151c), white = M(0xffffff);
  const pupil = M(0x15151c), shine = M(0xffffff); pupil.name = 'pupil'; shine.name = 'eye'; // eyes stay free of ink lines
  const W = id === 'goro' ? 1.18 : id === 'kame' ? 1.15 : id === 'pao' ? 1.16 : id === 'penta' || id === 'kero' ? 1.06 : 1.0;

  // legs + feet
  for (const s of [-1, 1]) {
    const leg = new THREE.Group(); leg.name = 'leg' + s; leg.position.set(s * 0.17 * W, 0.4, 0); body.add(leg);
    add(leg, ico(0.115, 1), fur, 0, -0.14, 0, 0.9, 1.5, 0.9);
    const foot = id === 'penta' ? 0xffa21f : id === 'kame' ? 0x6aa85a : id === 'kero' || id === 'pao' || id === 'pokke' ? c.fur : id === 'hacchi' ? c.accent : 0xffffff;
    const fl = id === 'pokke' ? 2.3 : id === 'kero' ? 1.9 : id === 'pao' ? 1.0 : 1.5; // kangaroo: long feet, frog: flippers, elephant: round
    add(leg, ico(0.12, 0), M(foot), 0, -0.32, 0.07 * fl / 1.5, id === 'pao' ? 1.35 : id === 'kero' ? 1.5 : 1.1, id === 'pao' ? 0.9 : 0.6, fl);
    P['leg' + s] = leg;
  }
  // torso + team shirt
  add(body, ico(0.4, 1), fur, 0, 0.78, 0, W, 1.12, W * 0.9);
  add(body, new THREE.CylinderGeometry(0.44 * W, 0.41 * W, 0.36, 16), team, 0, 0.7, 0, 1, 1, 0.92);
  if (id === 'penta' || id === 'mike') add(body, ico(0.26, 1), white, 0, 0.96, 0.22, 0.95, 1.0, 0.45);
  if (id === 'kero') add(body, ico(0.27, 1), acc, 0, 0.92, 0.2, 1.05, 1.0, 0.5); // pale belly
  if (id === 'pokke') add(body, ico(0.24, 1), acc, 0, 0.93, 0.25, 1.0, 0.85, 0.45), add(body, new THREE.TorusGeometry(0.17, 0.025, 5, 14, Math.PI), M(0xa86d3e), 0, 0.93, 0.37).rotation.z = Math.PI; // pouch
  if (id === 'hacchi') for (let i = 0; i < 6; i++) { // six more arms around the hips, curling outward
    const a = (i / 6) * Math.PI * 2 + 0.5, t = new THREE.Group(); t.position.set(Math.sin(a) * 0.3, 0.32, Math.cos(a) * 0.27); t.rotation.y = a; body.add(t);
    add(t, ico(0.07, 1), fur, 0, -0.06, 0.08, 1, 0.9, 2.1).rotation.x = 0.55;
    add(t, ico(0.05, 1), fur, 0, -0.18, 0.24, 1, 1, 1.3);
    add(t, ico(0.03, 0), acc, 0, -0.12, 0.2, 1, 0.5, 1);
  }
  if (id === 'kame') { // shell
    add(body, ico(0.44, 1), M(0x4f7a3a), 0, 0.86, -0.22, 1.2, 1.15, 0.8);
    for (let i = 0; i < 5; i++) add(body, new THREE.CylinderGeometry(0.11, 0.11, 0.04, 6), M(0xc8b26a), Math.cos(i * 1.26) * 0.22, 0.92 + Math.sin(i * 1.26) * 0.22, -0.55).rotation.x = Math.PI / 2;
  }
  // head
  const head = new THREE.Group(); head.name = 'head'; head.position.set(0, 1.38, 0); body.add(head); P.head = head;
  const hs = id === 'goro' ? 0.42 : 0.38;
  add(head, ico(hs, 1), fur, 0, 0, 0, 1, 0.92, 0.95);
  if (id !== 'kero') for (const s of [-1, 1]) {
    add(head, ico(0.065, 0), pupil, s * 0.14, 0.05, hs * 0.86);
    add(head, ico(0.022, 0), shine, s * 0.13, 0.08, hs * 0.93);
  }
  if (id === 'pyon') {
    add(head, ico(0.05, 0), M(0xff7aa2), 0, -0.06, hs * 0.95);
    for (const s of [-1, 1]) {
      const ear = new THREE.Group(); ear.position.set(s * 0.15, 0.3, 0); ear.rotation.z = -s * 0.18; head.add(ear);
      add(ear, ico(0.12, 1), fur, 0, 0.32, 0, 0.7, 3.0, 0.45);
      add(ear, ico(0.08, 1), acc, 0, 0.32, 0.04, 0.6, 2.6, 0.3);
      P['ear' + s] = ear;
    }
  } else if (id === 'goro') {
    add(head, ico(0.17, 1), acc, 0, -0.1, hs * 0.82, 1.1, 0.8, 0.7);
    add(head, ico(0.06, 0), dark, 0, -0.05, hs * 1.02);
    for (const s of [-1, 1]) add(head, ico(0.13, 1), fur, s * 0.3, 0.3, -0.02, 1, 1, 0.6);
  } else if (id === 'penta') {
    add(head, ico(0.26, 1), white, 0, -0.04, 0.2, 1.1, 0.9, 0.6);
    add(head, new THREE.ConeGeometry(0.08, 0.2, 5), M(0xffa21f), 0, -0.07, hs + 0.05).rotation.x = Math.PI / 2;
  } else if (id === 'kon') {
    add(head, ico(0.16, 1), acc, 0, -0.12, hs * 0.78, 1, 0.7, 1.3);
    add(head, ico(0.045, 0), dark, 0, -0.08, hs * 1.15);
    for (const s of [-1, 1]) add(head, new THREE.ConeGeometry(0.13, 0.32, 4), fur, s * 0.2, 0.36, 0).rotation.z = -s * 0.25;
    const tail = new THREE.Group(); tail.position.set(0, 0.55, -0.35); body.add(tail); P.tail = tail; tail.name = 'tail';
    add(tail, ico(0.17, 1), fur, 0, 0.12, -0.2, 0.9, 0.9, 2.0);
    add(tail, ico(0.11, 1), acc, 0, 0.18, -0.5, 0.9, 0.9, 1.2);
  } else if (id === 'mike') {
    add(head, ico(0.15, 1), acc, -0.12, 0.18, 0.1, 1.3, 0.8, 0.9); // calico patch
    add(head, ico(0.12, 1), M(0x2b2522), 0.16, 0.14, -0.05, 1.2, 0.8, 0.9);
    add(head, ico(0.04, 0), M(0xff8fa3), 0, -0.05, hs * 0.97);
    for (const s of [-1, 1]) {
      add(head, new THREE.ConeGeometry(0.12, 0.24, 4), fur, s * 0.22, 0.33, 0).rotation.z = -s * 0.3;
      for (const k of [-1, 1]) add(head, new THREE.BoxGeometry(0.16, 0.01, 0.01), dark, s * 0.24, -0.06 + k * 0.03, hs * 0.85).rotation.z = s * k * 0.15;
    }
    const tail = new THREE.Group(); tail.position.set(0, 0.5, -0.33); body.add(tail); P.tail = tail; tail.name = 'tail';
    add(tail, ico(0.07, 1), acc, 0, 0.25, -0.12, 1, 4.0, 1);
  } else if (id === 'kero') { // eyes on top, wide smile, flat head
    head.scale.set(1.18, 0.86, 1.05);
    for (const s of [-1, 1]) {
      add(head, ico(0.14, 1), fur, s * 0.17, 0.3, 0.1);
      add(head, ico(0.1, 1), white, s * 0.17, 0.33, 0.18);
      add(head, ico(0.055, 0), pupil, s * 0.17, 0.34, 0.26);
      add(head, ico(0.025, 0), M(0xff7aa2), s * 0.24, -0.08, hs * 0.86, 1.4, 1, 0.6); // cheeks
    }
    add(head, new THREE.TorusGeometry(0.2, 0.018, 4, 16, Math.PI * 0.9), dark, 0, -0.04, hs * 0.86).rotation.set(0.25, 0, Math.PI * 1.05);
  } else if (id === 'pao') { // big ears, trunk, tusks
    for (const s of [-1, 1]) {
      const ear = new THREE.Group(); ear.position.set(s * 0.34, 0.06, -0.02); ear.rotation.y = -s * 0.35; head.add(ear);
      add(ear, ico(0.27, 1), fur, s * 0.12, 0, 0, 1, 1.15, 0.22);
      add(ear, ico(0.2, 1), acc, s * 0.13, -0.01, 0.03, 1, 1.1, 0.12);
      P['ear' + s] = ear;
      add(head, new THREE.ConeGeometry(0.035, 0.18, 6), white, s * 0.12, -0.2, hs * 0.8).rotation.x = Math.PI / 2 + 0.6;
    }
    const trunk = new THREE.Group(); trunk.position.set(0, -0.06, hs * 0.85); head.add(trunk); P.trunk = trunk;
    let seg = trunk;
    for (let i = 0; i < 4; i++) { // each segment hangs from the last, bending down then curling up at the tip
      const g = new THREE.Group(); g.position.set(0, i ? -0.11 : 0, i ? 0 : 0.02); g.rotation.x = i === 0 ? -0.2 : i === 3 ? -0.65 : -0.22; seg.add(g);
      add(g, new THREE.CylinderGeometry(0.075 - i * 0.012, 0.085 - i * 0.012, 0.13, 10), fur, 0, -0.05, 0);
      seg = g;
    }
  } else if (id === 'hacchi') { // tall round head, little puckered mouth
    add(head, ico(hs, 1), fur, 0, 0.2, -0.06, 1.02, 1.05, 1.0);
    add(head, new THREE.CylinderGeometry(0.05, 0.07, 0.1, 10), acc, 0, -0.14, hs * 0.92).rotation.x = Math.PI / 2;
    for (const [x, y, z] of [[-0.15, 0.25, 0.28], [0.15, 0.25, 0.28], [-0.09, 0.42, 0.2], [0.1, 0.42, 0.2]]) add(head, ico(0.04, 0), acc, x, y, z, 1, 1, 0.5); // spots
  } else if (id === 'pokke') { // tall pointed ears, snout, thick tail
    add(head, ico(0.16, 1), acc, 0, -0.1, hs * 0.8, 1, 0.75, 1.15);
    add(head, ico(0.045, 0), dark, 0, -0.04, hs * 1.08);
    for (const s of [-1, 1]) {
      const ear = new THREE.Group(); ear.position.set(s * 0.17, 0.28, -0.04); ear.rotation.z = -s * 0.28; head.add(ear);
      add(ear, ico(0.1, 1), fur, 0, 0.17, 0, 0.75, 2.1, 0.45);
      add(ear, ico(0.065, 1), acc, 0, 0.17, 0.03, 0.6, 1.8, 0.3);
      P['ear' + s] = ear;
    }
    const tail = new THREE.Group(); tail.position.set(0, 0.42, -0.3); body.add(tail); P.tail = tail; tail.name = 'tail';
    add(tail, new THREE.ConeGeometry(0.15, 0.85, 10), fur, 0, -0.18, -0.36).rotation.x = -1.25;
  } else if (id === 'kame') {
    add(head, ico(0.2, 1), M(0xa8d98a), 0, -0.1, hs * 0.7, 1.1, 0.7, 0.8);
    add(head, new THREE.TorusGeometry(0.07, 0.015, 3, 8, Math.PI), dark, 0, -0.14, hs * 0.92).rotation.z = Math.PI;
  }
  // team headband
  add(head, new THREE.TorusGeometry(hs * 0.96, 0.04, 4, 14), team, 0, 0.12, 0).rotation.x = Math.PI / 2;

  // arms (racket in dominant hand)
  const hand = c.hand;
  const armR = new THREE.Group(); armR.name = 'armR'; armR.position.set(hand * 0.42 * W, 1.0, 0); body.add(armR);
  add(armR, ico(0.1, 1), fur, 0, -0.2, 0, 0.9, 2.0, 0.9);
  add(armR, ico(0.07, 0), team, 0, -0.38, 0, 1.2, 0.7, 1.2);
  const racket = buildRacket(racketColor); racket.name = 'racket'; racket.position.set(0, -0.46, 0.08); racket.rotation.x = -0.4; armR.add(racket);
  const armL = new THREE.Group(); armL.name = 'armL'; armL.position.set(-hand * 0.42 * W, 1.0, 0); body.add(armL);
  add(armL, ico(0.1, 1), fur, 0, -0.2, 0, 0.9, 2.0, 0.9);
  Object.assign(P, { armR, armL, racket });

  // same height as the Blender models (about 1.16 m before CHAR_SCALE), so reach and camera feel the same
  addExtras(root, P, racketColor, teamColor, 1.8 * CODE_K);
  return { root, parts: P };
}
