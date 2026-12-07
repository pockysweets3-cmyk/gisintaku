// Wild Rally — arcade tennis (original characters). Systems modeled on series-style arcade tennis:
// topspin / slice / flat, button-combo lob & drop, double-tap power shots, early-press charge,
// auto-dive, star smash, FV gauge (2 stocks) + Fever rackets (shot/boost types), Fever counter by volley, HP.
import * as THREE from '../vendor/three.module.min.js';
import * as L from './logic.js';
import { CHARACTERS, CHAR_SCALE, buildCharacter, loadAnimalModels, modelSource as charModelSource, OUTFIT_NAMES, outfitCount } from './characters.js';
import { Sound } from './audio.js';
import { EffectComposer } from '../vendor/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/jsm/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from '../vendor/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from '../vendor/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from '../vendor/jsm/environments/RoomEnvironment.js';
import { RGBELoader } from '../vendor/jsm/loaders/RGBELoader.js';
import { STYLE, setupStyle, restyle } from './looks.js';
import { initFx, fx as playFxRaw, updateFx } from './fx.js';
import * as N from './net.js';
import { buildStadium, buildCrowd, buildHouse } from './stage.js';
const STAGE = new URLSearchParams(location.search).get('stage') === 'stadium' ? 'stadium' : 'house'; // the living room by default; ?stage=stadium for the old bowl
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { MOVES, initHissatsu, fireMove as fireMoveRaw, updateHissatsu, ballHidden, heavyReturnFx as heavyReturnFxRaw, clearHissatsu as clearHissatsuRaw, wildCut, spBase } from './hissatsu.js';
import { initGuide, openGuide, guideOpen, guideKey } from './guide.js';
import { WILD, initWild, wildFresh, moveMul, reachMul, yMaxAdd, powerMul, useWild, wildOnHit, wildBounce, wildStep, wildRelease, wildPointReset, wildClones, aiWild, aiBall, wildVisual, wildClear, wildSnapP, wildApplyP, wildSnap, wildApply, wildGuestStep } from './wild.js';

const { COURT, SHOTS, RACKETS, SURFACES, clamp } = L;
const $ = (id) => document.getElementById(id);
const snd = new Sound();
// ---------------- online (see net.js) ----------------
// The host runs the match; while its simulation runs (CAP) every effect, sound and callout is also queued
// for the guest, who replays it mirrored (the guest sees the court from the other end).
let CAP = false;
const isCpu = (p) => (G.net ? !p.human : p.idx !== 0 || G.autoplay);
const isRemote = (p) => !!G.net && N.NET.role === 'host' && !!p.human && p.idx !== 0; // a guest's player, on the host
const isGuest = () => !!G.net && N.NET.role === 'guest';
const r3 = (v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v);
function cap(...ev) { if (CAP && G.net && N.NET.role === 'host') N.hostEvent(ev.map(r3)); }
for (const k of ['arm', 'bounce', 'cheer', 'dive', 'hit', 'net', 'shock', 'special', 'swing', 'whistle', 'wild']) {
  const f = snd[k].bind(snd); snd[k] = (...a) => { f(...a); cap('n', k, ...a); };
}
function playFx(id, o = {}) { const h = playFxRaw(id, o); if (!o.parent) cap('f', id, o); return h; }
function fireMove(id, hitter, ball, opt) { const r = fireMoveRaw(id, hitter, ball, opt); cap('mv', id, hitter.idx); return r; }
function heavyReturnFx(p) { heavyReturnFxRaw(p); cap('hr', p.idx); }
function clearHissatsu() { clearHissatsuRaw(); cap('hx'); }
const PHTEX = {}; // Poly Haven ground scans, filled by loadPolyHaven()
let R = L.rng(20261128);
const panX = (x) => clamp(x / (COURT.DHW + 2), -1, 1) * 0.6; // stereo position of a court x

// ---------------- config levers ----------------
export const CFG = {
  gamesToWin: 2, difficulty: 1, surface: 'hard',
  comboWindow: 0.26, chargeTime: 0.85, chargeMoveMul: 0.32,
  fvFill1: 0.17, fvFill2: 0.11, fvStart: 1, hpMax: 100,
  feverDamage: 25, bodyHitDamage: 18, slowMo: 0.3, slowMoDur: 0.6,
  diveExtra: 1.1, pointDelay: 1.5,
};
const DIFF = [
  { react: 0.34, err: 1.9, posErr: 0.55, speed: 0.86, reach: 0.9, counter: 0.12, fever: 0.3, serveNice: 0.3 },
  { react: 0.2, err: 1.25, posErr: 0.28, speed: 0.97, reach: 1.0, counter: 0.4, fever: 0.5, serveNice: 0.55 },
  { react: 0.1, err: 0.85, posErr: 0.1, speed: 1.05, reach: 1.06, counter: 0.72, fever: 0.7, serveNice: 0.8 },
];
const TEAM_COLORS = [0xff6a4a, 0x8f72ff]; // design MASTER: --me / --cpu

// Blender character models: nothing is drawn until they are in (set at the end of this file)
var modelsDone = false, modelsWait = Promise.resolve();
// ---------------- renderer / scene ----------------
const app = $('app');
// no canvas MSAA / kept buffer: the composer already renders into its own 4x MSAA target, so those only cost a resolve and a copy per frame
const renderer = new THREE.WebGLRenderer({ antialias: /Mobi|Android|iPhone|iPad/.test(navigator.userAgent) || new URLSearchParams(location.search).has('lite'), powerPreference: 'high-performance', preserveDrawingBuffer: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = !(/Mobi|Android|iPhone|iPad/.test(navigator.userAgent) || new URLSearchParams(location.search).has('lite')); // phones: no shadow pass (players and ball keep their soft spot underneath)
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// quality tier: full CG pipeline (contact shadows, bloom) on desktop, lighter on phones
const QUALITY = /Mobi|Android|iPhone|iPad/.test(navigator.userAgent) || new URLSearchParams(location.search).has('lite') ? 'lite' : 'full';
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fc8ff);
// image-based light: a soft studio room, prefiltered, so glossy materials have something to reflect
{ const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.35; pm.dispose(); }
scene.fog = new THREE.Fog(0x8fc8ff, 60, 120);
const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.1, 200);
camera.position.set(0, 7, COURT.HL + 10);
// post-processing: multisampled HDR target -> ground-truth AO (contact shading) -> soft bloom on highlights -> tone map
let lastRestyle = -1e9;
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio(), { type: THREE.HalfFloatType, samples: QUALITY === 'full' ? 4 : 2 }));
initHissatsu({ scene, camera, R: () => R() });
initFx(scene);
composer.addPass(new RenderPass(scene, camera));
let aoPass = null;
if (QUALITY === 'full') {
  const ao = aoPass = new GTAOPass(scene, camera, innerWidth, innerHeight);
  ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1.2, scale: 1.0, samples: 12 });
  ao.blendIntensity = 0.75;
  composer.addPass(ao);
}
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.22, 0.5, 0.97); // only true highlights glow
composer.addPass(bloom);
composer.addPass(new OutputPass());
setupStyle({ renderer, composer, bloom, scene });

scene.add(new THREE.HemisphereLight(0xe6f4ff, 0x5a6a48, 0.75)); // the environment map carries most of the fill now
const sun = new THREE.DirectionalLight(0xfff2dd, 2.5);
sun.position.set(-8, 13, 9); // lower sun from the camera side: every player and prop throws a readable shadow ahead of it
sun.castShadow = true;
sun.shadow.mapSize.set(QUALITY === 'full' ? 4096 : 2048, QUALITY === 'full' ? 4096 : 2048);
sun.shadow.radius = 3;
Object.assign(sun.shadow.camera, { left: -19, right: 19, top: 24, bottom: -24, near: 1, far: 70 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.02; // characters receive shadows too (hat brim on the face, head on the body) without acne
scene.add(sun);
// ---- quality levels: lowered automatically while playing when the frame rate stays low (only for this visit: every page load starts at full quality) ----
// 0 everything / 1 no ambient occlusion / 2 75% resolution + 2048 shadows / 3 55% resolution, no bloom
const QPARAM = new URLSearchParams(location.search).get('q');
const BASE_DPR = Math.min(devicePixelRatio, QUALITY === 'lite' ? 1.25 : 2); // phones: 1.5x is sharp enough and much lighter than 3x
let QLEVEL = QPARAM !== null ? clamp(+QPARAM || 0, 0, 3) : QUALITY === 'lite' ? 1 : 0;
try { localStorage.removeItem('wr.q'); } catch (e) {} // an older build remembered the lowered level; forget it
function applyQuality(l) {
  QLEVEL = l;
  if (aoPass) aoPass.enabled = l < 1;
  const scale = QUALITY === 'lite' ? [1, 1, 0.85, 0.72][l] : [1, 1, 0.75, 0.55][l];
  const pr = Math.max(QUALITY === 'lite' ? 1 : 0.5, BASE_DPR * scale);
  renderer.setPixelRatio(pr); composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight);
  const ms = QUALITY === 'lite' ? 1024 : l >= 2 ? 2048 : 4096;
  if (sun.shadow.mapSize.x !== ms) { sun.shadow.mapSize.set(ms, ms); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  if (typeof bloom !== 'undefined') bloom.enabled = l < 3 && QUALITY !== 'lite';
}
const AUTOQ = { t: 0, n: 0, wait: 3 }; // measure 3 s windows of play, after a short settle
function autoQuality(dt) {
  if (QPARAM !== null || QLEVEL >= 3 || G.paused || G.autoplay || !(G.mode === 'serve' || G.mode === 'rally') || document.hidden) return;
  if (dt > 1.5) return; // a stall (tab switch) is not the steady frame rate
  if (AUTOQ.wait > 0) { AUTOQ.wait -= dt; return; }
  AUTOQ.t += dt; AUTOQ.n++;
  if (AUTOQ.t < 3) return;
  const f = AUTOQ.n / AUTOQ.t; AUTOQ.t = 0; AUTOQ.n = 0;
  if (f < (QUALITY === 'lite' ? 42 : 50)) { applyQuality(QLEVEL + 1); AUTOQ.wait = 2; }
}
applyQuality(QLEVEL);
// rim light from the far end: a bright edge on the players' heads and shoulders as the camera sees them
const rimLight = new THREE.DirectionalLight(0xcfe6ff, 1.7);
rimLight.position.set(5, 9, -22);
scene.add(rimLight);

// ---------------- helpers ----------------
const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, ...o }); // smooth shading: CG look, not low-poly
const basic = (c, o = {}) => new THREE.MeshBasicMaterial({ color: c, ...o });
function starGeo(r1, r2, n = 5) {
  const s = new THREE.Shape();
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? r2 : r1, a = (i / (n * 2)) * Math.PI * 2 + Math.PI / 2;
    i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.ShapeGeometry(s);
}
const lerp = (a, b, t) => a + (b - a) * t;
const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

// ---------------- court ----------------
const hexCss = (c, a = 1) => `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`;
function courtTexture(id, sf) {
  // playing surface: a soft sheen toward the middle, grass stripes, a ball emblem in each half
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 1024;
  const x = cv.getContext('2d');
  x.fillStyle = hexCss(sf.color); x.fillRect(0, 0, 512, 1024);
  const gr = x.createRadialGradient(256, 512, 60, 256, 512, 620);
  gr.addColorStop(0, 'rgba(255,255,255,0.09)'); gr.addColorStop(1, 'rgba(0,0,0,0.14)');
  x.fillStyle = gr; x.fillRect(0, 0, 512, 1024);
  if (id === 'grass') for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.05)'; x.fillRect(0, i * 64, 512, 64); }
  if (id === 'clay') for (let i = 0; i < 2400; i++) { x.fillStyle = `rgba(255,240,220,${Math.random() * 0.08})`; x.fillRect(Math.random() * 512, Math.random() * 1024, 3, 3); }
  for (const cy of [205, 819]) {
    x.save(); x.translate(256, cy); x.globalAlpha = 0.13; x.strokeStyle = '#ffffff'; x.lineWidth = 10;
    x.beginPath(); x.arc(0, 0, 70, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.arc(-92, 0, 70, -0.75, 0.75); x.stroke(); x.beginPath(); x.arc(92, 0, 70, Math.PI - 0.75, Math.PI + 0.75); x.stroke();
    x.restore();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function surroundTexture(sf) {
  // run-off area: the surface colour, darker toward the edge, the game's name behind both baselines
  const W = 2 * COURT.DHW + 8, H = 2 * COURT.HL + 13;
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = Math.round(512 * H / W);
  const x = cv.getContext('2d');
  x.fillStyle = hexCss(sf.out); x.fillRect(0, 0, cv.width, cv.height);
  const gr = x.createRadialGradient(256, cv.height / 2, 120, 256, cv.height / 2, cv.height * 0.62);
  gr.addColorStop(0, 'rgba(255,255,255,0.08)'); gr.addColorStop(1, 'rgba(0,0,0,0.22)');
  x.fillStyle = gr; x.fillRect(0, 0, cv.width, cv.height);
  x.font = '900 44px "Dela Gothic One", "M PLUS Rounded 1c", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = 'rgba(255,255,255,0.42)';
  const band = (6.5 / H) * cv.height / 2;
  x.fillText('WILD RALLY', 256, band * 0.95);
  x.save(); x.translate(256, cv.height - band * 0.95); x.rotate(Math.PI); x.fillText('WILD RALLY', 0, 0); x.restore();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
let courtGroup = null, crowd = null, crowdBase = [];
function buildCourt(surfId) {
  snd.surface = surfId; // bounce sound follows the surface
  if (courtGroup) scene.remove(courtGroup);
  const sf = SURFACES[surfId];
  const g = new THREE.Group();
  const plane = (w, h, color, y, o = {}) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ color, roughness: 0.95, ...o }));
    m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true; g.add(m); return m;
  };
  // Poly Haven scans (when loaded): grass for the park, the court material's relief and gloss under our colours
  const T = PHTEX, rep = (t, n) => { if (!t) return null; const c = t.clone(); c.repeat.set(n, n); c.needsUpdate = true; return c; };
  const courtKey = surfId === 'clay' ? 'clay' : surfId === 'grass' ? 'grass' : 'hard';
  if (STAGE === 'stadium') plane(120, 140, 0x5c8f4a, -0.01, T.grass_nor ? { normalMap: rep(T.grass_nor, 40), normalScale: new THREE.Vector2(0.8, 0.8), roughness: 1 } : {});
  plane(2 * COURT.DHW + 8, 2 * COURT.HL + 13, 0xffffff, 0.0, { map: surroundTexture(sf), roughness: 0.8, ...(T[courtKey + '_nor'] ? { normalMap: rep(T[courtKey + '_nor'], 6), normalScale: new THREE.Vector2(0.6, 0.6) } : {}) });
  plane(2 * COURT.DHW, 2 * COURT.HL, 0xffffff, 0.002, { map: courtTexture(surfId, sf), roughness: surfId === 'hard' ? 0.78 : 0.92,
    ...(T[courtKey + '_nor'] ? { normalMap: rep(T[courtKey + '_nor'], 5), normalScale: new THREE.Vector2(surfId === 'hard' ? 0.35 : 0.7, surfId === 'hard' ? 0.35 : 0.7) } : {}),
    ...(T[courtKey + '_rough'] ? { roughnessMap: rep(T[courtKey + '_rough'], 5) } : {}) });
  const lineM = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const line = (x, z, w, d) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lineM); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.006, z); g.add(m); };
  const lw = 0.06;
  for (const s of [-1, 1]) {
    line(0, s * COURT.HL, 2 * COURT.DHW + lw, lw * 1.6);
    line(s * COURT.DHW, 0, lw, 2 * COURT.HL);
    line(s * COURT.HW, 0, lw, 2 * COURT.HL);
    line(0, s * COURT.SL, 2 * COURT.HW, lw);
    line(0, s * (COURT.HL - 0.08), lw, 0.16);
  }
  line(0, 0, lw, 2 * COURT.SL);
  // net
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 32;
  const cx = cv.getContext('2d'); cx.strokeStyle = 'rgba(20,20,25,0.9)'; cx.lineWidth = 1.2;
  for (let i = 0; i <= 256; i += 6) { cx.beginPath(); cx.moveTo(i, 0); cx.lineTo(i, 32); cx.stroke(); }
  for (let j = 0; j <= 32; j += 6) { cx.beginPath(); cx.moveTo(0, j); cx.lineTo(256, j); cx.stroke(); }
  const tex = new THREE.CanvasTexture(cv); tex.wrapS = THREE.RepeatWrapping; tex.repeat.set(4, 1);
  const netW = 2 * (COURT.DHW + 0.35);
  const net = new THREE.Mesh(new THREE.PlaneGeometry(netW, 0.94), new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  net.position.set(0, 0.47, 0); g.add(net);
  const tape = new THREE.Mesh(new THREE.BoxGeometry(netW, 0.07, 0.04), mat(0xffffff)); tape.position.y = 0.95; tape.castShadow = true; g.add(tape);
  for (const s of [-1, 1]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.08, 8), mat(0x2b2f3a)); post.position.set(s * netW / 2, 0.54, 0); post.castShadow = true; g.add(post); }
  // around the court (stage.js): the living room (wooden floor, walls, sofas the spectators sit on, TV, shelves, plants)
  // or the old anime stadium (stands, roof, scoreboard, floodlights, trees, hills, clouds)
  const seats = STAGE === 'house' ? buildHouse(g, COURT, () => R()) : buildStadium(g, COURT, () => R());
  const fans = QUALITY === 'lite' && STAGE !== 'house' ? seats.filter((_, i) => i % 2 === 0) : seats; // phones: every other seat in the stadium
  crowd = buildCrowd(g, fans, QUALITY === 'lite'); crowdBase = fans;
  // solid props (umpire chair, posts, benches, umbrellas, stands) cast shadows onto the ground; flat
  // ground pieces, lines, see-through things and the crowd figures do not
  g.traverse((o) => {
    if (!o.isMesh || o.receiveShadow || o.isInstancedMesh || o.isPoints) return;
    const m = o.material; if (!m || m.transparent || o.geometry.type === 'PlaneGeometry' || o.geometry.type === 'CircleGeometry') return;
    o.castShadow = true;
  });
  if (QUALITY === 'lite') g.traverse((o) => { o.castShadow = false; });
  if (QUALITY === 'lite' || STAGE === 'house') mergeStatic(g); // the room has hundreds of small pieces (books, cushions)
  scene.add(g); courtGroup = g;
}
// phones: the stadium never moves, so meshes that share a material are joined into one (far fewer draw calls)
function mergeStatic(g) {
  g.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), buckets = new Map();
  g.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.material.transparent || o.children.length || o.renderOrder || !o.visible) return;
    const geo = o.geometry; if (geo.morphAttributes && Object.keys(geo.morphAttributes).length) return;
    const key = o.material.uuid + '|' + o.receiveShadow + '|' + o.castShadow + '|' + (o.userData.outlineW || 0) + '|' + Object.keys(geo.attributes).sort().join(','); // same ink width merges into one hull
    if (!buckets.has(key)) buckets.set(key, []); buckets.get(key).push(o);
  });
  let before = 0, after = 0;
  for (const list of buckets.values()) {
    before += list.length;
    if (list.length < 2) { after += list.length; continue; }
    const geos = list.map((o) => { const gg = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); gg.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)); for (const k in gg.attributes) if (gg.attributes[k].isInterleavedBufferAttribute) return null; gg.groups = []; return gg; });
    if (geos.includes(null)) { after += list.length; continue; }
    const merged = mergeGeometries(geos); if (!merged) { after += list.length; continue; }
    const m = new THREE.Mesh(merged, list[0].material); m.receiveShadow = list[0].receiveShadow; m.castShadow = list[0].castShadow; m.name = 'merged'; if (list[0].userData.outlineW) m.userData.outlineW = list[0].userData.outlineW; g.add(m);
    for (const o of list) o.parent.remove(o);
    after++;
  }
  g.userData.merged = [before, after];
}
let cheerT = 0;
function updateCrowd(dt, t) {
  if (!crowd) return;
  const was = cheerT; cheerT = Math.max(0, cheerT - dt);
  if (QUALITY === 'lite' && cheerT <= 0 && was <= 0) return; // phones: the crowd only moves when it cheers
  const m4 = new THREE.Matrix4();
  const amp = cheerT > 0 ? 0.35 : 0.04;
  for (let i = 0; i < crowdBase.length; i++) {
    const p = crowdBase[i], y = p.y + Math.abs(Math.sin(t * (cheerT > 0 ? 11 : 2) + i * 1.7)) * amp;
    m4.makeTranslation(p.x, y + 0.3, p.z); crowd.body.setMatrixAt(i, m4);
    m4.makeTranslation(p.x, y + 0.72, p.z); crowd.head.setMatrixAt(i, m4);
  }
  crowd.body.instanceMatrix.needsUpdate = true; crowd.head.instanceMatrix.needsUpdate = true;
}

// ---------------- ball visuals ----------------
const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(0.115, 32, 20), new THREE.MeshPhysicalMaterial({ color: 0xe8ff4a, emissive: 0x9fb800, emissiveIntensity: 0.35, roughness: 0.6, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xf6ffb0) }));
// ぶっとび必殺技 (wild.js): gameplay helpers it needs from this file
initWild({
  scene, camera, COURT, L, R: () => R(), clamp, ballMaterial: ballMesh.material,
  get G() { return G; }, get snd() { return snd; },
  get DIFF() { return DIFF[CFG.difficulty]; },
  launch: (...a) => launch(...a), oppsOf: (t) => oppsOf(t), teamSide: (t) => teamSide(t), isDoubles: () => isDoubles(), isCpu: (p) => isCpu(p),
  ballIncomingTo: (p) => ballIncomingTo(p), getAim: (p) => getAim(p), aiAim: (p) => aiAim(p), endPoint: (r) => endPoint(r),
  burst: (...a) => burst(...a), burstRaw: (...a) => burstRaw(...a), playFx: (id, o) => playFx(id, o), impact: (...a) => impact(...a),
  callout: (...a) => callout(...a), calloutMine: (...a) => calloutMine(...a), cap: (...a) => cap(...a),
  cut: (w, p) => { const v = new THREE.Vector3(p.x, 1.2, p.z).project(camera); wildCut(w, p, (v.x + 1) / 2, (1 - v.y) / 2, G.autoplay && G.simSpeed > 1); },
  ghostModel: (p) => ghostModel(p),
});
ballMesh.castShadow = true; scene.add(ballMesh);
// the ball stays readable inside effects: drawn after every effect sprite (they write no depth), with a thin dark rim
ballMesh.material.transparent = true; ballMesh.renderOrder = 20;
{ const rim = new THREE.Mesh(new THREE.SphereGeometry(0.115, 24, 16), new THREE.MeshBasicMaterial({ color: 0x1d2033, side: THREE.BackSide, transparent: true, opacity: 0.85 }));
  rim.scale.setScalar(1.22); rim.renderOrder = 19; rim.userData.styled = true; ballMesh.add(rim); }
const ballShadow = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), basic(0x000000, { transparent: true, opacity: 0.45, depthWrite: false }));
ballShadow.rotation.x = -Math.PI / 2; scene.add(ballShadow);
const feverGlow = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 10), basic(0xffffff, { transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false }));
scene.add(feverGlow);
// shot trail: a glowing ribbon in the shot's colour, wide at the ball, fading to nothing
const TRAIL_N = 26;
const trailGeo = new THREE.BufferGeometry();
trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL_N * 2 * 3), 3));
trailGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TRAIL_N * 2 * 3), 3));
{ const idx = []; for (let i = 0; i < TRAIL_N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } trailGeo.setIndex(idx); }
const trailMat = { color: new THREE.Color(0xffffff) }; // set per shot; read by the ribbon each frame
const trail = new THREE.Mesh(trailGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
trail.frustumCulled = false; scene.add(trail);
const trailPts = [];
// impact flash: a star-burst sprite that pops and fades where the racket meets the ball
const flashTex = (() => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
  const gr = x.createRadialGradient(64, 64, 0, 64, 64, 60); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.beginPath();
  for (let i = 0; i < 16; i++) { const r = i % 2 ? 22 : 62, a = (i / 16) * Math.PI * 2; i ? x.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r) : x.moveTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
  x.closePath(); x.fill();
  return new THREE.CanvasTexture(cv);
})();
const FLASH = [];
for (let i = 0; i < 6; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); s.visible = false; scene.add(s); FLASH.push({ s, t: 0, max: 0.18, size: 1 }); }
let flashIdx = 0;
function impact(x, y, z, color, power) { impactRaw(x, y, z, color, power); cap('i', x, y, z, color, power); }
function impactRaw(x, y, z, color, power) {
  const f = FLASH[flashIdx++ % FLASH.length];
  f.s.position.set(x, y, z); f.s.material.color.setHex(color); f.s.material.rotation = R() * Math.PI;
  f.t = f.max = 0.14 + power * 0.12; f.size = 0.9 + power * 1.6; f.s.visible = true;
}
function updateFlashes(dt) {
  for (const f of FLASH) {
    if (f.t <= 0) continue;
    f.t -= dt; if (f.t <= 0) { f.s.visible = false; continue; }
    const k = 1 - f.t / f.max; // pops out fast, then fades
    f.s.scale.setScalar(f.size * (0.35 + 0.65 * (1 - (1 - k) ** 3)));
    f.s.material.opacity = 1 - k * k;
  }
}

// star mark
const starMark = new THREE.Mesh(starGeo(0.75, 0.32), basic(0xffd23f, { transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
starMark.rotation.x = -Math.PI / 2; starMark.visible = false; scene.add(starMark);

// charge ring under the human player
const chargeRing = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.9, 28, 1, 0, Math.PI * 2), basic(0xffffff, { transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide }));
chargeRing.rotation.x = -Math.PI / 2; chargeRing.position.y = 0.02; scene.add(chargeRing);
// mouse aim reticle on the opponent's court
const reticle = new THREE.Group();
{
  const rm = basic(0xd9f23c, { transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide });
  const shade = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.86, 28), basic(0x0b1020, { transparent: true, opacity: 0.45, depthWrite: false }));
  shade.rotation.x = -Math.PI / 2; shade.position.y = -0.003; reticle.add(shade);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.56, 0.74, 28), rm); ring.rotation.x = -Math.PI / 2; reticle.add(ring);
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.1, 12), rm); dot.rotation.x = -Math.PI / 2; reticle.add(dot);
  for (let i = 0; i < 4; i++) { const t = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.28), rm); t.rotation.x = -Math.PI / 2; t.rotation.z = i * Math.PI / 2; t.position.set(Math.sin(i * Math.PI / 2) * 0.98, 0, Math.cos(i * Math.PI / 2) * 0.98); reticle.add(t); }
}
reticle.position.y = 0.025; reticle.visible = false; scene.add(reticle);

// ---------------- particles ----------------
const PARTS = [];
const partGeo = new THREE.IcosahedronGeometry(0.08, 0);
for (let i = 0; i < 260; i++) {
  const m = new THREE.Mesh(partGeo, basic(0xffffff, { transparent: true })); m.visible = false; scene.add(m);
  PARTS.push({ m, life: 0, max: 1, vx: 0, vy: 0, vz: 0, g: 0 });
}
let partIdx = 0;
function burst(x, y, z, color, n, spd, life, g, size) { burstRaw(x, y, z, color, n, spd, life, g, size); cap('b', x, y, z, color, n, spd, life, g, size); }
function burstRaw(x, y, z, color, n = 12, spd = 4, life = 0.6, g = 9, size = 1) {
  for (let i = 0; i < n; i++) {
    const p = PARTS[partIdx++ % PARTS.length];
    p.m.visible = true; p.m.position.set(x, y, z); p.m.material.color.setHex(color); p.m.material.opacity = 1;
    p.m.scale.setScalar(size * (0.6 + R() * 0.8));
    const a = R() * Math.PI * 2, u = R();
    p.vx = Math.cos(a) * spd * u; p.vz = Math.sin(a) * spd * u; p.vy = spd * (0.4 + R() * 0.8);
    p.life = p.max = life * (0.6 + R() * 0.6); p.g = g;
  }
}
function updateParticles(dt) {
  for (const p of PARTS) {
    if (p.life <= 0) continue;
    p.life -= dt;
    if (p.life <= 0) { p.m.visible = false; continue; }
    p.vy -= p.g * dt;
    p.m.position.x += p.vx * dt; p.m.position.y = Math.max(0.03, p.m.position.y + p.vy * dt); p.m.position.z += p.vz * dt;
    p.m.material.opacity = p.life / p.max;
  }
}

// ---------------- game state ----------------
const G = {
  mode: 'menu', time: 0, score: null, ball: L.newBall(), players: [], hazards: [], star: null,
  serve: null, pointOver: null, pointT: 0, timeScale: 1, slowT: 0, simSpeed: 1, autoplay: false, hitstop: 0, shake: 0, forceSpecial: false,
  hitId: 0, rally: 0, paused: false,
  opts: { p0: 'mike', p1: 'goro', o0: 0, o1: 0 },
  stats: null,
};
function freshStats() { return { hits: 0, rallies: 0, maxRally: 0, points: 0, fevers: 0, counters: 0, stars: 0, dives: 0, faults: 0, aces: 0, powerShots: 0, charged: 0, specials: 0, curved: 0, lobs: 0, drops: 0, bodyHits: 0, hazardsSpawned: 0, nan: 0 }; }

function makePlayer(idx, charId, outfit = 0) {
  const ch = CHARACTERS[charId], racketId = ch.fever, rk = RACKETS[racketId];
  const { root, parts } = buildCharacter(charId, rk.color, TEAM_COLORS[idx % 2], outfit);
  scene.add(root); restyle(root);
  const pl = {
    idx, team: idx % 2, slot: idx < 2 ? 0 : 1, side: idx % 2 === 0 ? 1 : -1, ch, charId, racketId, root, parts, outfit,
    x: 0, z: 0, vx: 0, vz: 0,
    hp: CFG.hpMax, exhausted: false, fv: CFG.fvStart, feverArmed: false,
    stun: 0, dive: 0, diveVX: 0, diveVZ: 0, swing: 0, swingFore: true, jump: 0,
    prep: null, shrink: 0, speedBoost: 0, taunt: 0, tauntBoost: false, celebrate: 0, sad: 0,
    hazardCD: 0, onIce: false, inMud: false,
    ai: { planFor: -1, reactUntil: 0, contact: null, target: null, reserveAt: 0, feverDecided: -1, aim: null, counter: false, wildFor: -1, fooled: 0 },
  };
  wildFresh(pl);
  return pl;
}
// see-through copy of a player (分身)
function ghostModel(p) {
  const { root, parts } = buildCharacter(p.charId, RACKETS[p.racketId].color, TEAM_COLORS[p.team], p.outfit || 0);
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    o.castShadow = false;
    o.userData.styled = true; // keep the see-through material (restyle would replace it)
    const m = o.material.clone(); m.transparent = true; m.opacity = 0.5; m.depthWrite = false;
    if (m.emissive) { m.emissive = new THREE.Color(0xffb05a); m.emissiveIntensity = 0.35; }
    o.material = m;
  });
  for (const k of ['ring', 'blob', 'aura', 'stars']) if (parts[k]) parts[k].visible = false;
  root.userData.arm = parts.armR;
  return root;
}
const rightSign = (p) => (p.side > 0 ? 1 : -1); // world x of player's right-hand side
// ---- teams (doubles): players 0 and 2 are team 0 (near side), 1 and 3 team 1. Scores and points belong to teams.
const teamSide = (t) => (t === 0 ? 1 : -1);
const isDoubles = () => G.players.length > 2;
const oppsOf = (team) => G.players.filter((q) => q.team !== team);
const teamOf = (team) => G.players.filter((q) => q.team === team);
function nearestOpp(p, x = p.x, z = p.z) {
  let best = null, bd = 1e9;
  for (const q of oppsOf(p.team)) { const d = dist2(q.x, q.z, x, z); if (d < bd) { bd = d; best = q; } }
  return best;
}
// doubles: slot 0 covers the right half (deuce court), slot 1 the left
const homeX = (p) => (isDoubles() ? (p.slot === 0 ? 1 : -1) * rightSign(p) * COURT.HW * 0.55 : 0);
const teamName = (t) => teamOf(t).map((q) => q.ch.name).join('・');
function serverOf(team) { const ps = teamOf(team); return ps[(G.srvRot ? G.srvRot[team] : 0) % ps.length]; }
function receiverOf(team, deuce) { const ps = teamOf(team); return ps.length > 1 ? ps.find((q) => q.slot === (deuce ? 0 : 1)) : ps[0]; }

// ---------------- input ----------------
const keys = new Set();
// keyboard only for what the mouse can't do: Shift slice, Space fever, X cancel (shots on the mouse have no key)
const KEYMAP = { ShiftLeft: 'B', ShiftRight: 'B', Space: 'X', KeyX: 'C' };
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  snd.init();
  if (e.code === 'KeyM') { toggleMute(); return; }
  if (guideOpen()) { guideKey(e); return; }
  if (G.mode === 'menu') { if (!$('net').classList.contains('hidden')) { if (e.code === 'Escape') $('netBack').click(); return; } menuKey(e); return; }
  if (e.code === 'Escape' || e.code === 'KeyP') { togglePause(); return; }
  if (e.code === 'KeyR' && G.mode !== 'menu' && !G.net) { startMatch(); return; }
  if (e.code === 'KeyH' && G.mode !== 'menu') { toggleCtl(); return; }
  if (G.mode === 'result' && (e.code === 'Enter' || e.code === 'Space')) { e.preventDefault(); if (G.net) exitNet(); else startMatch({ p1: G.opts.p1 }); return; }
  keys.add(e.code);
  const btn = KEYMAP[e.code];
  if (btn && G.players[0] && !G.autoplay && !G.paused) pressButton(G.players[0], btn);
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
// mouse: cursor on the opponent's court = where you hit. Left click topspin, right click flat, wheel click lob.
// Shift + left/right click = slice that curves left/right, Shift + wheel click = drop.
const mouse = { nx: 0, ny: 0, last: -1e9, inside: false };
addEventListener('mousemove', (e) => {
  mouse.nx = (e.clientX / innerWidth) * 2 - 1; mouse.ny = -(e.clientY / innerHeight) * 2 + 1;
  mouse.last = performance.now(); mouse.inside = true;
});
document.addEventListener('mouseleave', () => { mouse.inside = false; });
addEventListener('mousedown', (e) => {
  snd.init();
  if (G.mode === 'menu' || !G.players[0] || G.autoplay || G.paused) return;
  if (e.target.closest && e.target.closest('button,#pad,#stickZone,.over,#ctl')) return;
  mouse.last = performance.now();
  const p = G.players[0];
  if (e.shiftKey) {
    e.preventDefault();
    if (e.button === 1) {
      if (!p.prep) pressButton(p, 'B');
      if (isGuest()) N.guestAct(['dp']); else if (p.prep) p.prep.type = 'drop';
      return;
    }
    const dir = e.button === 0 ? -1 : e.button === 2 ? 1 : 0;
    if (!dir) return;
    if (!p.prep) pressButton(p, 'B');
    if (isGuest()) N.guestAct(['cv', dir]); // the host turns it round for a mirrored guest
    else if (p.prep) p.prep.curve = dir;
    return;
  }
  const btn = { 0: 'A', 2: 'Y', 1: 'L' }[e.button];
  if (!btn) return;
  e.preventDefault();
  pressButton(p, btn);
});
addEventListener('contextmenu', (e) => { if (G.mode !== 'menu') e.preventDefault(); });
addEventListener('auxclick', (e) => { if (G.mode !== 'menu') e.preventDefault(); });
addEventListener('blur', () => keys.clear());
document.addEventListener('visibilitychange', () => { if (document.hidden) { keys.clear(); if (G.mode !== 'menu' && !G.paused) togglePause(); } });

const TOUCH_PACE = 0.66;
// touch: the stick stays where it is drawn (bottom left); the rest of the screen is the flick area
const touch = { x: 0, y: 0, id: null, cx: 0, cy: 0 };
const zone = $('stickZone'), stick = $('stick'), knob = stick.querySelector('i');
zone.addEventListener('pointerdown', (e) => {
  touch.id = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch (_) {} snd.init(); dropFocus();
  const r = zone.getBoundingClientRect();
  const sr = stick.getBoundingClientRect(); touch.cx = sr.left + sr.width / 2; touch.cy = sr.top + sr.height / 2; // fixed centre
  moveStick(e);
});
zone.addEventListener('pointermove', (e) => { if (e.pointerId === touch.id) moveStick(e); });
const endStick = () => { touch.id = null; touch.x = touch.y = 0; knob.style.transform = ''; };
zone.addEventListener('pointerup', endStick); zone.addEventListener('pointercancel', endStick);
function moveStick(e) {
  let dx = (e.clientX - touch.cx) / 64, dy = (e.clientY - touch.cy) / 64;
  const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
  touch.x = dx; touch.y = dy; knob.style.transform = `translate(${dx * 40}px,${dy * 40}px)`;
}
// touch aim: press a shot button and drag toward where the ball should go (right/left = side, up = deep).
// The aim stays until the shot is hit; a plain tap keeps the stick aim.
const touchAim = { id: null, sx: 0, sy: 0, on: false, ax: 0, az: 0 };
const SHOT_BTNS = ['A', 'B', 'Y', 'L'];
document.querySelectorAll('#pad button').forEach((b) => {
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); snd.init();
    try { b.setPointerCapture(e.pointerId); } catch (_) {}
    if (navigator.vibrate) try { navigator.vibrate(8); } catch (_) {}
    if (SHOT_BTNS.includes(b.dataset.b)) { touchAim.id = e.pointerId; touchAim.sx = e.clientX; touchAim.sy = e.clientY; }
    if (G.players[0] && !G.autoplay) pressButton(G.players[0], b.dataset.b);
  });
  b.addEventListener('pointermove', (e) => {
    if (e.pointerId !== touchAim.id) return;
    const dx = e.clientX - touchAim.sx, dy = e.clientY - touchAim.sy;
    if (!touchAim.on && Math.hypot(dx, dy) < 12) return;
    touchAim.on = true;
    touchAim.ax = clamp(dx / 70, -1, 1); touchAim.az = clamp(-dy / 70, -1, 1);
  });
  const up = (e) => { if (e.pointerId === touchAim.id) touchAim.id = null; };
  b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
});
function clearTouchAim() { touchAim.on = false; touchAim.ax = touchAim.az = 0; }

// touch: everywhere but the stick is one flick area. Where the finger goes down on the opponent's court is
// where the ball goes; it starts the swing (charging while held), and the flick on release picks the shot:
//   tap = flat (a smash on the star), up = topspin, fast up = lob, left/right = slice, down = drop;
//   left/right of the flick = side of the court, length of an upward flick = depth.
const FLICK_COL = { top: 'var(--top)', flat: 'var(--flat)', slice: 'var(--slice)', drop: '#46e0c2', lob: 'var(--lob)' };
const flick = { id: null, sx: 0, sy: 0, t0: 0, trail: [] };
// speed comes from the last ~0.1 s of the stroke, so resting the thumb first (to charge) does not slow the flick down
function flickSpeed(x, y, now) {
  const old = flick.trail.find((q) => now - q.t <= 110) || { x: flick.sx, y: flick.sy, t: flick.t0 };
  return Math.hypot(x - old.x, y - old.y) / Math.max(16, now - old.t);
}
function flickRead(dx, dy, v) {
  const d = Math.hypot(dx, dy);
  let type, az;
  if (d < 18) { type = 'flat'; az = 0.55; }
  else if (Math.abs(dx) > Math.abs(dy)) { type = 'slice'; az = 0.25; }
  else if (dy < 0) { type = v > 1.6 ? 'lob' : 'top'; az = clamp(-dy / 110 * 2 - 1, -0.6, 1); }
  else { type = 'drop'; az = -1; }
  return { type, ax: clamp(dx / 90, -1, 1), az };
}
function flickShow(e, r) {
  const dot = $('flickDot'), zr = $('flickZone').getBoundingClientRect();
  dot.style.left = (flick.sx - zr.left) + 'px'; dot.style.top = (flick.sy - zr.top) + 'px';
  dot.style.setProperty('--fc', FLICK_COL[r ? r.type : 'flat']);
  let bar = dot.querySelector('b'); if (!bar) { bar = document.createElement('b'); dot.appendChild(bar); }
  if (e) { const dx = e.clientX - flick.sx, dy = e.clientY - flick.sy; bar.style.width = Math.min(90, Math.hypot(dx, dy)) + 'px'; bar.style.left = '32px'; bar.style.transform = `translate(-32px,0) rotate(${Math.atan2(dy, dx)}rad)`; }
  else bar.style.width = '0px';
}
function setShot(p, type) { // the flick decides the shot after the thumb went down
  if (isGuest()) { N.guestAct(['st', type]); return; }
  applyShot(p, type);
}
function applyShot(p, type) {
  if (G.mode !== 'rally' || !ballIncomingTo(p)) return;
  if (!p.prep) pressButton(p, 'Y');
  if (!p.prep) return;
  p.prep.type = type === 'flat' && starReady(p) ? 'star' : type;
}
{
  const fz = $('flickZone'), dot = $('flickDot');
  fz.addEventListener('pointerdown', (e) => {
    e.preventDefault(); snd.init(); dropFocus();
    try { fz.setPointerCapture(e.pointerId); } catch (_) {}
    if (navigator.vibrate) try { navigator.vibrate(8); } catch (_) {}
    Object.assign(flick, { id: e.pointerId, sx: e.clientX, sy: e.clientY, t0: performance.now(), trail: [] });
    Object.assign(touchAim, { id: e.pointerId, sx: e.clientX, sy: e.clientY, on: false, ground: null });
    // the spot touched, projected onto the court, is the target (kept until the shot is hit)
    _ray.setFromCamera({ x: (e.clientX / innerWidth) * 2 - 1, y: -(e.clientY / innerHeight) * 2 + 1 }, camera);
    if (_ray.ray.intersectPlane(_plane, _hit)) { touchAim.ground = { x: _hit.x, z: _hit.z }; touchAim.on = true; }
    dot.classList.add('on'); flickShow(null, null);
    const p = G.players[0]; if (p && !G.autoplay) pressButton(p, 'Y'); // serve: toss / hit. rally: start the swing (a flat until the flick says otherwise)
  });
  fz.addEventListener('pointermove', (e) => {
    if (e.pointerId !== flick.id) return;
    const now = performance.now(); flick.trail.push({ x: e.clientX, y: e.clientY, t: now }); while (flick.trail.length > 12) flick.trail.shift();
    const dx = e.clientX - flick.sx, dy = e.clientY - flick.sy, r = flickRead(dx, dy, flickSpeed(e.clientX, e.clientY, now));
    flickShow(e, r);
  });
  const up = (e) => {
    if (e.pointerId !== flick.id) return;
    flick.id = null; touchAim.id = null; dot.classList.remove('on');
    const dx = e.clientX - flick.sx, dy = e.clientY - flick.sy, r = flickRead(dx, dy, flickSpeed(e.clientX, e.clientY, performance.now()));
    const p = G.players[0]; if (!p || G.autoplay || G.mode !== 'rally') return;
    setShot(p, r.type);
  };
  fz.addEventListener('pointerup', up); fz.addEventListener('pointercancel', (e) => { if (e.pointerId === flick.id) { flick.id = null; touchAim.id = null; dot.classList.remove('on'); } });
}
// the dragged aim as a point on the opponent's court (the human is always the near side)
function touchGround() {
  if (!touchAim.on) return null;
  const serve = G.mode === 'serve';
  const near = serve ? 2.4 : 2.0, far = serve ? COURT.SL - 0.4 : COURT.HL - 0.5;
  if (touchAim.ground) { // the touched spot, kept inside the opponent's court (a touch on your own side gives a short ball)
    const g = touchAim.ground;
    return { x: clamp(g.x, -(COURT.HW - 0.35), COURT.HW - 0.35), z: clamp(g.z, -far, -near) };
  }
  return { x: touchAim.ax * (COURT.HW - 0.35), z: -(near + (far - near) * (touchAim.az + 1) / 2) };
}

// gamepad (positional layout: right=A top, bottom=B slice, left=Y flat, top=X fever)
let padPrev = [];
function pollPad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const gp = pads && [...pads].find((p) => p);
  if (!gp) return null;
  const map = { 1: 'A', 0: 'B', 2: 'Y', 3: 'X', 4: 'L', 5: 'C' };
  gp.buttons.forEach((b, i) => {
    if (b.pressed && !padPrev[i]) {
      snd.init();
      if (i === 9) togglePause();
      else if (map[i] && G.players[0] && !G.autoplay) pressButton(G.players[0], map[i]);
    }
    padPrev[i] = b.pressed;
  });
  const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
  return Math.hypot(ax, ay) > 0.2 ? { x: ax, y: ay } : { x: 0, y: 0 };
}
let padAxis = { x: 0, y: 0 };

// touch screens: while the stick is not held, the player runs to the ball by itself (the stick always takes over)
const COARSE = matchMedia('(pointer:coarse)').matches;
function moveAssist() {
  if (!COARSE || touch.id !== null || padAxis.x || padAxis.y) return false;
  for (const k of ['KeyA', 'KeyD', 'KeyW', 'KeyS', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) if (keys.has(k)) return false;
  return true;
}
// human stick in screen terms: x right, y down. World: +x right, -z = toward net (up)
function humanDir() {
  let x = 0, y = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;
  x += touch.x + padAxis.x; y += touch.y + padAxis.y;
  const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
  return { x, y };
}

// ---------------- shot input ----------------
function ballIncomingTo(p) {
  const b = G.ball;
  return G.mode === 'rally' && !G.pointOver && b.alive && b.hitter !== -1 && b.team !== p.team;
}
function starReady(p) { return G.star && G.star.side === p.side && dist2(p.x, p.z, G.star.x, G.star.z) < 1.15; }

function pressButton(p, btn) {
  if (isGuest()) { if (p.idx === 0) N.guestAct(['b', btn]); return; }
  if (G.mode === 'serve') return serveButton(p, btn);
  if (G.mode !== 'rally') return;
  if (btn === 'C') { if (p.prep) { p.prep = null; } return; }
  if (btn === 'X') return tryFever(p);
  if (G.ball.carry && G.ball.carry.idx === p.idx) { wildRelease(p); return; }
  if (!ballIncomingTo(p)) return;
  const now = G.time;
  if (p.prep) {
    const dt = now - p.prep.keyT;
    if (dt < CFG.comboWindow && p.prep.combo < 1) {
      const last = p.prep.lastKey;
      if (last === btn) { if (btn !== 'L') p.prep.power = true; }
      else if (last === 'A' && btn === 'B') p.prep.type = 'lob';
      else if (last === 'B' && btn === 'A') p.prep.type = 'drop';
      p.prep.combo++; p.prep.lastKey = btn; p.prep.keyT = now;
      return;
    }
    if (btn === 'Y' && starReady(p)) p.prep.type = 'star';
    return;
  }
  const type = btn === 'Y' && starReady(p) ? 'star' : { A: 'top', B: 'slice', Y: 'flat', L: 'lob' }[btn];
  p.prep = { type, power: false, lastKey: btn, keyT: now, t0: now, charge: 0, combo: 0 };
}

function tryFever(p) { // the Fever button now fires the character's ぶっとび必殺技
  if (!useWild(p) && p.idx === 0) snd.ui('hover');
}

function serverPos(p, deuce) { return (deuce ? 1 : -1) * rightSign(p) * 0.9; }

function startPoint() {
  const s = G.score, deuce = L.isDeuceCourt(s);
  const server = serverOf(s.server), recv = receiverOf(1 - s.server, deuce);
  server.x = serverPos(server, deuce); server.z = server.side * (COURT.HL + 0.35);
  recv.x = (deuce ? 1 : -1) * rightSign(recv) * 2.5; recv.z = recv.side * (COURT.HL + 0.8);
  for (const p of G.players) if (p !== server && p !== recv) { // doubles: the partners wait on the other half
    const other = p.team === server.team ? server : recv;
    p.x = -Math.sign(other.x || 1) * COURT.HW * 0.55; p.z = p.side * (p.team === server.team ? COURT.SL - 1.4 : COURT.HL - 0.3);
  }
  for (const p of G.players) { p.vx = p.vz = 0; p.prep = null; p.feverArmed = false; p.dive = 0; p.stun = 0; p.swing = 0; p.speedBoost = 0; p.tauntBoost = false; p.ai.planFor = -1; p.ai.contact = null; }
  const b = G.ball;
  Object.assign(b, L.newBall());
  b.held = true; b.alive = true; b.hitter = -1;
  G.serve = { server: server.idx, recv: recv.idx, state: 'ready', t: 0, deuce, cpuHitAt: 0 };
  clearTouchAim();
  G.posEpoch = (G.posEpoch || 0) + 1;
  G.mode = 'serve'; G.pointOver = null; G.star = null; G.rally = 0; trailPts.length = 0; clearHissatsu(); wildPointReset(); for (const p of G.players) { if (p.stunFx) p.stunFx.stop(); if (p.chargeFx) p.chargeFx.stop(); p.stunFx = p.chargeFx = null; }
}

function serveButton(p, btn) {
  const sv = G.serve; if (!sv) return;
  if (p.idx !== sv.server) {
    if (btn !== 'X' && btn !== 'C' && sv.state === 'ready' && p.taunt <= 0) { p.taunt = 0.7; p.tauntBoost = true; }
    return;
  }
  if (!['A', 'B', 'Y', 'L'].includes(btn)) return;
  const b = G.ball;
  if (sv.state === 'ready') {
    sv.state = 'toss'; b.held = false; b.alive = true;
    b.p = { x: p.x + rightSign(p) * p.ch.hand * 0.25, y: 1.25, z: p.z }; b.v = { x: 0, y: 6.4, z: 0 }; b.acc = { x: 0, y: -L.G, z: 0 };
    b.e = 0.5; b.h = 0.6;
  } else if (sv.state === 'toss' && b.p.y > 1.7) {
    hitServe(p); // one serve for every button: only the timing matters
  }
}

function hitServe(p) {
  const b = G.ball, sv = G.serve, type = 'flat';
  const nice = Math.abs(b.v.y) < 1.5; // struck at the top of the toss -> a faster serve, nothing else changes
  const recvSide = -p.side, r = recvSide > 0 ? 1 : -1;
  const boxSign = (sv.deuce ? 1 : -1) * r;
  const aim = getAim(p, true);
  const centerX = boxSign * COURT.HW * 0.5;
  let tx = centerX + aim.x * 1.4;
  let tz = recvSide * (COURT.SL - 0.9 + aim.z * 0.35);
  if (aim.target) {
    const lo = boxSign > 0 ? 0.35 : -(COURT.HW - 0.35), hi = boxSign > 0 ? COURT.HW - 0.35 : -0.35;
    tx = clamp(aim.target.x, lo, hi);
    tz = recvSide * clamp(aim.target.z * recvSide, 2.2, COURT.SL - 0.3);
  }
  const err = 0.3 / p.ch.control * (isCpu(p) && p.idx !== 0 ? DIFF[CFG.difficulty].err * 0.8 : 1);
  tx += R.gauss() * err; tz += R.gauss() * err * 0.8;
  const spMul = p.ch.power * (nice ? 1.12 : 0.88);
  const sol = L.solveShot(b.p, { x: tx, z: tz }, { type, speedMul: spMul, curveDir: 0, curveMul: 0, magnusMul: 1, netMul: 0.45 });
  launch(b, p, type, sol, true);
  if (p.idx === 0) clearTouchAim();
  p.swing = 0.32; p.swingFore = true; p.jump = 0.25;
  sv.state = 'hit';
  G.mode = 'rally';
  if (nice) { burst(b.p.x, b.p.y, b.p.z, 0xffffff, 10, 4, 0.35, 0); trailMat.color.setHex(0xffffff); playFx('sparkle_gold', { x: b.p.x, y: b.p.y, z: b.p.z, size: 1.4 }); calloutMine(p, 'ナイス!', '', 520); }
  snd.hit(type, nice ? 0.6 : 0.2);
}

function launch(b, p, type, sol, serve) {
  const sf = SURFACES[CFG.surface];
  const s = SHOTS[type === 'star' ? 'flat' : type];
  b.v = sol.v; b.acc = sol.acc; b.type = type;
  b.e = s.e * sf.e; b.h = s.h * sf.h;
  b.hitter = p.idx; b.team = p.team; b.bounces = 0; b.serve = !!serve; b.netted = false; b.held = false; b.alive = true;
  b.bodyHit = false; b.twisted = false; b.special = null; b.wild = null; b.carry = null; b.push = false; b.heavy = false;
  G.hitId++;
  G.stats.hits++;
  trailMat.color.setHex(b.fever ? RACKETS[b.fever.kind].color : s.color);
  if (!serve) planStar();
}

// ---------------- aiming ----------------
const _ray = new THREE.Raycaster(), _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), _hit = new THREE.Vector3();
function mouseAimActive() { return mouse.inside && performance.now() - mouse.last < 6000 && !matchMedia('(pointer:coarse)').matches; }
// ground point under the cursor (world), or null
function mouseGround() {
  _ray.setFromCamera({ x: mouse.nx, y: mouse.ny }, camera);
  return _ray.ray.intersectPlane(_plane, _hit) ? { x: _hit.x, z: _hit.z } : null;
}
// ground point the human is aiming at: mouse on PC, button drag on touch
function aimGround() {
  if (mouseAimActive()) return mouseGround();
  return touchGround();
}
function getAim(p, serve) {
  if (isRemote(p)) return remoteAim(p);
  if (p.idx === 0 && !G.autoplay) {
    const g = aimGround();
    if (g) return { x: 0, z: 0, held: true, target: g };
  }
  if (p.idx === 0 && !G.autoplay) {
    const d = humanDir();
    // screen right = world +x for the near player; stick up = deeper
    return { x: d.x, z: -d.y, held: Math.abs(d.x) > 0.2 || Math.abs(d.y) > 0.2 };
  }
  if (!p.ai.aim) p.ai.aim = aiAim(p, serve);
  return p.ai.aim;
}
function aiAim(p, serve) {
  const opp = nearestOpp(p);
  if (serve) return { x: R.range(-1, 1), z: R.range(-0.4, 1), held: true };
  // world x of target: away from opponent
  const away = opp.x > 0.4 ? -1 : opp.x < -0.4 ? 1 : (R() < 0.5 ? -1 : 1);
  return { x: away * R.range(0.35, 1), z: R.range(-0.4, 1), held: true };
}

// ---------------- hitting ----------------
function tryHit(p) {
  const b = G.ball;
  if (!b.alive || b.held || b.team === p.team || b.hitter === -1 || G.pointOver) return false;
  if (!p.prep || p.stun > 0 || p.dive > 0) return false;
  if (b.serve && b.bounces === 0) return false;
  if (b.bounces >= 2) return false;
  if (b.p.z * p.side < -0.15) return false;
  const shrink = p.shrink > 0 ? 0.65 : 1;
  const reach = p.ch.reach * shrink * reachMul(p) * (isCpu(p) ? DIFF[CFG.difficulty].reach : 1);
  const yMax = (p.prep.type === 'star' ? 3.2 : 2.35) * (shrink < 1 ? 0.8 : 1) + yMaxAdd(p);
  if (b.p.y > yMax) return false;
  const dx = b.p.x - p.x, dz = b.p.z - p.z, dh = Math.hypot(dx, dz);
  const arrived = (b.p.z - p.z) * p.side >= -0.45;
  if (!arrived) return false;
  if (dh < reach) { doHit(p, dh, false); return true; }
  const diveX = CFG.diveExtra + (p.ch.trait === 'tongue' ? 1.3 : p.ch.trait === 'slide' ? 0.8 : 0);
  if (p.giant <= 0 && dh < reach + diveX && b.p.y < 1.9) { doHit(p, dh, true); return true; }
  return false;
}

function doHit(p, dh, dive) {
  const b = G.ball, opp = nearestOpp(p), prep = p.prep;
  let type = prep.type;
  const fever = false; // the old Fever ball is replaced by the ぶっとび必殺技 (wild.js)
  const isAI = isCpu(p);
  const pushIn = b.push && b.team !== p.team, heavyBall = b.heavy && b.team !== p.team;
  const recvSide = -p.side;
  const aim = getAim(p);
  const heavyIn = b.special && b.special.id === 'heavy' && b.team !== p.team;
  // fore/back: ball on player's racket-hand side?
  p.swingFore = (b.p.x - p.x) * rightSign(p) * p.ch.hand >= 0;
  // counter a shot-type fever by volleying it
  if (b.fever && b.bounces === 0 && RACKETS[b.fever.kind].kind === 'shot') {
    b.fever.owner = p.idx; G.stats.counters++;
    callout('カウンター!', '', 800, RACKETS[b.fever.kind].color);
    snd.wild(b.fever.kind);
  } else if (b.fever) b.fever = null;
  if (type === 'star' && b.p.y < 1.5) type = 'flat';
  // quality: ideal contact ~0.7m to the side, waist height
  const q = clamp(1 - Math.abs(dh - 0.55) / (p.ch.reach + 0.15) - Math.max(0, b.p.y - 1.7) * 0.25 - Math.max(0, 0.35 - b.p.y) * 0.8, 0, 1);
  const c = dive ? 0 : G.forceSpecial && !fever && type !== 'star' ? 1 : prep.charge;
  // target
  let fx = aim.held ? aim.x : (opp.x > 0.3 ? -0.55 : opp.x < -0.3 ? 0.55 : (R() < 0.5 ? -0.5 : 0.5));
  let depthBase = { top: COURT.HL - 2.2, flat: COURT.HL - 2.0, slice: COURT.HL - 2.6, lob: COURT.HL - 1.4, drop: 2.3, star: COURT.HL - 3.2 }[type];
  if (fever) depthBase = COURT.HL - 2.6;
  let depth = depthBase + (type === 'drop' ? aim.z * 0.6 : aim.z * 1.4);
  let tx = fx * (COURT.HW - 0.5);
  let tz = recvSide * clamp(depth, 1.4, COURT.HL - 0.45);
  if (aim.target) {
    tx = clamp(aim.target.x, -(COURT.HW - 0.35), COURT.HW - 0.35);
    let d = clamp(aim.target.z * recvSide, 1.4, COURT.HL - 0.4);
    if (type === 'drop') d = Math.min(d, 3.4);
    if (type === 'lob') d = Math.max(d, COURT.HL - 3.5);
    tz = recvSide * d;
  }
  const diff = DIFF[CFG.difficulty];
  let err = SHOTS[type === 'star' ? 'flat' : type].err * (1.25 - q * 0.75) * (1 - 0.55 * c) / p.ch.control;
  if (prep.power) err *= 1.7;
  if (dive) err *= p.ch.trait === 'ambi' ? 1.2 : 2.2;
  if (heavyBall) err *= 1.35;
  if (p.exhausted) err *= 1.3;
  if (isAI) err *= diff.err;
  if (fever) err *= 0.35;
  if (type === 'star') err *= 0.6;
  tx += R.gauss() * err; tz += R.gauss() * err * 1.15;
  // speed
  let speedMul = p.ch.power * (1 + 0.3 * c) * (prep.power ? 1.17 : 1) * (dive ? 0.6 : 1) * (p.exhausted ? 0.9 : 1) * (p.tauntBoost ? 1.06 : 1) * (p.shrink > 0 ? 0.85 : 1);
  if (type === 'star') speedMul *= 1.3;
  speedMul *= powerMul(p);
  if (p.ch.trait === 'boxer' && type === 'flat') speedMul *= 1.15;
  if (heavyIn) speedMul *= 0.82;
  const shotType = type === 'star' ? 'flat' : dive ? (type === 'drop' ? 'drop' : 'lob') : type;
  const curveDir = prep.curve || Math.sign(tx - b.p.x) || 1;
  if (prep.curve && shotType === 'slice') G.stats.curved++;
  const sol = L.solveShot(b.p, { x: tx, z: tz }, {
    type: shotType, speedMul, curveDir, curveMul: p.ch.spin * (prep.power ? 1.3 : 1), magnusMul: (shotType === 'top' ? p.ch.spin : 1) * (prep.power ? 1.3 : 1),
    netMul: fever || type === 'star' ? 0.4 : 1, flightMul: dive ? 1.15 : 1,
  });
  const wildShot = !!p.wArm && WILD[p.charId].kind === 'shot' && !dive;
  const special = !wildShot && !dive && c >= 0.97 && type !== 'star' ? makeSpecial(p, b, sol, tx) : null;
  if (fever) {
    const rk = RACKETS[p.racketId];
    p.fv = Math.max(0, p.fv - 1); p.feverArmed = false; G.stats.fevers++;
    if (rk.kind === 'boost') { for (const o of oppsOf(p.team)) { o.shrink = 8; burst(o.x, 1, o.z, rk.color, 26, 5, 0.8, 4); } callout('ちぢめ!', '', 700, rk.color); }
    else b.fever = { kind: p.racketId, owner: p.idx };
    snd.wild(p.racketId);
    burst(b.p.x, b.p.y, b.p.z, rk.color, 30, 7, 0.7, 2, 1.4);
  }
  launch(b, p, shotType === 'flat' && type === 'star' ? 'star' : shotType, sol, false);
  if (wildShot) wildOnHit(p, b, { x: tx, z: tz }, shotType);
  b.push = p.ch.trait === 'push' && (prep.power || c > 0.8);
  b.heavy = p.ch.trait === 'heavy';
  if (pushIn) { p.stun = Math.max(p.stun, p.ch.trait === 'tough' ? 0.1 : 0.28); p.vz = p.side * 4; if (isRemote(p)) cap('kb', p.idx, 0, 0, 0, p.vz); burst(p.x, 1, p.z, 0x8a5a3b, 8, 3, 0.4, 6); }
  if (special) {
    b.special = special; G.stats.specials++;
    const fast = G.autoplay && G.simSpeed > 1;
    const mv = fireMove(p.ch.sp.id, p, b, { quiet: true }); // full-charge balls: aura and ball effects, no cut-in (the cut-in is for the ぶっとび必殺技)
    trailMat.color.setHex(mv ? mv.color : 0xffffff);
    burst(b.p.x, b.p.y, b.p.z, 0xffffff, 22, 6, 0.6, 1, 1.2);
    if (!fast) { G.slowT = Math.max(G.slowT, 0.55); snd.special(special.id); }
  }
  if (heavyIn) { // 大地割り: the receiver is driven back and staggers
    p.stun = Math.max(p.stun, 0.55); p.z += p.side * 0.9; p.vz = p.side * 3; heavyReturnFx(p); if (isRemote(p)) cap('kb', p.idx, 0, p.side * 0.9, 0, p.vz);
    G.shake = Math.max(G.shake, 0.22); burst(p.x, 1, p.z, 0x8a5a3b, 10, 3, 0.4, 6);
  }
  if (wildShot) trailMat.color.setHex(WILD[p.charId].color);
  // FV gain from rallying (2nd stock fills slower)
  if (!wildShot) p.fv = Math.min(2, p.fv + (p.fv < 1 ? CFG.fvFill1 : CFG.fvFill2) * (1 + c * 0.6) * (type === 'star' ? 1.5 : 1));
  // stats / feel
  G.rally++;
  if (prep.power) G.stats.powerShots++;
  if (c > 0.6) G.stats.charged++;
  if (type === 'lob') G.stats.lobs++;
  if (type === 'drop') G.stats.drops++;
  if (type === 'star') { G.stats.stars++; G.star = null; p.jump = 0.5; callout('スター!', '', 600, 0xffd23f); }
  if (dive) {
    G.stats.dives++; p.dive = p.ch.trait === 'cat' ? 0.55 : p.ch.trait === 'tongue' ? 0.5 : 0.95; snd.dive(panX(p.x)); playFx('dust_landing', { x: p.x, z: p.z, size: 1.6 });
    const dir = Math.sign(b.p.x - p.x) || 1;
    p.diveVX = (b.p.x - p.x) / Math.max(0.3, dh) * 6.5; p.diveVZ = (b.p.z - p.z) / Math.max(0.3, dh) * 3;
    if (p.ch.trait === 'slide') { p.diveVX *= 1.5; p.diveVZ *= 1.5; }
    if (p.ch.trait === 'tongue') { p.diveVX = p.diveVZ = 0; burst(b.p.x, b.p.y, b.p.z, 0xff7aa8, 10, 2, 0.3, 2); }
    p.diveDir = dir;
  }
  p.swing = 0.3; p.prep = null; p.tauntBoost = false; p.ai.aim = null; if (p.idx === 0) clearTouchAim();
  snd.swing(c, panX(p.x));
  burst(b.p.x, b.p.y, b.p.z, SHOTS[shotType].color, 8 + Math.round(c * 10), 3 + c * 3, 0.35, 2);
  const punch = fever || type === 'star' || special ? 1 : prep.power ? 0.8 : c;
  impact(b.p.x, b.p.y, b.p.z, fever ? RACKETS[p.racketId].color : SHOTS[shotType].color, punch);
  if (punch > 0.6) playFx('hit_orange', { x: b.p.x, y: b.p.y, z: b.p.z, size: 1.1 + punch * 0.9 });
  G.hitstop = Math.max(G.hitstop, special ? 0.16 : punch > 0.75 ? 0.075 : punch > 0.4 ? 0.035 : 0); // a short freeze sells a strong hit
  if (punch > 0.75) G.shake = Math.max(G.shake, 0.09 + punch * 0.06);
  snd.hit(type === 'star' ? 'star' : shotType, c, panX(b.p.x));
  if ((p.idx === 0 && !G.autoplay) || isRemote(p)) {
    if (q > 0.82 && !dive && c > 0.5) calloutMine(p, 'ナイス!', '', 420);
  }
  // thunder-shot victims are shocked after they hit? (handled by bounce strike)
}

// ---------------- character special balls (full-charge shot) ----------------
function makeSpecial(p, b, sol, tx) {
  const id = spBase(p.ch.sp.id);
  if (id === 'late') {
    // sharp late curve after the ball crosses the net; launch is compensated so it still lands on target
    const a = (tx >= 0 ? 1 : -1) * 8;
    const tn = Math.max(0, -b.p.z / sol.v.z);
    const rest = Math.max(0, sol.T - tn);
    sol.v.x -= (0.5 * a * rest * rest) / sol.T;
    return { id, a, armed: false };
  }
  if (id === 'wobble') return { id, A: 0.85, T: sol.T, t: 0, k: 2 };
  return { id }; // hop / skid / stop / heavy act on the first bounce
}
function specialStep(b, dt) {
  const sp = b.special;
  if (!sp || b.bounces > 0) return;
  if (sp.id === 'late' && !sp.armed && b.p.z * teamSide(b.team) < 0) {
    sp.armed = true; b.acc.x += sp.a;
    for (const q of oppsOf(b.team)) q.ai.planFor = -1;
  } else if (sp.id === 'wobble' && sp.t < sp.T) {
    const d = (t) => sp.A * Math.sin((2 * Math.PI * sp.k * Math.min(t, sp.T)) / sp.T);
    const t0 = sp.t; sp.t += dt;
    b.p.x += d(sp.t) - d(t0);
  }
}
function specialBounce(b) {
  const sp = b.special;
  if (!sp || b.bounces !== 0) return;
  if (sp.id === 'hop') { // 月面ツイスト: kicks up high and veers toward the receiver's body
    const recv = G.players[b.hitter] ? nearestOpp(G.players[b.hitter], b.p.x, b.p.z) : null;
    b.v.y = Math.max(b.v.y * 1.75, 5.8); b.v.z *= 1.05;
    if (recv) b.v.x += clamp(recv.x - b.p.x, -1, 1) * 2.6;
  }
  else if (sp.id === 'skid') { b.v.y *= 0.3; b.v.x *= 1.1; b.v.z *= 1.18; }
  else if (sp.id === 'stop') { b.v.x *= 0.2; b.v.z *= -0.26; b.v.y = clamp(b.v.y * 0.45, 1.8, 2.5); } // もどり甲羅: backspin rolls it toward the net
  else if (sp.id === 'heavy') { b.v.y *= 0.62; cheerT = 0.6; }
  if (sp.id !== 'heavy') sp.done = true;
}

// ---------------- star placement ----------------
function planStar() {
  const b = G.ball, recvSide = -teamSide(b.team);
  const samples = L.predict(b, 3.5);
  let apex = 0; for (const s of samples) apex = Math.max(apex, s.y);
  if (b.type !== 'lob' && apex < 3.6) { G.star = null; return; }
  // point where ball descends through ~2.4m on the receiver side
  for (let i = 1; i < samples.length; i++) {
    const s = samples[i], pr = samples[i - 1];
    if (s.z * recvSide > 1.5 && s.y < pr.y && s.y < 2.6 && s.y > 1.9 && s.bounces <= 1 && Math.abs(s.x) < COURT.HW + 1.5) {
      G.star = { x: s.x, z: s.z, side: recvSide, t: 0 }; return;
    }
  }
  G.star = null;
}

// ---------------- fever effects ----------------
function damage(p, amt) {
  if (amt <= 0) return;
  p.hp = Math.max(0, p.hp - amt);
  burst(p.x, 1.2, p.z, 0xff4040, 8, 3, 0.4, 6);
  if (p.hp <= 0 && !p.exhausted) { p.exhausted = true; callout('ヘトヘト…', '', 700, 0x9fb0d0); }
}
const hazardGroup = new THREE.Group(); scene.add(hazardGroup);
function clearHazards() { cap('hc'); G.hazards = []; while (hazardGroup.children.length) hazardGroup.remove(hazardGroup.children[0]); }
function addHazard(h) {
  if (G.hazards.length > 18) { const old = G.hazards.shift(); hazardGroup.remove(old.mesh); }
  G.hazards.push(h); hazardGroup.add(h.mesh); G.stats.hazardsSpawned++;
}
// host: fever effects get a seed so the guest can rebuild the same hazards (mirrored)
let FR = R;
function feverAt(fv, x, z) {
  const seed = (R() * 1e9) | 0; cap('fv', fv.kind, x, z, seed);
  const c = CAP; CAP = false; FR = L.rng(seed); triggerFever(fv, x, z); FR = R; CAP = c;
}
function triggerFever(fv, x, z) {
  const flip = G.netFlip ? Math.PI : 0, sgn = G.netFlip ? -1 : 1; // a guest on the far team sees the court turned round
  const rk = RACKETS[fv.kind], victimSide = z >= 0 ? 1 : -1;
  // area damage where the ball lands
  for (const p of G.players) {
    const d = dist2(p.x, p.z, x, z);
    if (d < 1.7 && !isGuest()) { damage(p, CFG.feverDamage); p.stun = Math.max(p.stun, 0.45); }
  }
  burst(x, 0.3, z, rk.color, 40, 7, 0.9, 6, 1.5);
  cheerT = 1.2;
  const side = victimSide;
  if (fv.kind === 'flame') {
    for (let i = 0; i < 5; i++) {
      const a = FR() * Math.PI * 2 + flip, r = 0.6 + FR() * 2.2;
      const hx = clamp(x + Math.cos(a) * r, -COURT.HW - 2, COURT.HW + 2), hz = clamp(z + Math.sin(a) * r, side > 0 ? 0.6 : -COURT.HL - 3, side > 0 ? COURT.HL + 3 : -0.6);
      const mesh = new THREE.Group(); mesh.position.set(hx, 0, hz);
      for (let k = 0; k < 3; k++) {
        const f = new THREE.Mesh(new THREE.ConeGeometry(0.22 - k * 0.04, 0.7 - k * 0.15, 5), basic([0xff4a1a, 0xff9a1a, 0xffe14a][k], { transparent: true, opacity: 0.9 }));
        f.position.y = 0.32 - k * 0.04; mesh.add(f);
      }
      const base = new THREE.Mesh(new THREE.CircleGeometry(0.6, 12), basic(0x3a1a10, { transparent: true, opacity: 0.6, depthWrite: false }));
      base.rotation.x = -Math.PI / 2; base.position.y = 0.01; mesh.add(base);
      addHazard({ kind: 'fire', x: hx, z: hz, r: 0.6, mesh }); playFx('fire_pillar', { x: hx, z: hz, size: 2.2, speed: 0.9 + FR() * 0.3 });
    }
  } else if (fv.kind === 'ice') {
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(2.4, 7), new THREE.MeshStandardMaterial({ color: 0xbff4ff, transparent: true, opacity: 0.72, roughness: 0.05, metalness: 0.2, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(x, 0.012, z);
    addHazard({ kind: 'ice', x, z, r: 2.4, mesh });
    burst(x, 0.2, z, 0xffffff, 20, 4, 0.8, 8); playFx('ice_burst', { x, y: 0.5, z, size: 3.2 });
  } else if (fv.kind === 'thunder') {
    playFx('lightning', { x, z, size: 6 });
    for (const p of G.players) {
      if (dist2(p.x, p.z, x, z) < 2.8 && !isGuest()) { p.stun = Math.max(p.stun, 1.25); damage(p, 12); snd.shock(); }
    }
    const pts = []; let px = x, pz = z;
    for (let y = 14; y >= 0; y -= 1.4) { pts.push(new THREE.Vector3(px, y, pz)); px = x + (FR() - 0.5) * 1.2; pz = z + (FR() - 0.5) * 1.2; }
    pts.push(new THREE.Vector3(x, 0, z));
    const bolt = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xfff7a0 }));
    addHazard({ kind: 'bolt', x, z, r: 0, mesh: bolt, life: 0.35 });
  } else if (fv.kind === 'twister') {
    const mesh = new THREE.Group(); mesh.position.set(x, 0, z);
    for (let k = 0; k < 6; k++) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(0.25 + k * 0.12, 0.05, 4, 12), basic(k % 2 ? 0xffffff : 0x7dffb0, { transparent: true, opacity: 0.55 }));
      t.rotation.x = Math.PI / 2; t.position.y = 0.2 + k * 0.38; mesh.add(t);
    }
    mesh.children.forEach((c) => { c.visible = false; }); playFx('tornado_loop', { parent: mesh, size: 3.4, life: 9 });
    addHazard({ kind: 'twister', x, z, r: 0.95, mesh, life: 9, vx: sgn * (FR() < 0.5 ? -1 : 1) * 2.2, vz: sgn * (FR() - 0.5) * 2, side });
  } else if (fv.kind === 'mud') {
    for (let i = 0; i < 3; i++) {
      const a = FR() * Math.PI * 2 + flip, r = i === 0 ? 0 : 1.5 + FR() * 1.2;
      const hx = x + Math.cos(a) * r, hz = clamp(z + Math.sin(a) * r, side > 0 ? 0.8 : -COURT.HL - 2, side > 0 ? COURT.HL + 2 : -0.8);
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(1.05, 9), mat(0x5a3a1e, { transparent: true, opacity: 0.88, depthWrite: false }));
      mesh.rotation.x = -Math.PI / 2; mesh.position.set(hx, 0.011 + i * 0.001, hz);
      addHazard({ kind: 'mud', x: hx, z: hz, r: 1.05, mesh });
    }
    burst(x, 0.2, z, 0x6a4a2a, 24, 5, 0.7, 10); playFx('smoke', { x, y: 0.6, z, size: 2.6, color: 0x8a6a40 });
  }
}
function updateHazards(dt) {
  const b = G.ball;
  for (let i = G.hazards.length - 1; i >= 0; i--) {
    const h = G.hazards[i];
    if (h.life !== undefined) {
      h.life -= dt;
      if (h.life <= 0) { hazardGroup.remove(h.mesh); G.hazards.splice(i, 1); continue; }
    }
    if (h.kind === 'fire') h.mesh.children.forEach((f, k) => { if (k < 3) f.scale.y = 0.8 + Math.sin(G.time * 18 + k + h.x) * 0.25; });
    if (h.kind === 'bolt') h.mesh.material.opacity = h.life / 0.35;
    if (h.kind === 'twister') {
      h.x += h.vx * dt; h.z += h.vz * dt;
      if (Math.abs(h.x) > COURT.HW + 1) h.vx = -h.vx;
      const zz = h.z * h.side; if (zz < 1 || zz > COURT.HL + 1) h.vz = -h.vz;
      h.mesh.position.set(h.x, 0, h.z); h.mesh.rotation.y += dt * 9;
      // push players & deflect ball
      for (const p of G.players) {
        const d = dist2(p.x, p.z, h.x, h.z);
        if (d < h.r + 0.4) { const nx = (p.x - h.x) / (d || 1), nz = (p.z - h.z) / (d || 1); p.vx += nx * 22 * dt + -nz * 14 * dt; p.vz += nz * 22 * dt + nx * 14 * dt; if (p.hazardCD <= 0 && !isGuest()) { damage(p, 5); p.hazardCD = 1.2; } }
      }
      if (!isGuest() && b.alive && !b.held && !b.twisted && dist2(b.p.x, b.p.z, h.x, h.z) < h.r + 0.3 && b.p.y < 3.5) { b.twisted = true; b.v.x += (R() < 0.5 ? -1 : 1) * R.range(3, 6); burst(b.p.x, b.p.y, b.p.z, 0x7dffb0, 10, 3, 0.4, 0); }
    }
  }
}

// ---------------- player update ----------------
function playerHazards(p, dt) {
  p.onIce = false; p.inMud = false;
  for (const h of G.hazards) {
    const d = dist2(p.x, p.z, h.x, h.z);
    if (d > h.r + 0.25) continue;
    if (h.kind === 'ice') p.onIce = true;
    else if (h.kind === 'mud') p.inMud = true;
    else if (h.kind === 'fire' && p.hazardCD <= 0) {
      if (!isGuest()) damage(p, 8);
      p.stun = Math.max(p.stun, 0.55); p.hazardCD = 1.1;
      const nx = (p.x - h.x) / (d || 1), nz = (p.z - h.z) / (d || 1); p.vx = nx * 6; p.vz = nz * 6; if (isRemote(p)) cap('kb', p.idx, 0, 0, p.vx, p.vz);
      if (!isGuest()) { burst(p.x, 0.5, p.z, 0xff7a1a, 12, 4, 0.5, 6); snd.shock(); }
    }
  }
}

function movePlayer(p, dir, dt) {
  const isAI = isCpu(p);
  let speed = p.ch.speed * (isAI ? DIFF[CFG.difficulty].speed : 1);
  if (p.prep) speed *= p.feverArmed ? 0.75 : CFG.chargeMoveMul + 0.25 * (1 - p.prep.charge);
  if (p.exhausted) speed *= 0.65;
  if (p.shrink > 0) speed *= 0.85;
  if (p.inMud) speed *= 0.55;
  if (p.speedBoost > 0) speed *= 1.6;
  speed *= moveMul(p);
  let tvx = dir.x * speed * p.ch.lat, tvz = dir.z * speed * p.ch.fb;
  if (p.stun > 0 || p.dive > 0 || p.taunt > 0) { tvx = 0; tvz = 0; }
  if (p.dive > 0) { p.vx = p.diveVX * Math.max(0, p.dive - 0.45) * 2; p.vz = p.diveVZ * Math.max(0, p.dive - 0.45) * 2; }
  else {
    const accel = p.onIce || p.iceT > 0 ? 3.2 : 48;
    const ax = clamp(tvx - p.vx, -accel * dt, accel * dt), az = clamp(tvz - p.vz, -accel * dt, accel * dt);
    p.vx += ax; p.vz += az;
  }
  p.x += p.vx * dt; p.z += p.vz * dt;
  // bounds: own half, behind/around court
  const minZ = 0.55, maxZ = COURT.HL + 5.5;
  const zz = clamp(p.z * p.side, minZ, maxZ); p.z = zz * p.side;
  p.x = clamp(p.x, -COURT.HW - 4.6, COURT.HW + 4.6);
  if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) { G.stats.nan++; p.x = 0; p.z = p.side * COURT.HL; p.vx = p.vz = 0; }
}

// ---------------- AI ----------------
function aiPlan(p) {
  const b = aiBall(p), diff = DIFF[CFG.difficulty];
  const samples = L.predict(b, 3.6);
  const t0 = G.time;
  const reach = p.ch.reach * (p.shrink > 0 ? 0.65 : 1) * diff.reach * reachMul(p);
  let speed = p.ch.speed * diff.speed * (p.exhausted ? 0.65 : 1) * (p.shrink > 0 ? 0.85 : 1) * moveMul(p);
  const wantCounter = b.fever && RACKETS[b.fever.kind].kind === 'shot' && R() < diff.counter;
  const handOff = rightSign(p) * p.ch.hand * 0.62;
  let best = null, fallback = null;
  for (const s of samples) {
    if (s.net) break;
    if (s.z * p.side < 0.4) continue;
    if (s.bounces >= 2) break;
    if (b.serve && s.bounces === 0) continue;
    const yMax = (G.star && G.star.side === p.side ? 3.2 : 2.4) + yMaxAdd(p);
    if (s.y < 0.3 || s.y > yMax) continue;
    const sx = s.x - handOff, sz = s.z + p.side * 0.15;
    const tReach = dist2(p.x, p.z, sx, sz) / (speed * 0.82) + 0.08;
    const cand = { x: s.x, y: s.y, z: s.z, t: s.t, sx, sz, bounces: s.bounces };
    if (!fallback || dist2(p.x, p.z, sx, sz) - s.t * speed < dist2(p.x, p.z, fallback.sx, fallback.sz) - fallback.t * speed) fallback = cand;
    if (tReach > s.t) continue;
    if (G.star && G.star.side === p.side && s.bounces === 0 && s.y > 1.7 && dist2(s.x, s.z, G.star.x, G.star.z) < 0.9) { best = cand; break; }
    if (wantCounter && s.bounces === 0) { best = cand; break; }
    if (s.bounces === 1 && s.y < 1.45) { best = cand; break; }
    if (!best) best = cand;
  }
  const c = best || fallback;
  if (!c) { p.ai.contact = null; p.ai.target = { x: 0, z: p.side * COURT.HL }; return; }
  const pe = diff.posErr;
  p.ai.contact = { x: c.x, y: c.y, z: c.z, at: t0 + c.t };
  p.ai.target = { x: c.sx + R.gauss() * pe * 0.5, z: c.sz + R.gauss() * pe * 0.4 };
  if (G.star && G.star.side === p.side && c.bounces === 0 && c.y > 1.7) p.ai.target = { x: G.star.x, z: G.star.z };
  p.ai.reserveAt = t0 + Math.max(0, c.t - R.range(0.25, 0.9));
  p.ai.counter = wantCounter && c.bounces === 0;
}

function aiChooseShot(p) {
  const opp = nearestOpp(p), b = G.ball, c = p.ai.contact;
  const oppDepth = opp.z * opp.side, myDepth = p.z * p.side;
  let type, btn;
  if (starReady(p) && c && c.y > 1.6) type = 'star';
  else if ((oppDepth < 4.5 && R() < 0.5) || R() < 0.08) type = 'lob';
  else if (oppDepth > COURT.HL - 0.5 && myDepth < COURT.HL - 2 && R() < 0.3) type = 'drop';
  else { const r = R(); type = r < 0.45 ? 'top' : r < 0.72 ? 'slice' : 'flat'; }
  p.prep = { type, power: R() < 0.22 && type !== 'lob' && type !== 'drop', lastKey: 'A', keyT: G.time, t0: G.time, charge: 0, combo: 1 };
  p.ai.aim = aiAim(p);
  if (p.ai.feverDecided !== G.hitId) { p.ai.feverDecided = G.hitId; aiWild(p, 'shot'); }
}

// doubles: of two team-mates the one whose half the ball comes down in goes for it (decided once per shot)
function isChaser(p) {
  const b = G.ball, mates = teamOf(p.team); if (mates.length < 2) return true;
  if (!G.cover || G.cover.hit !== G.hitId || G.cover.team !== p.team) {
    let cx = b.p.x;
    for (const s of L.predict(b, 3)) if (s.z * p.side > 0.4 && s.y < 2.4 && s.bounces <= 1) { cx = s.x; break; }
    const right = cx * rightSign(p) >= 0; // right half = slot 0
    let who = mates.find((q) => q.slot === (right ? 0 : 1));
    if (!who || who.stun > 0.3) who = mates.find((q) => q !== who) || who;
    G.cover = { hit: G.hitId, team: p.team, idx: who.idx };
  }
  return G.cover.idx === p.idx;
}
function aiDir(p) {
  const b = G.ball;
  if (G.mode === 'serve') {
    return { x: 0, z: 0 };
  }
  const incoming = b.alive && !b.held && b.hitter !== -1 && b.team !== p.team && !G.pointOver;
  const cpu = isCpu(p); // false when the touch move-assist borrows this for the human: it only steers, never swings or fires moves
  if (cpu && G.mode === 'rally' && !G.pointOver && p.ai.wildFor !== G.hitId && b.hitter !== -1) { p.ai.wildFor = G.hitId; aiWild(p, incoming ? 'incoming' : 'sent'); }
  let tx, tz;
  if (b.carry && b.carry.idx === p.idx) { // holding the ball: the kangaroo hops to the net, the frog stands
    if (p.charId === 'pokke') { tx = clamp(p.x * 0.5, -2, 2); tz = p.side * 2.4; } else { tx = p.x; tz = p.z; }
  } else if (incoming && G.extras && isDoubles() && !isChaser(p) && G.extras.some((x) => x.alive)) { // 八本腕: the partner takes an extra ball
    const x = G.extras.filter((q) => q.alive).sort((a, c) => dist2(p.x, p.z, a.p.x, a.p.z) - dist2(p.x, p.z, c.p.x, c.p.z))[0];
    const pr = L.predict(x, 2.5).find((q) => q.y < 1.2 && q.z * p.side > 0.5) || { x: x.p.x, z: x.p.z };
    tx = pr.x; tz = pr.z;
  } else if (incoming && isDoubles() && !isChaser(p)) { tx = homeX(p); tz = p.side * (COURT.HL - 0.3); } // the partner's ball: hold your half
  else if (incoming) {
    if (p.ai.planFor !== G.hitId) {
      if (!p.ai.reactUntil) p.ai.reactUntil = G.time + (cpu ? DIFF[CFG.difficulty].react * R.range(0.7, 1.3) : 0.05);
      if (G.time >= p.ai.reactUntil) { aiPlan(p); p.ai.planFor = G.hitId; p.ai.reactUntil = 0; p.ai.bouncePlanned = b.bounces; }
    } else if (p.ai.bouncePlanned !== b.bounces && b.bounces === 1) { aiPlan(p); p.ai.bouncePlanned = 1; }
    if (p.ai.target && p.ai.planFor === G.hitId) {
      tx = p.ai.target.x; tz = p.ai.target.z;
      if (cpu && !p.prep && G.time >= p.ai.reserveAt) aiChooseShot(p);
    } else { tx = p.x; tz = p.z; }
  } else {
    // recover: shade toward where the ball is, sit behind baseline (or stay at net after a drop/approach)
    const myDepth = p.z * p.side;
    const stayNet = myDepth < 4 && R() < 0.002 ? false : myDepth < 4;
    tx = isDoubles() ? homeX(p) + clamp(b.p.x * 0.15, -0.8, 0.8) : clamp(b.p.x * 0.3, -2, 2);
    tz = p.side * (stayNet ? 3.2 : isDoubles() ? COURT.HL - 0.3 : COURT.HL + 0.6);
    p.ai.planFor = p.ai.planFor === G.hitId ? p.ai.planFor : -1;
  }
  const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
  if (d < 0.08) return { x: 0, z: 0 };
  const m = Math.min(1, d / 0.6);
  return { x: (dx / d) * m, z: (dz / d) * m };
}

function aiServe(p, dt) {
  const sv = G.serve, b = G.ball;
  sv.t += dt;
  if (sv.state === 'ready' && sv.t > 1.0) { serveButton(p, 'A'); sv.cpuHitAt = 0; }
  else if (sv.state === 'toss') {
    const nice = R() < DIFF[CFG.difficulty].serveNice;
    if (!sv.cpuHitAt) sv.cpuHitAt = nice ? 1 : 2;
    if (sv.cpuHitAt === 1 && Math.abs(b.v.y) < 1.2) serveButton(p, 'A');
    else if (sv.cpuHitAt === 2 && b.v.y < -2.0 && b.p.y > 1.8) serveButton(p, 'A');
  }
}

// ---------------- point flow ----------------
function endPoint(res) {
  if (G.pointOver) return;
  const winner = res.winner;
  G.pointOver = { ...res, t: CFG.pointDelay };
  G.extras = null; G.decoys = null;
  const labels = { out: 'アウト', net: 'ネット', winner: '', ace: 'エース!', double: 'ダブルフォルト' };
  if (labels[res.reason]) callout(labels[res.reason], '', 900);
  if (res.reason === 'ace') G.stats.aces++;
  G.stats.points++; G.stats.rallies += G.rally; G.stats.maxRally = Math.max(G.stats.maxRally, G.rally);
  cheerT = 1.6; snd.cheer(G.rally > 6);
  for (const p of G.players) { if (p.team === winner) p.celebrate = 1.2; else p.sad = 1.2; }
}
function fault() {
  const s = G.score; s.faults++; G.stats.faults++;
  snd.whistle();
  if (s.faults >= 2) { endPoint({ winner: 1 - G.players[G.serve.server].team, reason: 'double' }); return; }
  callout('フォルト', '', 800);
  G.pointOver = { fault: true, t: 1.0 };
}
function resolvePointOver(dt) {
  const po = G.pointOver; po.t -= dt;
  if (po.t > 0) return;
  if (po.fault) { const f = G.score.faults; startPoint(); G.score.faults = f; return; }
  const srvTeam = G.score.server;
  const ev = L.awardPoint(G.score, po.winner);
  if (ev.type !== 'point' && G.srvRot) G.srvRot[srvTeam]++; // doubles: partners take turns serving
  for (const p of G.players) { p.hp = Math.min(CFG.hpMax, p.hp + 10); if (p.exhausted && p.hp >= 35) p.exhausted = false; }
  if (ev.type === 'match') { finishMatch(ev.winner); return; }
  if (ev.type === 'game') { playFx('confetti', { x: G.players[ev.winner].x, z: G.players[ev.winner].z, size: 2.2 }); callout('ゲーム', teamName(ev.winner), 1300); clearHazards(); for (const p of G.players) p.shrink = 0; }
  else { calloutRaw(scoreLabel(G.score), '', 900); cap('l'); }
  startPoint();
}
function finishMatch(w) {
  G.mode = 'result';
  { const wp = G.players[w]; playFx('confetti', { x: wp.x, z: wp.z, size: 3.2 }); playFx('confetti', { x: wp.x + 1.2, z: wp.z, size: 2.6, speed: 0.8 }); }
  $('rtitle').textContent = w === 0 ? 'WIN' : 'LOSE';
  $('rtitle').style.color = w === 0 ? 'var(--ball)' : 'var(--chalk)';
  const row = (i) => `<div class="srow" id="rrow${i}"><span class="bar" style="background:${i ? 'var(--cpu)' : 'var(--me)'}"></span><span class="nm">${teamName(i)}</span><span class="gm">${'<i class="on"></i>'.repeat(G.score.games[i])}${'<i></i>'.repeat(Math.max(0, G.score.gamesToWin - G.score.games[i]))}</span><span class="pt">${G.score.games[i]}</span></div>`;
  $('rbug').innerHTML = row(0) + row(1);
  const st = G.stats;
  $('rstats').innerHTML = `<div><b>${st.maxRally}</b>最長ラリー</div><div><b>${st.aces}</b>エース</div><div><b>${st.fevers}</b>必殺技</div>`;
  if (!G.autoplay) { $('result').classList.remove('hidden'); $('hud').classList.add('hidden'); $('touch').classList.add('hidden'); $('pauseBtn').classList.add('hidden'); setTimeout(() => $('again').focus(), 50); }
  snd.cheer(true);
}

// ---------------- main step ----------------
function step(dt) {
  G.time += dt;
  const b = G.ball;
  if (G.mode !== 'serve' && G.mode !== 'rally') return;
  const [p0, p1] = G.players;
  // timers
  for (const p of G.players) {
    p.stun = Math.max(0, p.stun - dt); p.dive = Math.max(0, p.dive - dt); p.swing = Math.max(0, p.swing - dt);
    p.shrink = Math.max(0, p.shrink - dt); p.speedBoost = Math.max(0, p.speedBoost - dt); p.taunt = Math.max(0, p.taunt - dt);
    p.hazardCD = Math.max(0, p.hazardCD - dt); p.jump = Math.max(0, p.jump - dt);
    if (p.prep) p.prep.charge = Math.min(1, (G.time - p.prep.t0) * p.ch.charge / CFG.chargeTime);
  }
  // serve phase
  if (G.mode === 'serve') {
    const sv = G.serve, server = G.players[sv.server];
    if (sv.state === 'ready') {
      const d = server.idx === 0 && !G.autoplay ? humanDir() : { x: 0 };
      const lo = sv.deuce ? 0.25 : -(COURT.HW - 0.4), hi = sv.deuce ? COURT.HW - 0.4 : -0.25;
      const s = rightSign(server);
      const [a, c] = s > 0 ? [lo, hi] : [-hi, -lo];
      if (!isRemote(server)) server.x = clamp(server.x + d.x * 3.5 * dt, Math.min(a, c), Math.max(a, c));
      b.p = { x: server.x + rightSign(server) * server.ch.hand * -0.3, y: 1.0, z: server.z + server.side * -0.2 };
    }
    if (isCpu(server) || (G.netBot && server.idx === 0)) aiServe(server, dt);
    if (sv.state === 'toss') {
      L.stepBall(b, dt);
      if (b.p.y < 0.95 && b.v.y < 0) { sv.state = 'ready'; b.held = true; sv.t = 0.4; }
    }
    // receiver may shuffle
    const recv = G.players[sv.recv];
    if (recv.idx === 0 && !G.autoplay) { const d = humanDir(); movePlayer(recv, { x: d.x, z: d.y }, dt); }
    return;
  }
  // rally
  for (const p of G.players) {
    playerHazards(p, dt);
    if (isRemote(p)) continue; // the guest moves its own player and tells us where it is
    const dir = p.idx === 0 && !G.autoplay && !G.netBot ? (moveAssist() ? aiDir(p) : (() => { const d = humanDir(); return { x: d.x, z: d.y }; })()) : aiDir(p);
    // light assist toward the ball when a shot is prepared (human)
    if (p.idx === 0 && !G.autoplay && p.prep && ballIncomingTo(p) && b.p.z * p.side > 0) {
      const dx = b.p.x - rightSign(p) * p.ch.hand * 0.6 - p.x;
      if (Math.abs(dx) < 1.6 && Math.abs(b.p.z - p.z) < 4) p.x += clamp(dx, -1, 1) * 1.6 * dt;
    }
    movePlayer(p, dir, dt);
  }
  wildClones(dt);
  wildStep(dt);
  // hits (check receiver)
  if (b.alive && !b.held && b.hitter !== -1) {
    // the receiving team: the player nearer the ball gets the first chance
    const rs = oppsOf(b.team).sort((a, c) => dist2(a.x, a.z, b.p.x, b.p.z) - dist2(c.x, c.z, b.p.x, b.p.z));
    for (const recv of rs) if (tryHit(recv)) break;
    // missed a prepared shot: ball has passed -> drop the prep / fever arm (FV not spent)
    for (const recv of rs) if (recv.prep && (b.p.z - recv.z) * recv.side > 1.4) { recv.prep = null; recv.feverArmed = false; if (WILD[recv.charId].kind === 'shot') recv.wArm = 0; }
    // fever ball body hit
    if (b.fever && b.bounces === 0 && !b.bodyHit && G.players[b.fever.owner]) {
      for (const tgt of oppsOf(G.players[b.fever.owner].team)) {
        if (!b.bodyHit && Math.hypot(b.p.x - tgt.x, b.p.y - 0.9, b.p.z - tgt.z) < 0.55) { b.bodyHit = true; damage(tgt, CFG.bodyHitDamage); tgt.stun = Math.max(tgt.stun, 0.5); G.stats.bodyHits++; snd.shock(); }
      }
    }
  }
  // ball physics
  specialStep(b, dt);
  const ev = L.stepBall(b, dt);
  for (const e of ev) {
    if (e.kind === 'net') {
      snd.net();
      if (!G.pointOver) { if (b.serve) fault(); else endPoint({ winner: b.bounces > 0 ? b.team : 1 - b.team, reason: 'net' }); } // a bounced ball rolling back into the net is the receiver's miss
    } else if (e.kind === 'bounce') {
      snd.bounce(e.speed, panX(e.x ?? G.ball.p.x));
      burst(e.x, 0.05, e.z, 0xd9d2b8, 4, 1.2, 0.3, 4, 0.7);
      if (G.pointOver || b.hitter === -1) continue;
      // mud puddle: dead bounce
      for (const h of G.hazards) if (h.kind === 'mud' && dist2(e.x, e.z, h.x, h.z) < h.r) { b.v.y *= 0.3; b.v.x *= 0.55; b.v.z *= 0.55; burst(e.x, 0.05, e.z, 0x6a4a2a, 10, 2, 0.4, 8); }
      if (b.bounces === 0 && (e.z >= 0 ? 1 : -1) !== teamSide(b.team)) specialBounce(b);
      wildBounce(b, e);
      // fever trigger on first landing on the target side
      if (b.fever && b.bounces === 0) {
        const landSide = e.z >= 0 ? 1 : -1;
        const ownerSide = teamSide(G.players[b.fever.owner] ? G.players[b.fever.owner].team : b.fever.owner);
        if (landSide !== ownerSide) feverAt(b.fever, e.x, e.z);
        b.fever = null;
      }
      if (b.bounces === 0) G.lastLand = { x: e.x, z: e.z, hitter: b.hitter };
      const res = L.judgeBounce(b, e.x, e.z, { deuce: G.serve.deuce, doubles: isDoubles() });
      if (res) { if (res.fault) fault(); else endPoint(res); }
    }
  }
  // ball far away safety
  if (!G.pointOver && b.alive && (Math.abs(b.p.x) > 40 || Math.abs(b.p.z) > 60)) endPoint({ winner: 1 - b.team, reason: 'out' });
  updateHazards(dt);
  if (G.pointOver) resolvePointOver(dt);
  if (!Number.isFinite(b.p.x + b.p.y + b.p.z)) { G.stats.nan++; Object.assign(b, L.newBall()); }
}

// ---------------- rendering / animation ----------------
// Motion follows the animation skill's principles: a held wind-up (anticipation), a fast snap
// through contact, an overshooting follow-through that settles, parts that lag (head, tail,
// free arm), squash on landing and stretch in the air, arcs instead of straight lines.
const easeOutBack = (k, o = 1.7) => 1 + (o + 1) * (k - 1) ** 3 + o * (k - 1) ** 2;
const easeInCubic = (k) => k * k * k;
function animatePlayer(p, rdt, t) {
  const P = p.parts, root = p.root;
  root.position.set(p.x, 0, p.z);
  const b = G.ball;
  let face = G.mode === 'menu' ? 0.35 : p.side > 0 ? Math.PI : 0; // menu preview faces the camera
  if (G.mode === 'rally' && b.alive && !b.held) face += clamp((b.p.x - p.x) * 0.08 * -p.side, -0.6, 0.6);
  root.rotation.y = lerp(root.rotation.y, face, 1 - Math.exp(-10 * rdt));
  const spd = Math.hypot(p.vx, p.vz);
  const run = Math.min(1, spd / 5);
  p.runPh = (p.runPh || 0) + rdt * (8 + 9 * run);
  const ph = p.runPh;
  const k1 = 1 - Math.exp(-14 * rdt), k2 = 1 - Math.exp(-8 * rdt);
  const hand = p.ch.hand, armR = P.armR, armL = P.armL;
  // ----- body height, squash and stretch -----
  let by = 0, sq = 0; // sq > 0 squashes (wide, short), < 0 stretches
  const stride = Math.sin(ph);
  by += Math.abs(stride) * 0.1 * run;                    // up on the passing pose, down on contact
  sq += (1 - Math.abs(stride)) * 0.07 * run;             // contact frames squash a little
  const rallyIdle = G.mode === 'rally' && run < 0.15 && !p.prep && !(p.swing > 0);
  if (rallyIdle) { const bb = Math.abs(Math.sin(t * 7 + p.idx)); by += bb * 0.035; sq += (1 - bb) * 0.04; } // ready-position split-step bounce
  if (p.jump > 0) { const k = p.jump / 0.5; by += Math.sin(k * Math.PI) * 0.8; sq -= Math.sin(k * Math.PI) * 0.12; }
  if (p.wasJump && !(p.jump > 0)) { p.land = 0.2; playFx('dust_landing', { x: p.x, z: p.z, size: 1.1, opacity: 0.8 }); }
  p.wasJump = p.jump > 0;
  if (p.land > 0) { p.land -= rdt; sq += Math.sin((p.land / 0.2) * Math.PI) * 0.22; }
  if (p.celebrate > 0) { p.celebrate -= rdt; const c = Math.abs(Math.sin(p.celebrate * 7)); by += c * 0.55; sq += (c < 0.25 ? 0.18 : -0.1); }
  if (p.taunt > 0) by += Math.abs(Math.sin(p.taunt * 14)) * 0.25;
  if (p.prep) { by -= 0.05 * p.prep.charge; sq += 0.08 * p.prep.charge; }      // crouch into the wind-up
  P.body.position.y = lerp(P.body.position.y, by, 1 - Math.exp(-30 * rdt));
  p.sq = lerp(p.sq || 0, sq, 1 - Math.exp(-22 * rdt));
  P.body.scale.set(1 + p.sq * 0.6, 1 - p.sq, 1 + p.sq * 0.6);
  const sh = (p.shrink > 0 ? 0.62 : 1) * (p.ch.size || 1) * (p.gScale || 1) * CHAR_SCALE;
  root.scale.setScalar(lerp(root.scale.x, sh, 1 - Math.exp(-8 * rdt)));
  // ----- legs: big stride on the run, knees soft when ready -----
  P.leg1.rotation.x = stride * 1.0 * run; P['leg-1'].rotation.x = -stride * 1.0 * run;
  if (p.celebrate > 0) { P.leg1.rotation.x = -0.5; P['leg-1'].rotation.x = 0.3; }
  // lean into the run (toward velocity, in the root's frame)
  const fwd = (p.vz * Math.cos(root.rotation.y) + p.vx * Math.sin(root.rotation.y)) / 6;
  let leanX = clamp(fwd, -0.3, 0.3);
  // ----- racket arm -----
  let twist = 0, rx = -0.5 - run * 0.3, rz = hand * 0.25;
  if (p.swing > 0) {
    const k = 1 - p.swing / 0.3;                      // 0..1 over the swing
    const dir = p.swingFore ? 1 : -1;
    const snap = k < 0.35 ? easeInCubic(k / 0.35) * 0.62 : 0.62 + (easeOutBack((k - 0.35) / 0.65, 2.2) * 0.38); // fast to contact, overshoot after
    twist = lerp(-1.0 * dir * hand, 1.35 * dir * hand, snap);
    rx = -1.25 - Math.sin(Math.min(1, snap) * Math.PI) * 0.45 - Math.max(0, snap - 0.7) * 1.6; // arc: low through contact, finishes high over the shoulder
    rz = hand * lerp(dir > 0 ? 1.45 : -0.5, dir > 0 ? -0.75 : 1.25, snap);
    leanX += 0.22 * Math.sin(Math.min(1, snap) * Math.PI);                                    // body drives into the ball
  } else if (p.prep) {
    const fore = (b.p.x - p.x) * rightSign(p) * hand >= 0;
    const c = p.prep.charge, shiver = c > 0.95 ? Math.sin(t * 70) * 0.03 : 0;
    twist = (fore ? -1.0 - 0.25 * c : 1.0 + 0.25 * c) * hand + shiver;   // held wind-up, deeper when charged
    rx = -1.1 - 0.25 * c; rz = hand * (fore ? 1.25 + 0.2 * c : -0.55);
  } else if (p.celebrate > 0) { rx = -2.9; rz = hand * -0.2; }
  else if (p.sad > 0) { rx = 0.05; rz = hand * 0.05; leanX = 0.25; }
  P.body.rotation.y = lerp(P.body.rotation.y, twist, p.swing > 0 ? 1 - Math.exp(-40 * rdt) : k1);
  armR.rotation.x = lerp(armR.rotation.x, rx, p.swing > 0 ? 1 - Math.exp(-45 * rdt) : k1);
  armR.rotation.z = lerp(armR.rotation.z, rz, p.swing > 0 ? 1 - Math.exp(-45 * rdt) : k1);
  // free arm: pumps on the run, balances the swing (opposite, a little late), up when celebrating
  let lx = -stride * 0.75 * run, lz = -hand * 0.2;
  if (p.swing > 0 || p.prep) { lx = -0.9; lz = -hand * (0.5 + 0.3 * Math.sin(twist)); }
  if (p.celebrate > 0) { lx = -2.9; lz = -hand * 0.3; }
  if (p.sad > 0) { lx = 0.05; lz = 0; }
  armL.rotation.x = lerp(armL.rotation.x, lx, 1 - Math.exp(-10 * rdt));
  armL.rotation.z = lerp(armL.rotation.z, lz, 1 - Math.exp(-10 * rdt));
  // serve: toss arm up, body arches back, racket cocked behind the head
  if (G.mode === 'serve' && G.serve && G.serve.server === p.idx && G.serve.state === 'toss') {
    armR.rotation.x = lerp(armR.rotation.x, -2.7, k1); armL.rotation.x = lerp(armL.rotation.x, -2.9, k1);
    armR.rotation.z = lerp(armR.rotation.z, hand * 0.5, k1); leanX = -0.22;
  }
  // ----- dive / stun tilt, forward lean -----
  const tiltTarget = p.dive > 0 ? (p.diveDir || 1) * -1.2 * -p.side : 0;
  P.body.rotation.z = lerp(P.body.rotation.z, tiltTarget, 1 - Math.exp(-14 * rdt));
  P.body.rotation.x = lerp(P.body.rotation.x, leanX, k2);
  if (p.dive > 0) P.body.position.y = Math.max(0, by - 0.35);
  // ----- head: lags the body (overlap), nods with the stride, droops when sad -----
  const headX = p.sad > 0 ? 0.45 : -leanX * 0.6 + Math.sin(ph - 0.6) * 0.06 * run + (p.celebrate > 0 ? -0.25 : 0);
  if (p.sad > 0) p.sad -= rdt;
  P.head.rotation.x = lerp(P.head.rotation.x, headX, 1 - Math.exp(-9 * rdt));
  P.head.rotation.y = lerp(P.head.rotation.y, -P.body.rotation.y * 0.35, 1 - Math.exp(-6 * rdt));
  P.stars.visible = false;
  if (G.freezePose && p.idx === 0) for (const [k, r] of Object.entries(G.freezePose)) if (P[k]) P[k].rotation.set(r[0], r[1], r[2]); // test hook
  if (p.stun > 0.05 && !p.stunFx) p.stunFx = playFx('stun_loop', { parent: root, y: 1.3, size: 1.1 });
  else if (p.stun <= 0.05 && p.stunFx) { p.stunFx.stop(); p.stunFx = null; }
  const chg = p.prep ? p.prep.charge : 0;
  if (chg > 0.3 && !p.chargeFx && P.racket) p.chargeFx = playFx('charge_orange', { parent: P.racket, y: 0.33, size: 0.5 });
  if (p.chargeFx) { if (chg <= 0.3) { p.chargeFx.stop(); p.chargeFx = null; } else { const k = 0.35 + chg * 0.55; p.chargeFx.obj.scale.set(k, k, 1); } }
  if (P.tail) { P.tail.rotation.x = Math.sin(t * 6 + 0.8) * 0.2 * (0.3 + run) + (p.land > 0 ? 0.3 : 0); P.tail.rotation.z = Math.sin(ph - 1.2) * 0.25 * run; }
  // fever aura / charge glow
  const auraTarget = p.feverArmed ? 0.28 + Math.sin(t * 20) * 0.08 : 0;
  P.aura.material.opacity = lerp(P.aura.material.opacity, auraTarget, 0.2);
  P.aura.visible = P.aura.material.opacity > 0.01;
  const fr = P.racket.userData.frame;
  if (fr.material.emissiveIntensity !== undefined) fr.material.emissiveIntensity = p.prep ? 0.4 + p.prep.charge * 1.4 + Math.sin(t * 30) * 0.2 * p.prep.charge : 0.25;
  P.ring.material.opacity = p.exhausted ? 0.3 + Math.sin(t * 8) * 0.2 : 0.8;
}

const camLook = new THREE.Vector3(0, 0, -2);
function updateCamera(rdt, t) {
  const aspect = innerWidth / innerHeight;
  camera.aspect = aspect;
  if (G.mode === 'menu') {
    const p = G.players[0];
    const a = Math.sin(t * 0.25) * 0.35;
    camera.fov = aspect < 1 ? 62 : 40;
    const pz = p ? p.z : 3;
    if (aspect < 1) { camera.position.set(Math.sin(a) * 6.5, 1.6, pz + Math.cos(a) * 6.5); camera.lookAt(0, -0.2, pz); }
    else { camera.position.set(Math.sin(a) * 6.2 - 0.4, 1.7, pz + Math.cos(a) * 6.2); camera.lookAt(-2.3, 0.35, pz); }
  } else {
    const p = G.players[0];
    const portrait = aspect < 1, shortLand = COARSE && !portrait && innerHeight < 560; // phone held sideways: come closer
    camera.fov = portrait ? (COARSE ? 66 : 62) : shortLand ? 40 : 50;
    const follow = p ? p.x * 0.35 : 0;
    const big = p ? clamp((p.gScale || 1) - 1, 0, 2) : 0; // 超巨大化: pull the camera up and back over the giant
    const tgt = new THREE.Vector3(follow, (portrait ? 13.5 : shortLand ? 4.0 : 4.4) + big * 2.2, COURT.HL + (portrait ? 10.5 : shortLand ? 7.9 : 7.4) + big * 2.4);
    camera.position.lerp(tgt, 1 - Math.exp(-4 * rdt));
    camLook.lerp(new THREE.Vector3(follow * 0.5, portrait ? 0 : 0.9, portrait ? 4.6 : shortLand ? 1.5 : -3.4), 1 - Math.exp(-4 * rdt));
    camera.lookAt(camLook);
    if (G.shake > 0) { // decaying shake after a big hit
      G.shake = Math.max(0, G.shake - rdt * 0.6);
      camera.position.x += (R() - 0.5) * G.shake; camera.position.y += (R() - 0.5) * G.shake * 0.6;
    }
  }
  // (the old upward shift for phones held upright is gone: the flick area is see-through, so the court can use the whole screen)
  if (camera.view && camera.view.enabled) camera.clearViewOffset();
  if (G.debugCam) { const d = G.debugCam; camera.fov = d.fov || 35; camera.position.set(d.x, d.y, d.z); camera.lookAt(d.tx, d.ty, d.tz); }
  camera.updateProjectionMatrix();
}

function renderBall(t) {
  const b = G.ball;
  const vis = G.mode === 'serve' || G.mode === 'rally' || G.mode === 'result';
  ballMesh.visible = ballShadow.visible = vis && b.alive && !ballHidden();
  if (!vis) { trail.visible = false; feverGlow.visible = false; return; }
  ballMesh.position.set(b.p.x, b.p.y, b.p.z);
  if (!ballMesh.material.transparent) ballMesh.material.transparent = true; // restyle may swap the material: keep it in the late (after-effects) pass
  ballShadow.position.set(b.p.x, 0.015, b.p.z);
  const s = clamp(1.3 - b.p.y * 0.12, 0.45, 1.3); ballShadow.scale.setScalar(s); ballShadow.material.opacity = 0.5 * s;
  if (!b.held && b.hitter !== -1) {
    trailPts.push(b.p.x, b.p.y, b.p.z); if (trailPts.length > TRAIL_N * 3) trailPts.splice(0, 3);
  } else trailPts.length = 0;
  const n = trailPts.length / 3;
  const pos = trailGeo.attributes.position.array, colA = trailGeo.attributes.color.array, tc = trailMat.color;
  const P = (i) => { const j = Math.max(0, Math.min(n - 1, n - TRAIL_N + i)) * 3; return [trailPts[j] ?? b.p.x, trailPts[j + 1] ?? b.p.y, trailPts[j + 2] ?? b.p.z]; };
  for (let i = 0; i < TRAIL_N; i++) {
    const a = P(i), nb = P(Math.min(TRAIL_N - 1, i + 1)), pb = P(Math.max(0, i - 1));
    const dx = nb[0] - pb[0], dy = nb[1] - pb[1], dz = nb[2] - pb[2];
    const cx = a[0] - camera.position.x, cy = a[1] - camera.position.y, cz = a[2] - camera.position.z;
    let sx = dy * cz - dz * cy, sy = dz * cx - dx * cz, sz = dx * cy - dy * cx; // side = tangent x view
    const l = Math.hypot(sx, sy, sz) || 1, k = i / (TRAIL_N - 1), w = 0.11 * k * (0.35 + 0.65 * k);
    sx = sx / l * w; sy = sy / l * w; sz = sz / l * w;
    pos.set([a[0] + sx, a[1] + sy, a[2] + sz, a[0] - sx, a[1] - sy, a[2] - sz], i * 6);
    const f = k * k * 0.95;
    colA.set([tc.r * f, tc.g * f, tc.b * f, tc.r * f, tc.g * f, tc.b * f], i * 6);
  }
  trailGeo.attributes.position.needsUpdate = true; trailGeo.attributes.color.needsUpdate = true; trail.visible = n > 2 && !ballHidden();
  feverGlow.visible = !!b.fever;
  if (b.fever) { feverGlow.position.copy(ballMesh.position); feverGlow.material.opacity = 0.45 + Math.sin(t * 25) * 0.15; if (R() < 0.6) burst(b.p.x, b.p.y, b.p.z, RACKETS[b.fever.kind].color, 1, 0.8, 0.35, 0, 1.3); }
  // star
  starMark.visible = !!G.star && G.mode === 'rally';
  if (G.star) { starMark.position.set(G.star.x, 0.02, G.star.z); starMark.rotation.z = t * 2; starMark.scale.setScalar(1 + Math.sin(t * 8) * 0.1); }
  // charge ring under human
  const p0 = G.players[0];
  if (p0 && p0.prep && !G.autoplay) { chargeRing.position.set(p0.x, 0.02, p0.z); chargeRing.material.opacity = 0.35 + p0.prep.charge * 0.5; chargeRing.scale.setScalar(1.2 - p0.prep.charge * 0.35); chargeRing.material.color.setHex(p0.wArm ? WILD[p0.charId].color : SHOTS[p0.prep.type === 'star' ? 'flat' : p0.prep.type].color); }
  else chargeRing.material.opacity = 0;
  // reticle: where a mouse-aimed shot will go (clamped like the shot)
  const showRet = p0 && !G.autoplay && (G.mode === 'rally' || G.mode === 'serve') && (mouseAimActive() || touchAim.on);
  reticle.visible = !!showRet;
  if (showRet) {
    const g = aimGround();
    if (!g) { reticle.visible = false; return; }
    let rx = clamp(g.x, -(COURT.HW - 0.35), COURT.HW - 0.35), rz = clamp(-g.z, 1.4, COURT.HL - 0.4);
    if (G.mode === 'serve' && G.serve && G.serve.server === 0) {
      const boxSign = (G.serve.deuce ? 1 : -1) * -1;
      rx = boxSign > 0 ? clamp(rx, 0.35, COURT.HW - 0.35) : clamp(rx, -(COURT.HW - 0.35), -0.35);
      rz = clamp(rz, 2.2, COURT.SL - 0.3);
    }
    reticle.position.set(rx, 0.025, -rz);
    reticle.rotation.y = t * 0.8;
    const far = 1 + clamp(rz - 4, 0, 8) * 0.06; // grow with distance so it stays readable
    const pulse = p0.prep ? 1 + p0.prep.charge * 0.25 : 1;
    reticle.scale.setScalar(pulse * far);
  }
}

// ---------------- HUD ----------------
let calloutTimer = 0;
function callout(text, sub = '', ms = 900, color = null) { calloutRaw(text, sub, ms, color); cap('c', text, sub, ms, color); }
// a callout only the player it is about should see (their own nice shot, their fever)
function calloutMine(p, text, sub, ms, color) { if (p.idx === 0 && !G.autoplay) calloutRaw(text, sub, ms, color); else if (isRemote(p)) cap('c', text, sub, ms, color, p.idx); }
const scoreLabel = (s) => { const l = L.pointLabel(s); return G.net ? l.replace('YOU', 'あなた').replace('CPU', 'あいて') : l; };
function calloutRaw(text, sub = '', ms = 900, color = null) {
  if (G.autoplay && G.simSpeed > 1) return;
  const el = $('callout');
  el.innerHTML = text + (sub ? `<small>${sub}</small>` : '');
  el.style.color = color ? '#' + color.toString(16).padStart(6, '0') : '#fff';
  el.classList.add('show');
  clearTimeout(calloutTimer); calloutTimer = setTimeout(() => el.classList.remove('show'), ms);
}
let hudSig = '';
function updateHud() {
  if (G.mode !== 'serve' && G.mode !== 'rally') return;
  const s = G.score;
  const NAMES = ['0', '15', '30', '40'];
  const [a, c] = s.pts;
  let pa = NAMES[Math.min(a, 3)], pc = NAMES[Math.min(c, 3)];
  if (a >= 3 && c >= 3) { pa = a > c ? 'AD' : '40'; pc = c > a ? 'AD' : '40'; }
  const sig = [pa, pc, s.games[0], s.games[1], s.server, s.gamesToWin].join('|');
  if (sig !== hudSig) {
    hudSig = sig;
    $('p0').textContent = pa; $('p1').textContent = pc;
    for (const i of [0, 1]) {
      $('gm' + i).innerHTML = Array.from({ length: s.gamesToWin }, (_, k) => `<i class="${k < s.games[i] ? 'on' : ''}"></i>`).join('');
      $('srv' + i).style.visibility = s.server === i ? 'visible' : 'hidden';
    }
  }
  $('rally').classList.toggle('on', G.rally >= 2);
  $('rallyN').textContent = G.rally;
  for (const p of G.players.slice(0, 1)) { // only your own gauges are shown
    const root = $('st' + p.idx);
    root.querySelector('.hp i').style.width = (p.hp / CFG.hpMax * 100) + '%';
    root.querySelector('.hp').classList.toggle('low', p.exhausted);
    const pips = root.querySelectorAll('.fv span i');
    pips[0].style.width = Math.min(1, p.fv) * 100 + '%';
    pips[1].style.width = clamp(p.fv - 1, 0, 1) * 100 + '%';
    root.querySelector('.fv').classList.toggle('ready', p.fv >= 1);
    root.querySelector('.fv').classList.toggle('armed', !!p.wArm || p.pouchT > 0);
  }
  // touch pad cues: fever ready, ball in range
  const p0 = G.players[0], b = G.ball, pad = $('pad');
  pad.classList.toggle('fever', p0.fv >= 1);
  const near = ballIncomingTo(p0) && b.p.z * p0.side > 0 && dist2(b.p.x, b.p.z, p0.x, p0.z) < p0.ch.reach + 2.2;
  pad.classList.toggle('near', !!near);
}
let ctlOpen = true, matchesPlayed = 0;
function toggleCtl(force) {
  ctlOpen = typeof force === 'boolean' ? force : !ctlOpen;
  $('ctl').classList.toggle('closed', !ctlOpen);
  $('ctlTip').classList.toggle('hidden', ctlOpen);
}
$('ctlTip').onclick = () => toggleCtl(true);

// ---------------- menus ----------------
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const CHAR_ORDER = Object.keys(CHARACTERS);
function courtSvg(id) {
  const sf = SURFACES[id];
  return `<svg viewBox="0 0 44 44"><rect x="1" y="1" width="42" height="42" rx="7" fill="${hex(sf.out)}"/><rect x="11" y="5" width="22" height="34" fill="${hex(sf.color)}" stroke="#f3efe2" stroke-width="1.6"/><path d="M14 5v34M30 5v34M14 13h16M14 31h16M22 13v18" stroke="#f3efe2" stroke-width="1.1" fill="none"/><path d="M8 22h28" stroke="#0b1626" stroke-width="2"/></svg>`;
}
function saveMenu() {
  try { localStorage.setItem('wr.menu.v1', JSON.stringify({ p0: G.opts.p0, o0: G.opts.o0, mode: G.opts.mode, surface: CFG.surface, games: CFG.gamesToWin, diff: CFG.difficulty })); } catch (_) {}
}
function loadMenu() {
  try {
    const m = JSON.parse(localStorage.getItem('wr.menu.v1') || 'null'); if (!m) return;
    if (CHARACTERS[m.p0]) G.opts.p0 = m.p0;
    if ([0, 1, 2].includes(m.o0)) G.opts.o0 = m.o0;
    if (m.mode === 'doubles' || m.mode === 'singles') G.opts.mode = m.mode;
    if (SURFACES[m.surface]) CFG.surface = m.surface; if ([1, 2, 3].includes(m.games)) CFG.gamesToWin = m.games; if ([0, 1, 2].includes(m.diff)) CFG.difficulty = m.diff;
  } catch (_) {}
}
function pickChar(id) { snd.init(); G.opts.p0 = id; saveMenu(); buildMenu(); setupPreview(); }
function pickFit(k) { snd.init(); const n = outfitCount(G.opts.p0); if (n < 2) return; G.opts.o0 = ((k % n) + n) % n; saveMenu(); buildMenu(); setupPreview(); }
const fitIco = (size = 26) => `<svg class="fit" viewBox="0 0 24 24" width="${size}" height="${size}"><path d="M8 3 3 6l2 5 2-1v11h10V10l2 1 2-5-5-3c-.5 1.6-2 2.6-4 2.6S8.5 4.6 8 3z" fill="${hex(TEAM_COLORS[0])}" stroke="#f3efe2" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
const fitName = (id, k) => (OUTFIT_NAMES[id] || [])[k] || `${k + 1}`;
const modeIco = (k) => `<svg class="fit" viewBox="0 0 24 24" width="24" height="24" fill="currentColor">${k === 1 ? '<circle cx="12" cy="7.5" r="3.6"/><path d="M5 20c.6-4.4 3.2-6.8 7-6.8s6.4 2.4 7 6.8z"/>' : '<circle cx="8" cy="7.5" r="3.2"/><circle cx="16" cy="7.5" r="3.2"/><path d="M1.8 20c.5-3.9 2.8-6 6.2-6s5.7 2.1 6.2 6zM9.8 20c.5-3.9 2.8-6 6.2-6s5.7 2.1 6.2 6z"/>'}</svg>`;
const GAMES = [1, 2, 3];
const DIFFS = [{ v: 0, name: 'やさしい' }, { v: 1, name: 'ふつう' }, { v: 2, name: 'つよい' }];
const chev = '<svg class="ch"><use href="#i-chev"/></svg>';
const charDot = (c, size = 34) => `<span class="dot" style="width:${size}px;height:${size}px;background:${hex(c.fur === 0x23262f ? 0x3a4256 : c.fur)};--sh:${hex(c.accent)}"></span>`;
const balls = (n) => `<span class="balls">${'<i></i>'.repeat(n)}</span>`;
const lv = (v) => `<span class="lv">${[0, 1, 2].map((k) => `<i class="${k <= v ? 'on' : ''}" style="height:${6 + k * 5}px"></i>`).join('')}</span>`;
// each selector: current value on the button; options open in a popover on click
const SELECTORS = {
  selChar: {
    label: 'キャラ', cols: 5,
    items: () => CHAR_ORDER.map((id) => ({ v: id, cls: 'tile', html: `${charDot(CHARACTERS[id], 40)}<span>${CHARACTERS[id].name}</span><small>${CHARACTERS[id].type}</small>` })),
    cur: () => G.opts.p0,
    btn: () => { const c = CHARACTERS[G.opts.p0]; return `${charDot(c)}<span class="v">${c.name}</span>${chev}`; },
    set: (v) => pickChar(v),
  },
  selFit: {
    label: '服', cols: 1,
    items: () => [...Array(Math.max(1, outfitCount(G.opts.p0))).keys()].map((k) => ({ v: k, html: `${fitIco(22)}<span>${fitName(G.opts.p0, k)}</span>` })),
    cur: () => G.opts.o0,
    btn: () => `${fitIco()}<span class="v">${fitName(G.opts.p0, G.opts.o0)}</span>${chev}`,
    set: (v) => pickFit(v),
  },
  selCourt: {
    label: 'コート', cols: 3,
    items: () => Object.keys(SURFACES).map((id) => ({ v: id, cls: 'court', aria: SURFACES[id].name, html: `<span class="cico" style="width:52px;height:52px">${courtSvg(id)}</span>` })),
    cur: () => CFG.surface,
    btn: () => `<span class="cico">${courtSvg(CFG.surface)}</span>${chev}`,
    aria: () => SURFACES[CFG.surface].name,
    set: (v) => { CFG.surface = v; saveMenu(); buildMenu(); buildCourt(v); },
  },
  selGames: {
    label: 'ゲーム数', cols: 1,
    items: () => GAMES.map((n) => ({ v: n, html: `${balls(n)}<span>${n}ゲーム</span>` })),
    cur: () => CFG.gamesToWin,
    btn: () => `${balls(CFG.gamesToWin)}<span class="v">${CFG.gamesToWin}ゲーム</span>${chev}`,
    set: (v) => { CFG.gamesToWin = v; saveMenu(); buildMenu(); },
  },
  selMode: {
    label: '形式', cols: 1,
    items: () => [['singles', 'シングルス', 1], ['doubles', 'ダブルス', 2]].map(([v, n, k]) => ({ v, html: `${modeIco(k)}<span>${n}</span>` })),
    cur: () => G.opts.mode || 'singles',
    btn: () => `${modeIco(G.opts.mode === 'doubles' ? 2 : 1)}<span class="v">${G.opts.mode === 'doubles' ? 'ダブルス' : 'シングルス'}</span>${chev}`,
    set: (v) => { G.opts.mode = v; saveMenu(); buildMenu(); },
  },
  selDiff: {
    label: 'CPUの強さ', cols: 1,
    items: () => DIFFS.map((d) => ({ v: d.v, html: `${lv(d.v)}<span>${d.name}</span>` })),
    cur: () => CFG.difficulty,
    btn: () => `${lv(CFG.difficulty)}<span class="v">${DIFFS[CFG.difficulty].name}</span>${chev}`,
    set: (v) => { CFG.difficulty = v; saveMenu(); buildMenu(); },
  },
};
let popFor = null;
function closePop(focusBack = true) {
  if (!popFor) return;
  const id = popFor; popFor = null;
  $('pop').classList.add('hidden');
  $(id).setAttribute('aria-expanded', 'false');
  if (focusBack) $(id).focus();
}
function openPop(id) {
  if (popFor === id) { closePop(); return; }
  closePop(false);
  const S = SELECTORS[id], btn = $(id), pop = $('pop');
  popFor = id;
  btn.setAttribute('aria-expanded', 'true');
  pop.setAttribute('aria-label', S.label);
  pop.style.gridTemplateColumns = `repeat(${S.cols},auto)`;
  pop.innerHTML = '';
  for (const it of S.items()) {
    const o = document.createElement('button');
    o.className = 'opt' + (it.cls ? ' ' + it.cls : '') + (it.v === S.cur() ? ' on' : '');
    o.setAttribute('role', 'option'); o.setAttribute('aria-selected', it.v === S.cur());
    if (it.aria) o.setAttribute('aria-label', it.aria);
    o.innerHTML = it.html;
    o.onclick = () => { snd.init(); snd.ui('ok'); closePop(false); S.set(it.v); $('go').focus(); }; // next Enter starts the match
    o.onpointerenter = o.onfocus = () => snd.ui('hover');
    pop.appendChild(o);
  }
  pop.classList.remove('hidden');
  // place above the button (the menu panel sits at the bottom), keep inside the screen
  const r = btn.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight;
  let left = Math.min(Math.max(8, r.left + r.width / 2 - pw / 2), innerWidth - pw - 8);
  let top = r.top - ph - 8; if (top < 8) top = Math.min(innerHeight - ph - 8, r.bottom + 8);
  pop.style.left = left + 'px'; pop.style.top = top + 'px';
  pop.style.setProperty('--ox', (r.left + r.width / 2 - left) + 'px');
  (pop.querySelector('.opt.on') || pop.querySelector('.opt')).focus();
}
document.addEventListener('pointerdown', (e) => { if (popFor && !e.target.closest('#pop') && !e.target.closest('.sel')) closePop(false); });
addEventListener('resize', () => closePop(false));
function buildMenu() {
  $('selFit').classList.toggle('hidden', outfitCount(G.opts.p0) < 2);
  for (const [id, S] of Object.entries(SELECTORS)) {
    const b = $(id);
    b.innerHTML = S.btn();
    b.setAttribute('aria-label', S.label + ' ' + (S.aria ? S.aria() : b.textContent.trim()));
    b.setAttribute('aria-expanded', popFor === id ? 'true' : 'false');
    b.onclick = () => { snd.init(); snd.ui('open'); openPop(id); };
  }
  const c = CHARACTERS[G.opts.p0];
  $('ciName').textContent = c.name;
  $('ciHand').textContent = c.hand < 0 ? '左打ち' : '右打ち';
  $('ciType').textContent = `${c.animal}・${c.type}`;
  $('ciSp').textContent = c.sp.name;
  const w = WILD[G.opts.p0];
  $('ciFv').textContent = w.name; $('ciFvRow').style.color = hex(w.color);
  $('ciTr').textContent = c.traitName || '';
  const bar = (v, lo, hi) => `<i style="width:${clamp((v - lo) / (hi - lo), 0.08, 1) * 100}%"></i>`;
  $('ciBars').innerHTML = `<span>速</span>${bar(c.speed, 4.6, 8.8)}<span>力</span>${bar(c.power, 0.75, 1.6)}<span>技</span>${bar(c.control, 0.8, 1.6)}<span>回</span>${bar(c.spin, 0.75, 1.85)}<span>届</span>${bar(c.reach, 0.85, 1.4)}`;
}
// menu keyboard: popover open -> arrows move, Enter picks, Esc closes. Otherwise ←→ character, ↑↓ clothes, Enter starts.
function menuKey(e) {
  if (popFor) {
    const opts = [...$('pop').querySelectorAll('.opt')];
    const i = opts.indexOf(document.activeElement);
    const cols = SELECTORS[popFor].cols;
    const mv = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.code];
    if (e.code === 'Escape') { e.preventDefault(); closePop(); }
    else if (mv) { e.preventDefault(); opts[(Math.max(0, i) + mv + opts.length) % opts.length].focus(); }
    else if (e.code === 'Tab') closePop(false);
    return;
  }
  const i = CHAR_ORDER.indexOf(G.opts.p0);
  const inField = document.activeElement && document.activeElement !== document.body && document.activeElement.tagName === 'BUTTON';
  if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') { if (inField) return; e.preventDefault(); pickChar(CHAR_ORDER[(i + (e.code === 'ArrowRight' ? 1 : CHAR_ORDER.length - 1)) % CHAR_ORDER.length]); }
  else if ((e.code === 'ArrowUp' || e.code === 'ArrowDown') && !inField) { e.preventDefault(); pickFit(G.opts.o0 + (e.code === 'ArrowDown' ? 1 : -1)); }
  else if ((e.code === 'Enter' || e.code === 'Space') && !inField) { e.preventDefault(); startMatch(); }
}
function clearPlayers() { for (const p of G.players) scene.remove(p.root); G.players = []; wildClear(); }
function setupPreview() {
  clearPlayers();
  if (!modelsDone) return; // no stand-in animal on screen while the Blender models are still loading
  const p = makePlayer(0, G.opts.p0, G.opts.o0);
  p.x = 0; p.z = 3.2; p.root.rotation.y = 0; G.players = [p];
}
function pickCpu() {
  const ids = Object.keys(CHARACTERS).filter((k) => k !== G.opts.p0);
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  // doubles: partner p2 and opponents p1, p3 all differ (team-mates never share a character)
  G.opts.p1 = ids[0]; G.opts.p2 = ids[1]; G.opts.p3 = ids[2];
  for (const k of [1, 2, 3]) G.opts['o' + k] = Math.floor(R() * Math.max(1, outfitCount(G.opts['p' + k])));
}
// a text box left focused (the room code) keeps the phone keyboard up over the stick and the flick area,
// and every touch there types into it: let go of it whenever play starts
function dropFocus() { const a = document.activeElement; if (a && a !== document.body && typeof a.blur === 'function') a.blur(); }
function startMatch(opts = {}) {
  dropFocus();
  if (!modelsDone) { modelsWait.then(() => startMatch(opts)); return; } // pressed during loading: start as soon as the models are in
  // touch screens: about 18% slower ball than with keyboard/mouse (0.8 -> 0.66 of the listed shot speeds)
  snd.init();
  closePop(false);
  Object.assign(G.opts, opts);
  if (!opts.p1) pickCpu();
  clearPlayers(); clearHazards();
  G.players = [makePlayer(0, G.opts.p0, G.opts.o0), makePlayer(1, G.opts.p1, G.opts.o1 || 0)];
  if (G.opts.mode === 'doubles') {
    if (!G.opts.p2 || G.opts.p2 === G.opts.p0) G.opts.p2 = Object.keys(CHARACTERS).find((k) => ![G.opts.p0, G.opts.p1, G.opts.p3].includes(k));
    if (!G.opts.p3 || G.opts.p3 === G.opts.p1) G.opts.p3 = Object.keys(CHARACTERS).find((k) => ![G.opts.p0, G.opts.p1, G.opts.p2].includes(k));
    G.players.push(makePlayer(2, G.opts.p2, G.opts.o2 || 0), makePlayer(3, G.opts.p3, G.opts.o3 || 0));
  }
  G.srvRot = [0, 0];
  for (const p of G.players) p.human = G.net ? !!(G.netHumans && G.netHumans[p.idx]) : p.idx === 0 && !G.autoplay;
  if (G.autoplay) G.players[0].fv = CFG.fvStart;
  G.score = L.newScore(CFG.gamesToWin);
  G.stats = freshStats();
  G.paused = false;
  $('menu').classList.add('hidden'); $('result').classList.add('hidden'); $('pause').classList.add('hidden');
  L.setPace(!G.autoplay && matchMedia('(pointer:coarse)').matches ? TOUCH_PACE : 0.8);
  if (!G.autoplay) { $('hud').classList.remove('hidden'); if (matchMedia('(pointer:coarse)').matches) $('touch').classList.remove('hidden'); }
  document.body.classList.toggle('play', !G.autoplay);
  $('n0').textContent = teamName(0); $('n1').textContent = teamName(1);
  $('pn0').textContent = G.players[0].ch.name; $('pn1').textContent = G.players[1].ch.name;
  $('pr0').style.background = hex(RACKETS[G.players[0].racketId].color);
  $('pr1').style.background = hex(RACKETS[G.players[1].racketId].color);
  hudSig = '';
  if (!G.autoplay) { $('pauseBtn').classList.toggle('hidden', !!G.net); toggleCtl(matchesPlayed === 0); matchesPlayed++; if (document.activeElement) document.activeElement.blur(); }
  camera.position.set(0, 9, COURT.HL + 14);
  startPoint();
  if (!snd.muted) snd.startBgm();
}
function toMenu() {
  G.mode = 'menu'; G.autoplay = false; G.simSpeed = 1;
  document.body.classList.remove('play');
  clearHazards();
  $('menu').classList.remove('hidden'); $('hud').classList.add('hidden'); $('result').classList.add('hidden'); $('pause').classList.add('hidden'); $('touch').classList.add('hidden'); $('pauseBtn').classList.add('hidden');
  buildMenu(); setupPreview(); setTimeout(() => $('go').focus(), 30);
}
function togglePause() {
  if (G.mode !== 'serve' && G.mode !== 'rally') return;
  if (G.net && !G.paused) return; // the other player keeps playing
  G.paused = !G.paused;
  keys.clear();
  $('pause').classList.toggle('hidden', !G.paused);
  if (matchMedia('(pointer:coarse)').matches) $('touch').classList.toggle('hidden', G.paused); // the flick area lies over the pause buttons
  if (G.paused) setTimeout(() => $('resume').focus(), 30); else if (document.activeElement) document.activeElement.blur();
}
function toggleMute() {
  snd.init(); snd.setMuted(!snd.muted);
  $('mute').classList.toggle('off', snd.muted);
  if (!snd.muted && G.mode !== 'menu') snd.startBgm();
}
$('go').onclick = () => startMatch();
$('again').onclick = () => (G.net ? exitNet() : startMatch({ p1: G.opts.p1 }));
$('tomenu').onclick = () => (G.net ? exitNet() : toMenu()); $('quit').onclick = () => (G.net ? exitNet() : toMenu());
$('resume').onclick = togglePause;
$('mute').onclick = toggleMute;
$('pauseBtn').onclick = togglePause;

// ---------------- loop ----------------
let last = performance.now(), acc = 0, fpsAcc = 0, fpsN = 0, fps = 60;
// cheap per-section timing (ms, smoothed) for the perf readout and tests
const PERF = { sim: 0, anim: 0, fx: 0, hud: 0, render: 0, calls: 0, tris: 0 };
const pm = (k, t0) => { PERF[k] += (performance.now() - t0 - PERF[k]) * 0.05; };
function frame(now) {
  const realDt = (now - last) / 1000;
  const rdt = Math.min(0.05, realDt); last = now;
  autoQuality(realDt);
  if (fpsEl) fpsEl.textContent = `${Math.round(fps)} fps · ${QLEVEL}`;
  let t0 = performance.now();
  fpsAcc += realDt; fpsN++; if (fpsAcc > 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  padAxis = pollPad() || { x: 0, y: 0 };
  if (G.slowT > 0) { G.slowT -= rdt; G.timeScale = CFG.slowMo; } else G.timeScale = 1;
  if (G.hitstop > 0) { G.hitstop -= rdt; G.timeScale = 0; }
  if (!G.paused && (G.mode === 'serve' || G.mode === 'rally')) {
    if (isGuest()) guestStep(rdt * G.timeScale);
    else {
      if (G.net) hostTakeInput();
      acc += rdt * G.timeScale * G.simSpeed;
      let n = 0;
      CAP = !!G.net;
      while (acc >= L.DT && n < 2000) { step(L.DT); acc -= L.DT; n++; }
      CAP = false;
    }
  }
  shotTick();
  if (G.net) netTick(rdt);
  pm('sim', t0); t0 = performance.now();
  const t = now / 1000;
  for (const p of G.players) animatePlayer(p, rdt, t);
  wildVisual(G.paused ? 0 : rdt, t);
  updateHissatsu(G.paused ? 0 : rdt * (G.timeScale || 0.05), G.ball, t);
  updateFx(G.paused ? 0 : rdt * (G.timeScale || 0.05));
  pm('anim', t0); t0 = performance.now();
  if (now - lastRestyle > 300) { lastRestyle = now; restyle(scene); }
  renderBall(t);
  updateParticles(rdt);
  updateFlashes(rdt);
  updateCrowd(rdt, t);
  updateCamera(rdt, t);
  pm('fx', t0); t0 = performance.now();
  updateHud();
  pm('hud', t0); t0 = performance.now();
  renderer.info.autoReset = false; renderer.info.reset();
  if (QUALITY === 'lite') renderer.render(scene, camera); // phones: straight to the screen (canvas MSAA), no full-screen post passes
  else composer.render();
  PERF.calls = renderer.info.render.calls; PERF.tris = renderer.info.render.triangles;
  pm('render', t0);
  requestAnimationFrame(frame);
}
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); });
// F: frame-rate readout (and the quality level in use)
let fpsEl = null;
addEventListener('keydown', (e) => {
  if (e.code !== 'KeyF' || e.repeat || (e.target && e.target.tagName === 'INPUT')) return;
  if (fpsEl) { fpsEl.remove(); fpsEl = null; return; }
  fpsEl = document.createElement('div'); fpsEl.id = 'fpsm'; document.body.appendChild(fpsEl);
});


// ---------------- online play: host snapshot / guest replay ----------------
// Host indices: 0 = host (team 0), 1 = team 1, 2 = host's partner, 3 = team 1's second (doubles).
// A guest re-numbers them so that it is 0 and its partner 2, and if it plays on team 1 its court is mirrored.
const SV_STATES = ['ready', 'toss', 'hit'];
let netSendT = 0, lastApplied = null;
const pSnap = (p) => [p.x, p.z, p.vx, p.vz, p.swing, p.swingFore ? 1 : 0, p.jump, p.dive, p.diveVX || 0, p.diveVZ || 0, p.stun, p.shrink, p.taunt,
  p.celebrate, p.sad, p.hp, p.fv, p.feverArmed ? 1 : 0, p.exhausted ? 1 : 0, p.prep ? p.prep.type : '', p.prep ? p.prep.charge : 0, p.speedBoost, p.diveDir || 0].map(r3);
function snapshot() {
  const b = G.ball, s = G.score, sv = G.serve;
  return {
    m: G.mode === 'serve' ? 's' : G.mode === 'rally' ? 'r' : G.mode === 'result' ? 'x' : '-', ep: G.posEpoch || 0,
    sc: [s.pts[0], s.pts[1], s.games[0], s.games[1], s.server, s.faults, s.winner], sv: sv ? [sv.server, SV_STATES.indexOf(sv.state), sv.deuce ? 1 : 0, sv.recv] : 0,
    po: G.pointOver ? 1 : 0, r: G.rally, h: G.hitId, st: G.star ? [G.star.x, G.star.z, G.star.side].map(r3) : 0,
    b: [b.p.x, b.p.y, b.p.z, b.v.x, b.v.y, b.v.z, b.acc.x, b.acc.y, b.acc.z].map(r3).concat([b.alive ? 1 : 0, b.held ? 1 : 0, b.hitter, b.bounces, b.serve ? 1 : 0, b.type,
      b.fever ? b.fever.kind : '', b.fever ? b.fever.owner : -1, r3(b.e), r3(b.h), trailMat.color.getHex(), b.special ? b.special.id : '', b.team]),
    p: G.players.map(pSnap), pw: G.players.map(wildSnapP), w: wildSnap(),
    tw: G.hazards.filter((h) => h.kind === 'twister').map((h) => [h.x, h.z].map(r3)),
  };
}
// guest view: host index <-> local index, and the mirror
function netMap(k, n) {
  const toLocal = new Array(n).fill(-1), team = k % 2;
  const mate = n > 2 ? (k + 2) % 4 : -1, opp = [0, 1, 2, 3].filter((i) => i < n && i % 2 !== team);
  toLocal[k] = 0; if (mate >= 0) toLocal[mate] = 2;
  opp.forEach((h, j) => { toLocal[h] = j === 0 ? 1 : 3; });
  const toHost = []; toLocal.forEach((l, h) => { toHost[l] = h; });
  return { toLocal, toHost, flip: team === 1 };
}
const mi = (i) => (i < 0 || !G.nmap ? i : G.nmap.toLocal[i]);
const mt = (t) => (t < 0 ? t : G.netFlip ? 1 - t : t);   // host team -> local team
const mx = (v) => (G.netFlip ? -v : v);                   // host x/z -> local
function applySnapshot(s) {
  const b = G.ball; if (G.players.length !== s.p.length) return;
  const mode = { s: 'serve', r: 'rally', x: 'result' }[s.m];
  const T = (a, c) => (G.netFlip ? [c, a] : [a, c]);
  G.score = { ...G.score, pts: T(s.sc[0], s.sc[1]), games: T(s.sc[2], s.sc[3]), server: mt(s.sc[4]), faults: s.sc[5] };
  G.serve = s.sv ? { server: mi(s.sv[0]), recv: mi(s.sv[3]), state: SV_STATES[s.sv[1]], deuce: !!s.sv[2], t: 0, cpuHitAt: 0 } : null;
  G.pointOver = s.po ? { t: 1 } : null; G.rally = s.r; G.hitId = s.h;
  G.star = s.st ? { x: mx(s.st[0]), z: mx(s.st[1]), side: mx(s.st[2]), t: 0 } : null;
  const B = s.b;
  b.p = { x: mx(B[0]), y: B[1], z: mx(B[2]) }; b.v = { x: mx(B[3]), y: B[4], z: mx(B[5]) }; b.acc = { x: mx(B[6]), y: B[7], z: mx(B[8]) };
  b.alive = !!B[9]; b.held = !!B[10]; b.hitter = mi(B[11]); b.team = mt(B[21]); b.bounces = B[12]; b.serve = !!B[13]; b.type = B[14];
  b.fever = B[15] ? { kind: B[15], owner: mi(B[16]) } : null; b.e = B[17]; b.h = B[18]; trailMat.color.setHex(B[19]);
  b.special = B[20] ? { id: B[20], done: true } : null;
  if (b.fever) feverGlow.material.color.setHex(RACKETS[b.fever.kind].color);
  const put = (p, a, mine) => {
    if (!mine) { p.tx = mx(a[0]); p.tz = mx(a[1]); p.vx = mx(a[2]); p.vz = mx(a[3]); }
    if (a[4] > p.swing + 0.05) { p.swing = a[4]; p.swingFore = !!a[5]; }
    if (a[6] > p.jump + 0.05) p.jump = a[6];
    if (a[7] > 0 && p.dive <= 0.05) { p.dive = a[7]; p.diveVX = mx(a[8]); p.diveVZ = mx(a[9]); p.diveDir = mx(a[22]); }
    if (!mine) { p.dive = a[7]; p.stun = a[10]; }
    else p.stun = Math.max(p.stun, a[10]);
    p.shrink = a[11]; p.taunt = Math.max(p.taunt, a[12]);
    if (a[13] > p.celebrate + 0.1) p.celebrate = a[13];
    if (a[14] > p.sad + 0.1) p.sad = a[14];
    p.hp = a[15]; p.fv = a[16]; p.feverArmed = !!a[17]; p.exhausted = !!a[18];
    p.prep = a[19] ? { ...(p.prep || {}), type: a[19], charge: a[20], t0: G.time, keyT: G.time, combo: 1, power: false } : null;
    p.speedBoost = a[21];
  };
  s.p.forEach((a, h) => { const p = G.players[mi(h)]; if (p) { put(p, a, p.idx === 0); wildApplyP(p, s.pw && s.pw[h]); } });
  wildApply(s.w, mi, mx);
  if (s.ep !== G.netEpoch) {
    G.netEpoch = s.ep; trailPts.length = 0;
    s.p.forEach((a, h) => { const p = G.players[mi(h)]; if (!p) return; if (p.idx === 0) { p.x = mx(a[0]); p.z = mx(a[1]); p.vx = p.vz = 0; } else { p.x = p.tx; p.z = p.tz; } });
  }
  const tws = G.hazards.filter((h) => h.kind === 'twister');
  (s.tw || []).forEach((t, i) => { if (tws[i]) { tws[i].x = mx(t[0]); tws[i].z = mx(t[1]); } });
  if (mode === 'result' && G.mode !== 'result') finishMatch(mt(s.sc[6]));
  else if (mode && mode !== 'result') G.mode = mode;
}
function applyEvent(e) {
  const [, k, ...a] = e.map((v) => (v === null ? undefined : v));
  if (k === 'b') burstRaw(mx(a[0]), a[1], mx(a[2]), a[3], a[4], a[5], a[6], a[7], a[8]);
  else if (k === 'i') impactRaw(mx(a[0]), a[1], mx(a[2]), a[3], a[4]);
  else if (k === 'f') { const o = { ...(a[1] || {}) }; if (typeof o.x === 'number') o.x = mx(o.x); if (typeof o.z === 'number') o.z = mx(o.z); playFxRaw(a[0], o); }
  else if (k === 'c') { if (a[4] === undefined || mi(a[4]) === 0) calloutRaw(a[0], a[1], a[2], a[3]); }
  else if (k === 'l') calloutRaw(scoreLabel(G.score), '', 900);
  else if (k === 'n' && snd[a[0]]) snd[a[0]](...a.slice(1));
  else if (k === 'mv') { const p = G.players[mi(a[1])]; if (p) fireMoveRaw(a[0], p, G.ball, { quiet: true }); }
  else if (k === 'hr') { const p = G.players[mi(a[0])]; if (p) heavyReturnFxRaw(p); }
  else if (k === 'hx') clearHissatsuRaw();
  else if (k === 'wd') { const p = G.players[mi(a[0])]; if (p) { const v = new THREE.Vector3(p.x, 1.2, p.z).project(camera); wildCut(WILD[p.charId], p, (v.x + 1) / 2, (1 - v.y) / 2, false); } }
  else if (k === 'hc') clearHazards();
  else if (k === 'fv') triggerFever({ kind: a[0], owner: 0 }, mx(a[1]), mx(a[2]), FR = L.rng(a[3]));
  else if (k === 'kb') { const p = G.players[mi(a[0])]; if (p && p.idx === 0) { p.x += mx(a[1]); p.z += mx(a[2]); p.vx = mx(a[3]); p.vz = mx(a[4]); } }
}
// guest: own player moves here (no lag), the rest follows the host
function guestStep(dt) {
  G.time += dt;
  const me = G.players[0], b = G.ball; if (!me) return;
  for (const p of G.players) {
    p.dive = Math.max(0, p.dive - dt); p.swing = Math.max(0, p.swing - dt); p.jump = Math.max(0, p.jump - dt);
    p.taunt = Math.max(0, p.taunt - dt); p.hazardCD = Math.max(0, p.hazardCD - dt);
  }
  me.stun = Math.max(0, me.stun - dt);
  const sv = G.serve;
  if (G.mode === 'serve' && sv) {
    if (sv.server === 0 && sv.state === 'ready') {
      const d = humanDir(), lo = sv.deuce ? 0.25 : -(COURT.HW - 0.4), hi = sv.deuce ? COURT.HW - 0.4 : -0.25;
      const [a, c] = rightSign(me) > 0 ? [lo, hi] : [-hi, -lo];
      me.x = clamp(me.x + d.x * 3.5 * dt, Math.min(a, c), Math.max(a, c));
    } else if (sv.server !== 0 && sv.recv === 0) { const d = humanDir(); movePlayer(me, { x: d.x, z: d.y }, dt); }
    if (G.netBot && sv.server === 0) { // test hook: serve by itself
      G.botT = (G.botT || 0) + dt;
      if ((sv.state === 'ready' && G.botT > 1.2) || (sv.state === 'toss' && b.p.y > 2.0 && b.v.y < 0)) { G.botT = 0; pressButton(me, 'A'); }
    }
  } else if (G.mode === 'rally') {
    playerHazards(me, dt);
    const d = G.netBot ? guestBotDir(me) : humanDir();
    if (!G.netBot && me.prep && ballIncomingTo(me) && b.p.z * me.side > 0) {
      const dx = b.p.x - rightSign(me) * me.ch.hand * 0.6 - me.x;
      if (Math.abs(dx) < 1.6 && Math.abs(b.p.z - me.z) < 4) me.x += clamp(dx, -1, 1) * 1.6 * dt;
    }
    movePlayer(me, { x: d.x, z: d.y }, dt);
  }
  const k = 1 - Math.exp(-dt * 16);
  for (const p of G.players) if (p !== me && p.tx !== undefined) { p.x += (p.tx - p.x) * k; p.z += (p.tz - p.z) * k; }
  if (b.alive && !b.held) L.stepBall(b, dt); // free flight between snapshots
  wildGuestStep(dt);
  updateHazards(dt);
}
// test hook: a simple tracker that walks to where the ball will be and swings once per shot
function guestBotDir(me) {
  const b = G.ball;
  if (!ballIncomingTo(me)) return { x: 0, y: 0 };
  if (isDoubles() && !isChaser(me)) { const dx = homeX(me) - me.x, dz = me.side * (COURT.HL - 0.3) - me.z, m = Math.hypot(dx, dz); return m < 0.1 ? { x: 0, y: 0 } : { x: dx / Math.max(m, 0.5), y: dz / Math.max(m, 0.5) }; }
  if (G.botHit !== G.hitId) { G.botHit = G.hitId; pressButton(me, 'A'); }
  let tgt = null;
  for (const s of L.predict(b, 3)) if (s.z * me.side > 3 && s.y < 1.6 && s.bounces >= 1) { tgt = s; break; }
  if (!tgt) return { x: 0, y: 0 };
  const dx = tgt.x - rightSign(me) * me.ch.hand * 0.6 - me.x, dz = tgt.z - me.z;
  const m = Math.hypot(dx, dz); if (m < 0.1) return { x: 0, y: 0 };
  return { x: dx / Math.max(m, 0.5), y: dz / Math.max(m, 0.5) };
}
// host: each guest's position and button presses
const guestOf = (p) => { const id = G.netHumans && G.netHumans[p.idx]; return id ? N.guests().find((g) => g.id === id) : null; };
const gsgn = (p) => (p.team === 1 ? -1 : 1); // guests on team 1 play mirrored
function hostTakeInput() {
  for (const p of G.players) {
    if (!isRemote(p)) continue;
    const g = guestOf(p), i = g && g.i; if (!i) continue;
    const sg = gsgn(p);
    if (i.e === G.posEpoch && Number.isFinite(i.x + i.z)) {
      p.x = clamp(sg * i.x, -COURT.HW - 4.6, COURT.HW + 4.6); p.z = sg * i.z; p.vx = sg * i.vx || 0; p.vz = sg * i.vz || 0;
      const zz = clamp(p.z * p.side, 0.55, COURT.HL + 5.5); p.z = zz * p.side;
    }
    CAP = true;
    for (const a of N.takeActs(g)) {
      if (a[1] === 'b' && typeof a[2] === 'string') pressButton(p, a[2]);
      else if (a[1] === 'cv') { if (p.prep) p.prep.curve = sg * a[2] > 0 ? 1 : -1; }
      else if (a[1] === 'dp') { if (p.prep) p.prep.type = 'drop'; }
      else if (a[1] === 'st' && ['top', 'flat', 'slice', 'drop', 'lob'].includes(a[2])) applyShot(p, a[2]);
    }
    CAP = false;
  }
}
function remoteAim(p) {
  const g = guestOf(p), i = g && g.i, sg = gsgn(p);
  if (i && typeof i.ax === 'number') return { x: 0, z: 0, held: true, target: { x: sg * i.ax, z: sg * i.az } };
  const dx = i ? i.dx || 0 : 0, dy = i ? i.dy || 0 : 0;
  return { x: sg * dx, z: -dy, held: Math.abs(dx) > 0.2 || Math.abs(dy) > 0.2 };
}
function netTick(rdt) {
  const NET = N.NET;
  netSendT += rdt;
  if (NET.role === 'host') {
    if (netSendT >= 1 / 30 && G.players.length >= 2 && G.score) { netSendT = 0; N.hostSend(snapshot()); }
  } else if (NET.role === 'guest') {
    if (NET.lastSnap && NET.lastSnap !== lastApplied) { lastApplied = NET.lastSnap; applySnapshot(NET.lastSnap); }
    for (const e of N.takeEvents()) applyEvent(e);
    const me = G.players[0];
    if (netSendT >= 1 / 30 && me) {
      netSendT = 0;
      const d = humanDir(), g = aimGround();
      // in this guest's own (maybe mirrored) world; the host turns team-1 guests round
      N.guestSend({ e: G.netEpoch, x: r3(me.x), z: r3(me.z), vx: r3(me.vx), vz: r3(me.vz), dx: r3(d.x), dy: r3(d.y), ax: g ? r3(g.x) : null, az: g ? r3(g.z) : null });
    }
  }
}
// ---------------- online menu ----------------
// host: put guests into the 1–3 free places; team-mates may not share a character
function assignSlots() {
  const NET = N.NET, n = G.opts.mode === 'doubles' ? 4 : 2;
  const gs = N.guests().slice(0, n - 1), free = [1, 2, 3].slice(0, n - 1);
  const chars = { 0: G.opts.p0 };
  const ok = (perm) => { const c = { ...chars }; perm.forEach((g, j) => { if (g) c[free[j]] = g.c; }); return !(c[0] && c[2] && c[0] === c[2]) && !(c[1] && c[3] && c[1] === c[3]); };
  const perms = (a) => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((r) => [x, ...r])));
  const filled = gs.concat(new Array(free.length - gs.length).fill(null));
  const best = perms(filled).find(ok) || filled;
  const slots = [{ id: NET.myId, c: G.opts.p0, o: G.opts.o0 }, null, null, null].slice(0, n);
  best.forEach((g, j) => { slots[free[j]] = g ? { id: g.id, c: g.c, o: g.o | 0 } : null; });
  return { slots, clash: !perms(filled).some(ok) };
}
let netGo = 0, netSlots = null;
function netUi() {
  const NET = N.NET, st = NET.status;
  const inRoom = !!NET.role && !['error', 'idle', 'noroom'].includes(st);
  $('netHome').classList.toggle('hidden', inRoom);
  $('netRoom').classList.toggle('hidden', !inRoom);
  $('netCodeBig').textContent = NET.code;
  let slots, mode, clash = false;
  if (NET.role === 'host') {
    const a = assignSlots(); slots = a.slots; clash = a.clash; mode = G.opts.mode || 'singles';
    if (JSON.stringify(slots) !== JSON.stringify(netSlots) || NET.me.mode !== mode) { netSlots = slots; N.patch({ slots, mode }); }
  } else { const h = N.host(); slots = h && h.slots; mode = h && h.mode; }
  const n = mode === 'doubles' ? 4 : 2;
  const card = (s) => { const c = s && CHARACTERS[s.c]; return c ? charDot(c, 40) + `<span>${c.name}</span>` : (s === null && NET.role === 'host' || (slots && s === null)) ? `<span class="cpu">CPU</span>` : '<span class="wait"><i></i><i></i><i></i></span>'; };
  const sl = slots || [];
  $('netT0').innerHTML = [0, 2].filter((i) => i < n).map((i) => `<div class="nc${sl[i] && sl[i].id === NET.myId ? ' me' : ''}">${card(sl[i])}</div>`).join('');
  $('netT1').innerHTML = [1, 3].filter((i) => i < n).map((i) => `<div class="nc${sl[i] && sl[i].id === NET.myId ? ' me' : ''}">${card(sl[i])}</div>`).join('');
  const humans = sl.filter((s) => s).length;
  $('netStart').classList.toggle('hidden', !(NET.role === 'host' && humans >= 2 && !clash));
  const mine = NET.role === 'guest' && sl.some((s) => s && s.id === NET.myId);
  const msg = st === 'error' ? 'つながりませんでした' : st === 'noroom' ? '部屋が見つかりません' : st === 'left' ? 'あいてが抜けました'
    : clash ? '同じチームで同じキャラは選べません'
    : NET.role === 'guest' && slots && !mine ? '満員です'
    : NET.role === 'guest' && mine ? 'ホストのスタートを待っています' : '';
  $('netMsg').textContent = msg;
  // guest: the host pressed start
  const h = NET.role === 'guest' ? N.host() : null;
  if (h && h.st && h.st.go && h.st.go !== netGo && G.mode === 'menu' && mine) { netGo = h.st.go; startNetMatch(h.st, h.slots); }
  if (G.net && st === 'left' && G.mode !== 'menu') { calloutRaw('あいてが抜けました', '', 1800); setTimeout(exitNet, 1800); }
}
N.NET.onChange = netUi;
async function openNet() {
  snd.init(); closePop(false);
  $('net').classList.remove('hidden');
  $('netMsg').textContent = '';
  const ok = await N.onlineAvailable();
  $('netHome').classList.toggle('off', !ok);
  if (!ok) $('netMsg').textContent = /claude/.test(location.hostname + document.referrer) ? 'このページを共有された人どうしで、サインインして開くと遊べます' : '通信の準備ができませんでした';
  setTimeout(() => $(ok ? 'netMake' : 'netBack').focus(), 30);
}
async function netHost() {
  netSlots = null;
  for (let k = 0; k < 3; k++) { if (await N.open('host', N.newCode(), { c: G.opts.p0, o: G.opts.o0, mode: G.opts.mode || 'singles' })) break; } // a code already in use: try another
  netUi();
}
async function netJoin() {
  const code = N.cleanCode($('netCode').value);
  if (code.length !== 4) { $('netCode').focus(); return; }
  $('netCode').blur(); // close the phone keyboard as soon as the code is sent
  await N.open('guest', code, { c: G.opts.p0, o: G.opts.o0 }); netUi();
}
function netStartAsHost() {
  const { slots, clash } = assignSlots(); if (clash || slots.filter((s) => s).length < 2) return;
  netGo = Date.now();
  N.patch({ slots, st: { go: netGo, games: CFG.gamesToWin, surface: CFG.surface, mode: G.opts.mode || 'singles', cpu: pickCpuFor(slots) } });
  startNetMatch(N.NET.me.st, slots);
}
// CPU fill-ins for empty places (team-mates never share a character)
function pickCpuFor(slots) {
  const used = slots.map((s) => s && s.c), out = {};
  const ids = Object.keys(CHARACTERS);
  slots.forEach((s, i) => {
    if (s) return;
    const mate = used[(i + 2) % 4];
    const c = ids.find((k) => !used.includes(k) && k !== mate) || ids.find((k) => k !== mate);
    used[i] = c; out[i] = c;
  });
  return out;
}
function startNetMatch(st, slots) {
  if (!modelsDone) { modelsWait.then(() => startNetMatch(st, slots)); return; }
  const NET = N.NET, n = st.mode === 'doubles' ? 4 : 2;
  const k = NET.role === 'host' ? 0 : slots.findIndex((s) => s && s.id === NET.myId); if (k < 0) return;
  const chars = slots.map((s, i) => (s ? [s.c, s.o | 0] : [st.cpu[i], 0])).slice(0, n);
  if (chars.some((c) => !CHARACTERS[c[0]])) return;
  $('net').classList.add('hidden'); dropFocus();
  if (SURFACES[st.surface] && st.surface !== CFG.surface) { CFG.surface = st.surface; buildCourt(CFG.surface); }
  if (st.games) CFG.gamesToWin = st.games;
  G.net = true; G.autoplay = false; G.netEpoch = -1; lastApplied = null;
  G.nmap = NET.role === 'host' ? null : netMap(k, n); G.netFlip = !!(G.nmap && G.nmap.flip);
  const loc = (h) => (G.nmap ? G.nmap.toLocal[h] : h);
  // humans by host index (the host's own list), then the local order of characters
  G.netHumans = {}; slots.forEach((s, i) => { if (s && i < n) G.netHumans[NET.role === 'host' ? i : loc(i)] = s.id; });
  const o = { mode: st.mode };
  chars.forEach(([c, of], h) => { const l = loc(h); o['p' + l] = c; o['o' + l] = of; });
  if (NET.role === 'guest') { G.netHumans = Object.fromEntries(Object.entries(G.netHumans).map(([l, id]) => [l, id])); }
  startMatch(o);
  NET.status = 'playing';
}
async function exitNet() {
  if (!G.net && !N.NET.role) return;
  G.net = false; G.nmap = null; G.netFlip = false; await N.leave(); $('net').classList.add('hidden'); toMenu();
}
// touch: a cross of shot buttons (up lob, left slice, middle flat, right topspin, down drop), set in from the
// right edge so a finger can slide out of any of them. Pressing one starts the swing with that shot; sliding
// while holding moves the target (sideways = side of the court, up = deeper, down = shorter). Holding before
// the ball comes counts as pressing early (the swing starts as soon as the ball is on its way).
const SHOT_AZ = { flat: 0.55, top: 0.6, slice: 0.3, lob: 0.75, drop: -1 };
const sp = { id: null, sx: 0, sy: 0, type: null, until: 0, sent: false, btn: null };
function shotAimFrom(x, y) {
  const dx = x - sp.sx, dy = y - sp.sy;
  touchAim.on = true; touchAim.ground = null;
  touchAim.ax = clamp(dx / 55, -1, 1); touchAim.az = clamp(SHOT_AZ[sp.type] - dy / 60, -1, 1); // a short slide reaches the lines
  const dot = $('flickDot'), zr = $('flickZone').getBoundingClientRect();
  dot.classList.add('on'); dot.style.left = (sp.sx - zr.left) + 'px'; dot.style.top = (sp.sy - zr.top) + 'px';
  dot.style.setProperty('--fc', FLICK_COL[sp.type]);
  let bar = dot.querySelector('b'); if (!bar) { bar = document.createElement('b'); dot.appendChild(bar); }
  bar.style.width = Math.min(90, Math.hypot(dx, dy)) + 'px'; bar.style.left = '32px'; bar.style.transform = `translate(-32px,0) rotate(${Math.atan2(dy, dx)}rad)`;
}
{
  const pad = $('shotPad');
  pad.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  pad.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    e.preventDefault(); snd.init(); dropFocus();
    try { pad.setPointerCapture(e.pointerId); } catch (_) {}
    if (navigator.vibrate) try { navigator.vibrate(8); } catch (_) {}
    if (sp.btn) sp.btn.classList.remove('on');
    Object.assign(sp, { id: e.pointerId, sx: e.clientX, sy: e.clientY, type: b.dataset.t, until: Infinity, sent: false, btn: b });
    b.classList.add('on'); shotAimFrom(e.clientX, e.clientY);
    const p = G.players[0]; if (!p || G.autoplay) return;
    if (G.mode === 'serve') pressButton(p, 'Y'); // toss / hit
    else shotTick();
  });
  pad.addEventListener('pointermove', (e) => { if (e.pointerId === sp.id) shotAimFrom(e.clientX, e.clientY); });
  const up = (e) => {
    if (e.pointerId !== sp.id) return;
    sp.id = null; sp.until = performance.now() + 600; // a quick tap just before the ball still counts
    if (sp.btn) sp.btn.classList.remove('on');
    $('flickDot').classList.remove('on');
  };
  pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);
}
// every frame: once the ball is on its way to you, start the swing with the held (or just-tapped) shot, once per ball
function shotTick() {
  const p = G.players[0];
  if (!sp.type || !p || G.autoplay) return;
  if (sp.id === null && performance.now() > sp.until) return;
  if (!(G.mode === 'rally' && ballIncomingTo(p))) { sp.sent = false; return; }
  if (sp.sent) return;
  sp.sent = true; setShot(p, sp.type);
}

// phones: never let the browser zoom (a double tap or a two-finger touch zoomed the page and the controls stopped working)
{
  let lastEnd = 0;
  document.addEventListener('touchend', (e) => { // a second tap within 0.35 s would be a double-tap zoom on iPhone
    const now = e.timeStamp;
    if (now - lastEnd < 350 && !(e.target.closest && e.target.closest('input,textarea'))) e.preventDefault();
    lastEnd = now;
  }, { passive: false });
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false }); // pinch (iPhone)
  document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
  for (const id of ['flickZone', 'stickZone']) $(id).addEventListener('touchstart', (e) => e.preventDefault(), { passive: false }); // the play areas take no browser gestures at all
}
$('online').onclick = openNet;
for (const ev of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(ev, () => snd.unlock(), { capture: true, passive: true });
initGuide({ charDot, current: () => G.opts.p0, snd });
$('guideBtn').onclick = () => { snd.init(); snd.ui('open'); openGuide($('guideBtn')); };
$('pauseGuide').onclick = () => { snd.ui('open'); openGuide($('pauseGuide')); };
$('netMake').onclick = netHost;
$('netJoin').onclick = netJoin;
$('netCode').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') netJoin(); });
$('netCode').addEventListener('input', () => { $('netCode').value = N.cleanCode($('netCode').value); });
$('netStart').onclick = netStartAsHost;
$('netBack').onclick = async () => { await N.leave(); $('net').classList.add('hidden'); setTimeout(() => $('go').focus(), 30); };

// ---------------- test hooks ----------------
function runSelfTests() {
  const out = [];
  const ok = (name, pass, detail = '') => out.push({ name, pass: !!pass, detail });
  // 1. shot solver lands on target & clears net
  const r = L.rng(3); let bad = 0, netted = 0;
  for (const type of Object.keys(SHOTS)) for (let i = 0; i < 80; i++) {
    const from = { x: r.range(-5, 5), y: r.range(0.3, 2.4), z: r.range(1, 13) };
    const tgt = { x: r.range(-3.5, 3.5), z: type === 'drop' ? -r.range(1.5, 3) : -r.range(4, 11) };
    const s = L.solveShot(from, tgt, { type, curveDir: 1 });
    const b = L.newBall(); b.alive = true; b.p = { ...from }; b.v = s.v; b.acc = s.acc;
    for (let t = 0; t < 5; t += L.DT) { const ev = L.stepBall(b, L.DT); if (ev.some((e) => e.kind === 'net')) { netted++; break; } const bo = ev.find((e) => e.kind === 'bounce'); if (bo) { if (Math.hypot(bo.x - tgt.x, bo.z - tgt.z) > 0.25) bad++; break; } }
  }
  ok('solver lands on target and clears the net', bad === 0 && netted === 0, `bad=${bad} net=${netted}`);
  // 2. scoring: deuce / advantage / game
  const s = L.newScore(2); [0, 0, 0, 1, 1, 1].forEach((w) => L.awardPoint(s, w));
  const deuce = L.pointLabel(s) === 'デュース'; L.awardPoint(s, 0); const adv = s.pts[0] === 4; const g = L.awardPoint(s, 0);
  ok('scoring deuce → advantage → game', deuce && adv && g.type === 'game' && s.games[0] === 1);
  // 3. service boxes are diagonal
  ok('service box diagonal', L.inServiceBox(-2, -3, 1, true) && !L.inServiceBox(2, -3, 1, true) && L.inServiceBox(2, 3, -1, true) && !L.inServiceBox(2, -7, 1, true));
  // 4. live entities finite & within bounds
  const fin = G.players.every((p) => Number.isFinite(p.x + p.z) && Math.abs(p.x) <= COURT.HW + 4.7 && p.z * p.side >= 0.5) && Number.isFinite(G.ball.p.x + G.ball.p.y + G.ball.p.z);
  ok('players & ball finite and inside their bounds', fin && (!G.stats || G.stats.nan === 0));
  // 5. FV gauge stays within 0..2 and HP within 0..max
  ok('FV/HP ranges', G.players.every((p) => p.fv >= 0 && p.fv <= 2 && p.hp >= 0 && p.hp <= CFG.hpMax));
  return { pass: out.every((o) => o.pass), tests: out };
}

window.__omGame = {
  debugCam: (d) => { G.debugCam = d; },
  netBot: (on) => { G.netBot = !!on; }, // test hook: an AI plays your side of an online match
  netState: () => ({ role: N.NET.role, status: N.NET.status, code: N.NET.code, net: !!G.net }),
  debugPose: (rotY) => { const p = G.players[0]; if (p) p.root.rotation.y = rotY; },
  debugFreeze: (rots) => { G.freezePose = rots || null; }, // hold player 0's limbs in a pose: {armR:[x,y,z], ...}
  debugLook: () => { const r = { chars: 0, meshes: 0, styled: 0, outlines: 0, types: {}, transparent: 0, names: [] }; scene.traverse((o) => { if (o.name && o.name.startsWith('char_')) { r.chars++; r.names.push(o.name); } if (!o.isMesh) return; let ch = false; for (let q = o; q; q = q.parent) if (q.name && q.name.startsWith('char_')) ch = true; if (!ch) return; if (o.userData.isOutline) { r.outlines++; return; } r.meshes++; if (o.userData.styled) r.styled++; if (o.material.transparent) r.transparent++; r.types[o.material.type] = (r.types[o.material.type] || 0) + 1; }); return r; },
  meshStats: () => { // where the triangles and draw calls go: grouped by the top-level object under the scene
    const g = {};
    for (const top of scene.children) {
      let calls = 0, tris = 0, shadow = 0, outl = 0;
      top.traverse((o) => { if (!o.isMesh || !o.visible) return; const n = o.geometry.index ? o.geometry.index.count / 3 : (o.geometry.attributes.position ? o.geometry.attributes.position.count / 3 : 0); const k = o.isInstancedMesh ? o.count : 1; calls++; tris += n * k; if (o.castShadow) shadow++; if (o.userData.isOutline) outl++; });
      if (!calls) continue;
      const key = top.name || (top.userData && top.userData.charId) || top.type + ':' + top.children.length;
      const e = g[key] || (g[key] = { n: 0, calls: 0, tris: 0, shadow: 0, outline: 0 }); e.n++; e.calls += calls; e.tris += Math.round(tris); e.shadow += shadow; e.outline += outl;
    }
    const big = scene.children.filter((c) => c.isGroup && c.children.length > 50)[0];
    const sub = {};
    if (big) for (const c of big.children) { let calls = 0, tris = 0, sh = 0; c.traverse((o) => { if (!o.isMesh || !o.visible) return; calls++; if (o.castShadow) sh++; tris += (o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3) * (o.isInstancedMesh ? o.count : 1); }); const k = (c.name || c.type) + '/' + (c.geometry ? c.geometry.type : '') + (c.isInstancedMesh ? '*' + c.count : '') + (c.material && c.material.name ? '/' + c.material.name : ''); const e = sub[k] || (sub[k] = [0, 0, 0, 0]); e[0]++; e[1] += calls; e[2] += Math.round(tris); e[3] += sh; }
    return { top: Object.entries(g).sort((a, b) => b[1].tris - a[1].tris).slice(0, 8), stage: Object.entries(sub).sort((a, b) => b[1][2] - a[1][2]).slice(0, 25) };
  },
  flickRead: (dx, dy, v) => flickRead(dx, dy, v), // test hook: what a touch flick turns into
  perf: () => ({ fps: Math.round(fps), ...Object.fromEntries(Object.entries(PERF).map(([k, v]) => [k, Math.round(v * 100) / 100])), programs: renderer.info.programs.length, geos: renderer.info.memory.geometries, objects: (() => { let n = 0, m = 0; scene.traverse((o) => { n++; if (o.isMesh && o.visible) m++; }); return [n, m]; })(), dpr: renderer.getPixelRatio(), quality: QUALITY }),
  getState: () => ({ polyHaven: !!G.polyHaven,
    mode: G.mode, time: G.time, score: G.score && { ...G.score },
    ball: { ...G.ball.p, hitter: G.ball.hitter, bounces: G.ball.bounces, fever: G.ball.fever && G.ball.fever.kind },
    players: G.players.map((p) => ({ id: p.charId, x: p.x, z: p.z, hp: p.hp, fv: p.fv, exhausted: p.exhausted, prep: p.prep && p.prep.type, curve: p.prep && p.prep.curve, charge: p.prep && p.prep.charge })),
    wild: { players: G.players.map((p) => ({ id: p.charId, arm: p.wArm, clone: p.cloneT, giant: p.giant, slow: p.slowT, ice: p.iceT, pouch: p.pouchT, scale: p.root.scale.x })), extras: G.extras ? G.extras.filter((x) => x.alive).length : 0, decoys: G.decoys ? G.decoys.filter((x) => x.alive).length : 0, carry: G.ball.carry ? G.ball.carry.idx : -1, meteor: !!(G.ball.wild && G.ball.wild.id === 'meteor') },
    hazards: G.hazards.map((h) => h.kind), star: G.star, fps, models: G.modelSource || 'loading', lastLand: G.lastLand || null, reticle: reticle.visible ? { x: reticle.position.x, z: reticle.position.z } : null,
  }),
  getStats: () => ({ ...G.stats }),
  sendAction: (a) => {
    if (a.type === 'start') { CFG.difficulty = a.difficulty ?? CFG.difficulty; CFG.surface = a.surface ?? CFG.surface; CFG.gamesToWin = a.games ?? CFG.gamesToWin; buildCourt(CFG.surface); G.autoplay = !!a.autoplay; G.simSpeed = a.simSpeed || 1; G.forceSpecial = !!a.forceSpecial; G.wildBoost = a.wildBoost || 1; if (a.seed) R = L.rng(a.seed); startMatch({ p0: a.p0 || G.opts.p0, mode: a.mode || G.opts.mode, ...(a.p1 ? { p1: a.p1 } : {}), ...(a.p2 ? { p2: a.p2, p3: a.p3 } : {}) }); }
    else if (a.type === 'wild') { const p = G.players[a.who || 0]; p.fv = 2; return useWild(p); } // test hook: fire / arm a player's ぶっとび必殺技
    else if (a.type === 'press') pressButton(G.players[0], a.button);
    else if (a.type === 'demoMove') { // test hook: CPU fires its signature move at the human from a fixed spot
      G.autoplay = false; G.simSpeed = a.simSpeed || 1; if (a.seed) R = L.rng(a.seed);
      startMatch({ p0: a.p0 || 'mike', p1: a.p1 });
      const P = G.players[1], H = G.players[0], b = G.ball;
      G.mode = 'rally'; P.x = 0.6; P.z = P.side * (COURT.HL - 1); H.x = 0; H.z = H.side * (COURT.HL + 0.5);
      Object.assign(b, L.newBall()); b.alive = true; b.held = false; b.hitter = 0; b.bounces = 1;
      b.p.x = P.x + 0.7 * rightSign(P); b.p.y = 1.0; b.p.z = P.z; b.v.x = 0; b.v.y = 0; b.v.z = 0;
      P.prep = { type: a.shot || 'top', power: false, lastKey: 'A', keyT: G.time, t0: G.time - 5, charge: 1, combo: 1 };
      P.ai.aim = { x: a.tx ?? -0.3, z: 0.4, held: true };
      doHit(P, 0.7, false);
    }
    else if (a.type === 'menu') toMenu();
    else if (a.type === 'simSpeed') G.simSpeed = a.value;
    return true;
  },
  runSelfTests,
};

// ---------------- boot ----------------
// (modelsDone / modelsWait are declared with var so code above can read them before this line runs)
loadMenu();
buildCourt(CFG.surface);
buildMenu();
setupPreview();
$('go').classList.add('wait');
// Blender models: swap in when loaded (procedural animals until then / if loading fails)
// ---------------- Poly Haven (CC0): sky HDRI + ground scans, embedded in assets/polyhaven-data.js ----------------
async function loadPolyHaven() {
  let PH;
  try { PH = (await import('../assets/polyhaven-data.js')).default; } catch { return false; }
  const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  if (PH.sky) {
    const d = new RGBELoader().setDataType(THREE.FloatType).parse(bytes(PH.sky).buffer);
    const mk = (data) => { const t = new THREE.DataTexture(data, d.width, d.height, THREE.RGBAFormat, THREE.FloatType);
      t.colorSpace = THREE.LinearSRGBColorSpace; t.flipY = true; t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
      t.mapping = THREE.EquirectangularReflectionMapping; t.needsUpdate = true; return t; };
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromEquirectangular(mk(d.data)).texture; pm.dispose();
    scene.environmentIntensity = 0.6;
    // background only: stylised grade (deeper, more saturated blue, softer sun) so the photo sky fits the toy look
    const g = new Float32Array(d.data.length);
    for (let i = 0; i < g.length; i += 4) {
      let r = d.data[i], gg = d.data[i + 1], b = d.data[i + 2];
      const L = 0.2126 * r + 0.7152 * gg + 0.0722 * b, k = 1 / (1 + L * 0.35);
      r = L + (r - L) * 2.0; gg = L + (gg - L) * 2.0; b = L + (b - L) * 2.0;
      g[i] = Math.max(0, r * 0.72 * k); g[i + 1] = Math.max(0, gg * 0.86 * k); g[i + 2] = Math.max(0, b * 1.12 * k); g[i + 3] = 1;
    }
    scene.background = mk(g); scene.backgroundIntensity = 1.0; scene.backgroundBlurriness = 0;
    scene.fog.color.setHex(0xa6cff3);
  }
  for (const [k, b64] of Object.entries(PH)) {
    if (k === 'sky' || k === 'credits') continue;
    const img = await createImageBitmap(new Blob([bytes(b64)]), { imageOrientation: 'flipY' });
    const t = new THREE.Texture(img); t.flipY = false;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    t.colorSpace = k.endsWith('_diff') ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true; PHTEX[k] = t;
  }
  buildCourt(CFG.surface);
  return true;
}
loadPolyHaven().then((ok) => { G.polyHaven = ok; }).catch((e) => { G.polyHaven = false; console.warn('Poly Haven assets not loaded', e); });
modelsWait = loadAnimalModels()
  .then((ok) => { G.modelSource = ok ? charModelSource : 'procedural'; })
  .catch((e) => { G.modelSource = 'procedural'; console.warn('model load failed, using procedural animals', e); })
  .then(() => { modelsDone = true; $('go').classList.remove('wait'); if (G.mode === 'menu') { buildMenu(); setupPreview(); } });
requestAnimationFrame(frame);
