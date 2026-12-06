// view.js — three.js の描画。ロジックの状態を写すだけで、判定には触れない。
import * as SH from './shaders.js';
export const ELCOL = {
  1: { core: 0xfff1c9, main: 0xff7a2f, dark: 0x7a2410 },
  2: { core: 0xffffff, main: 0x7fdcff, dark: 0x2a6fa8 },
  3: { core: 0xfffbe0, main: 0xffd93b, dark: 0x6a4fd0 },
  4: { core: 0xffe9c4, main: 0xc98a4b, dark: 0x5e3b1e },
  5: { core: 0xffffff, main: 0xa6f0c6, dark: 0x3f9a78 },
  6: { core: 0xf0e8ff, main: 0x8f7bff, dark: 0x2f1f7a }, // 重力
  7: { core: 0xf0c8ff, main: 0xb04ad0, dark: 0x2a1038 }, // 闇
  8: { core: 0xf0ffd0, main: 0x7fd04a, dark: 0x2f6a24 }, // 草
  9: { core: 0xffe0d0, main: 0xe0553f, dark: 0x5a1a14 }, // 獣
  10: { core: 0xffffff, main: 0xd3dde8, dark: 0x4a5568 }, // 刃
};
export const SPELL_COL = { FF: 0xff7a2f, II: 0x7fdcff, LL: 0xffd93b, FI: 0xe8f4ff, FL: 0xff5a2a, IL: 0x9fe8ff, EE: 0xc9a070, FE: 0xff8a3a, IE: 0x9fd8e8, LE: 0xc9b3ff, WW: 0xb8f5d0, FW: 0xffa040, IW: 0xcdefff, LW: 0xfff07a, EW: 0xd8b890,
  sF: 0xff9a4a, sI: 0xa9e6ff, sL: 0xffe86a, sE: 0xcaa67a, sW: 0xc6f7dc, sG: 0xa99bff, sD: 0xb48fd8, sP: 0x9fe070,
  aF: 0xff7a2f, aI: 0x7fdcff, aL: 0xffd93b, aE: 0xc9a070, aW: 0xb8f5d0, mF: 0xff8a3a, mI: 0x9fe8ff, mL: 0xfff07a, mE: 0xd8b890, mW: 0xd9fbe6,
  aG: 0x9f8bff, mG: 0xb3a3ff, GG: 0x8f7bff, FG: 0xff8a6a, IG: 0xa9c8ff, LG: 0xc9b3ff, EG: 0xb8a0d8, WG: 0xc0d0ff,
  aD: 0xc07fe0, mD: 0xa98fc8, DD: 0xa070c8, GD: 0x9080e0, FD: 0xd06ab0, ID: 0x9fb8e8, LD: 0xd080f0, ED: 0xa893c8, WD: 0x9a8fb0,
  aP: 0x8fd85a, mP: 0xa8e070, PP: 0x6fbe4a, GP: 0x9ab870, DP: 0xa8c85a, FP: 0xffa23a, IP: 0x9fe0c0, LP: 0xd8e85a, EP: 0x7fd070, WP: 0xc8d85a };
// 獣・刃(第21版)の技の色。もとの8属性との組み合わせ技は、2つの色の中間
Object.assign(SPELL_COL, { aB: 0xe0553f, sB: 0xc8452f, mB: 0xf07a5a, aS: 0xd3dde8, sS: 0xe6eef6, mS: 0xf2f6fa, zC: 0xff6a4a, zR: 0xff8a5a, BB: 0xd0402a, SS: 0xe8f0f8, BS: 0xe09a90 });
{ const mix = (a, b) => (((a >> 16 & 255) + (b >> 16 & 255)) >> 1) << 16 | (((a >> 8 & 255) + (b >> 8 & 255)) >> 1) << 8 | ((a & 255) + (b & 255)) >> 1;
  'FILEWGDP'.split('').forEach((c, i) => { SPELL_COL[c + 'B'] = mix(ELCOL[i + 1].main, 0xe0553f); SPELL_COL[c + 'S'] = mix(ELCOL[i + 1].main, 0xf0f4f8); }); }
// 弾の尾、当たったとき、じわじわ効くダメージの色
const TRAIL = { aG: [0x8f7bff, 0xffffff], aD: [0xc04fd0, 0x5a2a8a], aP: [0x8fd85a, 0xe8ffc0], DP: [0x9ac04a, 0xc04fd0], FD: [0xb04ad0, 0xff7ae0], GP: [0x7fa860, 0xd8b890] };
const DOTC = { aP: 0x8fd85a, WP: 0xc8d85a, DP: 0xc04fd0, DD: 0xa070c8, PP: 0x6fbe4a, GG: 0x8f7bff };
const ZONEC = { tornado: 0xb8f5d0, storm: 0xfff07a, blizzard: 0xcdefff, hole: 0x8f7bff, abyss: 0xa070c8, thorns: 0x6fbe4a, blaze: 0xffa23a, mist: 0x9a8fb0 };
const METC = { FL: 0xff5a2a, FG: 0xff5a2a, IG: 0x9fd8ff, GD: 0x9080e0 };
export const IMP_COL = [0xff5a4a, 0x4aa8ff, 0xffd34a]; // 使い魔の3つの枠の色
export const MAGE_COL = [0x2fbf7a, 0xd94f9a, 0x2f66d8, 0x4a4f5e];

export function createView(THREE, canvas, C, SPELLS, PROP, groundAt) {
  const R0 = C.ARENA_R;
  // 高低差: 演出は「足もとの高さ Y0」を足して置く。イベントや各物体の処理の前に Y0 を合わせる
  let Y0 = 0, curS = null;
  const gAt = (x, z) => (curS && groundAt ? groundAt(curS, x, z) : 0);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const COARSE = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches; // スマホ・タブレット
  const PR0 = Math.min(window.devicePixelRatio || 1, COARSE ? 1.25 : 1.5);                   // スマホは画素の密度が高いので、上限を低めにする
  renderer.setPixelRatio(PR0);
  renderer.shadowMap.enabled = true;
  // ブラウザがグラフィックボードを使わず、CPUで絵を描いているか(ハードウェア アクセラレーションが切れている等)。その場合はとても遅いので、最初から軽い画質にする
  let gpuName = '';
  try { const g = renderer.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'); gpuName = String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER) || ''); } catch (e) { /* 名前が取れない */ }
  const software = /basic render|swiftshader|llvmpipe|software|softpipe/i.test(gpuName);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xf6cfae, 70, 300);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 900);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const tmpV = V(0, 0, 0), tmpV2 = V(0, 0, 0), tmpM = new THREE.Matrix4(), tmpS = V(1, 1, 1), tmpC = new THREE.Color();
  const colCache = new Map();
  const col = (hex) => { let c = colCache.get(hex); if (!c) { c = new THREE.Color(hex); colCache.set(hex, c); } return c; };
  let time = 0, frameDt = 0.016;
  const uTime = { value: 0 }; // シェーダー共通の時間
  const hooks = { shaderError: null };
  renderer.info.autoReset = false;

  // ---- テクスチャ(その場で描く) ----
  function canvasTex(w, h, draw) {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    draw(cv.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const texGlow = canvasTex(128, 128, (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.75)');
    r.addColorStop(0.6, 'rgba(255,255,255,0.18)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, w, w);
  });
  const texSmoke = canvasTex(128, 128, (g, w) => {
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9, x = w / 2 + Math.cos(a) * w * 0.13, y = w / 2 + Math.sin(a * 1.7) * w * 0.13, rr = w * (0.26 + (i % 3) * 0.04);
      const r = g.createRadialGradient(x, y, 0, x, y, rr);
      r.addColorStop(0, 'rgba(255,255,255,0.5)'); r.addColorStop(0.7, 'rgba(255,255,255,0.22)'); r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r; g.fillRect(0, 0, w, w);
    }
  });
  const texSky = canvasTex(8, 256, (g, w, h) => {
    const r = g.createLinearGradient(0, 0, 0, h);
    r.addColorStop(0, '#4f86e0'); r.addColorStop(0.3, '#8fb2f2'); r.addColorStop(0.47, '#ffe2bd');
    r.addColorStop(0.53, '#ffc9a0'); r.addColorStop(0.7, '#e7a6b4'); r.addColorStop(1, '#a98fd0');
    g.fillStyle = r; g.fillRect(0, 0, w, h);
  });
  const texFloor = canvasTex(2048, 2048, (g, w) => { // 魔法城の中: 大広間は市松の大理石と魔法陣、翼の間は板張りに赤い絨毯、隅の間は濃い板張りに敷物、外は露台の石
    const s = w / (R0 * 2), cx = w / 2, X = (v) => cx + v * s;
    let seed = 7; const rr = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const rect = (x0, z0, x1, z1, c) => { g.fillStyle = c; g.fillRect(X(x0), X(z0), (x1 - x0) * s, (z1 - z0) * s); };
    const four = (fn) => { for (let k = 0; k < 4; k++) { g.save(); g.translate(cx, cx); g.rotate(k * Math.PI / 2); g.translate(-cx, -cx); fn(); g.restore(); } };
    // 露台(城の外): 大きな石畳
    g.fillStyle = '#7d7888'; g.fillRect(0, 0, w, w);
    for (let i = -R0; i < R0; i += 2) for (let j = -R0; j < R0; j += 2) { g.fillStyle = `hsl(${255 + rr() * 10},${6 + rr() * 5}%,${56 + rr() * 9}%)`; g.fillRect(X(i) + 1.5, X(j) + 1.5, 2 * s - 3, 2 * s - 3); }
    g.strokeStyle = 'rgba(120,96,220,.6)'; g.lineWidth = 0.3 * s; g.beginPath(); g.arc(cx, cx, (R0 - 3) * s, 0, 6.3); g.stroke();
    // 城の中の下地
    rect(-45.8, -45.8, 45.8, 45.8, '#5f5868');
    // 外まわりの廊下(第15版): 青みの石の敷石と、一周する青い絨毯
    four(() => {
      for (let i = 33.2; i < 44.6; i += 1.9) for (let j = -44.6; j < 44.6; j += 1.9) { g.fillStyle = `hsl(${222 + rr() * 12},${10 + rr() * 6}%,${48 + rr() * 9}%)`; g.fillRect(X(i) + 1, X(j) + 1, 1.9 * s - 2, 1.9 * s - 2); }
      rect(37.7, -40.1, 40.1, 40.1, '#2f4f8a'); rect(37.7, -40.1, 37.9, 40.1, '#e0b63a'); rect(39.9, -40.1, 40.1, 40.1, '#e0b63a');
    });
    // 隅の間: 濃い板張り(斜めの板)と丸い敷物
    four(() => {
      rect(10, 10, 32, 32, '#7a5636');
      for (let i = 10; i < 32; i += 0.5) { g.fillStyle = `hsl(${26 + rr() * 6},${34 + rr() * 8}%,${30 + rr() * 9}%)`; g.fillRect(X(i) + 0.5, X(10), 0.5 * s - 1, 22 * s); }
      for (let j = 10; j < 32; j += 2.5) { g.fillStyle = 'rgba(40,24,12,.35)'; g.fillRect(X(10), X(j + rr()), 22 * s, 1.5); }
      g.fillStyle = '#2f4f8a'; g.beginPath(); g.arc(X(24.5), X(25.5), 2.6 * s, 0, 6.3); g.fill(); g.strokeStyle = '#e0b63a'; g.lineWidth = 0.22 * s; g.stroke();
      g.strokeStyle = '#9fb8ff'; g.lineWidth = 0.1 * s; g.beginPath(); g.arc(X(24.5), X(25.5), 1.7 * s, 0, 6.3); g.stroke();
    });
    // 翼の間: 明るい板張りと、アーチから大扉へ続く赤い絨毯
    four(() => {
      rect(14, -9, 32, 9, '#a9784a');
      for (let j = -9; j < 9; j += 0.5) { g.fillStyle = `hsl(${28 + rr() * 6},${38 + rr() * 8}%,${44 + rr() * 9}%)`; g.fillRect(X(14), X(j) + 0.5, 18 * s, 0.5 * s - 1); }
      for (let i = 14; i < 32; i += 3) { g.fillStyle = 'rgba(50,30,14,.3)'; g.fillRect(X(i + rr() * 2), X(-9), 1.5, 18 * s); }
      rect(14, -1.6, 37.7, 1.6, '#8a2434'); rect(14, -1.6, 37.7, -1.35, '#e0b63a'); rect(14, 1.35, 37.7, 1.6, '#e0b63a');
    });
    // 大広間: 市松の大理石(2m)、中央に大きな魔法陣と8属性の紋
    for (let i = -14; i < 14; i += 2) for (let j = -14; j < 14; j += 2) { const lt = ((i + j) / 2) % 2 === 0; g.fillStyle = lt ? `hsl(40,${24 + rr() * 6}%,${84 + rr() * 5}%)` : `hsl(262,${14 + rr() * 5}%,${66 + rr() * 6}%)`; g.fillRect(X(i) + 1, X(j) + 1, 2 * s - 2, 2 * s - 2); }
    g.strokeStyle = 'rgba(104,78,210,.85)'; g.lineWidth = 0.3 * s; for (const r of [4.9, 10.6, 12.2]) { g.beginPath(); g.arc(cx, cx, r * s, 0, 6.3); g.stroke(); }
    g.lineWidth = 0.14 * s; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * 0.7854 + 0.3927, a2 = a + 0.7854 * 3; g.moveTo(cx + Math.cos(a) * 10.6 * s, cx + Math.sin(a) * 10.6 * s); g.lineTo(cx + Math.cos(a2) * 10.6 * s, cx + Math.sin(a2) * 10.6 * s); } g.stroke();
    for (let i = 0; i < 24; i++) { const a = i * 0.2618; g.fillStyle = i % 3 ? 'rgba(104,78,210,.8)' : 'rgba(224,182,58,.95)'; g.beginPath(); g.arc(cx + Math.cos(a) * 11.4 * s, cx + Math.sin(a) * 11.4 * s, 0.2 * s, 0, 6.3); g.fill(); }
    ['#ff7a2f', '#7fdcff', '#ffd93b', '#c98a4b', '#a6f0c6', '#8f7bff', '#b04ad0', '#7fd04a'].forEach((c, i) => {
      const a = i * 0.7854 + 0.3927; g.fillStyle = c; g.beginPath(); g.arc(cx + Math.cos(a) * 7.6 * s, cx + Math.sin(a) * 7.6 * s, 0.6 * s, 0, 6.3); g.fill(); g.strokeStyle = '#3a2f4a'; g.lineWidth = 0.12 * s; g.stroke();
    });
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${rr() < 0.5 ? '40,34,50' : '240,235,245'},${0.03 + rr() * 0.05})`; g.fillRect(rr() * w, rr() * w, 3, 3); }
  });
  texFloor.anisotropy = 8;

  // ---- 空・光 ----
  const lin = (hex) => ({ value: new THREE.Color(hex) });
  const SUN = new THREE.Vector3(36, 30, 22).normalize(); // 低めの夕日: 影が長く、光の筋が出やすい
  const sky = new THREE.Mesh(new THREE.SphereGeometry(450, 32, 20), new THREE.ShaderMaterial({
    vertexShader: SH.vsMesh, fragmentShader: SH.fsSky, side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime, uTop: lin(0x4f86e0), uMid: lin(0x9fbcf4), uHor: lin(0xffd9b4), uLow: lin(0xb39ad6), uSun: lin(0xffd9a0), uSunDir: { value: SUN.clone() } },
  }));
  const shMat = (fs, uniforms, o = {}) => new THREE.ShaderMaterial({ vertexShader: SH.vsMesh, fragmentShader: fs, uniforms: { uTime, ...uniforms }, ...o });
  const fireMat = shMat(SH.fsFire, { uHot: lin(0xfff3c4), uMid: lin(0xff7a1e), uDark: lin(0x7a1c08), uAlpha: { value: 1 } });
  const iceMat = shMat(SH.fsIce, { uBase: lin(0xbfeaff), uRim: lin(0xe8fbff), uDeep: lin(0x2a78b8), uAlpha: { value: 1 } });
  const darkFireMat = shMat(SH.fsFire, { uHot: lin(0xf4c0ff), uMid: lin(0x9a2fd0), uDark: lin(0x1a0828), uAlpha: { value: 1 } });
  const leafMat = new THREE.MeshLambertMaterial({ color: 0x7fd04a, flatShading: true }), leafDark = new THREE.MeshLambertMaterial({ color: 0x3f8f3a, flatShading: true });
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x7a5a3a, flatShading: true }), voidMat = new THREE.MeshBasicMaterial({ color: 0x0a0612 });
  const spireMat = new THREE.MeshLambertMaterial({ color: 0x3a2f4a, emissive: 0x5a2f9a, emissiveIntensity: 0.45, flatShading: true });
  const totemGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff07a).multiplyScalar(2.2) });
  const swirlMat = (hex, alpha, spin) => shMat(SH.fsSwirl, { uColor: lin(hex), uAlpha: { value: alpha }, uSpin: { value: spin } }, { transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const windMatA = swirlMat(0xe8fff2, 0.75, 3.4), windMatB = swirlMat(0xb8f5d0, 0.6, 5.2), snowMat = swirlMat(0xeaf8ff, 0.42, 1.1);
  scene.add(sky);
  scene.add(new THREE.HemisphereLight(0xd6e4ff, 0xe0b890, 1.7));
  const sun = new THREE.DirectionalLight(0xffe9cc, 2.4);
  sun.position.copy(SUN).multiplyScalar(84); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera; sc.left = -50; sc.right = 50; sc.top = 50; sc.bottom = -50; // 影は城の中(一辺約92m)だけ sc.near = 5; sc.far = 190;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
  scene.add(sun); scene.add(sun.target);

  // ---- 浮島 ----
  const SEG = 72;
  const floorGeo = new THREE.CircleGeometry(R0, SEG); floorGeo.rotateX(-Math.PI / 2);
  const fPos = floorGeo.attributes.position, fUv = floorGeo.attributes.uv, rimDir = [];
  for (let i = 0; i < fPos.count; i++) {
    const x = fPos.getX(i), z = fPos.getZ(i), l = Math.hypot(x, z);
    rimDir.push(l > 0.01 ? [x / l, z / l] : null);
    fUv.setXY(i, x / (2 * R0) + 0.5, -z / (2 * R0) + 0.5);
  }
  const floor = new THREE.Mesh(floorGeo, new THREE.MeshLambertMaterial({ map: texFloor }));
  floor.receiveShadow = true; scene.add(floor);
  const rock = new THREE.MeshLambertMaterial({ color: 0x8f7a68, flatShading: true });
  const rockDark = new THREE.MeshLambertMaterial({ color: 0x6f5d52, flatShading: true });
  const side = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.86, 3.2, 40, 1, true), rock); side.position.y = -1.6; scene.add(side);
  const under = new THREE.Mesh(new THREE.ConeGeometry(0.86, 11, 11), rockDark); under.rotation.x = Math.PI; under.position.y = -8.7; scene.add(under);
  const rimGeo = new THREE.RingGeometry(0.975, 1.0, 72); rimGeo.rotateX(-Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, new THREE.MeshBasicMaterial({ color: 0xfff3d0, transparent: true, opacity: 0.9 })); rim.position.y = 0.03; scene.add(rim);
  // 安全な範囲の壁(円筒)と、その外の地面にかぶせる赤い輪
  const safeWallGeo = new THREE.CylinderGeometry(1, 1, 1, 96, 3, true); safeWallGeo.translate(0, 0.5, 0);
  const safeWallMat = new THREE.ShaderMaterial({ vertexShader: SH.vsMesh, fragmentShader: SH.fsSwirl, uniforms: { uTime, uColor: lin(0xff5a3a), uAlpha: { value: 0.45 }, uSpin: { value: 0.25 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const safeWall = new THREE.Mesh(safeWallGeo, safeWallMat); safeWall.position.y = -1; safeWall.visible = false; safeWall.renderOrder = 8; scene.add(safeWall);
  const safeOutGeo = new THREE.RingGeometry(1, 14, 96, 1); safeOutGeo.rotateX(-Math.PI / 2);
  const safeOut = new THREE.Mesh(safeOutGeo, new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: 0.16, depthWrite: false, fog: false })); safeOut.position.y = 0.06; safeOut.visible = false; safeOut.renderOrder = 4; scene.add(safeOut);
  let lastR = -1;
  function setArenaR(r, shrinking) {
    if (r !== lastR) {
      lastR = r;
      for (let i = 0; i < fPos.count; i++) {
        const d = rimDir[i]; if (!d) continue;
        fPos.setXYZ(i, d[0] * r, 0, d[1] * r); fUv.setXY(i, d[0] * r / (2 * R0) + 0.5, -d[1] * r / (2 * R0) + 0.5);
      }
      fPos.needsUpdate = true; fUv.needsUpdate = true; floorGeo.computeBoundingSphere();
      side.scale.set(r, 1, r); under.scale.set(r, 1, r); rim.scale.set(r, 1, r);
    }
    if (shrinking) { const p = 0.5 + 0.5 * Math.sin(time * 9); rim.material.color.setRGB(1, 0.35 + 0.25 * p, 0.2); rim.material.opacity = 0.75 + 0.25 * p; }
    else { rim.material.color.setHex(0xfff3d0); rim.material.opacity = 0.9; }
  }

  // ---- 遠景 ----
  const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x554a48 });
  const sphLow = new THREE.SphereGeometry(1, 9, 7);
  const clouds = new THREE.Group(); scene.add(clouds);
  for (let i = 0; i < 16; i++) {
    const g = new THREE.Group(), a = i * 2.4, d = R0 + 26 + (i * 37 % 90);
    g.position.set(Math.cos(a) * d, -26 + (i * 13 % 34), Math.sin(a) * d);
    for (let k = 0; k < 4; k++) {
      const m = new THREE.Mesh(sphLow, cloudMat), s = 6 + ((i + k * 5) % 5) * 1.6;
      m.scale.set(s * 1.5, s * 0.6, s); m.position.set((k - 1.5) * s * 0.9, (k % 2) * s * 0.18, (k % 3 - 1) * s * 0.4); g.add(m);
    }
    clouds.add(g);
  }
  const grass = new THREE.MeshLambertMaterial({ color: 0x93c46a, flatShading: true });
  const ico = new THREE.IcosahedronGeometry(1, 0), ico1 = new THREE.IcosahedronGeometry(1, 1);
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9 + 0.4, d = R0 + 20 + (i * 23 % 60), s = 4 + (i * 7 % 6);
    const g = new THREE.Group(); g.position.set(Math.cos(a) * d, -8 + (i * 11 % 26), Math.sin(a) * d);
    const b = new THREE.Mesh(ico, rock); b.scale.set(s * 1.3, s * 0.9, s * 1.1); b.rotation.set(i, i * 2, 0); g.add(b);
    const t = new THREE.Mesh(sphLow, grass); t.scale.set(s * 1.05, s * 0.3, s * 0.95); t.position.y = s * 0.55; g.add(t);
    scene.add(g);
  }
  const beacons = [];
  const octa = new THREE.OctahedronGeometry(1, 0);
  [0xff7a2f, 0x7fdcff, 0xffd93b, 0xffffff].forEach((c, i) => {
    const m = new THREE.Mesh(octa, new THREE.MeshBasicMaterial({ color: c })); m.scale.set(0.7, 1.9, 0.7);
    const a = i * Math.PI / 2 + Math.PI / 4; m.position.set(Math.cos(a) * (R0 + 5), 3, Math.sin(a) * (R0 + 5));
    scene.add(m); beacons.push(m);
  });

  const easeOut = (k) => 1 - (1 - k) * (1 - k) * (1 - k);
  // ---- 粒子 ----
  function makeParticles(max, tex, blending, fadeColor) {
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending, fog: false });
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, max);
    mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = fadeColor ? 12 : 11;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < max; i++) mesh.setColorAt(i, tmpC.setRGB(1, 1, 1));
    scene.add(mesh);
    const P = [];
    return {
      mesh,
      add(x, y, z, vx, vy, vz, life, s0, s1, hex, g = 0, drag = 0, fin = 0) { if (P.length < max) P.push({ x, y: y + Y0, z, vx, vy, vz, life, max: life, s0, s1, c: col(hex), g, drag, fin }); },
      update(dt, q) {
        let n = 0;
        for (let i = P.length - 1; i >= 0; i--) {
          const p = P[i]; p.life -= dt;
          if (p.life <= 0) { P[i] = P[P.length - 1]; P.pop(); continue; }
          p.vy -= p.g * dt;
          if (p.drag) { const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; p.vz *= k; }
          p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        }
        for (const p of P) {
          const k = p.life / p.max; let size = p.s1 + (p.s0 - p.s1) * k, f = 1;
          if (fadeColor) { f = Math.min(1, k * 1.6); if (p.fin) f *= Math.min(1, (p.max - p.life) / p.fin); } else size *= Math.min(1, k * 3.2) * Math.min(1, (1 - k) * 8 + 0.3);
          tmpS.set(size, size, size); tmpM.compose(tmpV.set(p.x, p.y, p.z), q, tmpS);
          mesh.setMatrixAt(n, tmpM); mesh.setColorAt(n, tmpC.copy(p.c).multiplyScalar(f)); n++;
        }
        mesh.count = n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      },
    };
  }
  const glow = makeParticles(900, texGlow, THREE.AdditiveBlending, true);
  const smoke = makeParticles(320, texSmoke, THREE.NormalBlending, false);
  const R = (a = 1) => (Math.random() * 2 - 1) * a;
  // 火花: 速さの向きに伸びる細い光。重さで落ちる
  function makeStreaks(max) {
    const mat = new THREE.MeshBasicMaterial({ map: texGlow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, max);
    mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = 13; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < max; i++) mesh.setColorAt(i, tmpC.setRGB(1, 1, 1));
    scene.add(mesh);
    const P = [];
    return {
      mesh,
      add(x, y, z, vx, vy, vz, life, w, hex, g = 14, drag = 1, len = 0.06) { if (P.length < max) P.push({ x, y: y + Y0, z, vx, vy, vz, life, max: life, w, c: col(hex), g, drag, len }); },
      update(dt, cam) {
        let n = 0;
        for (let i = P.length - 1; i >= 0; i--) {
          const p = P[i]; p.life -= dt;
          if (p.life <= 0) { P[i] = P[P.length - 1]; P.pop(); continue; }
          p.vy -= p.g * dt; const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; p.vz *= k;
          p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        }
        for (const p of P) {
          const k = p.life / p.max, sp = Math.hypot(p.vx, p.vy, p.vz) || 1e-3;
          const ax = p.vx / sp, ay = p.vy / sp, az = p.vz / sp, cx = cam.x - p.x, cy = cam.y - p.y, cz = cam.z - p.z;
          let sx = cy * az - cz * ay, sy = cz * ax - cx * az, sz = cx * ay - cy * ax; const sl = Math.hypot(sx, sy, sz);
          if (sl < 1e-4) continue; sx /= sl; sy /= sl; sz /= sl;
          const nx = ay * sz - az * sy, ny = az * sx - ax * sz, nz = ax * sy - ay * sx;
          const L = Math.max(p.w, Math.min(3.4, sp * p.len)), W = p.w * (0.35 + 0.65 * k);
          tmpM.set(ax * L, sx * W, nx, p.x, ay * L, sy * W, ny, p.y, az * L, sz * W, nz, p.z, 0, 0, 0, 1);
          mesh.setMatrixAt(n, tmpM); mesh.setColorAt(n, tmpC.copy(p.c).multiplyScalar(1.7 * Math.min(1, k * 2.2))); n++;
        }
        mesh.count = n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      },
    };
  }
  const streaks = makeStreaks(420);
  // 煙のかたまり: でこぼこの球。熱いうちは中から光り、冷えると影のついた煙になり、欠けながら消える
  const icoPuff = new THREE.IcosahedronGeometry(1, 3), puffQ = new THREE.Quaternion();
  function makePuffs(max, hot, warm, dark, light) {
    const mat = new THREE.ShaderMaterial({ vertexShader: SH.vsPuff, fragmentShader: SH.fsPuff, uniforms: { uTime, uHot: lin(hot), uWarm: lin(warm), uDark: lin(dark), uLight: lin(light), uSunDir: { value: SUN.clone() } } });
    const mesh = new THREE.InstancedMesh(icoPuff, mat, max);
    mesh.frustumCulled = false; mesh.count = 0; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < max; i++) mesh.setColorAt(i, tmpC.setRGB(0, 0, 0.5));
    scene.add(mesh);
    const P = [];
    return {
      mesh,
      // heat: 出だしの熱(0〜1) / heatDur: 冷えるまでの秒 / tone: 煙の明るさ(0 黒煙 〜 1 土けむり) / g: 負で上へ
      add(x, y, z, vx, vy, vz, life, s0, s1, heat = 0, heatDur = 0.3, tone = 0.5, g = -1, drag = 3) {
        if (P.length >= max) return;
        const a = R(1), b = R(1), c = R(1), d = R(1), l = Math.hypot(a, b, c, d) || 1;
        P.push({ x, y: y + Y0, z, vx, vy, vz, life, max: life, s0, s1, heat, heatDur, tone, g, drag, qx: a / l, qy: b / l, qz: c / l, qw: d / l });
      },
      update(dt) {
        let n = 0;
        for (let i = P.length - 1; i >= 0; i--) {
          const p = P[i]; p.life -= dt;
          if (p.life <= 0) { P[i] = P[P.length - 1]; P.pop(); continue; }
          p.vy -= p.g * dt; const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; p.vz *= k;
          p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        }
        for (const p of P) {
          const age = p.max - p.life, u = age / p.max, gone = Math.pow(Math.max(0, (u - 0.62) / 0.38), 1.4) * 0.8;
          const size = (p.s0 + (p.s1 - p.s0) * easeOut(Math.min(1, age / 0.24))) * (1 + 0.25 * u) * (1 - 0.75 * Math.pow(Math.max(0, (u - 0.5) / 0.5), 2));
          const h = Math.max(0, 1 - age / p.heatDur);
          tmpS.set(size, size, size); puffQ.set(p.qx, p.qy, p.qz, p.qw); tmpM.compose(tmpV.set(p.x, p.y, p.z), puffQ, tmpS);
          mesh.setMatrixAt(n, tmpM); mesh.setColorAt(n, tmpC.setRGB(p.heat * h * h, gone, Math.min(1, p.tone + 0.25 * u))); n++;
        }
        mesh.count = n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      },
    };
  }
  const puffs = {
    warm: makePuffs(120, 0xfff1c0, 0xff6a1e, 0x5a4e48, 0xf6f0e6),
    cold: makePuffs(48, 0xffffff, 0x7fd0ff, 0x7fa8c8, 0xf4fbff),
    dark: makePuffs(48, 0xf4c0ff, 0x9a2fd0, 0x2a1c3a, 0x8a78a8),
  };
  const PAL = {
    warm: { flash: 0xfff6d8, ring: 0xffc27a, light: 0xff8a3a, ember: 0xffb060, sparks: [0xfff1c0, 0xffb14a, 0xff6a1e] },
    cold: { flash: 0xffffff, ring: 0x9fe8ff, light: 0x9fd8ff, ember: 0xbfefff, sparks: [0xffffff, 0x9fe8ff, 0x7fc8ff] },
    dark: { flash: 0xf4d8ff, ring: 0xb04ad0, light: 0x9a3fd0, ember: 0xc86ae0, sparks: [0xf4c0ff, 0xb04ad0, 0x7a3fd0] },
  };
  // 画面全体の効果(白飛び・色ずれ・暗転)。後処理が毎フレーム読む
  const fxs = { white: 0, chroma: 0, dark: 0, darkT: 0, tint: new THREE.Vector3(0.8, 0.86, 1.1), tintT: new THREE.Vector3(0.8, 0.86, 1.1), lift: new THREE.Vector3(), sp: { type: 0, t: 0, dur: 1, x: 0.5, y: 0.5, seed: 0, col: new THREE.Color(1, 1, 1) }, hole: { x: 0.5, y: 0.5, r: 0.1, k: 0 } };
  const camK = (x, z) => Math.max(0, Math.min(1, 1.5 - Math.hypot(camera.position.x - x, camera.position.z - z) / 28));
  // 墨: 大きな着弾の瞬間、白黒の一枚絵を2拍だけ見せる(まぶしさを減らす設定では出さない)
  // 強化技専用の演出(自分の技だけに出す。画面全体にかかる)。el: 1火「焼きつき」2氷「凍結」3雷「墨のカットイン」4土「地割れ」5風「疾風」6重力「圧縮」7闇「反転」8草「光芒」
  // (x, y, z): 演出の中心(世界の座標。杖の先)。「まぶしさを減らす」では出さない
  const SP_DUR = [0, 0.42, 0.5, 0.14, 0.4, 0.34, 0.5, 0.46, 0.5], SP_WHITE = [0, 0.4, 0.6, 0.55, 0.15, 0.2, 0.5, 0.2, 0.3];
  const isU = (o) => !!o.pow && !!o.spell && o.spell[0] !== 'a'; // 必殺技から出たもの(長押しの攻撃は「少し強い」だけで、演出はつけない)
  const BUFFC = [0, 0xff8a3a, 0x9fe8ff, 0xffe86a, 0xcaa67a, 0xc6f7dc, 0xa99bff, 0x8f5fe0, 0x8fd85a, 0xe0553f, 0xe6eef6];
  function special(el, x, z, y = 1.2, hex = 0xffffff) {
    if (opt.lessFlash || !SP_DUR[el]) return false;
    const q = fxs.sp; q.type = el; q.t = 0; q.dur = SP_DUR[el]; q.seed = Math.random() * 50; q.col.copy(col(hex));
    project(x, y + Y0, z, pjS); q.x = pjS.vis ? Math.max(0.15, Math.min(0.85, pjS.x)) : 0.5; q.y = pjS.vis ? Math.max(0.2, Math.min(0.8, 1 - pjS.y)) : 0.5;
    return true;
  }
  function lift(x, z, hex, str) { const k = camK(x, z) * str; if (k <= 0) return; const c = col(hex); fxs.lift.x += c.r * k; fxs.lift.y += c.g * k; fxs.lift.z += c.b * k; }
  function pulse(white, chroma) { if (!opt.lessFlash) fxs.white = Math.min(0.8, Math.max(fxs.white, white)); fxs.chroma = Math.min(0.03, fxs.chroma + chroma * (opt.lessFlash ? 0.3 : 1)); }
  function pulseAt(x, z, white, chroma) { const d = Math.hypot(camera.position.x - x, camera.position.z - z), k = Math.max(0.12, Math.min(1, 1.5 - d / 28)); pulse(white * k, chroma * k); }
  function puffBurst(pal, x, y, z, n, spd, size, heat, tone, life = 1) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, e = Math.random() * 1.3, v = spd * (0.5 + Math.random() * 0.5), ce = Math.cos(e); puffs[pal].add(x + R(0.2), y, z + R(0.2), Math.cos(a) * ce * v, Math.sin(e) * v * 0.7 + 1, Math.sin(a) * ce * v, life * (0.6 + Math.random() * 0.4), size * 0.3, Math.min(1.1, size * (0.55 + Math.random() * 0.3)), heat, 0.25 + Math.random() * 0.2, tone + R(0.08), -1.2, 3.8); }
  }

  // ---- 床に落ちる光 ----
  const decalGeo = new THREE.PlaneGeometry(1, 1); decalGeo.rotateX(-Math.PI / 2);
  const decals = [];
  for (let i = 0; i < 48; i++) {
    const m = new THREE.Mesh(decalGeo, new THREE.MeshBasicMaterial({ map: texGlow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    m.position.y = 0.05; m.visible = false; m.renderOrder = 5; scene.add(m); decals.push(m);
  }
  let decalN = 0; const timedLights = [];
  function floorLight(x, z, size, hex, k) {
    if (decalN >= decals.length || k <= 0.01) return;
    const m = decals[decalN++]; m.visible = true; m.position.x = x; m.position.y = 0.05 + Y0; m.position.z = z; m.scale.set(size, 1, size);
    m.material.color.copy(col(hex)).multiplyScalar(Math.min(1, k));
  }
  function flashLight(x, z, size, hex, dur, k = 1) { timedLights.push({ x, z, y: Y0, size, hex, dur, t: 0, k }); }

  // ---- 一時的な形 ----
  const shapes = [];
  function shape(mesh, dur, upd) { scene.add(mesh); shapes.push({ mesh, dur, t: 0, upd }); return mesh; }
  const basic = (hex, o = {}) => new THREE.MeshBasicMaterial({ color: hex, transparent: true, depthWrite: false, fog: false, ...o });
  const sph = new THREE.SphereGeometry(1, 14, 10);
  const ringGeo = new THREE.RingGeometry(0.82, 1, 48); ringGeo.rotateX(-Math.PI / 2);
  const discGeo = new THREE.CircleGeometry(1, 40); discGeo.rotateX(-Math.PI / 2);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const backOut = (k) => { const c = 1.70158; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };

  function shockRing(x, z, r, hex, dur = 0.35, y = 0.08) {
    const m = new THREE.Mesh(ringGeo, basic(hex, { blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.position.set(x, y + Y0, z); m.renderOrder = 6;
    shape(m, dur, (k) => { const s = r * (0.15 + 0.85 * easeOut(k)); m.scale.set(s, 1, s); m.material.opacity = 1 - k; });
  }
  function flashBall(x, y, z, r, hex, dur = 0.14) {
    const m = new THREE.Mesh(sph, basic(hex, { blending: THREE.AdditiveBlending }));
    m.position.set(x, y + Y0, z);
    shape(m, dur, (k) => { m.scale.setScalar(r * (0.4 + 0.6 * easeOut(k))); m.material.opacity = 1 - k * k; });
  }
  const starGeo = new THREE.PlaneGeometry(1, 0.16);
  // ---- 第25版: 切り裂く演出と、属性ごとの「当たりの形」 ----
  const crescentGeo = (() => { // 平らな三日月(前は +x、左右に ±0.95 rad)。真ん中が太く、両端がとがる
    const N = 24, pos = [], idx = [];
    for (let i = 0; i <= N; i++) { const t = i / N * 2 - 1, th = t * 0.95, ri = 1 - 0.42 * (1 - t * t); pos.push(Math.cos(th), 0, Math.sin(th), Math.cos(th) * ri, 0, Math.sin(th) * ri); }
    for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
  })();
  const lineGeo = new THREE.PlaneGeometry(1, 1); lineGeo.translate(0.5, 0, 0); // x 方向に 0〜1 の帯
  // 斬撃: 術者の前に、三日月の刃が一瞬で振りぬかれる(白い芯 + 色のふち)。roll で傾ける
  function slashArc(x, y, z, ang, range, hex, roll = 0, dur = 0.2) {
    for (let k = 0; k < 2; k++) {
      const m = new THREE.Mesh(crescentGeo, basic(k ? hex : 0xffffff, { blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); m.renderOrder = 7;
      m.position.set(x, y + Y0, z); m.rotation.order = 'YXZ'; m.rotation.y = -ang; m.rotation.x = roll;
      shape(m, dur * (k ? 1.4 : 1), (q) => { const sc = range * (0.55 + 0.5 * easeOut(Math.min(1, q * 2.2))) * (k ? 1.08 : 1); m.scale.set(sc, 1, sc); m.rotation.y = -ang + (1 - easeOut(Math.min(1, q * 3))) * 0.9 * (roll < 0 ? -1 : 1); m.material.opacity = (k ? 0.55 : 1) * (1 - q) * (1 - q); });
    }
    for (let i = 0; i < 8; i++) { const a = ang + (Math.random() - 0.5) * 1.7, c = Math.cos(a), sn = Math.sin(a); streaks.add(x + c * range * 0.9, y + R(0.3), z + sn * range * 0.9, c * 9, R(2), sn * 9, 0.14 + Math.random() * 0.1, 0.06, i % 2 ? hex : 0xffffff, 0, 2, 0.1); }
  }
  // 空間を走る細い線(次元斬): 立てた帯と寝かせた帯を重ねて、どの向きからも見える
  function cutLine(x, y, z, ang, len, hex, dur, w0 = 0.05, w1 = 0.9, hold = 0.5) {
    // 黒い裂け目(どんな明るさの背景でも見える)を、白く光るふちではさむ
    for (let k = 0; k < 4; k++) {
      const dark = k >= 2, m = new THREE.Mesh(lineGeo, dark ? basic(0x06040c, { side: THREE.DoubleSide }) : basic(hex, { blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); m.renderOrder = dark ? 9 : 8;
      m.position.set(x, y + Y0, z); m.rotation.order = 'YXZ'; m.rotation.y = -ang; m.rotation.x = k % 2 ? Math.PI / 2 : 0;
      shape(m, dur, (q) => { const grow = easeOut(Math.min(1, q / 0.12)), cut = q > hold ? (q - hold) / (1 - hold) : 0, w = (cut ? w1 * (1 - cut) * (1 - cut) + w0 : w0) * (dark ? 1 : 1.9); m.scale.set(len * grow, w * (k % 2 ? 1 : 1.6), 1); m.material.opacity = dark ? (cut ? 1 - cut : 0.95) : (cut ? 1 - cut * cut : 0.7); });
    }
  }
  // 属性ごとの「当たりの形」。色だけでなく、形と動きで見分けがつくようにする
  function elSig(el, x, y, z, k = 1) {
    const C = ELCOL[el]; if (!C) return;
    const spike = (mat, dx, dy, dz, len, w, dur) => { const m = new THREE.Mesh(octa, mat); m.position.set(x + dx * len * 0.5, y + Y0 + dy * len * 0.5, z + dz * len * 0.5); m.lookAt(x + dx * 9, y + Y0 + dy * 9, z + dz * 9); shape(m, dur, (q) => { const g = q < 0.15 ? q / 0.15 : q > 0.7 ? Math.max(0.001, 1 - (q - 0.7) / 0.3) : 1; m.scale.set(w * g, w * g, len * g); }); };
    switch (el) {
      case 1: // 火: 炎の舌が立ちのぼり、火の粉が舞い上がる
        for (let i = 0; i < 9 * k; i++) glow.add(x + R(0.7), y - 0.6 + Math.random() * 0.4, z + R(0.7), R(1.2), 4 + Math.random() * 5, R(1.2), 0.45 + Math.random() * 0.3, 1.1 * k, 0.1, i % 3 ? 0xff7a2a : 0xffd27a, -3, 1.5);
        for (let i = 0; i < 8 * k; i++) streaks.add(x + R(0.5), y, z + R(0.5), R(3), 5 + Math.random() * 6, R(3), 0.5 + Math.random() * 0.4, 0.05, 0xffb04a, -2, 1.5);
        break;
      case 2: // 氷: 氷のとげが放射状に突き出て残り、砕ける
        for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283 + Math.random() * 0.5, e = 0.15 + Math.random() * 0.7; spike(iceMat, Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e), (1.3 + Math.random() * 0.9) * k, 0.16 * k, 0.55 + Math.random() * 0.2); }
        shockRing(x, z, 2 * k, 0xbfeaff, 0.3, y - 1);
        break;
      case 3: // 雷: 空から折れ線の稲妻が落ち、地面を走る
        for (let i = 0; i < 4; i++) { let px = x + R(0.8), pz = z + R(0.8), py = y + 6; for (let j = 0; j < 7; j++) { const nx = px + R(0.9), nz = pz + R(0.9), ny = py - 1; streaks.add(px, py, pz, (nx - px) * 30, (ny - py) * 30, (nz - pz) * 30, 0.1 + i * 0.03, 0.09, j % 2 ? 0xffe86a : 0xffffff, 0, 30, 0.035); px = nx; pz = nz; py = ny; } }
        for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; streaks.add(x, y - 1, z, Math.cos(a) * 14, 0.5, Math.sin(a) * 14, 0.18, 0.06, 0xffe86a, 0, 5); }
        flashBall(x, y, z, 1.4 * k, 0xfff7c0, 0.08);
        break;
      case 4: // 土: 岩のかけらが飛び散り、土ぼこりが低く広がる
        rockBurst(x, z, Math.round(4 * k), boulderMat, 0.28); burstSmoke(x, y - 1, z, 7, 3.5, 0xc9a67a, 0.9 * k, 0.8); shockRing(x, z, 2.2 * k, 0xcaa67a, 0.3);
        break;
      case 5: // 風: つむじ風。筋が渦を巻いて立ちのぼる
        for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, r = 0.9 * k; streaks.add(x + Math.cos(a) * r, y - 0.9 + i * 0.12, z + Math.sin(a) * r, -Math.sin(a) * 11, 2.5, Math.cos(a) * 11, 0.3, 0.05, i % 2 ? 0xc6f7dc : 0xffffff, -1, 2.5, 0.12); }
        break;
      case 6: // 重力: まわりの光が中心へ吸いこまれ、黒い玉が一瞬できる
        for (let i = 0; i < 18; i++) { const a = Math.random() * 6.283, e = R(1.2), r = 2.6 * k, c = Math.cos(e); glow.add(x + Math.cos(a) * c * r, y + Math.sin(e) * r, z + Math.sin(a) * c * r, -Math.cos(a) * c * r * 4, -Math.sin(e) * r * 4, -Math.sin(a) * c * r * 4, 0.24, 0.5, 0.05, i % 2 ? 0xa99bff : 0xffffff, 0, 0); }
        { const m = new THREE.Mesh(sph, voidMat); m.position.set(x, y + Y0, z); shape(m, 0.3, (q) => m.scale.setScalar(Math.max(0.001, 0.75 * k * Math.sin(q * Math.PI)))); }
        break;
      case 7: // 闇: 黒い煙がにじみ、紫の光が下へ垂れる
        burstSmoke(x, y, z, 9, 2.2, 0x1e1828, 1.0 * k, 1.0);
        for (let i = 0; i < 10; i++) glow.add(x + R(0.9), y + R(0.6), z + R(0.9), R(0.6), -1.5 - Math.random() * 2, R(0.6), 0.6, 0.5, 0.05, 0xb04ad0, 2, 1);
        break;
      case 8: // 草: 葉がひらひら舞い、つるが伸びる
        for (let i = 0; i < 12; i++) glow.add(x + R(0.6), y + R(0.5), z + R(0.6), R(4), 1 + Math.random() * 3, R(4), 0.8 + Math.random() * 0.4, 0.35, 0.3, i % 3 ? 0x8fd85a : 0xe8ffc0, 3, 3);
        for (let i = 0; i < 4; i++) { const a = Math.random() * 6.283; spike(leafMat, Math.cos(a) * 0.5, 0.86, Math.sin(a) * 0.5, 1.2 * k, 0.07, 0.5); }
        break;
      case 9: // 獣: 3本の爪あと
        for (let j = -1; j <= 1; j++) for (let i = 0; i < 6; i++) streaks.add(x + j * 0.32 - 0.4, y + 0.7 - i * 0.22, z + j * 0.12, 3, -9, 0, 0.16, 0.08, i % 2 ? 0xff6a4a : 0xffd0c0, 0, 3, 0.09);
        break;
      case 10: { // 刃: 細い白線が交差して走る
        const a = Math.random() * 3.14; cutLine(x - Math.cos(a) * 1.6 * k, y, z - Math.sin(a) * 1.6 * k, a, 3.2 * k, 0xffffff, 0.2, 0.03, 0.12, 0.3); cutLine(x - Math.cos(a + 1.3) * 1.3 * k, y + 0.2, z - Math.sin(a + 1.3) * 1.3 * k, a + 1.3, 2.6 * k, 0xd3dde8, 0.24, 0.03, 0.1, 0.3);
        break;
      }
      default: break;
    }
  }
  const sigEl = (key) => (key ? ELI[key[0] === 'a' || key[0] === 'm' || key[0] === 's' ? key[1] : key[0]] || 0 : 0);
  function hitMark(x, y, z, size, hex) {
    const g = new THREE.Group(); g.position.set(x, y + Y0, z); g.quaternion.copy(camera.quaternion); g.renderOrder = 20;
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(starGeo, basic(i === 0 ? 0xffffff : hex, { blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthTest: false }));
      m.rotation.z = i * 1.047 + 0.3; g.add(m);
    }
    shape(g, 0.16, (k) => { const s = size * (0.5 + 1.2 * easeOut(k)); g.scale.set(s, s * (1 - k * 0.7), s); g.children.forEach((c) => { c.material.opacity = 1 - k; }); });
    for (let i = 0; i < 8; i++) glow.add(x, y, z, R(7), R(7) + 2, R(7), 0.25 + Math.random() * 0.15, 0.5, 0.05, hex, 12, 2);
  }
  function burstFire(x, y, z, n, spd, hexes, size = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, e = Math.random() * 1.2, v = spd * (0.35 + Math.random() * 0.65);
      glow.add(x, y, z, Math.cos(a) * Math.cos(e) * v, Math.sin(e) * v * 0.9 + 1, Math.sin(a) * Math.cos(e) * v, 0.35 + Math.random() * 0.4, size * (1.2 + Math.random()), 0.1, hexes[i % hexes.length], -1.5, 2.6);
    }
  }
  function burstSmoke(x, y, z, n, spd, hex, size = 1, life = 1.1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, v = spd * (0.3 + Math.random() * 0.7);
      smoke.add(x + R(0.4), y + Math.random() * 0.6, z + R(0.4), Math.cos(a) * v, 1.2 + Math.random() * 2.2, Math.sin(a) * v, life * (0.7 + Math.random() * 0.6), size * 1.2, size * 3.2, hex, -0.6, 1.8);
    }
  }
  // 爆発: 白い閃光 → 火の玉 → 中から光る煙のかたまり → 地をはう土けむり・火花 → 残り火と焼け跡
  function explosion(x, z, r, big, pal = 'warm') {
    const y = 0.9, P = puffs[pal], c = PAL[pal];
    flashBall(x, y, z, r * 0.78, c.flash, big ? 0.12 : 0.09);
    const fm = pal === 'dark' ? darkFireMat : fireMat, nb = pal === 'cold' ? 0 : big ? 4 : 2;
    for (let i = 0; i < nb; i++) {
      const m = new THREE.Mesh(sph, fm), a = Math.random() * 6.283, d = i ? r * 0.3 : 0, s1 = r * (i ? 0.36 + Math.random() * 0.14 : 0.56);
      m.position.set(x + Math.cos(a) * d, y + Y0 + (i ? Math.random() * r * 0.3 : 0), z + Math.sin(a) * d); m.rotation.set(R(3), R(3), R(3));
      shape(m, (big ? 0.42 : 0.3) * (0.8 + Math.random() * 0.4), (k, t, dt) => { m.scale.setScalar(s1 * (0.25 + 0.75 * easeOut(Math.min(1, k * 2.2))) * (k > 0.5 ? Math.max(0.001, 1 - (k - 0.5) / 0.5) : 1)); m.position.y += dt * 1.6; });
    }
    const np = big ? 11 : 7;
    for (let i = 0; i < np; i++) {
      const a = Math.random() * 6.283, e = Math.random() * 1.35, v = r * (2.6 + Math.random() * 2.6), ce = Math.cos(e);
      P.add(x + Math.cos(a) * ce * r * 0.15, y + Math.sin(e) * r * 0.15, z + Math.sin(a) * ce * r * 0.15, Math.cos(a) * ce * v, Math.sin(e) * v * 0.8 + 1.5, Math.sin(a) * ce * v,
        (big ? 1.1 : 0.85) * (0.75 + Math.random() * 0.5), r * 0.09, Math.min(1.25, r * (0.15 + Math.random() * 0.1)), 1, 0.3 + Math.random() * 0.25, 0.12 + Math.random() * 0.25, -1.6, 4.2);
    }
    const nd = big ? 9 : 6;
    for (let i = 0; i < nd; i++) { const a = i / nd * 6.283 + R(0.2), v = r * (4 + Math.random() * 2); puffs.warm.add(x + Math.cos(a) * r * 0.3, 0.25, z + Math.sin(a) * r * 0.3, Math.cos(a) * v, 0.4, Math.sin(a) * v, 0.55 + Math.random() * 0.25, r * 0.05, Math.min(0.7, r * (0.09 + Math.random() * 0.05)), 0, 0.1, 0.75 + Math.random() * 0.2, -0.3, 3.6); }
    const ns = big ? 44 : 22;
    for (let i = 0; i < ns; i++) { const a = Math.random() * 6.283, e = Math.random() * 1.4, v = r * (5 + Math.random() * 9), ce = Math.cos(e); streaks.add(x, y, z, Math.cos(a) * ce * v, Math.sin(e) * v + 2, Math.sin(a) * ce * v, 0.3 + Math.random() * 0.5, 0.1 + Math.random() * 0.07, c.sparks[i % 3], 15, 1.4); }
    for (let i = 0; i < (big ? 12 : 6); i++) glow.add(x + R(r * 0.5), 0.3 + Math.random(), z + R(r * 0.5), R(0.6), 1 + Math.random() * 2, R(0.6), 1 + Math.random() * 1.2, 0.3, 0.05, c.ember, -0.5, 0.6);
    shockRing(x, z, r * 1.15, c.ring, big ? 0.5 : 0.36); shockRing(x, z, r * 1.75, 0xffffff, big ? 0.26 : 0.2, 0.5);
    flashLight(x, z, r * 4.6, c.light, big ? 0.8 : 0.5, 1.2); flashLight(x, z, r * 1.7, c.light, big ? 2.6 : 1.6, 0.5);
    scorch(x, z, r * (big ? 0.9 : 0.62));
    shockAt(x, 1, z, big ? 0.05 : 0.028); pulseAt(x, z, big ? 0.32 : 0.1, big ? 0.012 : 0.006); lift(x, z, c.light, big ? 0.3 : 0.14);
  }
  const scorches = [];
  function scorch(x, z, r) {
    if (Math.hypot(x, z) > lastR - 0.3) return;
    const m = new THREE.Mesh(discGeo, new THREE.MeshBasicMaterial({ map: texGlow, color: 0x1a1210, transparent: true, depthWrite: false, opacity: 0.55 }));
    m.position.set(x, 0.035 + Y0, z); m.scale.set(r * 2.2, 1, r * 2.2); m.renderOrder = 3;
    shape(m, 7, (k) => { m.material.opacity = 0.55 * (1 - k * k); });
  }

  // ---- 魔法使い ----
  const skin = new THREE.MeshLambertMaterial({ color: 0xf3d3b2 });
  const wood = new THREE.MeshLambertMaterial({ color: 0x7a5232, flatShading: true });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1c1a22 });
  const G = {
    robe: new THREE.ConeGeometry(0.74, 1.6, 9), head: new THREE.SphereGeometry(0.31, 12, 9), eye: new THREE.SphereGeometry(0.05, 6, 5),
    brim: new THREE.CylinderGeometry(0.64, 0.68, 0.06, 12), hat: new THREE.ConeGeometry(0.37, 0.9, 9), tip: new THREE.ConeGeometry(0.15, 0.45, 7),
    band: new THREE.CylinderGeometry(0.385, 0.4, 0.13, 9), hand: new THREE.SphereGeometry(0.11, 8, 6), rod: new THREE.CylinderGeometry(0.035, 0.05, 1.9, 6),
    orbA: new THREE.SphereGeometry(0.21, 12, 9, 0, Math.PI), orbB: new THREE.SphereGeometry(0.21, 12, 9, Math.PI, Math.PI),
    collar: new THREE.TorusGeometry(0.3, 0.09, 6, 10),
  };
  const spriteMat = () => new THREE.SpriteMaterial({ map: texGlow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
  const hornMat0 = new THREE.MeshLambertMaterial({ color: 0xf2e6c8, flatShading: true }), BEASTC = new THREE.Color(0x8a2418), BEASTD = new THREE.Color(0x3a0f10), dragonMat = new THREE.MeshLambertMaterial({ color: 0x8a2418, flatShading: true }), wingMat = new THREE.MeshLambertMaterial({ color: 0x4a1418, flatShading: true, side: THREE.DoubleSide }), wingBone = new THREE.MeshLambertMaterial({ color: 0x2a0c10, flatShading: true }), bellyMat = new THREE.MeshLambertMaterial({ color: 0xe8b070, flatShading: true }), monEye0 = new THREE.MeshBasicMaterial({ color: 0xffd34a });
  function makeMage(i) {
    const c = MAGE_COL[i], cLight = new THREE.Color(c).lerp(new THREE.Color(0xffffff), 0.55).getHex(), cDark = new THREE.Color(c).multiplyScalar(0.62).getHex();
    const robeMat = new THREE.MeshLambertMaterial({ color: c, flatShading: true }), hatMat = new THREE.MeshLambertMaterial({ color: cDark, flatShading: true });
    const trim = new THREE.MeshLambertMaterial({ color: cLight });
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const add = (geo, mat, x, y, z, par = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; par.add(m); return m; };
    add(G.robe, robeMat, 0, 0.8, 0);
    const collar = add(G.collar, trim, 0, 1.47, 0); collar.rotation.x = Math.PI / 2;
    add(G.head, skin, 0, 1.74, 0);
    add(G.eye, eyeMat, 0.11, 1.78, 0.27); add(G.eye, eyeMat, -0.11, 1.78, 0.27);
    const hat = new THREE.Group(); hat.position.set(0, 1.95, -0.02); hat.rotation.x = -0.14; body.add(hat);
    add(G.brim, hatMat, 0, 0, 0, hat); add(G.band, trim, 0, 0.09, 0, hat); add(G.hat, hatMat, 0, 0.47, 0, hat);
    const tip = add(G.tip, hatMat, 0, 0.98, -0.13, hat); tip.rotation.x = -0.95;
    const staff = new THREE.Group(); staff.position.set(0.58, 1.12, 0.22); body.add(staff);
    add(G.hand, skin, 0, 0, 0, staff); add(G.rod, wood, 0, 0.18, 0, staff);
    const orb = new THREE.Group(); orb.position.set(0, 1.28, 0); staff.add(orb);
    const oa = new THREE.Mesh(G.orbA, new THREE.MeshBasicMaterial({ color: 0xffffff })), ob = new THREE.Mesh(G.orbB, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    orb.add(oa); orb.add(ob);
    const halo = new THREE.Sprite(spriteMat()); halo.scale.setScalar(1.1); orb.add(halo);
    const hand2 = add(G.hand, skin, -0.5, 1.05, 0.2);
    root.scale.setScalar(0.88); // 人の背丈を約1.8mに(帽子を除く)
    const horns = new THREE.Group(); horns.visible = false; root.add(horns); // 竜化の間だけ出るドラゴンの体(魔法使いの体は隠す)。前は +z
    const dAdd = (mat, x, y, z, sx, sy, sz, par = horns, geo = ico) => { const q = new THREE.Mesh(geo, mat); q.position.set(x, y, z); q.scale.set(sx, sy, sz); q.castShadow = true; par.add(q); return q; };
    dAdd(dragonMat, 0, 1.0, -0.1, 0.56, 0.52, 0.98);                                   // 胴
    dAdd(bellyMat, 0, 0.82, 0.05, 0.44, 0.36, 0.8);                                    // 腹
    dAdd(dragonMat, 0, 1.55, 0.62, 0.26, 0.5, 0.28).rotation.x = 0.6;                  // 首
    dAdd(dragonMat, 0, 2.0, 0.98, 0.31, 0.27, 0.42); dAdd(dragonMat, 0, 1.92, 1.36, 0.2, 0.15, 0.3); // 頭と鼻先
    for (const sg of [-1, 1]) {
      dAdd(hornMat0, sg * 0.2, 2.34, 0.8, 0.07, 0.3, 0.07).rotation.set(-0.6, 0, -sg * 0.25);     // 角
      dAdd(monEye0, sg * 0.2, 2.08, 1.22, 0.06, 0.05, 0.05, horns, sph).castShadow = false;        // 目
      dAdd(dragonMat, sg * 0.42, 0.38, 0.45, 0.17, 0.4, 0.2); dAdd(dragonMat, sg * 0.46, 0.4, -0.6, 0.2, 0.42, 0.24); // 脚
    }
    dAdd(dragonMat, 0, 0.85, -1.15, 0.26, 0.24, 0.6).rotation.x = 0.3; dAdd(dragonMat, 0, 0.55, -1.95, 0.14, 0.13, 0.55).rotation.x = 0.35; dAdd(hornMat0, 0, 0.36, -2.45, 0.07, 0.07, 0.2); // 尾
    for (let i = 0; i < 4; i++) dAdd(hornMat0, 0, 1.52 - i * 0.02, 0.2 - i * 0.36, 0.05, 0.14, 0.09);                                   // 背びれ
    const wings = [];
    for (const sg of [-1, 1]) { const w = new THREE.Group(); w.position.set(sg * 0.3, 1.42, -0.15); horns.add(w); dAdd(wingBone, sg * 0.85, 0.3, 0, 0.9, 0.07, 0.07, w).rotation.z = sg * 0.35; dAdd(wingMat, sg * 1.0, 0.02, -0.12, 1.0, 0.05, 0.62, w); dAdd(wingMat, sg * 1.9, 0.16, -0.2, 0.55, 0.05, 0.44, w); wings.push(w); }
    for (const sg of [-1, 1]) { const h = new THREE.Mesh(ico, hornMat0); h.position.set(sg * 0.42, 2.25, 0.05); h.scale.set(0.12, 0.5, 0.12); h.rotation.z = -sg * 0.6; h.castShadow = true; horns.add(h); const f = new THREE.Mesh(ico, hornMat0); f.position.set(sg * 0.14, 1.52, 0.42); f.scale.set(0.05, 0.14, 0.05); f.rotation.x = Math.PI; horns.add(f); }
    root.visible = false; scene.add(root);
    return { root, body, hat, staff, orb, oa, ob, halo, hand2, robeMat, hatMat, horns, wings, col0: c, colD: cDark, bk: 0, shake: 0, shakeDir: [1, 0], sy: 1, sr: 0, sz: 0, sp: 0, tw: 0, h2: 0, lean: 0, leanZ: 0, gone: false, popT: 0, win: 0 };
  }
  const mages = [0, 1, 2, 3].map(makeMage);
  let hiddenId = -1; // カメラが寄りすぎたとき、自分を隠す
  const orbPos = (m, out) => m.orb.getWorldPosition(out);

  // ---- 弾・壁・流星・狙いの目安 ----
  const projMeshes = new Map(), meteorMeshes = new Map();
  const pillarMat = iceMat;
  const pillarGeo = new THREE.CylinderGeometry(0.62, 1.0, 3.2, 6); pillarGeo.translate(0, 1.6, 0);
  const meteorRock = fireMat;
  const bladeGeo = new THREE.TorusGeometry(1.05, 0.09, 4, 14, Math.PI * 0.9); bladeGeo.rotateX(Math.PI / 2); bladeGeo.rotateY(Math.PI * 0.05);
  const bladeMat = basic(0xe8fff2, { blending: THREE.AdditiveBlending, opacity: 0.9, side: THREE.DoubleSide });
  function makeProj(p) {
    const g = new THREE.Group();
    if (p.spell === 'FF' || p.spell === 'FW' || p.spell === 'aF') {
      const ball = p.spell !== 'FW', sc = p.spell === 'aF' ? 0.55 : 0.85;
      const a = new THREE.Mesh(ball ? ico1 : sph, fireMat); if (ball) a.scale.setScalar(sc); else a.scale.set(1.75, 0.95, 0.7); g.add(a);
      const h = new THREE.Sprite(spriteMat()); h.material.color.setHex(0xff8a3a); h.scale.setScalar(p.spell === 'FF' ? 4.2 : p.spell === 'aF' ? 2.8 : 5); g.add(h);
    } else if (p.spell === 'FD') { // 黒炎
      const a = new THREE.Mesh(ico1, darkFireMat); a.scale.setScalar(0.8); g.add(a);
      const h = new THREE.Sprite(spriteMat()); h.material.color.setHex(0xb04ad0); h.scale.setScalar(4); g.add(h);
    } else if (p.spell === 'aG' || p.spell === 'aD') { // 重力弾・影弾: 黒い玉に色の光
      const a = new THREE.Mesh(sph, voidMat); a.scale.setScalar(p.spell === 'aG' ? 0.55 : 0.38); g.add(a);
      const h = new THREE.Sprite(spriteMat()); h.material.color.setHex(p.spell === 'aG' ? 0x8f7bff : 0xc04fd0); h.scale.setScalar(p.spell === 'aG' ? 3.4 : 2.6); g.add(h);
    } else if (p.spell === 'aP' || p.spell === 'DP') { // 葉刃・吸命の種
      const a = new THREE.Mesh(p.spell === 'aP' ? octa : sph, leafMat); if (p.spell === 'aP') a.scale.set(0.5, 0.1, 0.95); else a.scale.setScalar(0.36); g.add(a);
      const h = new THREE.Sprite(spriteMat()); h.material.color.setHex(p.spell === 'aP' ? 0x8fd85a : 0xc04fd0); h.scale.setScalar(2.2); g.add(h);
    } else if (p.spell === 'GP') { // 根縛り: 地面を走る根
      for (let i = -1; i <= 1; i++) { const a = new THREE.Mesh(octa, i ? leafDark : trunkMat); a.position.set(i * 0.8, -0.75, -Math.abs(i) * 0.5); a.scale.set(0.3, 1.0, 0.3); a.rotation.x = 0.5; g.add(a); }
    } else if (p.spell === 'aE') { // 岩弾
      const a = new THREE.Mesh(ico, boulderMat); a.scale.set(0.75, 0.62, 0.7); a.castShadow = true; g.add(a);
    } else if (p.spell.length === 2 && p.spell[1] === 'S' && p.spell !== 'SS') { // ○断ち: 属性の色をまとった大きな三日月の刃
      const hex = SPELL_COL[p.spell];
      for (let k = 0; k < 2; k++) { const a = new THREE.Mesh(crescentGeo, basic(k ? hex : 0xffffff, { blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); a.rotation.y = -Math.PI / 2; a.rotation.z = k ? 0.18 : -0.18; a.scale.setScalar(k ? 3.0 : 2.6); a.position.z = -1.6; g.add(a); }
      const h = new THREE.Sprite(spriteMat()); h.material.color.setHex(hex); h.scale.setScalar(5); g.add(h);
    } else if (p.spell === 'aW') { // 風刃: 薄い三日月
      const a = new THREE.Mesh(bladeGeo, bladeMat); g.add(a);
      const h = new THREE.Sprite(spriteMat()); h.material.color.setHex(0xb8f5d0); h.scale.setScalar(2.6); g.add(h);
    } else {
      const a = new THREE.Mesh(octa, iceMat); if (p.spell === 'ID') a.scale.set(0.55, 0.55, 1.8); else a.scale.set(0.3, 0.3, 1.5); g.add(a);
      const h = new THREE.Sprite(spriteMat()); h.material.color.setHex(0x7fdcff); h.scale.setScalar(2.4); g.add(h);
    }
    scene.add(g); return g;
  }
  const aimLine = new THREE.Mesh(decalGeo, basic(0xffffff, { blending: THREE.AdditiveBlending, opacity: 0.5 })); aimLine.position.y = 0.06; aimLine.renderOrder = 4; scene.add(aimLine);
  const aimRing = new THREE.Mesh(ringGeo, basic(0xffffff, { blending: THREE.AdditiveBlending, opacity: 0.8, side: THREE.DoubleSide })); aimRing.position.y = 0.07; aimRing.renderOrder = 4; scene.add(aimRing);
  const fanGeo = new THREE.CircleGeometry(1, 24, -SPELLS.FI.half, SPELLS.FI.half * 2); fanGeo.rotateX(-Math.PI / 2);
  const aimFan = new THREE.Mesh(fanGeo, basic(0xffffff, { blending: THREE.AdditiveBlending, opacity: 0.22, side: THREE.DoubleSide })); aimFan.position.y = 0.06; aimFan.renderOrder = 4; scene.add(aimFan);
  const aimDots = [0, 1, 2].map(() => { const m = new THREE.Mesh(ringGeo, basic(0x9fe8ff, { blending: THREE.AdditiveBlending, opacity: 0.7, side: THREE.DoubleSide })); m.position.y = 0.07; m.renderOrder = 4; scene.add(m); return m; });
  function aimPreview(e, key, ok, extra) {
    aimLine.visible = aimRing.visible = aimFan.visible = false; aimDots.forEach((d) => { d.visible = false; });
    if (!e || !key) return;
    const sp = SPELLS[key], a = e.aim, cx = Math.cos(a), cz = Math.sin(a), hex = SPELL_COL[key], k = ok ? 1 : 0.35;
    aimLine.position.y = e.y + 0.07; aimFan.position.y = e.y + 0.07;
    const ringAt = (d, x, z, r, h, kk) => { d.visible = true; d.position.x = x; d.position.y = gAt(x, z) + 0.08; d.position.z = z; d.scale.set(r, 1, r); d.material.color.copy(col(h)).multiplyScalar(kk); };
    if (extra && extra.holding) { // つかんでいる: 投げる向き
      aimLine.visible = true; aimLine.position.x = e.x + cx * 8; aimLine.position.z = e.z + cz * 8; aimLine.scale.set(14, 1, 0.6); aimLine.rotation.y = -a; aimLine.material.color.copy(col(0xc9b3ff)).multiplyScalar(0.6);
      return;
    }
    if (sp.kind === 'nova') { ringAt(aimDots[0], e.x, e.z, sp.r, hex, k); return; }
    if (sp.kind === 'buff' || sp.kind === 'curse') { if (sp.r) ringAt(aimDots[0], e.x, e.z, sp.r, hex, k * 0.5); return; }
    if (sp.kind === 'cage') { const d = Math.min(sp.maxR, Math.max(sp.minR, e.aimDist)); ringAt(aimDots[0], e.x + cx * d, e.z + cz * d, sp.ringR + 0.7, hex, k); return; }
    if (sp.kind === 'telek') { const d = Math.min(22, Math.max(5, e.aimDist)); ringAt(aimDots[0], e.x, e.z, sp.range, hex, k * 0.5); ringAt(aimDots[1], e.x + cx * d, e.z + cz * d, 1.6, hex, k); return; }
    if (sp.kind === 'summon') { ringAt(aimDots[0], e.x + cx * sp.dist, e.z + cz * sp.dist, PROP[sp.prop].r + 0.15, hex, k); return; }
    if (sp.kind === 'grab') {
      if (extra && extra.grab) ringAt(aimDots[1], extra.grab.x, extra.grab.z, extra.grab.r + 0.35, hex, k);
      else ringAt(aimDots[1], e.x + cx * 1.9, e.z + cz * 1.9, 0.7, hex, k * 0.6);
      return;
    }
    if (sp.kind === 'orbit') { ringAt(aimDots[0], e.x, e.z, 3.1, hex, k); return; }
    if (sp.kind === 'zone') { const d = Math.min(sp.maxR, Math.max(sp.minR, e.aimDist)); aimRing.visible = true; aimRing.position.x = e.x + cx * d; aimRing.position.z = e.z + cz * d; aimRing.position.y = gAt(e.x + cx * d, e.z + cz * d) + 0.08; aimRing.scale.set(sp.r, 1, sp.r); aimRing.material.color.copy(col(hex)).multiplyScalar(k); return; }
    if (sp.kind === 'blink') ringAt(aimDots[0], e.x + cx * sp.dist, e.z + cz * sp.dist, 0.8, hex, k);
    if (sp.kind === 'proj' || sp.kind === 'fan' || sp.kind === 'beam' || sp.kind === 'wave' || sp.kind === 'tornado' || sp.kind === 'blink') {
      const len = sp.kind === 'beam' ? sp.range : sp.kind === 'wave' ? sp.speed * sp.life : sp.kind === 'blink' ? sp.dist - 1 : sp.kind === 'fan' ? 10 : 14;
      aimLine.visible = true; aimLine.position.x = e.x + cx * (len / 2 + 1); aimLine.position.z = e.z + cz * (len / 2 + 1);
      aimLine.scale.set(len, 1, sp.kind === 'beam' ? 0.5 : sp.kind === 'wave' ? sp.r * 2 : sp.kind === 'tornado' ? 1.6 : sp.kind === 'fan' ? 2.4 : 0.35); aimLine.rotation.y = -a; aimLine.material.color.copy(col(hex)).multiplyScalar(0.55 * k);
    } else if (sp.kind === 'meteor') {
      const d = Math.min(sp.maxR, Math.max(sp.minR, e.aimDist));
      const mr = sp.r + (sp.n > 1 ? sp.spread : 0);
      aimRing.visible = true; aimRing.position.x = e.x + cx * d; aimRing.position.z = e.z + cz * d; aimRing.position.y = gAt(e.x + cx * d, e.z + cz * d) + 0.08; aimRing.scale.set(mr, 1, mr); aimRing.material.color.copy(col(hex)).multiplyScalar(k);
    } else if (sp.kind === 'cone') {
      aimFan.visible = true; aimFan.position.x = e.x; aimFan.position.z = e.z; aimFan.rotation.y = -a; aimFan.scale.set(sp.range, 1, sp.range); aimFan.material.color.copy(col(hex)).multiplyScalar(k);
    } else if (sp.kind === 'wall') {
      for (let i = 0; i < 3; i++) {
        const o = (i - 1) * sp.gap, d = aimDots[i]; d.visible = true;
        d.position.x = e.x + cx * sp.dist - cz * o; d.position.z = e.z + cz * sp.dist + cx * o; d.scale.set(1, 1, 1); d.material.color.copy(col(hex)).multiplyScalar(k);
      }
    }
  }

  // ---- 雷 ----
  // 折れ線の幹 + 枝分かれ。明滅しながら形を変え、白い芯だけが少し残る
  function bolt(pts, dur = 0.26, hex = 0x8f6bff, forks = 2, thick = 1) {
    const g = new THREE.Group(); g.renderOrder = 15; scene.add(g);
    const mats = [basic(hex, { blending: THREE.AdditiveBlending }), basic(0xfffbe0, { blending: THREE.AdditiveBlending })]; mats[1].color.multiplyScalar(2.2);
    const ys = pts.map((q, i) => (q[2] !== undefined ? q[2] : gAt(q[0], q[1]) + (i ? 1.1 : 1.5))); // 高さの指定がなければ、その場所の地面から
    const piece = (ax, ay, az, bx, by, bz, th) => {
      for (let w = 0; w < 2; w++) {
        const m = new THREE.Mesh(box, mats[w]), t = (w ? th * 0.3 : th) * thick; tmpV.set(bx - ax, by - ay, bz - az);
        m.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2); m.scale.set(t, t, tmpV.length()); m.lookAt(bx, by, bz); g.add(m);
      }
    };
    const coarse = pts.map(() => { const o = []; for (let i = 0; i < 40; i++) o.push(R(1), R(1), R(1)); return o; });
    function build() {
      g.clear();
      for (let s = 0; s < pts.length - 1; s++) {
        const a = pts[s], b = pts[s + 1], dx = b[0] - a[0], dy = ys[s + 1] - ys[s], dz = b[1] - a[1], len = Math.hypot(dx, dy, dz), n = Math.min(36, Math.max(4, Math.round(len / 1.1))), j = Math.min(0.8, 0.22 + len * 0.04), co = coarse[s], bow = Math.min(0.9, len * 0.06);
        let px = a[0], py = ys[s], pz = a[1];
        for (let i = 1; i <= n; i++) {
          const k = i / n, env = i === n ? 0 : Math.sqrt(Math.sin(k * Math.PI));
          const qx = a[0] + dx * k + (co[i * 3] * j + R(j * 0.35)) * env, qy = ys[s] + dy * k + (co[i * 3 + 1] * j * 0.7 + R(j * 0.25)) * env + bow * Math.sin(k * Math.PI), qz = a[1] + dz * k + (co[i * 3 + 2] * j + R(j * 0.35)) * env;
          piece(px, py, pz, qx, qy, qz, 0.2);
          if (forks > 0 && i < n && Math.random() < forks / n) { // 枝: 進む向きから外へそれて、細く短く
            let bx = qx, by = qy, bz = qz, vx = dx / len + R(0.9), vy = dy / len + R(0.6) - 0.25, vz = dz / len + R(0.9); const bl = len * (0.1 + Math.random() * 0.14) / 3;
            for (let q = 0; q < 3; q++) { const ex = bx + (vx + R(0.4)) * bl, ey = by + (vy + R(0.4)) * bl, ez = bz + (vz + R(0.4)) * bl; piece(bx, by, bz, ex, ey, ez, 0.11 - q * 0.02); bx = ex; by = ey; bz = ez; }
          }
          px = qx; py = qy; pz = qz;
        }
      }
    }
    build(); let last = 0; const PAT = [1, 0.12, 1, 0.75, 0.45, 0.25, 0.12];
    shapes.push({ mesh: g, dur, t: 0, upd: (k) => { const step = Math.min(6, Math.floor(k * 7)); if (step !== last) { last = step; if (step === 2) build(); } mats[0].opacity = PAT[step] * (1 - k * 0.5); mats[1].opacity = Math.min(1, PAT[step] * 1.5); }, mats });
    const e = pts[pts.length - 1], ey = ys[ys.length - 1] - Y0;
    flashLight(e[0], e[1], 9, hex, 0.35, 1.1); flashBall(e[0], ey, e[1], 0.8, 0xffffff, 0.08);
    for (let i = 0; i < 9; i++) streaks.add(e[0], ey, e[1], R(9), 2 + Math.random() * 7, R(9), 0.2 + Math.random() * 0.25, 0.08, i % 2 ? 0xffffff : hex, 16, 1);
    pulseAt(e[0], e[1], 0.07, 0.006);
  }

  // ---- 建物(階ごとに壊れる) ----
  function drawStone(g, w) {
    let seed = 11; const rr = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    g.fillStyle = '#8f8271'; g.fillRect(0, 0, w, w);
    for (let y = 0, row = 0; y < w; y += 32, row++) for (let x = (row % 2) * -32; x < w; x += 64) {
      g.fillStyle = `hsl(${32 + rr() * 8},${12 + rr() * 8}%,${60 + rr() * 12}%)`; g.fillRect(x + 2, y + 2, 60, 28);
    }
  }
  const texHouse = canvasTex(256, 256, (g, w) => {
    g.fillStyle = '#efe2c6'; g.fillRect(0, 0, w, w);
    g.strokeStyle = '#6b4a30'; g.lineWidth = 14; g.strokeRect(7, 7, w - 14, w - 14);
    g.lineWidth = 9; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, w); g.moveTo(0, w * 0.3); g.lineTo(w, w * 0.3); g.stroke();
    for (const x of [0.26, 0.74]) {
      const wx = w * x - 30, wy = w * 0.44; g.fillStyle = '#5d86ad'; g.fillRect(wx, wy, 60, 78);
      g.strokeStyle = '#fff6e4'; g.lineWidth = 6; g.strokeRect(wx, wy, 60, 78);
      g.beginPath(); g.moveTo(wx + 30, wy); g.lineTo(wx + 30, wy + 78); g.moveTo(wx, wy + 39); g.lineTo(wx + 60, wy + 39); g.stroke();
    }
  });
  const texStone = canvasTex(256, 256, drawStone);
  const texStoneWin = canvasTex(256, 256, (g, w) => { drawStone(g, w); g.fillStyle = '#2f3550'; g.beginPath(); g.arc(w / 2, 110, 34, Math.PI, 0); g.lineTo(w / 2 + 34, 200); g.lineTo(w / 2 - 34, 200); g.closePath(); g.fill(); g.strokeStyle = '#d8cdb8'; g.lineWidth = 7; g.stroke(); });
  const texClock = canvasTex(256, 256, (g, w) => {
    drawStone(g, w); g.fillStyle = '#fff6e4'; g.beginPath(); g.arc(w / 2, w / 2, 86, 0, 6.3); g.fill(); g.strokeStyle = '#2b2135'; g.lineWidth = 10; g.stroke();
    g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); g.moveTo(w / 2, w / 2); g.lineTo(w / 2, w / 2 - 62); g.moveTo(w / 2, w / 2); g.lineTo(w / 2 + 40, w / 2 + 14); g.stroke();
    for (let i = 0; i < 12; i++) { const a = i * 0.5236; g.fillStyle = '#2b2135'; g.beginPath(); g.arc(w / 2 + Math.cos(a) * 70, w / 2 + Math.sin(a) * 70, 5, 0, 6.3); g.fill(); }
  });
  const texCrate = canvasTex(128, 128, (g, w) => {
    g.fillStyle = '#b98a52'; g.fillRect(0, 0, w, w); g.strokeStyle = '#6b4a30'; g.lineWidth = 12; g.strokeRect(6, 6, w - 12, w - 12);
    g.lineWidth = 8; g.beginPath(); g.moveTo(10, 10); g.lineTo(w - 10, w - 10); g.moveTo(w - 10, 10); g.lineTo(10, w - 10); g.stroke();
  });
  const topMat = new THREE.MeshLambertMaterial({ color: 0x8c7b6a });
  const six = (tex) => new THREE.MeshLambertMaterial({ map: tex });
  // 街の建物: 窓の一部は灯っていて、後処理の発光がにじませる
  function facade(base, cols, rows, glass, frame, lit, extra) {
    const cv = [document.createElement('canvas'), document.createElement('canvas')];
    for (const c of cv) { c.width = 256; c.height = 256; }
    const g = cv[0].getContext('2d'), e = cv[1].getContext('2d');
    let seed = cols * 31 + rows * 7 + 5; const rr = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    g.fillStyle = base; g.fillRect(0, 0, 256, 256); e.fillStyle = '#000'; e.fillRect(0, 0, 256, 256);
    if (extra) extra(g, e, rr);
    const cw = 256 / cols, ch = 256 / rows;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const x = i * cw + cw * 0.2, y = j * ch + ch * 0.22, ww = cw * 0.6, hh = ch * 0.56, on = rr() < lit;
      g.fillStyle = on ? '#ffe9b0' : glass; g.fillRect(x, y, ww, hh); g.strokeStyle = frame; g.lineWidth = 5; g.strokeRect(x, y, ww, hh);
      g.beginPath(); g.moveTo(x + ww / 2, y); g.lineTo(x + ww / 2, y + hh); g.stroke();
      if (on) { e.fillStyle = '#fff'; e.fillRect(x + 3, y + 3, ww - 6, hh - 6); }
    }
    const map = new THREE.CanvasTexture(cv[0]); map.colorSpace = THREE.SRGBColorSpace;
    const emap = new THREE.CanvasTexture(cv[1]); emap.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshLambertMaterial({ map, emissiveMap: emap, emissive: 0xffc878, emissiveIntensity: 1.1 });
  }
  const fOffice = facade('#d5dae0', 4, 2, '#6c9ccc', '#f4f6f8', 0.4, (g) => { g.fillStyle = '#b9c0c9'; g.fillRect(0, 0, 256, 10); g.fillRect(0, 246, 256, 10); });
  const fApart = facade('#c2704f', 3, 2, '#5d86ad', '#fff6e4', 0.45, (g, e, rr) => { for (let y = 0; y < 256; y += 16) for (let x = (y / 16 % 2) * -16; x < 256; x += 32) { g.fillStyle = `hsl(${14 + rr() * 6},${45 + rr() * 10}%,${50 + rr() * 8}%)`; g.fillRect(x + 1, y + 1, 30, 14); } });
  const fShop = facade('#efe2c6', 1, 1, '#7fb0d8', '#6b4a30', 1, (g, e) => { for (let x = 0; x < 256; x += 32) { g.fillStyle = (x / 32) % 2 ? '#fff6e4' : '#d94f3a'; g.fillRect(x, 0, 32, 46); } g.fillStyle = '#6b4a30'; g.fillRect(0, 46, 256, 8); });
  const fBarr = (() => { const t = canvasTex(256, 256, (g) => { g.fillStyle = '#c9ccd2'; g.fillRect(0, 0, 256, 256); for (let x = -256; x < 256; x += 64) { g.fillStyle = '#f2c230'; g.beginPath(); g.moveTo(x, 256); g.lineTo(x + 32, 256); g.lineTo(x + 160, 128); g.lineTo(x + 128, 128); g.closePath(); g.fill(); } g.fillStyle = '#8f949c'; g.fillRect(0, 0, 256, 20); }); return new THREE.MeshLambertMaterial({ map: t }); })();
  // 城の壁面: 石積みに、上が丸い窓。灯っている窓は後処理でにじむ。slit: 細い矢狭間
  function castleFacade(hue, light, cols, rows, lit, slit, glow) {
    const cv = [document.createElement('canvas'), document.createElement('canvas')];
    for (const c of cv) { c.width = 256; c.height = 256; }
    const g = cv[0].getContext('2d'), e = cv[1].getContext('2d');
    let seed = cols * 37 + rows * 11 + Math.round(hue); const rr = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    g.fillStyle = `hsl(${hue},10%,${light - 18}%)`; g.fillRect(0, 0, 256, 256); e.fillStyle = '#000'; e.fillRect(0, 0, 256, 256);
    for (let y = 0, row = 0; y < 256; y += 32, row++) for (let x = (row % 2) * -32; x < 256; x += 64) { g.fillStyle = `hsl(${hue + rr() * 10},${8 + rr() * 8}%,${light + rr() * 10}%)`; g.fillRect(x + 2, y + 2, 60, 28); }
    const cw = 256 / cols, ch = 256 / rows;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const cx = (i + 0.5) * cw, top = j * ch + ch * 0.2, ww = slit ? cw * 0.14 : cw * 0.34, hh = ch * 0.58, on = rr() < lit;
      const path = (q) => { q.beginPath(); q.arc(cx, top + ww / 2, ww / 2, Math.PI, 0); q.lineTo(cx + ww / 2, top + hh); q.lineTo(cx - ww / 2, top + hh); q.closePath(); };
      path(g); g.fillStyle = on ? '#fff0c8' : '#2a2c4a'; g.fill(); g.strokeStyle = '#ece4d4'; g.lineWidth = slit ? 4 : 6; g.stroke();
      if (on) { path(e); e.fillStyle = '#fff'; e.fill(); }
    }
    const map = new THREE.CanvasTexture(cv[0]); map.colorSpace = THREE.SRGBColorSpace;
    const emap = new THREE.CanvasTexture(cv[1]); emap.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshLambertMaterial({ map, emissiveMap: emap, emissive: glow, emissiveIntensity: 1.15 });
  }
  const fKeep = castleFacade(262, 62, 2, 2, 0.7, false, 0xb9c8ff), fTurret = castleFacade(250, 64, 1, 2, 0.55, true, 0xffc878), fHall = castleFacade(34, 66, 3, 2, 0.5, false, 0xffc878);
  const fTent = new THREE.MeshLambertMaterial({ map: canvasTex(256, 256, (g) => { for (let x = 0; x < 256; x += 32) { g.fillStyle = (x / 32) % 2 ? '#f6ecd8' : '#7a4fc0'; g.fillRect(x, 0, 32, 256); } g.fillStyle = '#e8c23a'; g.fillRect(0, 0, 256, 18); g.fillStyle = '#3a2f4a'; g.fillRect(96, 96, 64, 160); }) });
  const fPalisade = new THREE.MeshLambertMaterial({ map: canvasTex(256, 256, (g) => { g.fillStyle = '#6b4a30'; g.fillRect(0, 0, 256, 256); for (let x = 0; x < 256; x += 32) { g.fillStyle = (x / 32) % 2 ? '#8a6238' : '#9a7044'; g.fillRect(x + 2, 0, 28, 256); g.fillStyle = '#5a3c26'; g.beginPath(); g.moveTo(x + 2, 26); g.lineTo(x + 16, 0); g.lineTo(x + 30, 26); g.closePath(); g.fill(); } g.fillStyle = '#4a3020'; g.fillRect(0, 96, 256, 14); g.fillRect(0, 190, 256, 14); }) });
  const BM = { house: six(texHouse), annex: six(texHouse), tower: six(texStoneWin), wall: six(texStone), office: fOffice, apartment: fApart, shop: fShop, barricade: fPalisade, keep: fKeep, turret: fTurret, hall: fHall, tent: fTent }, clockM = six(texClock);
  const roofViolet = new THREE.MeshLambertMaterial({ color: 0x5a4fb8, flatShading: true }), roofTeal = new THREE.MeshLambertMaterial({ color: 0x2f7f8a, flatShading: true }), roofGold = new THREE.MeshLambertMaterial({ color: 0xe0b63a, flatShading: true });
  const roofCone8 = new THREE.ConeGeometry(1, 1, 8);
  // 屋内の調度(第13版)
  const fPillar = new THREE.MeshLambertMaterial({ map: canvasTex(128, 256, (g) => { for (let x = 0; x < 128; x += 16) { const gr = g.createLinearGradient(x, 0, x + 16, 0); gr.addColorStop(0, '#8f889a'); gr.addColorStop(0.5, '#d9d2e0'); gr.addColorStop(1, '#8f889a'); g.fillStyle = gr; g.fillRect(x, 0, 16, 256); } g.fillStyle = '#b8b0c4'; g.fillRect(0, 0, 128, 14); g.fillRect(0, 242, 128, 14); g.fillStyle = '#e0b63a'; g.fillRect(0, 14, 128, 4); g.fillRect(0, 238, 128, 4); }) });
  const fShelf = new THREE.MeshLambertMaterial({ map: canvasTex(256, 256, (g) => { let sd = 5; const rr = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; }; g.fillStyle = '#5a3c26'; g.fillRect(0, 0, 256, 256); const BC = ['#b8433a', '#3f6fb0', '#3f8a5a', '#e0b63a', '#7a4fc0', '#d9cdb8', '#2f7f8a']; for (let r = 0; r < 4; r++) { g.fillStyle = '#2a1a10'; g.fillRect(8, r * 62 + 10, 240, 50); for (let x = 10; x < 244;) { const bw = 7 + rr() * 9, bh = 34 + rr() * 14; g.fillStyle = BC[Math.floor(rr() * BC.length)]; g.fillRect(x, r * 62 + 60 - bh, bw - 1, bh); x += bw; } } }) });
  const fDoor = new THREE.MeshLambertMaterial({ map: canvasTex(256, 256, (g) => { g.fillStyle = '#7a5232'; g.fillRect(0, 0, 256, 256); for (let x = 0; x < 256; x += 32) { g.fillStyle = (x / 32) % 2 ? '#8a6238' : '#74502e'; g.fillRect(x + 1, 0, 30, 256); } g.fillStyle = '#3a3440'; for (const y of [40, 128, 216]) g.fillRect(0, y - 8, 256, 16); g.fillStyle = '#2a1a10'; g.fillRect(126, 0, 4, 256); g.fillStyle = '#e0b63a'; g.beginPath(); g.arc(112, 136, 7, 0, 6.3); g.arc(144, 136, 7, 0, 6.3); g.fill(); }) });
  const fStatue = new THREE.MeshLambertMaterial({ map: canvasTex(128, 128, (g) => { g.fillStyle = '#a59ab0'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#6f6877'; g.lineWidth = 6; g.strokeRect(8, 8, 112, 112); g.strokeStyle = '#e0b63a'; g.lineWidth = 4; g.beginPath(); g.arc(64, 64, 26, 0, 6.3); g.moveTo(64, 38); g.lineTo(86, 78); g.lineTo(42, 78); g.closePath(); g.stroke(); }) });
  const crystalBlock = new THREE.MeshLambertMaterial({ color: 0x8f7bff, emissive: 0x6a4fff, emissiveIntensity: 1.5, flatShading: true });
  const woodDeb = new THREE.MeshLambertMaterial({ color: 0x7a5232, flatShading: true }), statueStone = new THREE.MeshLambertMaterial({ color: 0xb0a6bc, flatShading: true });
  const INDOOR = { pillar: 1, shelf: 1, statue: 1, crystal: 1, door: 1 }; // 屋上の飾りをつけないもの
  Object.assign(BM, { pillar: fPillar, shelf: fShelf, statue: fStatue, crystal: crystalBlock, door: fDoor });
  const roofRed = new THREE.MeshLambertMaterial({ color: 0xc8553d, flatShading: true }), roofBlue = new THREE.MeshLambertMaterial({ color: 0x4f66a8, flatShading: true });
  const plasterMat = new THREE.MeshLambertMaterial({ color: 0xe6d6b6, flatShading: true }), stoneMat = new THREE.MeshLambertMaterial({ color: 0xa59682, flatShading: true });
  const concMat = new THREE.MeshLambertMaterial({ color: 0xcfd3d8, flatShading: true }), brickMat = new THREE.MeshLambertMaterial({ color: 0xb8674a, flatShading: true }), roofGrey = new THREE.MeshLambertMaterial({ color: 0x9aa0a8 });
  const roofGeo = new THREE.ConeGeometry(1, 1, 4); roofGeo.rotateY(Math.PI / 4);
  const blockMeshes = new Map(), ruins = [], boxGeos = new Map();
  const debMat = (kind) => (kind === 'office' ? concMat : kind === 'apartment' ? brickMat : kind === 'shop' || kind === 'house' || kind === 'annex' || kind === 'tent' ? plasterMat : kind === 'shelf' || kind === 'door' ? woodDeb : kind === 'crystal' ? crystalBlock : stoneMat);
  // 尖った屋根: [形, 色, 高さ, 張り出し]
  const POINTY = { keep: [0, 'v', 5.2, 1.3], turret: [0, 'b', 3.4, 1.3], hall: [1, 't', 2.0, 1.14], tent: [1, 'g', 1.7, 1.2] };
  function makeBlock(b) {
    const g = new THREE.Group(); g.position.set(b.x, b.y0 || 0, b.z);
    const key = b.hw + '_' + b.hd; let geo = boxGeos.get(key);
    if (!geo) { geo = new THREE.BoxGeometry(b.hw * 2, C.LEVEL_H, b.hd * 2); boxGeos.set(key, geo); }
    const lv = [];
    for (let i = 0; i < b.levels; i++) {
      const m = new THREE.Mesh(geo, b.kind === 'tower' && i === b.maxLevels - 1 ? clockM : BM[b.kind]);
      m.position.y = (i + 0.5) * C.LEVEL_H; m.castShadow = true; m.receiveShadow = true; g.add(m); lv.push(m);
    }
    let roof = null;
    if (b.levels === b.maxLevels && POINTY[b.kind]) { // 城の屋根: 塔は丸い尖り屋根、館と天幕は四角い屋根
      const P = POINTY[b.kind], k = P[0] ? P[3] / 0.7071 : P[3] * 1.06;
      roof = new THREE.Mesh(P[0] ? roofGeo : roofCone8, { v: roofViolet, b: roofBlue, t: roofTeal, g: roofGold }[P[1]]);
      roof.scale.set(b.hw * k, P[2], b.hd * k); roof.position.y = b.levels * C.LEVEL_H + P[2] / 2; roof.castShadow = true; g.add(roof);
      if (b.kind === 'keep') { const orb = new THREE.Mesh(octa, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xb9a2ff).multiplyScalar(2.6) })); orb.scale.set(0.45, 0.9, 0.45); orb.position.y = 0.72; roof.add(orb); orb.scale.set(0.45 / (b.hw * k), 0.9 / P[2], 0.45 / (b.hd * k)); } // 天守の先に光る結晶
    } else if (b.levels === b.maxLevels && b.kind === 'tower') {
      roof = new THREE.Mesh(roofGeo, roofBlue);
      roof.scale.set(b.hw * 1.18 / 0.7071, 3.6, b.hd * 1.18 / 0.7071); roof.position.y = b.levels * C.LEVEL_H + 1.8; roof.castShadow = true; g.add(roof);
    } else if (b.levels === b.maxLevels && INDOOR[b.kind]) { // 屋内の調度の上の飾り(壊れると外れて飛ぶ)
      const top = b.levels * C.LEVEL_H;
      if (b.kind === 'pillar') { roof = new THREE.Mesh(box, statueStone); roof.scale.set(b.hw * 2.7, 0.45, b.hd * 2.7); roof.position.y = top + 0.22; roof.castShadow = true; g.add(roof); } // 柱頭
      else if (b.kind === 'crystal') { roof = new THREE.Mesh(octa, crystalBlock); roof.scale.set(b.hw * 1.15, 2.6, b.hd * 1.15); roof.position.y = top + 0.9; g.add(roof); }                             // 結晶の先
      else if (b.kind === 'statue') { // 台座の上に、ローブ姿の石像
        roof = new THREE.Group(); roof.position.y = top;
        const bd = new THREE.Mesh(G.robe, statueStone); bd.position.y = 0.8; bd.castShadow = true; roof.add(bd);
        const hd = new THREE.Mesh(G.head, statueStone); hd.position.y = 1.74; roof.add(hd); const ht = new THREE.Mesh(G.hat, statueStone); ht.position.y = 2.4; roof.add(ht); g.add(roof);
      }
    } else if (b.levels === b.maxLevels && b.kind !== 'barricade') { // 屋上: ふち + 設備
      roof = new THREE.Group(); roof.position.y = b.levels * C.LEVEL_H;
      const par = new THREE.Mesh(box, roofGrey); par.scale.set(b.hw * 2 + 0.35, 0.36, b.hd * 2 + 0.35); par.position.y = 0.18; par.castShadow = true; roof.add(par);
      const unit = new THREE.Mesh(box, b.kind === 'shop' ? roofRed : concMat); unit.scale.set(b.hw * 0.7, 0.8, b.hd * 0.6); unit.position.set(b.hw * 0.3 * ((b.id % 2) * 2 - 1), 0.76, -b.hd * 0.25); unit.castShadow = true; roof.add(unit);
      g.add(roof);
    }
    scene.add(g); blockMeshes.set(b.id, { g, lv, roof, cap: null, hw: b.hw, hd: b.hd, kind: b.kind });
  }
  // ---- 地形: 高台・坂・植え込み ----
  const terrMeshes = new Map();
  const texPave = canvasTex(256, 256, (g) => { g.fillStyle = '#b9b3a8'; g.fillRect(0, 0, 256, 256); g.strokeStyle = 'rgba(60,50,60,.35)'; g.lineWidth = 3; for (let i = 0; i <= 256; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); } g.fillStyle = 'rgba(255,255,255,.08)'; for (let i = 0; i < 40; i++) g.fillRect(Math.random() * 256, Math.random() * 256, 30, 30); });
  const texStep = canvasTex(64, 256, (g) => { g.fillStyle = '#a9a39a'; g.fillRect(0, 0, 64, 256); for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#bdb7ac' : '#9a948b'; g.fillRect(0, i * 32, 64, 26); g.fillStyle = 'rgba(40,30,45,.5)'; g.fillRect(0, i * 32 + 26, 64, 6); } });
  const texWall = canvasTex(256, 128, (g) => { g.fillStyle = '#8e8794'; g.fillRect(0, 0, 256, 128); g.strokeStyle = 'rgba(40,30,50,.45)'; g.lineWidth = 3; for (let r = 0; r < 4; r++) { g.beginPath(); g.moveTo(0, r * 32); g.lineTo(256, r * 32); g.stroke(); for (let c = 0; c < 4; c++) { const x = c * 64 + (r % 2) * 32; g.beginPath(); g.moveTo(x, r * 32); g.lineTo(x, r * 32 + 32); g.stroke(); } } g.fillStyle = '#6f6877'; g.fillRect(0, 0, 256, 7); });
  for (const t of [texPave, texStep, texWall]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  const paveMat = new THREE.MeshLambertMaterial({ map: texPave }), stepMat = new THREE.MeshLambertMaterial({ map: texStep }), wallMat = new THREE.MeshLambertMaterial({ map: texWall });
  const hedgeMat = new THREE.MeshLambertMaterial({ color: 0x4f9a4a, flatShading: true }), curbMat = new THREE.MeshLambertMaterial({ color: 0x6f6877 });
  const topGeo = new THREE.PlaneGeometry(2, 2); topGeo.rotateX(-Math.PI / 2);
  // 坂: 上り方向が +x の、1辺2・高さ1のくさび(斜面・両脇・奥の壁)
  const wedgeGeo = (() => {
    const g = new THREE.BufferGeometry();
    const P = [-1, 0, 1, 1, 1, 1, 1, 1, -1, -1, 0, 1, 1, 1, -1, -1, 0, -1,   // 斜面
      -1, 0, 1, 1, 0, 1, 1, 1, 1,  -1, 0, -1, 1, 1, -1, 1, 0, -1,              // 両脇
      1, 0, 1, 1, 0, -1, 1, 1, -1,  1, 0, 1, 1, 1, -1, 1, 1, 1];                // 奥の壁
    const U = [0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0,  0, 0, 1, 0, 1, 1,  0, 0, 1, 1, 1, 0,  0, 0, 1, 0, 1, 1,  0, 0, 1, 1, 0, 1];
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    g.addGroup(0, 6, 0); g.addGroup(6, 12, 1); g.computeVertexNormals(); return g;
  })();
  // 箱をまとめた形(のこぎり壁用)。list: [cx, cy, cz, sx, sy, sz]
  function boxesGeo(list) {
    const P = [];
    for (const [cx, cy, cz, sx, sy, sz] of list) {
      const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
      const q = (a, b, c, d) => { P.push(...a, ...b, ...c, ...a, ...c, ...d); };
      q([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
      q([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]); q([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
      q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); q([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g;
  }
  const merlonMat = new THREE.MeshLambertMaterial({ color: 0x9a93a3, flatShading: true, side: THREE.DoubleSide });
  const crystalMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x9fb8ff).multiplyScalar(2.4) }), crystals = [];
  // のこぎり壁を置く辺を決める: 城壁は外側の長い辺だけ。塔・稜堡は外向きの辺。門塔と天守は4辺(天守は階段の所を空ける)
  function merlons(t) {
    const list = [], y = t.h + 0.34, W = 0.55, TH = 0.32, STEP = 1.1;
    const edge = (alongX, fixed, half, gap) => { const n = Math.max(1, Math.floor((half * 2 - 0.3) / STEP)); for (let i = 0; i <= n; i++) { const u = -half + 0.3 + (half * 2 - 0.6) * (n ? i / n : 0.5); if (Math.abs(u) < gap) continue; list.push(alongX ? [u, y, fixed, W, 0.68, TH] : [fixed, y, u, TH, 0.68, W]); } };
    const sx = Math.sign(t.x), sz = Math.sign(t.z), ix = t.hw - TH / 2, iz = t.hd - TH / 2;
    if (t.kind === 'wall') { if (t.hw > t.hd) edge(true, sz * iz, t.hw, 0); else edge(false, sx * ix, t.hd, 0); }
    else {
      const all = t.kind === 'gate' || t.kind === 'keep', gap = t.kind === 'keep' ? (t.hw > 5 ? 2.7 : 1.9) : 0;
      if (all || sz > 0 || sz === 0) edge(true, iz, t.hw, gap); if (all || sz < 0 || sz === 0) edge(true, -iz, t.hw, gap);
      if (all || sx > 0 || sx === 0) edge(false, ix, t.hd, gap); if (all || sx < 0 || sx === 0) edge(false, -ix, t.hd, gap);
    }
    return list;
  }
  // 模様を寸法に合わせて繰り返す箱(tu・tv: 模様1枚ぶんの幅と高さ[m]。tv が 0 なら高さいっぱいに1枚)
  function uvBox(w, h, d, tu, tv) {
    const geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) { const f = Math.floor(i / 4), su = f < 2 ? d : w, sv = f === 2 || f === 3 ? d : h; uv.setXY(i, uv.getX(i) * su / tu, tv ? uv.getY(i) * sv / tv : uv.getY(i)); }
    uv.needsUpdate = true; return geo;
  }
  const texArcade = canvasTex(256, 256, (g) => { // 回廊の下: 石積みに、暗いアーチのくぼみ(下が通路に見える)
    g.fillStyle = '#7f7888'; g.fillRect(0, 0, 256, 256); let sd = 9; const rr = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    for (let y = 0, row = 0; y < 256; y += 32, row++) for (let x = (row % 2) * -32; x < 256; x += 64) { g.fillStyle = `hsl(${258 + rr() * 8},${8 + rr() * 6}%,${60 + rr() * 9}%)`; g.fillRect(x + 2, y + 2, 60, 28); }
    g.fillStyle = '#2a2436'; g.beginPath(); g.arc(128, 120, 78, Math.PI, 0); g.lineTo(206, 256); g.lineTo(50, 256); g.closePath(); g.fill(); g.strokeStyle = '#d9d2e0'; g.lineWidth = 10; g.stroke();
    g.fillStyle = '#b8b0c4'; g.fillRect(0, 0, 256, 16); g.fillStyle = '#e0b63a'; g.fillRect(0, 16, 256, 5);
  });
  const texPlaster = canvasTex(256, 256, (g) => { g.fillStyle = '#d9ccb4'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(120,96,70,${Math.random() * 0.06})`; g.fillRect(Math.random() * 256, Math.random() * 256, 20, 8); } g.fillStyle = '#6b4a30'; g.fillRect(0, 168, 256, 88); for (let x = 0; x < 256; x += 64) { g.fillStyle = '#7a5636'; g.fillRect(x + 6, 178, 52, 70); } g.fillStyle = '#5a3c26'; g.fillRect(0, 160, 256, 10); g.fillRect(0, 0, 256, 12); });
  const texCarpet = canvasTex(128, 128, (g) => { g.fillStyle = '#8a2434'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#e0b63a'; g.lineWidth = 5; g.strokeRect(7, 7, 114, 114); g.strokeStyle = 'rgba(224,182,58,.5)'; g.lineWidth = 2; g.strokeRect(16, 16, 96, 96); });
  const texWoodTop = canvasTex(128, 128, (g) => { for (let x = 0; x < 128; x += 16) { g.fillStyle = `hsl(28,38%,${40 + (x / 16 % 3) * 5}%)`; g.fillRect(x, 0, 15, 128); } g.fillStyle = 'rgba(40,24,12,.4)'; g.fillRect(0, 60, 128, 2); });
  const texMarble = canvasTex(128, 128, (g) => { g.fillStyle = '#ece6da'; g.fillRect(0, 0, 128, 128); g.strokeStyle = 'rgba(120,110,140,.35)'; g.lineWidth = 1.5; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(Math.random() * 128, 0); g.bezierCurveTo(Math.random() * 128, 40, Math.random() * 128, 90, Math.random() * 128, 128); g.stroke(); } g.strokeStyle = '#8f7bff'; g.lineWidth = 4; g.strokeRect(5, 5, 118, 118); });
  for (const t of [texArcade, texPlaster]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  const arcadeMat = new THREE.MeshLambertMaterial({ map: texArcade }), plasterWall = new THREE.MeshLambertMaterial({ map: texPlaster });
  const topOf = { gallery: new THREE.MeshLambertMaterial({ map: texCarpet }), mezz: new THREE.MeshLambertMaterial({ map: texWoodTop }), dais: new THREE.MeshLambertMaterial({ map: texMarble }) };
  const stepMat2 = (() => { const t = texStep.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 2); t.needsUpdate = true; return new THREE.MeshLambertMaterial({ map: t }); })(); // 長い階段は段を細かく
  function makeTerr(t) {
    const g = new THREE.Group(); g.position.set(t.x, 0, t.z);
    if (t.kind === 'wall' || t.kind === 'gate' || t.kind === 'bastion' || t.kind === 'keep') {
      const ml = merlons(t); if (ml.length) { const m = new THREE.Mesh(boxesGeo(ml), merlonMat); m.castShadow = true; m.userData.own = true; g.add(m); }
      if (t.kind === 'gate') { // 門の上の渡り: 向かいの門塔と合わせて1本になる
        const ax = Math.abs(t.x) < Math.abs(t.z), d = ax ? Math.abs(t.x) - t.hw : Math.abs(t.z) - t.hd, bm = new THREE.Mesh(box, wallMat);
        bm.scale.set(ax ? d : t.hw * 1.3, 0.95, ax ? t.hd * 1.3 : d); bm.position.set(ax ? -Math.sign(t.x) * (t.hw + d / 2) : 0, t.h - 0.47, ax ? 0 : -Math.sign(t.z) * (t.hd + d / 2)); bm.castShadow = true; g.add(bm);
      }
      if (t.kind === 'bastion' && Math.abs(t.x) > 28 && Math.abs(t.z) > 28) { // 奥の稜堡: 浮かぶ結晶
        const c = new THREE.Mesh(octa, crystalMat); c.scale.set(0.5, 1.15, 0.5); c.position.y = t.h + 2.3; g.add(c); crystals.push({ m: c, y: t.h + 2.3, x: t.x, z: t.z, ph: t.x * 0.3 + t.z * 0.7 });
      }
    }
    const part = (geo, mat, x, y, z, sx, sy, sz) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
    if (t.kind === 'planter') { part(box, curbMat, 0, 0.25, 0, t.hw * 2, 0.5, t.hd * 2); part(box, hedgeMat, 0, 0.8, 0, t.hw * 2 - 0.2, 0.62, t.hd * 2 - 0.2); }
    else if (t.rx || t.rz) { // 坂(段々の模様)。土台があればその上に乗せる
      if (t.h0 > 0.01) part(box, wallMat, 0, t.h0 / 2, 0, t.hw * 2, t.h0, t.hd * 2);
      const along = t.rx ? t.hw : t.hd, across = t.rx ? t.hd : t.hw;
      const w = part(wedgeGeo, [along > 3.2 ? stepMat2 : stepMat, wallMat], 0, t.h0, 0, along, t.h - t.h0, across); w.rotation.y = Math.atan2(-t.rz, t.rx);
    } else { // 高台: 側面は石積み、上は敷石、ふちに細い縁石
      // 側面: 外壁は石積み、仕切りの壁は漆喰と腰板、回廊は下がアーチに見える石積み。模様は寸法に合わせて繰り返す
      const sm = t.kind === 'iwall' ? plasterWall : t.kind === 'gallery' ? arcadeMat : wallMat, tall = t.kind === 'wall' || t.kind === 'iwall' || t.kind === 'gallery';
      const side = tall ? part(uvBox(t.hw * 2, t.h, t.hd * 2, t.kind === 'gallery' ? 3.7 : 4, t.kind === 'wall' ? 2 : 0), sm, 0, t.h / 2, 0, 1, 1, 1) : part(box, wallMat, 0, t.h / 2, 0, t.hw * 2, t.h, t.hd * 2);
      if (tall) side.userData.own = true;
      const top = part(topGeo, topOf[t.kind] || paveMat, 0, t.h + 0.012, 0, t.hw, 1, t.hd); top.castShadow = false;
      part(box, curbMat, 0, t.h + 0.04, 0, t.hw * 2 + 0.16, 0.08, t.hd * 2 + 0.16).receiveShadow = false;
      top.position.y = t.h + 0.09;
    }
    scene.add(g); terrMeshes.set(t.id, g);
  }

  // がれきの欠片(跳ねて止まり、消える)
  function debris(x, y, z, vx, vy, vz, size, mat, dur = 1.7) {
    const m = new THREE.Mesh(box, mat); const sx = size * (0.6 + Math.random() * 0.8), sy = size * (0.4 + Math.random() * 0.6), sz = size * (0.6 + Math.random() * 0.8);
    const gy = Y0; m.position.set(x, y + gy, z); m.castShadow = true; const rx = R(9), rz = R(9); let rest = false;
    shape(m, dur * (0.8 + Math.random() * 0.4), (k, t, dt) => {
      if (!rest) {
        vy -= 26 * dt; m.position.x += vx * dt; m.position.y += vy * dt; m.position.z += vz * dt; m.rotation.x += rx * dt; m.rotation.z += rz * dt;
        if (m.position.y < gy + sy * 0.5 && Math.hypot(m.position.x, m.position.z) < lastR) { m.position.y = gy + sy * 0.5; if (Math.abs(vy) > 3.5) { vy = -vy * 0.35; vx *= 0.55; vz *= 0.55; } else rest = true; }
      }
      const f = k > 0.8 ? (1 - k) / 0.2 : 1; m.scale.set(sx * f + 0.001, sy * f + 0.001, sz * f + 0.001);
    });
  }
  function crumble(x, y, z, hw, hd, kind, n = 9) {
    const mat = debMat(kind);
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = 3 + Math.random() * 7; debris(x + R(hw), y + R(C.LEVEL_H * 0.4), z + R(hd), Math.cos(a) * v, 3 + Math.random() * 7, Math.sin(a) * v, 0.55 + Math.random() * 0.5, i % 4 === 0 ? topMat : mat); }
    burstSmoke(x, y, z, 6, 5, 0xcbb89a, 1.5, 1.4); puffBurst('warm', x, y, z, 6, 6, Math.max(0.8, (hw + hd) * 0.35), 0, 0.8, 1.3);
    for (let i = 0; i < 8; i++) glow.add(x + R(hw), y, z + R(hd), R(6), 2 + Math.random() * 5, R(6), 0.3, 0.4, 0.05, 0xffe2a0, 14, 1);
  }
  function capOn(o, levels) {
    if (o.cap) { o.g.remove(o.cap); o.cap = null; }
    const c = new THREE.Group(), mat = debMat(o.kind), n = levels > 0 ? 6 : 8;
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(box, i % 3 === 0 ? topMat : mat), sz = 0.5 + Math.random() * 0.7;
      m.scale.set(sz * 1.3, sz * (levels > 0 ? 0.9 : 0.5), sz); m.position.set(R(o.hw * 0.85), levels * C.LEVEL_H + sz * 0.2, R(o.hd * 0.85)); m.rotation.set(R(0.5), R(3), R(0.5)); m.castShadow = true; c.add(m);
    }
    o.g.add(c); o.cap = c;
  }

  // ---- 物体(作る・つかむ・投げる) ----
  const propMeshes = new Map();
  const rockMat = new THREE.MeshLambertMaterial({ color: 0x8d8478, flatShading: true }), sandMat = new THREE.MeshLambertMaterial({ color: 0xb79f78, flatShading: true });
  const boulderMat = new THREE.MeshLambertMaterial({ color: 0x7d6a58, flatShading: true }), crateMat = new THREE.MeshLambertMaterial({ map: texCrate });
  const golemIce = iceMat, golemRock = new THREE.MeshLambertMaterial({ color: 0x5d6470, flatShading: true });
  const eyeGlow = new THREE.MeshBasicMaterial({ color: 0x7ff0ff });
  const impSlotMat = IMP_COL.map((c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true }));
  const impMat = new THREE.MeshLambertMaterial({ color: 0x9a3f5a, flatShading: true }), ogreMat = new THREE.MeshLambertMaterial({ color: 0x7c4a36, flatShading: true }), monDark = new THREE.MeshLambertMaterial({ color: 0x3a2230, flatShading: true }), hornMat = new THREE.MeshLambertMaterial({ color: 0xf2e6c8, flatShading: true }), monEye = new THREE.MeshBasicMaterial({ color: 0xffd34a });
  const barrelGeo = new THREE.CylinderGeometry(0.5, 0.5, 1.1, 12), barrelMat = new THREE.MeshLambertMaterial({ color: 0xd0452e }), barrelBand = new THREE.MeshLambertMaterial({ color: 0xf2c230 });
  function makeProp(p) {
    const g = new THREE.Group(), o = { g, y: 0, t: 0, kind: p.kind, pw: -1 };
    const add = (geo, mat, x, y, z, sx, sy, sz, par = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; par.add(m); return m; };
    if (p.kind === 'rubble') add(ico, rockMat, 0, 0.45, 0, 0.64, 0.5, 0.58).rotation.set(p.id, p.id * 2, 0);
    else if (p.kind === 'chunk') add(ico, sandMat, 0, 0.4, 0, 0.52, 0.42, 0.5).rotation.set(p.id, p.id * 2, 0);
    else if (p.kind === 'boulder') add(ico1, boulderMat, 0, 0.95, 0, 1.15, 1.0, 1.15).rotation.set(p.id, p.id, 0);
    else if (p.kind === 'crate') add(box, crateMat, 0, 0.5, 0, 1, 1, 1).rotation.y = p.id;
    else if (p.kind === 'pillar') { add(pillarGeo, pillarMat, 0, 0, 0, 1, 1, 1).rotation.y = p.id; }
    else if (p.kind === 'spire') { add(pillarGeo, spireMat, 0, 0, 0, 0.8, 0.85, 0.8).rotation.y = p.id; }
    else if (p.kind === 'totem') { // 雷の樹
      add(box, trunkMat, 0, 1.1, 0, 0.34, 2.2, 0.34).rotation.y = p.id; add(box, trunkMat, 0.32, 1.7, 0, 0.6, 0.12, 0.12); add(box, trunkMat, -0.3, 1.3, 0.1, 0.55, 0.12, 0.12);
      o.top = add(ico, totemGlow, 0, 2.55, 0, 0.36, 0.36, 0.36); o.top.castShadow = false;
    } else if (p.kind === 'tree') { // 癒しの大樹
      add(box, trunkMat, 0, 1.0, 0, 0.5, 2.0, 0.5).rotation.y = p.id;
      add(ico1, leafMat, 0, 2.9, 0, 1.6, 1.3, 1.6).rotation.y = p.id; add(ico, leafDark, 0.75, 2.25, 0.3, 0.9, 0.8, 0.9); add(ico, leafDark, -0.6, 2.4, -0.5, 0.8, 0.7, 0.8);
    }
    else if (p.kind === 'barrel') { add(barrelGeo, barrelMat, 0, 0.55, 0, 1, 1, 1); add(barrelGeo, barrelBand, 0, 0.55, 0, 1.04, 0.22, 1.04); }
    else if (p.kind === 'bomb') {
      o.mat = new THREE.MeshLambertMaterial({ color: 0x2b2630, emissive: 0xff5a1e, emissiveIntensity: 0.3, flatShading: true });
      add(ico1, o.mat, 0, 0.6, 0, 0.6, 0.6, 0.6); add(box, wood, 0, 1.25, 0, 0.08, 0.3, 0.08);
      o.spark = new THREE.Sprite(spriteMat()); o.spark.material.color.setHex(0xffb060); o.spark.position.y = 1.45; g.add(o.spark);
    } else if (p.kind === 'golem') {
      add(box, golemRock, 0.35, 0.35, 0, 0.42, 0.7, 0.48); add(box, golemRock, -0.35, 0.35, 0, 0.42, 0.7, 0.48);
      o.body = new THREE.Group(); g.add(o.body);
      add(ico, golemIce, 0, 1.25, 0, 0.9, 0.8, 0.66, o.body); add(box, golemIce, 0, 2.05, 0.08, 0.52, 0.5, 0.5, o.body);
      add(sph, eyeGlow, 0.13, 2.1, 0.34, 0.07, 0.07, 0.07, o.body).castShadow = false; add(sph, eyeGlow, -0.13, 2.1, 0.34, 0.07, 0.07, 0.07, o.body).castShadow = false;
      const band = add(G.collar, new THREE.MeshLambertMaterial({ color: MAGE_COL[p.owner] ?? 0xffffff }), 0, 1.78, 0, 1.25, 1.25, 1.25, o.body); band.rotation.x = Math.PI / 2;
      o.armR = new THREE.Group(); o.armR.position.set(-0.98, 1.6, 0); o.body.add(o.armR); add(ico, golemRock, 0, -0.55, 0, 0.36, 0.62, 0.36, o.armR);
      o.armL = new THREE.Group(); o.armL.position.set(0.98, 1.6, 0); o.body.add(o.armL); add(ico, golemRock, 0, -0.55, 0, 0.36, 0.62, 0.36, o.armL);
    }
    else if (p.kind === 'imp' || p.kind === 'ogre') { // 使い魔(小さく素早い)・大獣(大きく重い): 角のある二本足の魔物。首輪が持ち主の色
      const big = p.kind === 'ogre', rig = new THREE.Group(); rig.scale.setScalar(big ? 1.25 : 0.5); g.add(rig);
      const skinM = big ? ogreMat : p.slot >= 0 ? impSlotMat[p.slot] : impMat; // 使い魔は枠ごとに色ちがい(赤・青・黄)
      add(box, monDark, 0.35, 0.35, 0, 0.4, 0.7, 0.46, rig); add(box, monDark, -0.35, 0.35, 0, 0.4, 0.7, 0.46, rig);
      o.body = new THREE.Group(); rig.add(o.body);
      add(ico, skinM, 0, 1.25, 0, 0.92, 0.82, 0.7, o.body); add(ico, skinM, 0, 2.08, 0.1, 0.56, 0.5, 0.52, o.body);
      add(ico, hornMat, 0.34, 2.62, 0.05, 0.11, 0.36, 0.11, o.body).rotation.z = -0.35; add(ico, hornMat, -0.34, 2.62, 0.05, 0.11, 0.36, 0.11, o.body).rotation.z = 0.35;
      add(sph, monEye, 0.17, 2.14, 0.5, 0.09, 0.07, 0.06, o.body).castShadow = false; add(sph, monEye, -0.17, 2.14, 0.5, 0.09, 0.07, 0.06, o.body).castShadow = false;
      const band = add(G.collar, new THREE.MeshLambertMaterial({ color: MAGE_COL[p.owner] ?? 0xffffff }), 0, 1.74, 0, 1.3, 1.3, 1.3, o.body); band.rotation.x = Math.PI / 2;
      o.armR = new THREE.Group(); o.armR.position.set(-0.98, 1.6, 0); o.body.add(o.armR); add(ico, monDark, 0, -0.6, 0, 0.34, 0.7, 0.34, o.armR);
      o.armL = new THREE.Group(); o.armL.position.set(0.98, 1.6, 0); o.body.add(o.armL); add(ico, monDark, 0, -0.6, 0, 0.34, 0.7, 0.34, o.armL);
    }
    g.position.set(p.x, 0, p.z); g.scale.setScalar(0.01); scene.add(g); propMeshes.set(p.id, o); return o;
  }
  function dropProp(pid) { const o = propMeshes.get(pid); if (o) { scene.remove(o.g); if (o.mat) o.mat.dispose(); propMeshes.delete(pid); } }
  function rockBurst(x, z, n, mat, size) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = 3 + Math.random() * 6; debris(x, 0.6 + Math.random(), z, Math.cos(a) * v, 3 + Math.random() * 6, Math.sin(a) * v, size, mat, 1.2); }
    burstSmoke(x, 0.5, z, 6, 3, 0xcbb89a, 1.0, 0.9);
  }

  // ---- 魔法陣(シェーダー) ----
  const circGeo = new THREE.PlaneGeometry(2, 2); circGeo.rotateX(-Math.PI / 2);
  const circles = [], UP = V(0, 1, 0);
  for (let i = 0; i < 36; i++) {
    const m = new THREE.Mesh(circGeo, new THREE.ShaderMaterial({ vertexShader: SH.vsMesh, fragmentShader: SH.fsCircle, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uTime, uColor: { value: new THREE.Color(1, 1, 1) }, uColor2: { value: new THREE.Color(1, 1, 1) }, uAlpha: { value: 1 }, uFill: { value: 0 }, uGrow: { value: 1 }, uSides: { value: 6 }, uSeed: { value: 0 }, uSpin: { value: 1 }, uHot: { value: 0 } } }));
    m.position.y = 0.08; m.visible = false; m.renderOrder = 6; scene.add(m); circles.push(m);
  }
  // 属性ごとの形: 星形の角の数で見分けがつく。特殊スキルは文字の帯が2つ目の属性の色
  const SIDES = { F: 3, I: 6, L: 10, E: 4, W: 8, G: 9, D: 7, P: 5, B: 11, S: 12 }, ELI = { F: 1, I: 2, L: 3, E: 4, W: 5, G: 6, D: 7, P: 8, B: 9, S: 10 };
  const styleCache = new Map(), DEF_ST = { sides: 6, hex2: 0xffffff, seed: 0, big: false };
  const ZST = { tornado: { sides: 8, hex2: 0xffffff, seed: 0.3 }, storm: { sides: 10, hex2: 0xffffff, seed: 0.5 }, hole: { sides: 9, hex2: 0xf0e8ff, seed: 0.1 }, abyss: { sides: 7, hex2: 0xf0c8ff, seed: 0.7 }, thorns: { sides: 5, hex2: 0xf0ffd0, seed: 0.2 }, blaze: { sides: 3, hex2: 0xfff1c9, seed: 0.4 }, blizzard: { sides: 6, hex2: 0xffffff, seed: 0.6 }, mist: { sides: 7, hex2: 0xc8b8e0, seed: 0.8 } };
  function circStyle(key) {
    let st = styleCache.get(key); if (st) return st;
    const big = key.length === 2 && key[0] !== 'a' && key[0] !== 'm' && key[0] !== 's', a = big ? key[0] : key[1], e2 = ELCOL[ELI[key[1]]];
    st = { sides: SIDES[a] || 6, hex2: e2 ? e2.core : 0xffffff, seed: ((key.charCodeAt(0) * 7 + key.charCodeAt(1) * 13) % 10) / 10, big };
    styleCache.set(key, st); return st;
  }
  let circN = 0; const timedCircles = [];
  // y: 足もとからの高さ / dir: 面の向き([x,y,z]。なければ水平) / grow: 書かれ具合 / spin: 回る向き / hot: 白熱
  function circle(x, z, r, hex, alpha, fill = 0, st = DEF_ST, grow = 1, y = 0.08, dir = null, spin = 1, hot = 0) {
    if (circN >= circles.length || alpha <= 0.01) return;
    const m = circles[circN++], u = m.material.uniforms; m.visible = true; m.position.x = x; m.position.y = y + Y0; m.position.z = z; m.scale.set(r, 1, r);
    if (dir) m.quaternion.setFromUnitVectors(UP, tmpV.set(dir[0], dir[1], dir[2]).normalize()); else m.quaternion.set(0, 0, 0, 1);
    u.uColor.value.copy(col(hex)); u.uColor2.value.copy(col(st.hex2)); u.uAlpha.value = alpha; u.uFill.value = fill; u.uGrow.value = grow; u.uSides.value = st.sides; u.uSeed.value = st.seed; u.uSpin.value = spin; u.uHot.value = hot;
  }
  function flashCircle(x, z, r, hex, dur, st = DEF_ST, y = 0.08, dir = null, hot = 0) { timedCircles.push({ x, z, y0: Y0, r, hex, dur, t: 0, st, y, dir: dir ? [dir[0], dir[1], dir[2]] : null, hot }); }

  // ---- 落ちている杖(倒れた相手が残す。拾うと持ち替えられる) ----
  // アイテム(第15版): 体力の薬 = 緑の十字、魔力の結晶 = 紫の結晶、必殺技の星 = 金の星。取られている間は、足もとの輪だけが薄く残る
  const ITEMC = { hp: 0x5fe08a, mana: 0x9f8bff, ult: 0xffd93b }, itemMeshes = new Map();
  function makeItem(it) {
    const g = new THREE.Group(), spin = new THREE.Group(), c = ITEMC[it.type]; spin.position.y = 1.15; g.add(spin);
    const mat = new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: 1.1, flatShading: true });
    if (it.type === 'hp') { const a = new THREE.Mesh(box, mat); a.scale.set(0.26, 0.8, 0.26); const b = new THREE.Mesh(box, mat); b.scale.set(0.8, 0.26, 0.26); spin.add(a); spin.add(b); }
    else if (it.type === 'mana') { const a = new THREE.Mesh(octa, mat); a.scale.set(0.34, 0.62, 0.34); spin.add(a); }
    else for (let i = 0; i < 2; i++) { const a = new THREE.Mesh(octa, mat); a.scale.set(0.52, 0.52, 0.18); a.rotation.z = i * 0.785; spin.add(a); }
    const halo = new THREE.Sprite(spriteMat()); halo.scale.setScalar(1.9); halo.material.color.setHex(c); spin.add(halo);
    const ring = new THREE.Mesh(ringGeo, basic(c, { blending: THREE.AdditiveBlending, opacity: 0.7, side: THREE.DoubleSide })); ring.position.y = 0.07; ring.scale.set(0.9, 1, 0.9); ring.renderOrder = 4; g.add(ring);
    scene.add(g); const o = { g, spin, ring, k: it.t <= 0 ? 1 : 0 }; itemMeshes.set(it.id, o); return o;
  }
  const staffMeshes = new Map();
  function makeStaff(st) {
    const g = new THREE.Group(), tilt = new THREE.Group(); tilt.rotation.z = 0.2; g.add(tilt);
    const rod = new THREE.Mesh(G.rod, wood); rod.position.y = 0.95; rod.castShadow = true; tilt.add(rod);
    const orb = new THREE.Group(); orb.position.y = 2.05; tilt.add(orb);
    const oa = new THREE.Mesh(G.orbA, new THREE.MeshBasicMaterial({ color: 0xffffff })), ob = new THREE.Mesh(G.orbB, new THREE.MeshBasicMaterial({ color: 0xffffff })); orb.add(oa); orb.add(ob);
    const halo = new THREE.Sprite(spriteMat()); halo.scale.setScalar(1.6); orb.add(halo);
    scene.add(g); const o = { g, orb, oa, ob, halo, t: 0 }; staffMeshes.set(st.id, o); return o;
  }

  // ---- 竜巻・吹雪 ----
  const zoneMeshes = new Map();
  const funnelGeo = new THREE.CylinderGeometry(1, 0.26, 1, 28, 6, true); funnelGeo.translate(0, 0.5, 0);
  const tubeGeo = new THREE.CylinderGeometry(1, 1, 1, 28, 4, true); tubeGeo.translate(0, 0.5, 0);
  const stormMat = swirlMat(0xfff07a, 0.16, 0.8), stormCloudMat = new THREE.MeshLambertMaterial({ color: 0x4a4658, flatShading: true });
  const holeMat = swirlMat(0x8f7bff, 0.6, 5), abyssMat = swirlMat(0x9a4fd0, 0.42, 0.9), blazeMat = swirlMat(0xff8a2a, 0.3, 1.6), mistMat = swirlMat(0x1a1424, 0.9, 0.4);
  const mistBlob = new THREE.MeshBasicMaterial({ color: 0x1a1424, transparent: true, opacity: 0.5, depthWrite: false });
  function makeZone(z) {
    const g = new THREE.Group(); g.renderOrder = 9;
    if (z.type === 'tornado') {
      const a = new THREE.Mesh(funnelGeo, windMatA); a.scale.set(z.r * 0.95, 8, z.r * 0.95); g.add(a);
      const b = new THREE.Mesh(funnelGeo, windMatB); b.scale.set(z.r * 0.6, 7, z.r * 0.6); g.add(b);
    } else if (z.type === 'storm') { // 雷雲: 上に暗い雲、下は薄い筒
      const a = new THREE.Mesh(tubeGeo, stormMat); a.scale.set(z.r, 5.5, z.r); g.add(a);
      for (let i = 0; i < 7; i++) { const c = new THREE.Mesh(sph, stormCloudMat), an = i / 7 * 6.283; c.position.set(Math.cos(an) * z.r * 0.55 * (i ? 1 : 0), 6 + (i % 2) * 0.5, Math.sin(an) * z.r * 0.55 * (i ? 1 : 0)); c.scale.set(z.r * 0.5, 1.1, z.r * 0.5); g.add(c); }
    } else if (z.type === 'hole') { // ブラックホール: 黒い核と、回りながら吸い込む渦
      const a = new THREE.Mesh(funnelGeo, holeMat); a.scale.set(z.r, 2.6, z.r); g.add(a);
      const c = new THREE.Mesh(sph, voidMat); c.position.y = 1.3; c.scale.setScalar(1.25); g.add(c);
      const h = new THREE.Sprite(spriteMat()); h.material.color.setHex(0x8f7bff); h.position.y = 1.3; h.scale.setScalar(7); g.add(h);
    } else if (z.type === 'abyss') { const a = new THREE.Mesh(tubeGeo, abyssMat); a.scale.set(z.r, 2.4, z.r); g.add(a); }
    else if (z.type === 'thorns') { // 茨の森: 地面から生えるとげ
      let sd = z.id * 9301 + 49297; const rn = () => { sd = (sd * 233280 + 12345) % 2147483647; return (sd % 10000) / 10000; };
      for (let i = 0; i < 22; i++) { const an = rn() * 6.283, rr2 = z.r * Math.sqrt(rn()) * 0.95, h = 0.7 + rn() * 1.0; const t = new THREE.Mesh(octa, i % 3 ? leafDark : trunkMat); t.position.set(Math.cos(an) * rr2, h * 0.45, Math.sin(an) * rr2); t.scale.set(0.22, h, 0.22); t.rotation.set(R(0.5), rn() * 3, R(0.5)); g.add(t); }
    } else if (z.type === 'blaze') { const a = new THREE.Mesh(tubeGeo, blazeMat); a.scale.set(z.r, 1.6, z.r); g.add(a); }
    else if (z.type === 'mist') { // 闇霧: 濃い筒と、漂うかたまり
      const a = new THREE.Mesh(tubeGeo, mistMat); a.scale.set(z.r, 4.6, z.r); g.add(a);
      for (let i = 0; i < 9; i++) { const an = i / 9 * 6.283, c = new THREE.Mesh(sph, mistBlob); c.position.set(Math.cos(an) * z.r * (i % 3 ? 0.6 : 0.2), 1.2 + (i % 4) * 0.9, Math.sin(an) * z.r * (i % 3 ? 0.6 : 0.2)); c.scale.set(z.r * 0.55, 1.5, z.r * 0.55); c.renderOrder = 10; g.add(c); }
    } else { const a = new THREE.Mesh(tubeGeo, snowMat); a.scale.set(z.r, 4, z.r); g.add(a); }
    scene.add(g); const o = { g, t: 0, type: z.type }; zoneMeshes.set(z.id, o); return o;
  }

  // ---- 街灯(飾り。発光がにじむ) ----
  const lamps = [], bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xa9dcff).multiplyScalar(2.6) }), poleMat = new THREE.MeshLambertMaterial({ color: 0x4a4f5e });
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.08, 3.4, 6); poleGeo.translate(0, 1.7, 0);
  const lampAt = []; for (const [bx, bz] of [[3.4, 21.5], [12, 30.8], [5.6, 5.6], [34.6, 8], [34.6, 26]]) for (const sx of [-1, 1]) for (const sz of [-1, 1]) { lampAt.push([bx * sx, bz * sz]); if (bx !== bz) lampAt.push([bz * sx, bx * sz]); }
  for (const [x, z] of lampAt) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    g.add(new THREE.Mesh(poleGeo, poleMat)); const bulb = new THREE.Mesh(sph, bulbMat); bulb.scale.setScalar(0.2); bulb.position.y = 3.5; g.add(bulb);
    scene.add(g); lamps.push(g);
  }

  // ---- 後処理(発光・衝撃波のゆがみ・色の調整) ----
  let fxOn = true, fxBroken = false;
  const post = (() => {
    const hasFloat = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
    const type = hasFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const mk = (samples) => new THREE.WebGLRenderTarget(4, 4, { type, samples, depthBuffer: samples > 0 });
    const rt = mk(COARSE ? 2 : 4), a1 = mk(0), a2 = mk(0), b1 = mk(0), b2 = mk(0), c1 = mk(0), c2 = mk(0), r1 = mk(0);
    const pm = (fs, uniforms) => new THREE.ShaderMaterial({ vertexShader: SH.vsPost, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false });
    const mBright = pm(SH.fsBright, { tDiffuse: { value: null }, uThreshold: { value: 0.85 } });
    const mBlur = pm(SH.fsBlur, { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2() } });
    const mRays = pm(SH.fsRays, { tScene: { value: rt.texture }, uSun: { value: new THREE.Vector2(0.5, 1.5) }, uAspect: { value: 1 } });
    const shock = [new THREE.Vector4(0.5, 0.5, 0, 0), new THREE.Vector4(0.5, 0.5, 0, 0), new THREE.Vector4(0.5, 0.5, 0, 0)];
    const U = { tScene: { value: rt.texture }, tBloomA: { value: a1.texture }, tBloomB: { value: b1.texture }, tBloomC: { value: c1.texture }, tRays: { value: r1.texture }, uAspect: { value: 1 }, uBloom: { value: 0.5 }, uVig: { value: 0.4 }, uHurt: { value: 0 },
      uChroma: { value: 0.0008 }, uWhite: { value: 0 }, uDark: { value: 0 }, uRay: { value: 0 }, uFx: { value: 0 }, uFxT: { value: 0 }, uFxAt: { value: new THREE.Vector3(0.5, 0.5, 0) }, uFxCol: { value: new THREE.Color(1, 1, 1) }, uTint: { value: new THREE.Vector3(0.8, 0.86, 1.1) }, uSunCol: { value: new THREE.Color(0xffdcae) }, uLift: { value: new THREE.Vector3() }, uShock: { value: shock }, uHole: { value: new THREE.Vector4(0.5, 0.5, 0.1, 0) } };
    const mComp = pm(SH.fsComposite, U);
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mBright); quad.frustumCulled = false;
    const ps = new THREE.Scene(); ps.add(quad); const pc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const waves = []; let W = 4, H = 4, lastT = performance.now();
    const pass = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(ps, pc); };
    const blur = (src, tmp, w, h) => { mBlur.uniforms.tDiffuse.value = src.texture; mBlur.uniforms.uDir.value.set(1 / w, 0); pass(mBlur, tmp); mBlur.uniforms.tDiffuse.value = tmp.texture; mBlur.uniforms.uDir.value.set(0, 1 / h); pass(mBlur, src); };
    return {
      setSize(w, h) {
        const pr = renderer.getPixelRatio(); W = Math.max(16, Math.floor(w * pr)); H = Math.max(16, Math.floor(h * pr));
        rt.setSize(W, H); a1.setSize(W >> 1, H >> 1); a2.setSize(W >> 1, H >> 1); b1.setSize(W >> 2, H >> 2); b2.setSize(W >> 2, H >> 2); c1.setSize(W >> 3, H >> 3); c2.setSize(W >> 3, H >> 3); r1.setSize(W >> 2, H >> 2);
        U.uAspect.value = W / H; mRays.uniforms.uAspect.value = W / H;
      },
      shock(u, v, str) { waves.push({ u, v, t: 0, str }); if (waves.length > 3) waves.shift(); },
      render(dt) {
        for (let i = waves.length - 1; i >= 0; i--) { waves[i].t += dt; if (waves[i].t > 0.55) waves.splice(i, 1); }
        for (let i = 0; i < 3; i++) { const wv = waves[i]; if (wv) { const k = wv.t / 0.55; shock[i].set(wv.u, wv.v, 0.02 + k * 0.5, wv.str * (1 - k)); } else shock[i].set(0.5, 0.5, 0, 0); }
        // 画面全体の効果は実時間で動かす(ヒットストップ中も引いていく)
        const now = performance.now(), rd = Math.min(0.05, Math.max(0, (now - lastT) / 1000)); lastT = now;
        fxs.white *= Math.exp(-rd * 8); if (fxs.white < 0.004) fxs.white = 0; fxs.chroma *= Math.exp(-rd * 7); fxs.lift.multiplyScalar(Math.exp(-rd * 5));
        const dk = fxs.darkT > fxs.dark ? 4 : 1.6; fxs.dark += (fxs.darkT - fxs.dark) * (1 - Math.exp(-rd * dk)); fxs.tint.lerp(fxs.tintT, 1 - Math.exp(-rd * 4));
        const q = fxs.sp; if (q.type) { q.t += rd / q.dur; if (q.t >= 1) { fxs.white = Math.max(fxs.white, SP_WHITE[q.type]); q.type = 0; q.t = 0; } } // 演出が明けると白く飛び、そこから引いていく
        U.uFx.value = q.type; U.uFxT.value = q.t; U.uFxAt.value.set(q.x, q.y, q.seed); U.uFxCol.value.copy(q.col);
        U.uWhite.value = fxs.white; U.uChroma.value = 0.0008 + fxs.chroma; U.uDark.value = fxs.dark; U.uTint.value.copy(fxs.tint); U.uLift.value.copy(fxs.lift);
        U.uHole.value.set(fxs.hole.x, fxs.hole.y, fxs.hole.r, fxs.hole.k);
        // 太陽が前にある時だけ光の筋を出す
        tmpV.copy(SUN).transformDirection(camera.matrixWorldInverse); const facing = -tmpV.z; let ray = 0;
        if (facing > 0.05) { tmpV2.copy(camera.position).addScaledVector(SUN, 300).project(camera); mRays.uniforms.uSun.value.set(tmpV2.x * 0.5 + 0.5, tmpV2.y * 0.5 + 0.5); ray = Math.min(1, (facing - 0.05) * 2.4); }
        U.uRay.value = 0.42 * ray * (1 - fxs.dark * 0.7);
        renderer.setRenderTarget(rt); renderer.render(scene, camera);
        mBright.uniforms.tDiffuse.value = rt.texture; pass(mBright, a1);
        blur(a1, a2, W >> 1, H >> 1);
        mBlur.uniforms.tDiffuse.value = a1.texture; mBlur.uniforms.uDir.value.set(0, 0); pass(mBlur, b1);
        blur(b1, b2, W >> 2, H >> 2);
        mBlur.uniforms.tDiffuse.value = b1.texture; mBlur.uniforms.uDir.value.set(0, 0); pass(mBlur, c1);
        blur(c1, c2, W >> 3, H >> 3);
        if (ray > 0) pass(mRays, r1);
        pass(mComp, null);
      },
    };
  })();
  const pjS = { x: 0, y: 0, vis: false };
  function shockAt(x, y, z, str) { if (!fxOn || fxBroken || opt.lessFlash) return; project(x, y + Y0, z, pjS); if (pjS.vis) post.shock(pjS.x, 1 - pjS.y, str); }
  const opt = { lessFlash: false };
  renderer.debug.onShaderError = (gl, program, vs, fs) => {
    fxBroken = true;
    const log = ((fs && gl.getShaderInfoLog(fs)) || (vs && gl.getShaderInfoLog(vs)) || gl.getProgramInfoLog(program) || '').slice(0, 500);
    if (hooks.shaderError) hooks.shaderError(log);
  };

  // ---- ロジックの出来事 → 演出 ----
  let meId = -1;
  // 技の種類 → 構えの型
  const MOTION = { proj: 'throw', fan: 'throw', beam: 'point', cone: 'sweep', wave: 'sweep', meteor: 'slam', cage: 'slam', zone: 'plant', wall: 'plant', summon: 'plant', tornado: 'spin', orbit: 'spin', nova: 'spin', telek: 'spin', grab: 'reach', buff: 'spin', curse: 'slam' };
  const dirT = [0, 0, 0], STACK_H = [4.2, 8.2, 12.6], STACK_R = [0.62, 0.44, 0.3], STACK_DIR = [9, 46, -5];
  // 大きな魔法が出ている間、昼を暗くして色を寄せる(近いほど強く)。毎フレーム、いちばん強いものが残る
  function mood(x, z, d, r, g, b) { const v = d * Math.max(0.3, camK(x, z)); if (v > fxs.darkT) { fxs.darkT = v; fxs.tintT.set(r, g, b); } }
  function lens(x, y, z, rad, k) { project(x, y, z, pjS); if (!pjS.vis) return; const d = camera.position.distanceTo(tmpV.set(x, y, z)), hr = rad / Math.max(2, d) / Math.tan(camera.fov * Math.PI / 360) * 0.5; fxs.hole.x = pjS.x; fxs.hole.y = 1 - pjS.y; fxs.hole.r = hr; fxs.hole.k = k; }
  const telegraphs = new Map(), BOLTC = { LD: 0xb04ad0, LG: 0x8f7bff, LP: 0xb8e060, LE: 0xc9b3ff };
  function onEvent(ev, s) {
    curS = s;
    Y0 = ev.y !== undefined ? ev.y : ev.x !== undefined ? gAt(ev.x, ev.z) : ev.id !== undefined && s.ents[ev.id] ? s.ents[ev.id].y : 0;
    try { onEvent0(ev, s); } finally { Y0 = 0; }
  }
  function onEvent0(ev, s) {
    const m = ev.id !== undefined ? mages[ev.id] : null;
    switch (ev.t) {
      case 'round': resetRound(s); break;
      case 'windup': if (SPELLS[ev.spell].kind === 'beam') telegraphs.set(ev.id, { ang: ev.ang, x: ev.x, z: ev.z, t: 0, dur: ev.dur, len: SPELLS[ev.spell].range }); break;
      case 'interrupt': telegraphs.delete(ev.id); break;
      case 'terrFall': { // 高台や坂が崩れ落ちる
        const g = terrMeshes.get(ev.tid); if (!g) break; terrMeshes.delete(ev.tid);
        shape(g, 1.3, (k) => { g.position.y = -k * k * 26; g.rotation.z = k * 0.25; });
        Y0 = 0; burstSmoke(ev.x, 1.2, ev.z, 8, 6, 0xcbb89a, 1.6, 1.4); puffBurst('warm', ev.x, 1, ev.z, 8, 7, 1.3, 0, 0.82, 1.3);
        break;
      }
      case 'land': burstSmoke(ev.x, 0.2, ev.z, 5, 2.5, 0xcbb89a, 0.7, 0.5); shockRing(ev.x, ev.z, 1.4, 0xe0c090, 0.2); break;
      case 'staffDrop': { const c = ELCOL[ev.els[0]].main; shockRing(ev.x, ev.z, 2.0, c, 0.35); flashLight(ev.x, ev.z, 7, c, 0.5, 1); for (let i = 0; i < 10; i++) streaks.add(ev.x + R(0.4), 0.3, ev.z + R(0.4), R(3), 4 + Math.random() * 5, R(3), 0.4, 0.08, i % 2 ? c : ELCOL[ev.els[1]].main, 8, 1); break; }
      case 'swap': { // 持ち替え: 新しい杖の色の輪と光
        const ca = ELCOL[ev.els[0]].main, cb = ELCOL[ev.els[1]].main; orbPos(m, tmpV2); m.orbPop = 1;
        shockRing(ev.x, ev.z, 2.6, ca, 0.35); shockRing(ev.x, ev.z, 1.8, cb, 0.28, 0.5); flashBall(tmpV2.x, tmpV2.y - Y0, tmpV2.z, 1.1, 0xffffff, 0.12); flashLight(ev.x, ev.z, 8, ca, 0.4, 1);
        for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; streaks.add(tmpV2.x, tmpV2.y - Y0, tmpV2.z, Math.cos(a) * 6, 1 + R(2), Math.sin(a) * 6, 0.3, 0.08, i % 2 ? ca : cb, 0, 2.5); }
        const so = staffMeshes.get(ev.sid); if (so) so.t = 0;
        break;
      }
      case 'jump': burstSmoke(ev.x, 0.1, ev.z, 4, 2, 0xe9dcc4, 0.6, 0.4); shockRing(ev.x, ev.z, 1.1, 0xffffff, 0.18); m.sy = 0.8; break; // 踏み切り: しゃがんでから伸びる
      case 'zoneDmg': for (let i = 0; i < 5; i++) streaks.add(ev.x + R(0.5), 0.4 + Math.random() * 1.4, ev.z + R(0.5), R(2), 3 + Math.random() * 3, R(2), 0.3, 0.07, i % 2 ? 0xff5a3a : 0xffb08a, -2, 1); m.flash = 1; break;
      case 'charged': { // 溜めが満ちた合図(小さく): 杖の先が光り、輪がひとつ
        const hex = SPELL_COL[ev.spell]; orbPos(m, tmpV2);
        shockRing(ev.x, ev.z, 1.8, hex, 0.22); flashBall(tmpV2.x, tmpV2.y - Y0, tmpV2.z, 0.6, 0xffffff, 0.1);
        break;
      }
      case 'ult': { // 必殺技の始まり: 大きな陣が足もとに書かれ、輪が広がる。白黒のカットインは自分のものだけ
        const c0 = ELCOL[ev.els[0]].main, c1 = ELCOL[ev.els[1]].main, c2 = ELCOL[ev.els[2]].main; orbPos(m, tmpV2);
        flashCircle(ev.x, ev.z, 5.2, c0, 1.5, DEF_ST, 0.08, null, 1); flashCircle(ev.x, ev.z, 3.8, c1, 1.6, DEF_ST, 0.1, null, 0.6); flashCircle(ev.x, ev.z, 2.4, c2, 1.7, DEF_ST, 0.12, null, 0.6);
        shockRing(ev.x, ev.z, 6, 0xffffff, 0.4); shockRing(ev.x, ev.z, 4, c1, 0.5, 0.5); flashBall(tmpV2.x, tmpV2.y - Y0, tmpV2.z, 1.6, 0xffffff, 0.16); flashLight(ev.x, ev.z, 16, c0, 0.7, 1.4);
        for (let i = 0; i < 36; i++) { const a = i / 36 * 6.283; streaks.add(ev.x + Math.cos(a) * 3.5, 0.1, ev.z + Math.sin(a) * 3.5, -Math.cos(a) * 4, 6 + Math.random() * 8, -Math.sin(a) * 4, 0.5 + Math.random() * 0.3, 0.09, [c0, c1, c2][i % 3], -3, 1.2); }
        if (ev.id === meId) { special(3, tmpV2.x, tmpV2.z, tmpV2.y - Y0, c0); pulse(0, 0.012); }
        break;
      }
      case 'ultHit': { // 必殺技の一発ずつ: 属性ごとの専用演出(自分のものだけ)
        const hex = ELCOL[ev.el].main, dx = Math.cos(ev.ang), dz = Math.sin(ev.ang); orbPos(m, tmpV2);
        if (ev.id === meId) { special(ev.el, tmpV2.x, tmpV2.z, tmpV2.y - Y0, hex); lift(ev.x, ev.z, hex, 0.22); }
        shockRing(ev.x, ev.z, 5, hex, 0.4); shockAt(tmpV2.x, tmpV2.y - Y0, tmpV2.z, 0.04);
        for (let i = 0; i < 20; i++) { const sp = 10 + Math.random() * 18; streaks.add(tmpV2.x, tmpV2.y - Y0, tmpV2.z, dx * sp + R(8), R(6) + 2, dz * sp + R(8), 0.2 + Math.random() * 0.3, 0.1, i % 3 ? hex : 0xffffff, 6, 1.6); }
        break;
      }
      case 'buff': { // 特殊(自己強化): 属性の色の輪が足もとから立ちのぼる
        const hex = BUFFC[ev.el], st = circStyle(ev.spell); elSig(ev.el, ev.x, (ev.y || 0) + 1.1, ev.z, 1.5);
        flashCircle(ev.x, ev.z, 2.2, hex, 0.7, st, 0.08, null, 0.6); shockRing(ev.x, ev.z, 2.6, hex, 0.35); shockRing(ev.x, ev.z, 1.6, 0xffffff, 0.25, 1.2); flashLight(ev.x, ev.z, 8, hex, 0.4, 1);
        for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283; streaks.add(ev.x + Math.cos(a) * 1.1, 0.1, ev.z + Math.sin(a) * 1.1, Math.cos(a), 5 + Math.random() * 5, Math.sin(a), 0.45, 0.08, i % 2 ? hex : 0xffffff, -2, 1.2); }
        m.release = 1; telegraphs.delete(ev.id);
        break;
      }
      case 'curse': { // 重圧: 大きな輪が広がり、範囲の中が沈む。かかった相手に上から筋が落ちる
        flashCircle(ev.x, ev.z, ev.r, 0x8f7bff, 0.8, circStyle('sG'), 0.08, null, 0.5); shockRing(ev.x, ev.z, ev.r, 0x8f7bff, 0.45); shockRing(ev.x, ev.z, ev.r * 0.6, 0xffffff, 0.3); flashLight(ev.x, ev.z, ev.r * 1.6, 0x8f7bff, 0.5, 1.2); shockAt(ev.x, 1.2, ev.z, 0.05);
        for (const id of ev.hit) { const o = s.ents[id]; for (let i = 0; i < 12; i++) streaks.add(o.x + R(0.7), o.y + 4 + Math.random() * 2, o.z + R(0.7), 0, -16 - Math.random() * 8, 0, 0.3, 0.09, i % 2 ? 0xa99bff : 0xffffff, 0, 1); shockRing(o.x, o.z, 1.6, 0x8f7bff, 0.3); }
        m.release = 1; telegraphs.delete(ev.id);
        break;
      }
      case 'item': { // アイテムを取った: 色の輪がはじけ、光が取った人へ立ちのぼる
        const c = ITEMC[ev.type]; shockRing(ev.x, ev.z, 1.8, c, 0.3); shockRing(ev.x, ev.z, 1.1, 0xffffff, 0.2, 1.0); flashLight(ev.x, ev.z, 7, c, 0.35, 1);
        for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; streaks.add(ev.x + Math.cos(a) * 0.7, 0.3, ev.z + Math.sin(a) * 0.7, Math.cos(a) * 1.5, 5 + Math.random() * 5, Math.sin(a) * 1.5, 0.45, 0.08, i % 2 ? c : 0xffffff, -2, 1.2); }
        break;
      }
      case 'itemUp': { const c = ITEMC[ev.type]; shockRing(ev.x, ev.z, 1.4, c, 0.3); for (let i = 0; i < 8; i++) glow.add(ev.x + R(0.5), 0.3 + Math.random(), ev.z + R(0.5), R(0.5), 1.5, R(0.5), 0.5, 0.3, 0.05, c, 0, 0); break; }
      case 'deflect': { shockRing(ev.x, ev.z, 1.0, 0xc6f7dc, 0.2, ev.y - 0.2); for (let i = 0; i < 8; i++) streaks.add(ev.x, ev.y, ev.z, R(9), R(5) + 2, R(9), 0.25, 0.07, i % 2 ? 0xc6f7dc : 0xffffff, 4, 2); break; }
      case 'cast': { // 放つ瞬間: 足もとと杖の前の陣がはじけ、火花が狙う向きへ飛ぶ
        telegraphs.delete(ev.id); m.release = 1; orbPos(m, tmpV2); const hex = SPELL_COL[ev.spell], st = circStyle(ev.spell), sp = SPELLS[ev.spell];
        const dx = Math.cos(ev.ang), dz = Math.sin(ev.ang), oy = tmpV2.y - Y0, ox = tmpV2.x, oz = tmpV2.z, dir = [dx, 0, dz];
        flashCircle(ev.x, ev.z, st.big ? 2.7 : 1.9, hex, 0.45, st);
        const hotC = ev.id === meId ? 0.25 : 1;
        flashCircle(ev.x + dx * 1.1, ev.z + dz * 1.1, (st.big ? 1.3 : 0.75) * (hotC < 1 ? 0.6 : 1), hex, 0.3, st, 1.35, dir, hotC);
        if (sp.tier >= 2) flashCircle(ev.x + dx * 2.1, ev.z + dz * 2.1, 0.85, hex, 0.4, st, 1.35, dir, hotC);
        flashBall(ox, oy, oz, st.big ? 1.1 : 0.8, hex, 0.1); flashLight(ev.x, ev.z, st.big ? 8 : 6, hex, 0.3, 1);
        for (let i = 0; i < (st.big ? 14 : 7); i++) { const v = 9 + Math.random() * 14; streaks.add(ox, oy, oz, dx * v + R(5), R(4) + 1.5, dz * v + R(5), 0.18 + Math.random() * 0.22, 0.08, i % 3 ? hex : 0xffffff, 6, 2); }
        if (ev.spell === 'FL') { for (let i = 0; i < 14; i++) streaks.add(ox, oy, oz, R(1.5), 9 + Math.random() * 9, R(1.5), 0.5, 0.1, i % 2 ? 0xff7a2f : 0xffd93b, 0, 0.5); }
        if (ev.ult) { // 必殺技の一発: 大きな陣が3枚はじけ、輪と火花が広がる(属性ごとの専用演出は ultHit で)
          const near = ev.id === meId;
          flashCircle(ev.x, ev.z, 4.2, hex, 0.6, st, 0.08, null, 1); shockRing(ev.x, ev.z, 5, hex, 0.4); shockRing(ev.x, ev.z, 3.2, 0xffffff, 0.28, 0.5);
          for (let i = 0; i < 3; i++) flashCircle(ev.x + dx * (1.2 + i * 1.1), ev.z + dz * (1.2 + i * 1.1), (1.6 - i * 0.35) * (near ? 0.6 : 1), hex, 0.4 + i * 0.08, st, 1.35, dir, near ? 0.3 : 1);
          flashBall(ox, oy, oz, 1.8, 0xffffff, 0.14); flashLight(ev.x, ev.z, 14, hex, 0.5, 1.3);
          for (let i = 0; i < 26; i++) { const v = 10 + Math.random() * 18; streaks.add(ox, oy, oz, dx * v + R(8), R(6) + 2, dz * v + R(8), 0.2 + Math.random() * 0.3, 0.1, i % 3 ? hex : 0xffffff, 6, 1.6); }
        }
        break;
      }
      case 'beam': { const key = ev.from ? 'LP' : ev.spell; bolt(ev.pts, isU(ev) ? 0.42 : key === 'aL' ? 0.24 : 0.3, BOLTC[key] || 0x8f6bff, isU(ev) ? 6 : key === 'aL' ? 1 : 3, isU(ev) ? 1.7 : 1); if (isU(ev)) { const q = ev.pts[ev.pts.length - 1]; if (ev.id === meId) pulse(0, 0.012); shockAt(q[0], 1.2, q[1], 0.03); } break; }
      case 'cone': {
        if (ev.spell === 'aS') { // 斬撃: 術者の目の前を、三日月の刃が横に振りぬかれる
          slashArc(ev.x, (ev.y || 0) + 1.25, ev.z, ev.ang, ev.range, 0xd3dde8, (0.55 + Math.random() * 0.25) * (Math.random() < 0.5 ? -1 : 1), 0.28);
          if (ev.pow) slashArc(ev.x, (ev.y || 0) + 1.3, ev.z, ev.ang, ev.range * 1.05, 0xffffff, -0.75, 0.32);
          flashLight(ev.x + Math.cos(ev.ang) * 2.5, ev.z + Math.sin(ev.ang) * 2.5, 7, 0xe6eef6, 0.16, 0.5);
          break;
        }
        const n = 46;
        for (let i = 0; i < n; i++) {
          const a = ev.ang + R(ev.half), cx = Math.cos(a), cz = Math.sin(a), pull = ev.spell === 'WG', v = (9 + Math.random() * 16) * (pull ? -0.7 : 1), st = pull ? ev.range * (0.5 + Math.random() * 0.5) : 1.0;
          smoke.add(ev.x + cx * st, 0.5 + Math.random() * 1.4, ev.z + cz * st, cx * v, 0.6 + Math.random() * 2.4, cz * v, 0.5 + Math.random() * 0.55, 0.9, 3.6, ev.spell === 'zC' ? (i % 3 === 0 ? 0xff5a2a : i % 3 === 1 ? 0xffb04a : 0xfff1c9) : ev.spell === 'WP' ? (i % 4 === 0 ? 0x9ab040 : 0xd8e88a) : pull ? (i % 4 === 0 ? 0xa9a0e0 : 0xe8e8ff) : (i % 4 === 0 ? 0xbcd3e6 : 0xf4fbff), -0.8, pull ? 1 : 3.2);
          if (i % 3 === 0) glow.add(ev.x + cx, 1 + R(0.5), ev.z + cz, cx * v * 1.3, R(2), cz * v * 1.3, 0.22, 0.6, 0.1, 0xffffff, 0, 3);
        }
        const f = new THREE.Mesh(fanGeo, basic(0xffffff, { blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); f.position.set(ev.x, 0.09, ev.z); f.rotation.y = -ev.ang; f.renderOrder = 6;
        shape(f, 0.22, (k) => { const sc = ev.range * (0.2 + 0.8 * easeOut(k)); f.scale.set(sc, 1, sc); f.material.opacity = 0.7 * (1 - k); });
        flashLight(ev.x + Math.cos(ev.ang) * 3, ev.z + Math.sin(ev.ang) * 3, 12, 0xdff2ff, 0.3, 0.9); shockAt(ev.x + Math.cos(ev.ang) * 2.5, 1, ev.z + Math.sin(ev.ang) * 2.5, 0.022);
        break;
      }
      case 'reflect': hitMark(ev.x, 1.2, ev.z, 1.6, 0xffffff); shockRing(ev.x, ev.z, 1.8, 0xffffff, 0.25, 1.1); break;
      case 'meteorMark': {
        const g = new THREE.Group();
        const sk = ev.spell || 'FL';
        const rk = new THREE.Mesh(sk === 'IG' ? box : sk === 'GD' ? sph : ico1, sk === 'IG' ? iceMat : sk === 'GD' ? voidMat : meteorRock); rk.scale.setScalar(sk === 'IG' ? 2.2 : sk === 'GD' ? 2.4 : sk === 'FG' ? 1.0 : 1.6); scene.add(rk);
        if (isU(ev)) rk.scale.multiplyScalar(1.3);
        meteorMeshes.set(ev.mid, { g, rk, x: ev.x, z: ev.z, r: ev.r, total: ev.delay, spell: sk, passed: 0, pow: !!isU(ev) });
        break;
      }
      case 'meteorHit': {
        const o = meteorMeshes.get(ev.mid); if (o) { scene.remove(o.g); scene.remove(o.rk); meteorMeshes.delete(ev.mid); }
        if (ev.spell === 'IG') { // 氷塊: 砕けて氷の粒が散る
          shockRing(ev.x, ev.z, ev.r * 1.2, 0x9fe8ff, 0.4); flashBall(ev.x, 1, ev.z, ev.r * 0.6, 0xffffff, 0.14); flashLight(ev.x, ev.z, ev.r * 4, 0x9fd8ff, 0.5, 1); shockAt(ev.x, 0.8, ev.z, 0.03); scorch(ev.x, ev.z, ev.r * 0.5);
          for (let i = 0; i < 34; i++) glow.add(ev.x + R(1), 0.4 + Math.random(), ev.z + R(1), R(12), 2 + Math.random() * 8, R(12), 0.35 + Math.random() * 0.3, 0.6, 0.05, i % 2 ? 0x9fe8ff : 0xffffff, 18, 1);
          puffBurst('cold', ev.x, 0.6, ev.z, 9, ev.r * 2.6, ev.r * 0.34, 0.6, 0.8, 1.1); pulseAt(ev.x, ev.z, 0.14, 0.008); lift(ev.x, ev.z, 0x9fd8ff, 0.15);
          for (let i = 0; i < 18; i++) streaks.add(ev.x, 0.6, ev.z, R(13), 3 + Math.random() * 9, R(13), 0.3 + Math.random() * 0.3, 0.09, i % 2 ? 0x9fe8ff : 0xffffff, 16, 1);
        } else if (ev.spell === 'GD') { // 重圧: 押しつぶされて、輪が内へ縮む
          const rg = new THREE.Mesh(ringGeo, basic(0x9080e0, { blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); rg.position.set(ev.x, 0.1, ev.z); rg.renderOrder = 6;
          shape(rg, 0.35, (k) => { const sc = ev.r * (1 - 0.85 * easeOut(k)); rg.scale.set(sc, 1, sc); rg.material.opacity = 1 - k * k; });
          flashCircle(ev.x, ev.z, ev.r, 0x9080e0, 0.5); flashLight(ev.x, ev.z, ev.r * 3.5, 0x8f7bff, 0.5, 1); shockAt(ev.x, 0.6, ev.z, 0.04); scorch(ev.x, ev.z, ev.r * 0.6);
          puffBurst('dark', ev.x, 0.4, ev.z, 8, ev.r * 2.4, ev.r * 0.2, 0.7, 0.3, 0.9); rockBurst(ev.x, ev.z, 6, rockMat, 0.3); pulseAt(ev.x, ev.z, 0.12, 0.012);
        } else {
          explosion(ev.x, ev.z, ev.r, ev.spell !== 'FG' || isU(ev));
          for (let i = 0; i < 16; i++) { const a = Math.random() * 6.283, v = 6 + Math.random() * 10; smoke.add(ev.x, 0.4, ev.z, Math.cos(a) * v, 7 + Math.random() * 9, Math.sin(a) * v, 0.9 + Math.random() * 0.5, 0.5, 0.9, 0x5a4636, 22, 0.4); }
        }
        break;
      }
      case 'explode': explosion(ev.x, ev.z, ev.r, isU(ev) || ev.r >= 4.2, ev.spell === 'FD' ? 'dark' : 'warm'); if (ev.spell === 'FD') { shockRing(ev.x, ev.z, ev.r * 1.25, 0xb04ad0, 0.42); for (let i = 0; i < 22; i++) glow.add(ev.x, 1, ev.z, R(10), 2 + Math.random() * 7, R(10), 0.4, 0.9, 0.1, i % 2 ? 0xb04ad0 : 0xff7ae0, 8, 1); } break;
      case 'impact': case 'fizzle': {
        const c = TRAIL[ev.spell] ? TRAIL[ev.spell][0] : ev.spell === 'II' || ev.spell === 'aI' || ev.spell === 'ID' ? 0xbfefff : ev.spell === 'aE' ? 0xd8b890 : ev.spell === 'aW' ? 0xd9fbe6 : 0xffb070;
        if (ev.spell === 'aE') rockBurst(ev.x, ev.z, 3, boulderMat, 0.22);
        flashBall(ev.x, 1.2, ev.z, 0.9, 0xffffff, 0.1);
        for (let i = 0; i < 16; i++) glow.add(ev.x, 1.2, ev.z, R(9), R(6) + 3, R(9), 0.25 + Math.random() * 0.25, 0.55, 0.05, i % 3 ? c : 0xffffff, 16, 1.5);
        flashLight(ev.x, ev.z, 5, c, 0.25, 0.8);
        for (let i = 0; i < 8; i++) streaks.add(ev.x, 1.2, ev.z, R(10), R(7) + 3, R(10), 0.18 + Math.random() * 0.2, 0.07, i % 2 ? c : 0xffffff, 14, 1.5);
        break;
      }
      case 'zone': flashCircle(ev.x, ev.z, ev.r, ZONEC[ev.type] || 0xffffff, 0.5, ZST[ev.type] || DEF_ST); break;
      case 'holeEnd': { puffBurst('dark', ev.x, 1.2, ev.z, 7, 9, 0.8, 0.8, 0.35, 0.8); pulseAt(ev.x, ev.z, 0.3, 0.014); for (let i = 0; i < 26; i++) { const a = Math.random() * 6.283, v = 10 + Math.random() * 12; streaks.add(ev.x, 1.3, ev.z, Math.cos(a) * v, R(2), Math.sin(a) * v, 0.3 + Math.random() * 0.3, 0.09, i % 2 ? 0xc9b3ff : 0xffffff, 2, 1.5); } shockRing(ev.x, ev.z, ev.r * 1.6, 0x8f7bff, 0.45); flashBall(ev.x, 1.3, ev.z, ev.r * 0.7, 0xf0e8ff, 0.16); flashLight(ev.x, ev.z, 16, 0x8f7bff, 0.5, 1); shockAt(ev.x, 1.2, ev.z, 0.035); for (let i = 0; i < 26; i++) glow.add(ev.x, 1.2, ev.z, R(14), 2 + Math.random() * 7, R(14), 0.35, 0.6, 0.05, i % 2 ? 0xc9b3ff : 0xffffff, 12, 1); break; }
      case 'nova': { // 霜の蔦: 足もとから蔦が広がる
        shockRing(ev.x, ev.z, ev.r, 0x9fe0c0, 0.4); flashCircle(ev.x, ev.z, ev.r, 0x9fe0c0, 0.5); flashLight(ev.x, ev.z, ev.r * 2.6, 0x9fe0c0, 0.4, 1);
        for (let i = 0; i < 40; i++) { const a = Math.random() * 6.283, v = ev.r * (1.2 + Math.random() * 1.6); glow.add(ev.x, 0.2, ev.z, Math.cos(a) * v, 0.5 + Math.random() * 2, Math.sin(a) * v, 0.5, 0.5, 0.05, i % 3 ? 0x9fe0c0 : 0xffffff, 3, 2.4); }
        break;
      }
      case 'telek': { const hex = 0xb8a0d8; shockRing(ev.x, ev.z, 5, hex, 0.35); flashCircle(ev.x, ev.z, SPELLS.EG.range, hex, 0.4); for (const pid of ev.pids) { const o = propMeshes.get(pid); if (o) for (let i = 0; i < 5; i++) glow.add(o.g.position.x + R(0.5), 0.3, o.g.position.z + R(0.5), R(1), 3 + Math.random() * 3, R(1), 0.4, 0.5, 0.05, i % 2 ? 0x8f7bff : 0xffffff, 0, 1); } break; }
      case 'cage': { flashCircle(ev.x, ev.z, ev.r + 0.8, 0xb04ad0, 0.5); shockRing(ev.x, ev.z, ev.r + 1, 0x8f5fe0, 0.3); burstSmoke(ev.x, 0.3, ev.z, 8, 3, 0x241a30, 1.0, 0.8); break; }
      case 'heal': { for (let i = 0; i < 7; i++) glow.add(ev.x + R(0.6), 0.2 + Math.random() * 0.6, ev.z + R(0.6), R(0.6), 2.2 + Math.random() * 2, R(0.6), 0.6, 0.4, 0.05, i % 2 ? 0x9cff8a : 0xffffff, 0, 0); floorLight(ev.x, ev.z, 5, 0x8fe07a, 0.5); break; }
      case 'rooted': { shockRing(ev.x, ev.z, 1.8, 0x6fbe4a, 0.3); for (let i = 0; i < 10; i++) glow.add(ev.x + R(0.7), 0.1, ev.z + R(0.7), R(1.5), 2 + Math.random() * 3, R(1.5), 0.45, 0.4, 0.05, i % 2 ? 0x8fd85a : 0x7a5a3a, 10, 1); break; }
      case 'strike': { // 雷雲からの落雷: 空から枝分かれして落ちる
        bolt([[ev.x + R(2.5), ev.z + R(2.5), Y0 + 7], [ev.x, ev.z, Y0 + 0.1]], 0.26, 0xfff07a, 2);
        flashBall(ev.x, 0.8, ev.z, 1.3, 0xfff07a, 0.12); shockRing(ev.x, ev.z, 1.9, 0xfff07a, 0.25); flashLight(ev.x, ev.z, 10, 0xfff07a, 0.3, 1.1); scorch(ev.x, ev.z, 0.7);
        break;
      }
      case 'quake': { // 岩跳びの着地(引力跳びは、外から内へ縮む輪)
        if (ev.key === 'mG') {
          const rg = new THREE.Mesh(ringGeo, basic(0x8f7bff, { blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); rg.position.set(ev.x, 0.1, ev.z); rg.renderOrder = 6;
          shape(rg, 0.3, (k) => { const sc = ev.r * (1 - 0.8 * easeOut(k)); rg.scale.set(sc, 1, sc); rg.material.opacity = 1 - k * k; });
          flashCircle(ev.x, ev.z, ev.r, 0x8f7bff, 0.35); flashLight(ev.x, ev.z, 12, 0x8f7bff, 0.3, 0.9); shockAt(ev.x, 0.8, ev.z, 0.02);
          for (let i = 0; i < 18; i++) { const a = Math.random() * 6.283; glow.add(ev.x + Math.cos(a) * ev.r, 0.4 + Math.random(), ev.z + Math.sin(a) * ev.r, -Math.cos(a) * ev.r * 3, 0.4, -Math.sin(a) * ev.r * 3, 0.3, 0.4, 0.05, i % 2 ? 0xc9b3ff : 0xffffff, 0, 0); }
          break;
        }
        shockRing(ev.x, ev.z, ev.r + 0.6, 0xe0c090, 0.35); flashCircle(ev.x, ev.z, ev.r, 0xd8b890, 0.4); rockBurst(ev.x, ev.z, 7, sandMat, 0.3);
        burstSmoke(ev.x, 0.3, ev.z, 10, 5, 0xcbb89a, 1.1, 0.8); scorch(ev.x, ev.z, 1.4); shockAt(ev.x, 0.6, ev.z, 0.02);
        break;
      }
      case 'zoneEnd': { const o = zoneMeshes.get(ev.zid); if (o) { scene.remove(o.g); zoneMeshes.delete(ev.zid); } if (ev.type === 'tornado') { shockRing(ev.x, ev.z, 5, 0xe8fff2, 0.35); burstSmoke(ev.x, 0.6, ev.z, 10, 7, 0xe9f6ee, 1.2, 0.9); } break; }
      case 'blink': {
        bolt([[ev.fx, ev.fz, ev.fy + 1.3], [ev.tx, ev.tz, ev.ty + 1.3]], 0.24);
        flashBall(ev.fx, 1.2, ev.fz, 1.4, 0xfff07a, 0.16); flashBall(ev.tx, 1.2, ev.tz, 1.9, 0xffffff, 0.18); shockRing(ev.tx, ev.tz, 3, 0xfff07a, 0.3);
        burstSmoke(ev.fx, 0.5, ev.fz, 5, 2, 0xf4f0d8, 0.8, 0.6); shockAt(ev.tx, 1.2, ev.tz, 0.02);
        break;
      }
      case 'orbit': { const e = s.ents[ev.id]; flashCircle(e.x, e.z, 3.6, 0xd8b890, 0.45); shockRing(e.x, e.z, 4, 0xd8b890, 0.35); break; }
      case 'dot': {
        if (DOTC[ev.spell]) { for (let i = 0; i < 2; i++) glow.add(ev.x + R(0.5), 0.6 + Math.random() * 1.2, ev.z + R(0.5), R(0.8), 1.2 + Math.random(), R(0.8), 0.5, 0.36, 0.05, i ? DOTC[ev.spell] : 0xffffff, 0, 0); }
        else if (ev.spell === 'FW' || ev.spell === 'FP' || ev.spell === 'FD') for (let i = 0; i < 3; i++) glow.add(ev.x + R(0.4), 0.8 + Math.random(), ev.z + R(0.4), R(1), 2 + Math.random() * 2, R(1), 0.35, 0.7, 0.1, i ? 0xff9a3c : 0xffe2a0, -2, 1);
        else if (ev.spell === 'IW') for (let i = 0; i < 2; i++) glow.add(ev.x + R(0.5), 1 + Math.random(), ev.z + R(0.5), R(1), -1, R(1), 0.4, 0.4, 0.05, 0xffffff, 0, 0);
        break;
      }
      case 'prop': {
        if (ev.kind === 'pillar') { for (let i = 0; i < 10; i++) glow.add(ev.x + R(0.8), 0.2, ev.z + R(0.8), R(3), 3 + Math.random() * 6, R(3), 0.4, 0.5, 0.05, i % 2 ? 0xbfefff : 0xffffff, 10, 1); shockRing(ev.x, ev.z, 1.8, 0x9fe8ff, 0.3); }
        else if (ev.kind === 'boulder') { shockRing(ev.x, ev.z, 2.6, 0xe0c090, 0.35); rockBurst(ev.x, ev.z, 5, sandMat, 0.35); scorch(ev.x, ev.z, 1.6); }
        else if (ev.kind === 'bomb') { flashBall(ev.x, 0.7, ev.z, 1.1, 0xff8a3a, 0.14); shockRing(ev.x, ev.z, 1.6, 0xff8a3a, 0.25); }
        else if (ev.kind === 'spire') { for (let i = 0; i < 8; i++) glow.add(ev.x + R(0.6), 0.2, ev.z + R(0.6), R(2), 3 + Math.random() * 5, R(2), 0.4, 0.5, 0.05, i % 2 ? 0xb04ad0 : 0x8f7bff, 10, 1); burstSmoke(ev.x, 0.3, ev.z, 3, 2, 0x3a2f4a, 0.8, 0.6); }
        else if (ev.kind === 'totem' || ev.kind === 'tree') { const c = ev.kind === 'tree' ? 0x8fe07a : 0xfff07a; shockRing(ev.x, ev.z, 2.6, c, 0.35); flashBall(ev.x, 1.4, ev.z, 1.5, c, 0.14); for (let i = 0; i < 14; i++) glow.add(ev.x + R(0.8), Math.random() * 2.4, ev.z + R(0.8), R(3), 2 + Math.random() * 4, R(3), 0.45, 0.5, 0.05, i % 2 ? c : 0xffffff, 10, 1); }
        else if (ev.kind === 'golem') { shockRing(ev.x, ev.z, 2.8, 0x9fe8ff, 0.4); flashBall(ev.x, 1.2, ev.z, 1.8, 0xdff6ff, 0.16); for (let i = 0; i < 18; i++) glow.add(ev.x + R(0.8), Math.random() * 2.2, ev.z + R(0.8), R(4), 2 + Math.random() * 5, R(4), 0.45, 0.6, 0.05, i % 2 ? 0x9fe8ff : 0xffffff, 12, 1); }
        break;
      }
      case 'propBreak': {
        dropProp(ev.pid); if (ev.quiet) break;
        if (ev.kind === 'imp' || ev.kind === 'ogre') { const big = ev.kind === 'ogre'; burstSmoke(ev.x, big ? 1.2 : 0.5, ev.z, big ? 9 : 4, 2, 0x6a2a3a, big ? 1.1 : 0.6, 0.7); shockRing(ev.x, ev.z, big ? 2.4 : 1.0, 0xe0553f, 0.3); break; }
        if (ev.kind === 'pillar' || ev.kind === 'golem') {
          for (let i = 0; i < 18; i++) glow.add(ev.x + R(0.7), Math.random() * 3, ev.z + R(0.7), R(6), R(4) + 2, R(6), 0.35 + Math.random() * 0.3, 0.6, 0.05, i % 2 ? 0x9fe8ff : 0xffffff, 18, 1);
          burstSmoke(ev.x, 0.5, ev.z, 4, 2, 0xd8f2ff, 0.8, 0.7); if (ev.kind === 'golem') rockBurst(ev.x, ev.z, 5, golemRock, 0.4);
        } else if (ev.kind === 'spire') { for (let i = 0; i < 14; i++) glow.add(ev.x + R(0.6), Math.random() * 2.6, ev.z + R(0.6), R(5), R(4) + 2, R(5), 0.4, 0.5, 0.05, i % 2 ? 0xb04ad0 : 0x5a3f8a, 16, 1); burstSmoke(ev.x, 0.6, ev.z, 5, 2.5, 0x3a2f4a, 0.9, 0.8); }
        else if (ev.kind === 'totem' || ev.kind === 'tree') { rockBurst(ev.x, ev.z, 5, trunkMat, 0.35); if (ev.kind === 'tree') rockBurst(ev.x, ev.z, 8, leafMat, 0.3); }
        else if (ev.kind === 'crate') rockBurst(ev.x, ev.z, 5, crateMat, 0.4);
        else if (ev.kind === 'boulder') rockBurst(ev.x, ev.z, 8, boulderMat, 0.5);
        else if (ev.kind !== 'bomb' && ev.kind !== 'barrel') rockBurst(ev.x, ev.z, 4, ev.kind === 'chunk' ? sandMat : rockMat, 0.3);
        break;
      }
      case 'propFall': dropProp(ev.pid); burstSmoke(ev.x, 0, ev.z, 3, 2, 0xcbb89a, 0.7, 0.6); break;
      case 'grab': { const p = s.props.find((q) => q.id === ev.pid); if (p) { shockRing(p.x, p.z, p.r + 1.2, 0xc9b3ff, 0.25, 0.6); flashLight(p.x, p.z, 6, 0xc9b3ff, 0.3, 1); } break; }
      case 'rip': burstSmoke(ev.x, 0.2, ev.z, 6, 3, 0xcbb89a, 0.9, 0.8); scorch(ev.x, ev.z, 0.9); break;
      case 'throw': shockRing(ev.x, ev.z, 2.2, 0xc9b3ff, 0.22, 1.2); flashLight(ev.x, ev.z, 7, 0xc9b3ff, 0.25, 1); break;
      case 'shove': shockRing(ev.x, ev.z, 1.6, 0xffffff, 0.2, 0.8); break;
      case 'thud': hitMark(ev.x, 1.0, ev.z, 1.3, 0xffe2a0); burstSmoke(ev.x, 0.6, ev.z, 5, 3, 0xcbb89a, 0.9, 0.8); break;
      case 'slam': hitMark(ev.x, 1.3, ev.z, 2.0, 0xffffff); burstSmoke(ev.x, 1.0, ev.z, 7, 4, 0xcbb89a, 1.1, 0.9); break;
      case 'rend': { // 次元斬: 一瞬暗くなり、細い線が空間を走る → 少しおいて、線が開いて断つ
        const cx = Math.cos(ev.ang), cz = Math.sin(ev.ang), y = (ev.y || 0) + 1.2, dur = ev.delay + 0.35, hold = ev.delay / dur;
        cutLine(ev.x, y, ev.z, ev.ang, ev.len, 0xffffff, dur, 0.1, 0.5, hold);
        for (let i = 0; i < 9; i++) { const u = 3 + Math.random() * (ev.len - 6), off = R(4.5), a = ev.ang + R(1.4), l = 5 + Math.random() * 7; cutLine(ev.x + cx * u - cz * off - Math.cos(a) * l / 2, y + R(1.2) + 0.4, ev.z + cz * u + cx * off - Math.sin(a) * l / 2, a, l, i % 3 ? 0xffffff : 0xd3dde8, dur * (0.75 + Math.random() * 0.25), 0.04, 0.13, hold); }
        flashLight(ev.x + cx * 6, ev.z + cz * 6, 9, 0xe6eef6, ev.delay, 0.2);
        if (ev.id === meId) { special(10, ev.x + cx * 8, ev.z + cz * 8, 1.2, 0xffffff); pulse(0, 0.014); }
        break;
      }
      case 'rendCut': { // 断つ瞬間: 線に沿って火花と土ぼこり、画面が白くはじける
        const cx = Math.cos(ev.ang), cz = Math.sin(ev.ang), y = (ev.y || 0) + 1.2;
        for (let i = 0; i < 40; i++) { const u = Math.random() * ev.len, sd = Math.random() < 0.5 ? -1 : 1; streaks.add(ev.x + cx * u, y + R(1), ev.z + cz * u, -cz * sd * (6 + Math.random() * 10), R(4) + 1, cx * sd * (6 + Math.random() * 10), 0.2 + Math.random() * 0.2, 0.07, i % 3 ? 0xffffff : 0xd3dde8, 6, 2); }
        for (let u = 2; u < ev.len; u += 4) burstSmoke(ev.x + cx * u, 0.2, ev.z + cz * u, 2, 2, 0xe9dcc4, 0.7, 0.6);
        pulseAt(ev.x + cx * 6, ev.z + cz * 6, 0.22, 0.012); shockAt(ev.x + cx * 5, 1.2, ev.z + cz * 5, 0.05);
        break;
      }
      case 'freeze': { // 凍結: 氷のとげに包まれる
        elSig(2, ev.x, (ev.y || 0) + 1.0, ev.z, 1.5); flashBall(ev.x, (ev.y || 0) + 1.1, ev.z, 1.6, 0xbfeaff, 0.2); shockRing(ev.x, ev.z, 2.4, 0xffffff, 0.3);
        break;
      }
      case 'beast': {
        const c = 0xe0553f; shockRing(ev.x, ev.z, ev.on ? 6 : 2.5, c, 0.45); flashBall(ev.x, 1.4, ev.z, ev.on ? 2.6 : 1.2, ev.on ? 0xffb09a : 0xffffff, 0.2);
        if (ev.on) { burstSmoke(ev.x, 1, ev.z, 14, 5, 0x5a1a14, 1.2, 0.9); flashLight(ev.x, ev.z, 14, c, 0.8, 1.2); for (let i = 0; i < 26; i++) streaks.add(ev.x + R(0.8), 0.2, ev.z + R(0.8), R(5), 5 + Math.random() * 9, R(5), 0.4 + Math.random() * 0.3, 0.1, i % 2 ? c : 0xffd34a, -4, 1.2); }
        break;
      }
      case 'golemWind': { const o = propMeshes.get(ev.pid); if (o) o.pw = 0; break; }
      case 'golemHit': if (ev.kind === 'imp' || ev.kind === 'ogre') { const big = ev.kind === 'ogre'; shockRing(ev.x, ev.z, big ? 2.2 : 0.9, 0xff8a5a, 0.22, 0.6); for (let i = 0; i < (big ? 10 : 4); i++) glow.add(ev.x, 0.9, ev.z, R(6), R(3) + 2, R(6), 0.22, big ? 0.5 : 0.3, 0.05, 0xffc08a, 12, 1); break; }
        shockRing(ev.x, ev.z, 1.9, 0x9fe8ff, 0.25, 0.9); for (let i = 0; i < 8; i++) glow.add(ev.x, 1.2, ev.z, R(7), R(4) + 2, R(7), 0.25, 0.5, 0.05, 0xbfefff, 12, 1); break;
      case 'blockHit': burstSmoke(ev.x, 1.2, ev.z, 3, 2, 0xcbb89a, 0.7, 0.6); for (let i = 0; i < 5; i++) glow.add(ev.x, 1.3, ev.z, R(5), R(4) + 2, R(5), 0.22, 0.35, 0.05, 0xffe2a0, 12, 1); break;
      case 'blockBreak': {
        const o = blockMeshes.get(ev.bid); if (!o) break;
        if (o.roof) { // 屋根が飛ぶ
          const rf = o.roof; o.roof = null; o.g.remove(rf); rf.position.set(ev.x, rf.position.y, ev.z);
          const vx = (ev.x - ev.hx) * 0.8 + R(2), vz = (ev.z - ev.hz) * 0.8 + R(2); let vy = 9; const sx0 = rf.scale.x, sy0 = rf.scale.y, sz0 = rf.scale.z;
          rf.position.y = Math.max(rf.position.y, 1); shape(rf, 1.5, (k, t, dt) => { vy -= 24 * dt; rf.position.x += vx * dt; rf.position.z += vz * dt; rf.position.y = Math.max(0.3, rf.position.y + vy * dt); rf.rotation.x += dt * 3; rf.rotation.z += dt * 2; const f = k > 0.75 ? (1 - k) / 0.25 : 1; rf.scale.set(sx0 * f + 0.001, sy0 * f + 0.001, sz0 * f + 0.001); });
        }
        while (o.lv.length > ev.levels) { const m = o.lv.pop(); o.g.remove(m); crumble(ev.x, m.position.y, ev.z, ev.hw, ev.hd, ev.kind); }
        capOn(o, ev.levels); shockAt(ev.x, 2, ev.z, 0.014);
        if (ev.levels === 0) { blockMeshes.delete(ev.bid); ruins.push(o.g); }
        flashLight(ev.x, ev.z, 9, 0xffe2a0, 0.4, 0.7);
        break;
      }
      case 'blockFall': {
        const o = blockMeshes.get(ev.bid); if (!o) break; blockMeshes.delete(ev.bid);
        const g = o.g; let v = 0; shape(g, 1.8, (k, t, dt) => { v += 22 * dt; g.position.y -= v * dt; g.rotation.x += dt * 0.5; g.rotation.z += dt * 0.3; });
        burstSmoke(ev.x, 0.3, ev.z, 8, 4, 0xcbb89a, 1.2, 1.0);
        break;
      }
      case 'hit': {
        const by = s.ents[ev.by], hex = SPELL_COL[ev.spell];
        hitMark(ev.x, 1.25, ev.z, (1.2 + ev.tier * 0.5) * (isU(ev) ? 1.5 : 1), hex); elSig(sigEl(ev.spell), ev.x, (ev.y || 0) + 1.25, ev.z, 0.85 + ev.tier * 0.2); if (ev.tier >= 2) pulseAt(ev.x, ev.z, isU(ev) && (ev.by === meId || ev.id === meId) ? 0.12 : 0, 0.006);
        if (isU(ev)) { shockRing(ev.x, ev.z, 3.2, hex, 0.3, 1.1); shockAt(ev.x, 1.2, ev.z, 0.025); }
        for (let i = 0; i < (4 + ev.tier * 4) * (isU(ev) ? 2 : 1); i++) streaks.add(ev.x, 1.25, ev.z, R(10), R(7) + 2, R(10), 0.16 + Math.random() * 0.18, 0.07, i % 2 ? hex : 0xffffff, 12, 2);
        m.shake = 0.5 + ev.tier * 0.25; m.flash = 1; m.sy = 0.78;
        if (by) { m.shakeDir = [ev.x - by.x, ev.z - by.z]; mages[ev.by].shake = Math.max(mages[ev.by].shake, 0.15); }
        break;
      }
      case 'evade': { for (let i = 0; i < 6; i++) glow.add(ev.x + R(0.5), 1 + R(0.6), ev.z + R(0.5), R(2), R(2), R(2), 0.3, 0.6, 0.1, 0xffffff, 0, 2); break; }
      case 'dodge': { // 移動スキル: 属性ごとの出だし
        const hex = SPELL_COL[ev.key] || 0xe9dcc4;
        burstSmoke(ev.x, 0.1, ev.z, 5, 2.5, 0xe9dcc4, 0.6, 0.5); flashCircle(ev.x, ev.z, 1.6, hex, 0.3); elSig(sigEl(ev.key), ev.x, (ev.y || 0) + 0.9, ev.z, 0.8);
        if (ev.key === 'mW') for (let i = 0; i < 10; i++) smoke.add(ev.x + R(0.5), 0.4 + Math.random() * 1.4, ev.z + R(0.5), -ev.dx * (6 + Math.random() * 8), 0.5, -ev.dz * (6 + Math.random() * 8), 0.5, 0.5, 1.6, 0xe9f6ee, -0.5, 2);
        else if (ev.key === 'mI') for (let i = 0; i < 10; i++) glow.add(ev.x + ev.dx * i * 0.5 + R(0.4), 0.2, ev.z + ev.dz * i * 0.5 + R(0.4), R(1), 1 + Math.random() * 2, R(1), 0.5, 0.4, 0.05, i % 2 ? 0x9fe8ff : 0xffffff, 4, 1);
        else if (ev.key === 'mE') rockBurst(ev.x, ev.z, 3, sandMat, 0.25);
        else if (ev.key === 'mP') for (let i = 0; i < 10; i++) glow.add(ev.x + R(0.5), 0.3 + Math.random(), ev.z + R(0.5), -ev.dx * 4 + R(2), 1 + Math.random() * 2, -ev.dz * 4 + R(2), 0.5, 0.4, 0.05, i % 2 ? 0x8fd85a : 0xe8ffc0, 3, 1);
        else if (ev.key === 'mD') burstSmoke(ev.x, 0.4, ev.z, 8, 2.5, 0x1e1828, 0.9, 0.8);
        break;
      }
      case 'death': {
        if (ev.how !== 'ring') {
          m.gone = true; m.popT = 0;
          burstSmoke(ev.x, 0.8, ev.z, 16, 4, MAGE_COL[ev.id], 1.1, 1.0); puffBurst('warm', ev.x, 0.9, ev.z, 7, 5, 0.7, 0, 0.95, 0.8); pulseAt(ev.x, ev.z, 0.12, 0.008);
          for (let i = 0; i < 16; i++) streaks.add(ev.x, 1.1, ev.z, R(9), 2 + Math.random() * 8, R(9), 0.3 + Math.random() * 0.3, 0.09, i % 2 ? MAGE_COL[ev.id] : 0xffffff, 14, 1);
          flashBall(ev.x, 1.2, ev.z, 2.2, 0xffffff, 0.18); shockRing(ev.x, ev.z, 3.5, 0xffffff, 0.4);
          // 帽子が飛ぶ
          const h = m.hat.clone(); m.hat.getWorldPosition(h.position); scene.add(h);
          const vx = R(2.5), vz = R(2.5);
          shape(h, 1.6, (k, t) => { h.position.x += vx * 0.016; h.position.z += vz * 0.016; h.position.y = 2 + 9 * t - 9.5 * t * t; h.rotation.x += 0.12; h.rotation.z += 0.07; if (h.position.y < 0.1) h.position.y = 0.1; });
        }
        break;
      }
      case 'ringout': { burstSmoke(ev.x, 0.2, ev.z, 6, 3, 0xcdb89a, 0.8, 0.7); break; }
      case 'roundEnd': if (ev.winner >= 0) mages[ev.winner].win = 1; break;
    }
  }
  function resetRound(s) {
    for (const [, g] of projMeshes) scene.remove(g); projMeshes.clear();
    for (const [, o] of meteorMeshes) { scene.remove(o.g); scene.remove(o.rk); } meteorMeshes.clear();
    telegraphs.clear();
    for (const [, o] of propMeshes) scene.remove(o.g); propMeshes.clear();
    for (const [, o] of zoneMeshes) scene.remove(o.g); zoneMeshes.clear(); timedCircles.length = 0;
    for (const [, o] of blockMeshes) scene.remove(o.g); blockMeshes.clear();
    for (const r of ruins) scene.remove(r); ruins.length = 0;
    for (const [, g] of terrMeshes) { scene.remove(g); g.traverse((o) => { if (o.userData && o.userData.own && o.geometry) o.geometry.dispose(); }); } terrMeshes.clear(); crystals.length = 0;
    for (const [, o] of staffMeshes) scene.remove(o.g); staffMeshes.clear();
    for (const [, o] of itemMeshes) scene.remove(o.g); itemMeshes.clear();
    if (s) { curS = s; for (const t of s.terr) makeTerr(t); for (const b of s.blocks) makeBlock(b); }
    for (const m of mages) { m.gone = false; m.win = 0; m.shake = 0; m.root.visible = true; m.root.rotation.set(0, 0, 0); m.body.scale.set(1, 1, 1); m.pos = null; }
  }

  // ---- 毎フレームの同期 ----
  function sync(s, alpha, dt, prev) {
    time += dt; frameDt = dt; uTime.value = time % 600; circN = 0; curS = s; Y0 = 0;
    decalN = 0; fxs.darkT = 0; fxs.hole.k = 0;
    setArenaR(s.arenaR, false);
    { // 安全な範囲: 光る壁と、外側の地面の赤み。縮みはじめる少し前から見える
      const sr = s.safeR ?? 99, on = s.phase === 'fight' && sr < R0 + 3.5, mv = on && s.fightT > C.SHRINK_START && sr > C.SAFE_MIN + 0.01;
      safeWall.visible = safeOut.visible = on;
      if (on) { safeWall.scale.set(sr, 15, sr); safeOut.scale.set(sr, 1, sr); safeWallMat.uniforms.uAlpha.value = mv ? 0.5 + 0.12 * Math.sin(time * 6) : 0.4; }
    }
    if (false) { const a = Math.random() * 6.283; smoke.add(Math.cos(a) * s.arenaR, -0.2, Math.sin(a) * s.arenaR, R(1), -2 - Math.random() * 4, R(1), 0.9, 0.5, 1.0, 0x8f7a68, 9, 0); }
    clouds.rotation.y += dt * 0.006;
    beacons.forEach((b, i) => { b.position.y = 3 + Math.sin(time * 0.8 + i * 1.7) * 0.5; b.rotation.y += dt * 0.6; });

    for (const e of s.ents) {
      const m = mages[e.id], p = prev[e.id];
      const x = p ? p.x + (e.x - p.x) * alpha : e.x, z = p ? p.z + (e.z - p.z) * alpha : e.z;
      if (m.gone) { m.root.visible = false; continue; }
      const cloaked = e.bt[7] > 0 && e.id !== meId && meId >= 0 && s.ents[meId] && Math.hypot(e.x - s.ents[meId].x, e.z - s.ents[meId].z) > 5; // 闇隠れ: 近づかないと見えない
      m.root.visible = !(e.fallT > 2.2) && e.id !== hiddenId && !cloaked;
      const k25 = 1 - Math.exp(-25 * dt), k12 = 1 - Math.exp(-12 * dt);
      const fx = Math.cos(e.face), fz = Math.sin(e.face);
      const fwd = e.vx * fx + e.vz * fz, sidev = -e.vx * fz + e.vz * fx, spd = Math.hypot(e.vx, e.vz);
      let ty = 0, tStaff = 0, tSy = 1, tLean = fwd * 0.02, tLeanZ = -sidev * 0.02, orbS = 1, tSz = 0, tSp = 0, tTw = 0, tH2 = 0, spin = false;
      if (e.fallT > 0) { m.root.rotation.x += dt * 5; m.root.rotation.z += dt * 3; ty = e.y; }
      else {
        ty = e.vy ? 0 : Math.abs(Math.sin(time * 11 + e.id)) * 0.09 * Math.min(1, spd / 6);
        if (e.vy) tSy = 1 + Math.max(-0.1, Math.min(0.2, e.vy * 0.02)); // 跳んでいる間: 上りは伸び、下りは少し縮む
        if ((e.state === 'windup' || e.state === 'charge') && e.spell) { // 構え(種類ごとに違う)。溜めている間はその姿勢のまま震え、満ちると少し浮く
          const sp = SPELLS[e.spell], ch = e.state === 'charge', w = ch ? 1 : Math.max(0, 1 - e.stT / sp.windup), c = ch ? Math.min(1, e.chT / C.CHARGE_T) : 0, ew = easeOut(w), mo = MOTION[sp.kind] || 'throw';
          orbS = 1 + 0.8 * w + 0.9 * c;
          if (mo === 'throw') { tStaff = -1.0 * ew; tTw = -0.65 * ew; tLean -= 0.1 * ew; tSy = 1 - 0.1 * w; tH2 = 0.25 * ew; }           // 肩の後ろへ引く
          else if (mo === 'point') { tStaff = -0.3 * ew; tSp = 0.6 * ew; tSy = 1 + 0.1 * ew; tH2 = 0.7 * ew; }                          // 杖を天へ突き上げる
          else if (mo === 'slam') { tStaff = -1.5 * ew; tSp = 0.3 * ew; tLean -= 0.24 * ew; ty += 0.22 * w * w; tH2 = 0.55 * ew; }       // 頭の後ろまで振りかぶる
          else if (mo === 'plant') { tStaff = -0.12 * ew; tSp = 0.75 * ew; tSy = 1 + 0.08 * ew; tH2 = 0.35 * ew; }                       // 杖をまっすぐ持ち上げる
          else if (mo === 'sweep') { tTw = 1.05 * ew; tSz = 1.15 * ew; tStaff = 0.45 * ew; tLeanZ += 0.12 * ew; }                        // 体をひねって横に構える
          else if (mo === 'spin') { spin = true; tSz = 1.1 * ew; tStaff = 0.35 * ew; m.tw = ch ? m.tw + dt * (7 + 7 * c) : 6.283 * ew; } // 杖を水平に出して回る
          else { tStaff = 0.85 * ew; tLean += 0.14 * ew; tH2 = 0.4 * ew; }                                                                // 手を伸ばす
          if (ch) { tLeanZ += Math.sin(time * 42) * 0.035 * c; tSy += 0.04 * c; ty += 0.08 * c + (e.pow ? 0.14 + 0.05 * Math.sin(time * 9) : 0); }
        } else if (e.state === 'ult') { // 必殺技: 浮き上がり、杖を高く掲げる
          tStaff = -0.9; tSy = 1.08; ty += 0.4 + 0.06 * Math.sin(time * 10); tLean -= 0.12;
        } else if (e.state === 'recover' && e.spell) { // 放つ: 構えの逆へ大きく振り抜き、戻る
          const sp = SPELLS[e.spell], r = Math.min(1, Math.max(0, e.stT / sp.recover)), mo = MOTION[sp.kind] || 'throw';
          if (mo === 'throw') { tStaff = 1.15 * r; tTw = 0.5 * r; tLean += 0.28 * r; tSy = 1 + 0.1 * r; }
          else if (mo === 'point') { tStaff = 1.45 * r; tLean += 0.3 * r; tSp = 0.12 * r; tSy = 1 + 0.06 * r; }
          else if (mo === 'slam') { tStaff = 1.7 * r; tSp = -0.25 * r; tSy = 1 - 0.2 * r; tLean += 0.4 * r; }
          else if (mo === 'plant') { tSp = -0.38 * r; tSy = 1 - 0.16 * r; tStaff = 0.15 * r; tH2 = -0.2 * r; }
          else if (mo === 'sweep') { tTw = -1.05 * r; tSz = 1.15 * r; tStaff = 0.6 * r; tLeanZ -= 0.12 * r; }
          else if (mo === 'spin') { tSz = 0.5 * r; tStaff = -0.9 * r; ty += 0.3 * r; tH2 = 0.6 * r; }
          else tStaff = 0.6 * r;
        }
        else if (e.state === 'dodge') { tSy = 0.8; tLean = 0.55; }
        if (e.stunT > 0) tLeanZ += Math.sin(time * 45) * 0.1;
        if (m.win) { ty += Math.abs(Math.sin(time * 6)) * 0.9; tStaff = -1.3; }
      }
      if (e.fallT > 0) { m.gy = 0; Y0 = 0; } else { m.gy = Math.abs(e.y - (m.gy || 0)) > 3 ? e.y : (m.gy || 0) + (e.y - (m.gy || 0)) * k25; Y0 = m.gy; } // 坂は細かい段なので、なめらかに追う
      m.root.position.set(x, ty + Y0, z);
      { const bt = e.beastT > 0 ? 1 : 0; if (m.bk !== bt || bt) { m.bk += (bt - m.bk) * k12; if (Math.abs(m.bk - bt) < 0.005) m.bk = bt; // 獣化: 体が大きく、赤黒くなり、角が出る
          m.root.scale.setScalar(0.88 + 0.62 * m.bk); { const dr = m.bk > 0.5; m.horns.visible = dr; m.body.visible = m.hat.visible = m.staff.visible = m.hand2.visible = !dr; m.horns.scale.setScalar(Math.max(0.01, dr ? (m.bk - 0.5) * 2 : 0.01)); } { const fl = Math.sin(time * (spd > 2 ? 9 : 4.5) + e.id) * (spd > 2 ? 0.55 : 0.22); m.wings[0].rotation.z = 0.15 + fl; m.wings[1].rotation.z = -0.15 - fl; m.wings[0].rotation.y = 0.35; m.wings[1].rotation.y = -0.35; } m.robeMat.color.setHex(m.col0).lerp(BEASTC, m.bk); m.hatMat.color.setHex(m.colD).lerp(BEASTD, m.bk);
          if (bt) floorLight(x, z, 7, 0xe0553f, 0.5 + 0.2 * Math.sin(time * 8)); } }
      if (!(e.fallT > 0)) m.root.rotation.set(0, Math.PI / 2 - e.face, 0);
      m.sr += (tStaff - m.sr) * k25; m.staff.rotation.x = m.sr;
      m.sz += (tSz - m.sz) * k25; m.staff.rotation.z = m.sz; m.sp += (tSp - m.sp) * k25; m.staff.position.y = 1.12 + m.sp; m.h2 += (tH2 - m.h2) * k25; m.hand2.position.y = 1.05 + m.h2;
      if (!spin) { if (m.tw > Math.PI || m.tw < -Math.PI) m.tw -= Math.round(m.tw / 6.283) * 6.283; m.tw += (tTw - m.tw) * k25; }
      m.body.rotation.y = m.tw;
      m.sy += (tSy - m.sy) * k12; m.body.scale.set(1 + (1 - m.sy) * 0.6, m.sy, 1 + (1 - m.sy) * 0.6 + (e.state === 'dodge' ? 0.25 : 0));
      m.lean += (tLean - m.lean) * k12; m.leanZ += (tLeanZ - m.leanZ) * k12; m.body.rotation.x = m.lean; m.body.rotation.z = m.leanZ;
      // 受けた側を大きく震わせる(見た目だけ)
      m.shake = Math.max(0, m.shake - dt * 3.2);
      const sh = m.shake * m.shake * 0.42, sl = Math.hypot(m.shakeDir[0], m.shakeDir[1]) || 1;
      const sx = Math.sin(time * 95) * sh, wx = m.shakeDir[0] / sl * sx, wz = m.shakeDir[1] / sl * sx;
      m.root.position.x += wx; m.root.position.z += wz;
      // 光るしるし
      const fl = Math.min(1, e.hitFlash / 0.18);
      m.robeMat.emissive.setRGB(fl, fl, fl); m.hatMat.emissive.setRGB(fl, fl, fl);
      if (e.slowT > 0 && fl <= 0) m.robeMat.emissive.setRGB(0.05, 0.25, 0.4);
      if (e.alive && e.burnT > 0) { glow.add(x + R(0.4), 0.6 + Math.random() * 1.4, z + R(0.4), R(0.8), 2 + Math.random() * 2, R(0.8), 0.35, 0.8, 0.1, Math.random() < 0.5 ? 0xff9a3c : 0xffe2a0, -2, 1); floorLight(x, z, 4, 0xff7a2f, 0.5); }
      if (e.alive && e.orbitT > 0) circle(x, z, 3.3, 0xd8b890, 0.55);
      if (e.stunT > 0 && Math.random() < 0.5) glow.add(x + R(0.6), 0.6 + Math.random() * 1.6, z + R(0.6), R(2), R(2), R(2), 0.15, 0.4, 0.05, 0xffe97a, 0, 0);
      if (e.slowT > 0 && Math.random() < 0.3) glow.add(x + R(0.6), 0.2, z + R(0.6), 0, 0.8, 0, 0.5, 0.3, 0.05, 0xbfefff, 0, 0);
      if (e.alive && e.rootT > 0) { circle(x, z, 1.1, 0x6fbe4a, 0.9); if (Math.random() < 0.5) glow.add(x + R(0.7), 0.1, z + R(0.7), 0, 1.4, 0, 0.5, 0.34, 0.05, 0x8fd85a, 0, 0); }
      if (e.alive && e.poisT > 0 && Math.random() < 0.4) glow.add(x + R(0.5), 1.2 + Math.random(), z + R(0.5), R(0.4), 1, R(0.4), 0.6, 0.3, 0.05, 0xb8e060, 0, 0);
      if (e.alive && e.leechT > 0 && Math.random() < 0.5) { const o = s.ents[e.leechBy]; if (o && o.alive) glow.add(x, 1.3, z, (o.x - x) * 1.6, 0.4, (o.z - z) * 1.6, 0.55, 0.34, 0.05, 0xc04fd0, 0, 0); }
      if (e.alive && e.blindT > 0 && Math.random() < 0.6) smoke.add(x + R(0.4), 2.1 + R(0.3), z + R(0.4), R(0.4), 0.3, R(0.4), 0.6, 0.5, 0.9, 0x1e1828, 0, 0);
      if (e.alive && e.state === 'dodge' && e.mov === 'mD') { m.sy = 0.3; smoke.add(x + R(0.5), 0.3, z + R(0.5), R(0.5), 0.6, R(0.5), 0.5, 0.8, 1.6, 0x1e1828, 0, 1); floorLight(x, z, 4, 0x8f5fe0, 0.5); } // 影潜り: 地面に沈む
      if (e.alive) { // 続いている自己強化と、必殺技の構え
        const bt = e.bt;
        if (bt[1] > 0) { if (Math.random() < 0.7) glow.add(x + R(0.5), 0.3 + Math.random() * 1.6, z + R(0.5), R(0.4), 2.5 + Math.random() * 2, R(0.4), 0.45, 0.4, 0.05, Math.random() < 0.5 ? 0xff8a3a : 0xffd93b, 0, 0); floorLight(x, z, 3.5, 0xff8a3a, 0.45); }
        if (bt[2] > 0) { circle(x, z, SPELLS.sI.r, 0x9fe8ff, 0.5 * Math.min(1, bt[2]), 0, circStyle('sI'), 1, 0.08, null, -1); if (Math.random() < 0.6) { const a = Math.random() * 6.283, rr = Math.random() * SPELLS.sI.r; glow.add(x + Math.cos(a) * rr, 0.2, z + Math.sin(a) * rr, R(0.3), 0.8, R(0.3), 0.7, 0.3, 0.04, 0xcdefff, 0, 0); } }
        if (bt[3] > 0 && Math.random() < 0.6) streaks.add(x + R(0.6), 0.2 + Math.random() * 1.8, z + R(0.6), -e.vx * 0.6 + R(2), R(2), -e.vz * 0.6 + R(2), 0.16, 0.06, Math.random() < 0.5 ? 0xffe86a : 0xffffff, 0, 2);
        if (bt[4] > 0) { circle(x, z, 1.25, 0xcaa67a, 0.9 * Math.min(1, bt[4]), 0.25, circStyle('sE'), 1, 0.08); if (Math.random() < 0.3) glow.add(x + R(0.7), 0.2 + Math.random() * 1.2, z + R(0.7), 0, 0.6, 0, 0.5, 0.36, 0.2, 0xcaa67a, 0, 0); }
        if (bt[5] > 0) { const a = time * 9 + e.id; for (let i = 0; i < 2; i++) streaks.add(x + Math.cos(a + i * 3.14) * 1.5, 0.4 + ((time * 1.7 + i * 0.5) % 1) * 1.8, z + Math.sin(a + i * 3.14) * 1.5, -Math.sin(a + i * 3.14) * 9, 0.6, Math.cos(a + i * 3.14) * 9, 0.16, 0.06, i ? 0xc6f7dc : 0xffffff, 0, 2); }
        if (bt[7] > 0 && Math.random() < 0.5) smoke.add(x + R(0.5), 0.4 + Math.random() * 1.4, z + R(0.5), R(0.4), 0.5, R(0.4), 0.5, 0.5, 1.0, 0x1e1828, 0, 0);
        if (bt[8] > 0 && Math.random() < 0.5) glow.add(x + R(0.6), 0.2 + Math.random() * 0.8, z + R(0.6), R(0.4), 1.8 + Math.random(), R(0.4), 0.6, 0.34, 0.05, Math.random() < 0.5 ? 0x9cff8a : 0xffffff, 0, 0);
        if (e.lockT > 0) circle(x, z, 0.95, 0x8f7bff, 0.8 * Math.min(1, e.lockT), 0.3, circStyle('sG'), 1, 0.08, null, -1);
        if (e.state === 'ult') { // 必殺技の構え: 陣が白熱し、光の筋が立ちのぼる
          const u = ELCOL[(e.ultEls || e.slots)[Math.min(2, e.ultI)]].main;
          circle(x, z, 3.4, u, 0.9, 0.12, DEF_ST, 1, 0.1, null, 1, 0.5 + 0.3 * Math.sin(time * 14)); floorLight(x, z, 9, u, 0.8);
          for (let i = 0; i < 2; i++) { const a = Math.random() * 6.283, rr = 0.6 + Math.random() * 2.6; streaks.add(x + Math.cos(a) * rr, 0.1, z + Math.sin(a) * rr, 0, 7 + Math.random() * 7, 0, 0.4, 0.08, Math.random() < 0.5 ? u : 0xffffff, -2, 1); }
        }
      }
      // 杖の玉 = 次の手が読める
      m.oa.material.color.setHex(ELCOL[e.slots[0]].main); m.ob.material.color.setHex(ELCOL[e.slots[2]].main);
      m.orbPop = Math.max(0, (m.orbPop || 0) - dt * 6);
      m.orb.scale.setScalar(orbS * (1 + 0.5 * m.orbPop)); m.orb.rotation.y += dt * 3;
      tmpC.setHex(ELCOL[e.slots[0]].main).lerp(col(ELCOL[e.slots[2]].main), 0.5); m.halo.material.color.copy(tmpC).multiplyScalar(0.55 + 0.45 * (orbS - 1));
      if (e.alive) {
        if ((e.state === 'windup' || e.state === 'charge') && e.spell) { // 構えと溜め: 足もとの陣が書かれ、杖の前に陣が立ち、光の粒が杖へ集まる
          const hex = SPELL_COL[e.spell], sp = SPELLS[e.spell], ch = e.state === 'charge', w = ch ? 1 : Math.max(0, 1 - e.stT / sp.windup), c = ch ? Math.min(1, e.chT / C.CHARGE_T) : 0, st = circStyle(e.spell), gw = Math.min(1, w * 1.5);
          const hotC = e.pow ? 0.55 + 0.3 * Math.sin(time * 14) : c > 0.7 ? (c - 0.7) * 1.6 : 0, base = st.big ? 1.7 + 1.0 * w : 1.3 + 0.5 * w;
          floorLight(x, z, 4 + 5 * w + 5 * c, hex, 0.35 + 0.5 * w + 0.3 * c); circle(x, z, base + 0.5 * c, hex, 0.5 + 0.5 * w, 0, st, gw, 0.08, null, 1, hotC);
          if (ch) { // 溜め: 外にもう一重の陣が書かれていく。満ちると白熱して、光が立ちのぼる
            circle(x, z, base * 1.45 + 0.9 * c, hex, 0.35 + 0.55 * c, 0, st, c, 0.1, null, -1, hotC);
            if (e.pow) for (let i = 0; i < 2; i++) { const a = Math.random() * 6.283, rr = 0.5 + Math.random() * (base + 0.6); streaks.add(x + Math.cos(a) * rr, 0.1, z + Math.sin(a) * rr, 0, 5 + Math.random() * 6, 0, 0.35 + Math.random() * 0.25, 0.07, Math.random() < 0.4 ? 0xffffff : hex, -3, 0.3); }
          }
          dirT[0] = fx; dirT[2] = fz;
          const mine = e.id === meId, fa = mine ? 0.32 : 0.95;
          circle(x + fx * 1.1, z + fz * 1.1, (st.big ? 1.2 : 0.7) * (mine ? 0.7 : 1) * (0.55 + 0.45 * easeOut(w) + 0.25 * c), hex, fa, 0, st, gw, 1.35, dirT, 1, mine ? 0 : Math.max(hotC, w > 0.8 && !ch ? (w - 0.8) * 3 : 0));
          if ((sp.tier >= 2 && w > 0.3) || c > 0.25) circle(x + fx * 2.1, z + fz * 2.1, 0.8 + 0.2 * c, hex, fa, 0, st, ch ? Math.min(1, c * 2.5 + 0.4) : Math.min(1, (w - 0.3) * 2.2), 1.35, dirT, -1, mine ? 0 : hotC);
          if (c > 0.55 && !mine) circle(x + fx * 3.0, z + fz * 3.0, 0.55, hex, fa, 0, st, Math.min(1, (c - 0.55) * 3), 1.35, dirT, 1, hotC);
          orbPos(m, tmpV2); const oy = tmpV2.y - Y0, n = (st.big ? 1 + w * 2.5 : 0.8) + c * 4;
          for (let i = 0; i < n; i++) if (Math.random() < 0.8) { const a = Math.random() * 6.283, rr = 1.4 + Math.random() * (0.8 + c), hh = R(1.1); streaks.add(tmpV2.x + Math.cos(a) * rr, oy + hh, tmpV2.z + Math.sin(a) * rr, -Math.cos(a) * rr * 5, -hh * 5, -Math.sin(a) * rr * 5, 0.2, 0.07, Math.random() < 0.3 ? 0xffffff : hex, 0, 0); }
          if (e.pow) floorLight(tmpV2.x, tmpV2.z, 3, 0xffffff, 0.3);
        } else floorLight(x + fx * 0.3, z + fz * 0.3, 2.2, tmpC.getHex(), 0.22);
      }
    }
    Y0 = 0;
    // 雷の予告線
    for (const [id, t] of telegraphs) {
      t.t += dt; const k = Math.min(1, t.t / t.dur), e = s.ents[id]; Y0 = e.y;
      const ta = e.state === 'charge' ? e.face : t.ang, cx = Math.cos(ta), cz = Math.sin(ta), len = t.len;
      for (let i = 1; i <= 6; i++) floorLight(e.x + cx * len * i / 6.5, e.z + cz * len * i / 6.5, 1.6 + k, 0xffe97a, 0.25 + 0.6 * k);
      if (!e.alive || (e.state !== 'windup' && e.state !== 'charge')) telegraphs.delete(id);
    }
    // 弾
    const seen = new Set();
    for (const p of s.projs) {
      seen.add(p.id);
      let g = projMeshes.get(p.id); if (!g) { g = makeProj(p); projMeshes.set(p.id, g); }
      const ex = (alpha - 1) * C.DT, x = p.x + p.vx * ex, z = p.z + p.vz * ex;
      const py = (p.y ?? 1.25) + (p.vy || 0) * ex; Y0 = py - 1.25;
      g.position.set(x, py, z); g.rotation.y = Math.atan2(p.vx, p.vz);
      if (p.pow && !isU(p)) g.scale.setScalar(1.12); // 長押しの攻撃: 少し大きいだけ
      if (isU(p)) { g.scale.setScalar(1.4); const pc = SPELL_COL[p.spell] || 0xffffff; floorLight(x, z, 9, pc, 0.9); for (let i = 0; i < 2; i++) streaks.add(x + R(0.5), 1.25 + R(0.5), z + R(0.5), -p.vx * 0.3 + R(3), R(3), -p.vz * 0.3 + R(3), 0.22 + Math.random() * 0.15, 0.08, i ? pc : 0xffffff, 0, 1); }
      if (p.spell === 'FW') {
        floorLight(x, z, 11, 0xff7a2f, 1);
        for (let i = 0; i < 4; i++) glow.add(x + R(1.4), 0.5 + Math.random() * 1.6, z + R(1.4), R(2), 1 + Math.random() * 3, R(2), 0.3 + Math.random() * 0.25, 1.6, 0.2, i % 2 ? 0xff9a3c : 0xffe2a0, -2, 1);
        if (Math.random() < 0.5) smoke.add(x + R(1), 1.4, z + R(1), R(0.6), 1.2, R(0.6), 0.6, 0.7, 1.8, 0x3a2e2a, -0.5, 1);
      } else if (TRAIL[p.spell]) {
        const tc = TRAIL[p.spell], low = p.spell === 'GP';
        floorLight(x, z, low ? 7 : 5, tc[0], 0.8);
        if (p.spell === 'FD' || p.spell === 'aP') { g.children[0].rotation.z += dt * (p.spell === 'aP' ? 16 : 8); }
        for (let i = 0; i < 2; i++) glow.add(x + R(low ? 1.2 : 0.3), (low ? 0.3 : 1.25) + R(0.3), z + R(low ? 1.2 : 0.3), R(1.2), low ? 2 + Math.random() * 2 : R(1.2), R(1.2), 0.28, 0.7, 0.1, i ? tc[0] : tc[1], low ? 6 : 0, 0);
        if (low && Math.random() < 0.5) smoke.add(x + R(1), 0.3, z + R(1), R(0.6), 1, R(0.6), 0.5, 0.5, 1.2, 0xb79f78, -0.5, 1);
      } else if (p.spell === 'aE') {
        g.children[0].rotation.x += dt * 11; g.children[0].rotation.z += dt * 6;
        if (Math.random() < 0.6) smoke.add(x + R(0.2), 1.1 + R(0.2), z + R(0.2), R(0.5), 0.5, R(0.5), 0.45, 0.5, 1.2, 0xb79f78, -0.5, 1);
      } else if (p.spell === 'aW') {
        floorLight(x, z, 5, 0xb8f5d0, 0.7);
        for (let i = 0; i < 2; i++) glow.add(x + R(0.9), 1.25 + R(0.3), z + R(0.9), R(1.5), R(0.6), R(1.5), 0.2, 0.5, 0.05, i ? 0xffffff : 0xb8f5d0, 0, 2);
      } else if (p.spell === 'FF' || p.spell === 'aF') {
        g.children[0].rotation.x += dt * 9; g.children[0].rotation.z += dt * 7;
        floorLight(x, z, p.spell === 'FF' ? 9 : 6, 0xff7a2f, 0.95);
        for (let i = 0; i < 2; i++) glow.add(x + R(0.3), 1.25 + R(0.3), z + R(0.3), R(1.5), 1 + R(1.5), R(1.5), 0.3 + Math.random() * 0.2, 1.5, 0.2, i ? 0xff9a3c : 0xffe2a0, -2, 1);
        if (Math.random() < 0.5) smoke.add(x, 1.3, z, R(0.6), 0.8, R(0.6), 0.7, 0.6, 1.6, 0x3a2e2a, -0.5, 1);
      } else {
        floorLight(x, z, 5, 0x7fdcff, 0.9);
        glow.add(x + R(0.15), 1.25 + R(0.15), z + R(0.15), R(0.8), R(0.8), R(0.8), 0.28, 0.6, 0.05, Math.random() < 0.5 ? 0xffffff : 0x9fe8ff, 0, 0);
      }
    }
    for (const [id, g] of projMeshes) if (!seen.has(id)) { scene.remove(g); projMeshes.delete(id); }
    Y0 = 0;
    // 物体
    const seenP = new Set();
    for (const p of s.props) {
      if (p.dead) continue; seenP.add(p.id);
      const o = propMeshes.get(p.id) || makeProp(p); o.t += dt;
      const held = p.heldBy >= 0, ty = held ? 1.15 + Math.sin(time * 5 + p.id) * 0.12 : p.fly ? 0.3 : p.hot ? 0.85 : 0; Y0 = p.y || 0;
      o.y += (ty - o.y) * (1 - Math.exp(-14 * dt));
      const ex = p.hot ? (alpha - 1) * C.DT : 0, x = p.x + p.vx * ex, z = p.z + p.vz * ex;
      o.g.position.set(x, o.y + Y0, z); o.g.scale.setScalar(Math.max(0.01, backOut(Math.min(1, o.t / 0.22))));
      if ((p.kind === 'golem' || p.kind === 'imp' || p.kind === 'ogre') && !held && !p.hot) {
        o.g.rotation.set(0, Math.PI / 2 - p.face, 0);
        const sp = Math.hypot(p.vx, p.vz), w = Math.sin(time * 9 + p.id);
        o.body.position.y = Math.abs(w) * 0.1 * Math.min(1, sp / 3); o.body.rotation.z = w * 0.06 * Math.min(1, sp / 3);
        let ar = w * 0.5 * Math.min(1, sp / 3), al = -ar;
        if (o.pw >= 0) { o.pw += dt; ar = o.pw < 0.4 ? -1.7 * easeOut(o.pw / 0.4) : 1.4 * Math.max(0, 1 - (o.pw - 0.4) / 0.3); al = ar * 0.7; if (o.pw > 0.75) o.pw = -1; }
        o.armR.rotation.x = -ar; o.armL.rotation.x = -al;
      } else if (held || p.hot) { o.g.rotation.x += dt * (p.hot ? 10 : 1.5); o.g.rotation.y += dt * (p.hot ? 6 : 2.5); }
      if (p.kind === 'bomb') {
        const urg = 1 - Math.min(1, Math.max(0, p.life / 3.2)), pulse = 0.5 + 0.5 * Math.sin(time * (9 + urg * 34));
        o.mat.emissiveIntensity = 0.25 + pulse * (0.5 + urg * 1.6); o.spark.scale.setScalar(0.5 + pulse * 0.7);
        floorLight(x, z, 4 + urg * 3.5, 0xff5a1e, 0.35 + 0.55 * pulse);
        if (Math.random() < 0.6) glow.add(x, o.y + 1.45, z, R(2.5), 2 + Math.random() * 3, R(2.5), 0.25, 0.3, 0.03, 0xffd08a, 12, 0);
      } else if (p.kind === 'pillar') floorLight(x, z, 4, 0x7fdcff, 0.35);
      else if (p.kind === 'spire') floorLight(x, z, 3.6, 0x8f5fe0, 0.4);
      else if (p.kind === 'totem') { const pu = 0.8 + 0.3 * Math.sin(time * 9 + p.id); o.top.scale.setScalar(0.36 * pu); o.top.rotation.y += dt * 3; floorLight(x, z, 6, 0xfff07a, 0.4 * pu); }
      else if (p.kind === 'tree') {
        circle(x, z, SPELLS.EP.range, 0x7fd070, 0.3); floorLight(x, z, 8, 0x8fe07a, 0.35);
        if (Math.random() < 0.35) { const a = Math.random() * 6.283, rr2 = SPELLS.EP.range * Math.sqrt(Math.random()); glow.add(x + Math.cos(a) * rr2, 0.2, z + Math.sin(a) * rr2, 0, 1.6, 0, 0.9, 0.3, 0.05, 0xc8ffb0, 0, 0); }
      }
      if (held) { // 磁力の糸
        orbPos(mages[p.heldBy], tmpV2);
        for (let i = 0; i < 3; i++) { const k = Math.random(); glow.add(tmpV2.x + (x - tmpV2.x) * k + R(0.15), tmpV2.y + (o.y + 0.6 - tmpV2.y) * k + R(0.15), tmpV2.z + (z - tmpV2.z) * k + R(0.15), R(1), R(1), R(1), 0.12, 0.34, 0.05, i ? 0xc9b3ff : 0xffe97a, 0, 0); }
        floorLight(x, z, 3.8, 0xc9b3ff, 0.6);
      }
      if (p.hot) { floorLight(x, z, 4, 0xffe2a0, 0.5); if (Math.random() < 0.7) smoke.add(x, o.y + 0.5, z, R(0.8), 0.6, R(0.8), 0.5, 0.5, 1.3, 0xcbb89a, -0.4, 1); }
    }
    for (const [id, o] of propMeshes) if (!seenP.has(id)) { scene.remove(o.g); if (o.mat) o.mat.dispose(); propMeshes.delete(id); }
    Y0 = 0;
    // 竜巻・吹雪
    for (const z of s.zones) {
      const o = zoneMeshes.get(z.id) || makeZone(z); o.t += dt;
      const k = Math.min(1, o.t / 0.3) * Math.min(1, Math.max(0, z.t) / 0.35);
      Y0 = z.y || 0; o.g.position.set(z.x, Y0, z.z); o.g.scale.set(k, 0.3 + 0.7 * k, k);
      if (z.pow) circle(z.x, z.z, z.r * 1.12, ZONEC[z.type] || 0xffffff, 0.7 * k, 0, ZST[z.type] || DEF_ST, 1, 0.12, null, -1, 0.5 + 0.3 * Math.sin(time * 6));
      if (z.type === 'tornado') {
        o.g.rotation.y -= dt * 2; circle(z.x, z.z, z.r, 0xb8f5d0, 0.7 * k, 0, ZST[z.type]); floorLight(z.x, z.z, 9, 0xb8f5d0, 0.5 * k);
        for (let i = 0; i < 2; i++) { const a = Math.random() * 6.283, rr2 = z.r * (0.3 + Math.random() * 0.7); smoke.add(z.x + Math.cos(a) * rr2, 0.3 + Math.random() * 2, z.z + Math.sin(a) * rr2, -Math.sin(a) * 9, 3 + Math.random() * 4, Math.cos(a) * 9, 0.6, 0.5, 1.4, i ? 0xcbb89a : 0xe9f6ee, -1, 0.5); }
      } else if (z.type === 'storm') {
        o.g.rotation.y += dt * 0.5; circle(z.x, z.z, z.r, 0xfff07a, 0.8 * k, 0, ZST[z.type]); circle(z.x, z.z, z.r * 0.7, 0xfff07a, 0.7 * k, 0, ZST.storm, 1, 5.3, null, -1); mood(z.x, z.z, 0.4, 0.72, 0.78, 1.1); floorLight(z.x, z.z, z.r * 2.2, 0xfff07a, (0.2 + 0.25 * Math.random()) * k);
        if (Math.random() < 0.5) { const a = Math.random() * 6.283, rr2 = z.r * Math.sqrt(Math.random()); glow.add(z.x + Math.cos(a) * rr2, 5.4, z.z + Math.sin(a) * rr2, 0, -9, 0, 0.3, 0.3, 0.05, 0xfff7b0, 0, 0); }
      } else if (z.type === 'hole') {
        o.g.rotation.y -= dt * 3.2; circle(z.x, z.z, z.r, 0x8f7bff, 0.85 * k, 0, ZST[z.type]); circle(z.x, z.z, z.r * 0.5, 0xc9b3ff, 0.8 * k, 0, ZST.hole, 1, 3.4, null, -1); mood(z.x, z.z, 0.55 * k, 0.78, 0.62, 1.35); lens(z.x, 1.3 + Y0, z.z, 1.5, k); floorLight(z.x, z.z, z.r * 2.2, 0x8f7bff, 0.6 * k);
        for (let i = 0; i < 3; i++) { const a = Math.random() * 6.283, cxx = Math.cos(a), czz = Math.sin(a); glow.add(z.x + cxx * z.r, 0.3 + Math.random() * 2, z.z + czz * z.r, -cxx * z.r * 2.2 - czz * 5, 0.5, -czz * z.r * 2.2 + cxx * 5, 0.42, 0.4, 0.05, i ? 0xc9b3ff : 0xffffff, 0, 0); }
      } else if (z.type === 'abyss') {
        o.g.rotation.y += dt * 0.6; circle(z.x, z.z, z.r, 0xa070c8, 0.85 * k, 0, ZST[z.type]); mood(z.x, z.z, 0.38 * k, 0.9, 0.58, 1.2); floorLight(z.x, z.z, z.r * 2.2, 0x9a4fd0, 0.4 * k);
        for (let i = 0; i < 2; i++) { const a = Math.random() * 6.283, rr2 = z.r * Math.sqrt(Math.random()); glow.add(z.x + Math.cos(a) * rr2, 0.1, z.z + Math.sin(a) * rr2, 0, 2.4, 0, 0.8, 0.32, 0.05, i ? 0xc04fd0 : 0x7a5fd0, 0, 0); }
        if (Math.random() < 0.3) { const a = Math.random() * 6.283, rr2 = z.r * Math.sqrt(Math.random()); smoke.add(z.x + Math.cos(a) * rr2, 0.2, z.z + Math.sin(a) * rr2, 0, 0.8, 0, 0.9, 0.7, 1.6, 0x241a30, 0, 1); }
      } else if (z.type === 'thorns') {
        circle(z.x, z.z, z.r, 0x6fbe4a, 0.8 * k, 0, ZST[z.type]); floorLight(z.x, z.z, z.r * 2.2, 0x6fbe4a, 0.3 * k);
      } else if (z.type === 'blaze') {
        circle(z.x, z.z, z.r, 0xffa23a, 0.8 * k, 0, ZST[z.type]); floorLight(z.x, z.z, z.r * 2.6, 0xff7a2f, (0.6 + 0.2 * Math.random()) * k);
        for (let i = 0; i < 4; i++) { const a = Math.random() * 6.283, rr2 = z.r * Math.sqrt(Math.random()); glow.add(z.x + Math.cos(a) * rr2, 0.15, z.z + Math.sin(a) * rr2, R(0.6), 2.5 + Math.random() * 3, R(0.6), 0.4 + Math.random() * 0.3, 1.4, 0.15, i % 2 ? 0xff9a3c : 0xffe2a0, -2, 1); }
        if (Math.random() < 0.4) { const a = Math.random() * 6.283, rr2 = z.r * Math.sqrt(Math.random()); smoke.add(z.x + Math.cos(a) * rr2, 1.2, z.z + Math.sin(a) * rr2, R(0.5), 1.6, R(0.5), 0.9, 0.6, 1.8, 0x3a2e2a, -0.4, 1); }
      } else if (z.type === 'mist') {
        o.g.rotation.y += dt * 0.25; circle(z.x, z.z, z.r, 0x9a8fb0, 0.5 * k, 0, ZST[z.type]);
        for (let i = 0; i < 2; i++) { const a = Math.random() * 6.283, rr2 = z.r * Math.sqrt(Math.random()); smoke.add(z.x + Math.cos(a) * rr2, 0.4 + Math.random() * 3.4, z.z + Math.sin(a) * rr2, R(0.8), 0.2, R(0.8), 1.1, 1.3, 2.4, 0x1e1828, 0, 0.6); }
      } else {
        circle(z.x, z.z, z.r, 0xcdefff, 0.8 * k, 0, ZST[z.type]); mood(z.x, z.z, 0.22 * k, 0.72, 0.9, 1.25); floorLight(z.x, z.z, z.r * 2.4, 0x9fd8ff, 0.35 * k);
        for (let i = 0; i < 3; i++) { const a = Math.random() * 6.283, rr2 = z.r * Math.sqrt(Math.random()); glow.add(z.x + Math.cos(a) * rr2, 3.5 * Math.random() + 0.5, z.z + Math.sin(a) * rr2, -Math.sin(a) * 3, -2.5, Math.cos(a) * 3, 0.7, 0.28, 0.05, 0xffffff, 0, 0); }
      }
    }
    for (const [id, o] of zoneMeshes) if (!s.zones.some((z) => z.id === id)) { scene.remove(o.g); zoneMeshes.delete(id); }
    Y0 = 0;
    for (const l of lamps) { const d = Math.hypot(l.position.x, l.position.z); l.visible = d < s.arenaR - 0.3; if (l.visible) floorLight(l.position.x, l.position.z, 7, 0x9fc8ff, 0.4); }
    for (const c of crystals) { c.m.position.y = c.y + Math.sin(time * 1.3 + c.ph) * 0.3; c.m.rotation.y += dt * 0.9; floorLight(c.x, c.z, 7, 0x9fb8ff, 0.5 + 0.15 * Math.sin(time * 2 + c.ph)); }
    for (let i = timedCircles.length - 1; i >= 0; i--) { const c = timedCircles[i]; c.t += dt; const k = c.t / c.dur; if (k >= 1) { timedCircles.splice(i, 1); continue; } Y0 = c.y0; circle(c.x, c.z, c.r * (0.6 + (c.hot ? 1.0 : 0.4) * easeOut(k)), c.hex, (1 - k) * (c.hot && c.hot < 1 ? 0.5 : 1), 0, c.st, 1, c.y, c.dir, 1, c.hot * (1 - k)); Y0 = 0; }
    // アイテム: 浮いて回る。取られている間は消えて、輪だけ薄く残る
    for (const it of (s.items || [])) {
      const o = itemMeshes.get(it.id) || makeItem(it), on = it.t <= 0;
      o.k += ((on ? 1 : 0) - o.k) * Math.min(1, dt * 8);
      o.g.position.set(it.x, it.y, it.z); o.spin.position.y = 1.15 + 0.12 * Math.sin(time * 2.2 + it.id); o.spin.rotation.y += dt * 2.2;
      o.spin.visible = o.k > 0.03; o.spin.scale.setScalar(Math.max(0.01, o.k)); o.ring.material.opacity = 0.14 + 0.56 * o.k;
    }
    for (const [id, o] of itemMeshes) if (!(s.items || []).some((q) => q.id === id)) { scene.remove(o.g); itemMeshes.delete(id); }
    // 落ちている杖: 属性の色の玉が回り、足もとに陣。自分の手が届く杖は強く光る
    for (const st of (s.staffs || [])) {
      const o = staffMeshes.get(st.id) || makeStaff(st); o.t += dt; Y0 = st.y;
      const ca = ELCOL[st.els[0]].main, cb = ELCOL[st.els[1]].main, me = meId >= 0 ? s.ents[meId] : null, near = me && me.alive && Math.hypot(me.x - st.x, me.z - st.z) < C.PICK_R && Math.abs(me.y - st.y) < 1.8;
      o.g.position.set(st.x, st.y + 0.05 * Math.sin(time * 2 + st.id) - 0.25 * Math.max(0, 1 - o.t / 0.3), st.z); o.g.scale.setScalar(Math.min(1, o.t / 0.25) || 0.01);
      o.oa.material.color.setHex(ca); o.ob.material.color.setHex(cb); o.orb.rotation.y += dt * (near ? 6 : 2.4); o.orb.scale.setScalar(near ? 1.5 + 0.15 * Math.sin(time * 10) : 1.2);
      tmpC.setHex(ca).lerp(col(cb), 0.5); o.halo.material.color.copy(tmpC).multiplyScalar(near ? 1 : 0.6);
      circle(st.x, st.z, near ? 1.25 : 1.0, ca, near ? 1 : 0.6, 0, DEF_ST, 1, 0.08, null, 1, near ? 0.4 : 0); floorLight(st.x, st.z, near ? 6 : 4, tmpC.getHex(), near ? 0.8 : 0.45);
      if (Math.random() < (near ? 0.7 : 0.2)) streaks.add(st.x + R(0.6), 0.2, st.z + R(0.6), 0, 2.5 + Math.random() * 2.5, 0, 0.5, 0.06, Math.random() < 0.5 ? ca : cb, -1, 0.4);
    }
    for (const [id, o] of staffMeshes) if (!(s.staffs || []).some((q) => q.id === id)) { scene.remove(o.g); staffMeshes.delete(id); }
    Y0 = 0;
    // 流星
    for (const mt of s.meteors) {
      const o = meteorMeshes.get(mt.id); if (!o) continue;
      const k = 1 - mt.t / o.total; Y0 = mt.y || 0;
      const mc = METC[o.spell] || 0xff5a2a, hot = o.spell === 'FL' || o.spell === 'FG';
      const mst = circStyle(o.spell), fall0 = Math.max(0, mt.t);
      circle(o.x, o.z, o.r, mc, 0.75 + 0.25 * Math.sin(time * 26), 0.15 + 0.85 * k, mst, Math.min(1, k * 3), 0.08, null, 1, k > 0.75 ? (k - 0.75) * 2.4 : 0);
      for (let i = 0; i < 3; i++) {
        const hy = STACK_H[i], f = (hy - 1) / 46, bit = 1 << i;
        if (fall0 > f) { const g2 = Math.min(1, (k - i * 0.1) * 3.2); if (g2 > 0) circle(o.x + f * 9, o.z - f * 5, o.r * STACK_R[i], mc, 0.9, 0, mst, g2, hy, STACK_DIR, i % 2 ? -1 : 1, k > 0.75 ? (k - 0.75) * 2 : 0); }
        else if (!(o.passed & bit)) { o.passed |= bit; flashCircle(o.x + f * 9, o.z - f * 5, o.r * STACK_R[i], mc, 0.16, mst, hy, STACK_DIR, 1); } // 貫かれた陣は白く光って広がる
      }
      mood(o.x, o.z, o.spell === 'FL' ? 0.62 : 0.42, hot ? 1.3 : 0.75, hot ? 0.68 : 0.72, hot ? 0.52 : 1.3);
      floorLight(o.x, o.z, o.r * (2 + 2.5 * k), mc, 0.3 + 0.7 * k);
      const fall = Math.max(0, mt.t), h = fall * 46;
      o.rk.position.set(o.x + fall * 9, 1 + h + Y0, o.z - fall * 5); o.rk.rotation.x += dt * 6; o.rk.rotation.y += dt * 4;
      for (let i = 0; i < 3; i++) glow.add(o.rk.position.x + R(0.6), o.rk.position.y + R(0.6), o.rk.position.z + R(0.6), R(1), 2, R(1), 0.4, hot ? 2.4 : 1.2, 0.3, hot ? (i ? 0xff7a2f : 0xffe2a0) : (i ? mc : 0xffffff), 0, 0);
      if (hot && Math.random() < 0.6) smoke.add(o.rk.position.x, o.rk.position.y, o.rk.position.z, R(1), 1, R(1), 0.9, 1.2, 2.6, 0x3a2e2a, 0, 0);
    }
    Y0 = 0;
    // 時間で消える光
    for (let i = timedLights.length - 1; i >= 0; i--) {
      const l = timedLights[i]; l.t += dt; const k = l.t / l.dur;
      if (k >= 1) { timedLights.splice(i, 1); continue; }
      Y0 = l.y; floorLight(l.x, l.z, l.size * (0.7 + 0.3 * k), l.hex, l.k * (1 - k) * (1 - k)); Y0 = 0;
    }
    for (let i = decalN; i < decals.length; i++) decals[i].visible = false;
    for (let i = circN; i < circles.length; i++) circles[i].visible = false;
    // 一時的な形
    for (let i = shapes.length - 1; i >= 0; i--) {
      const sh = shapes[i]; sh.t += dt; const k = Math.min(1, sh.t / sh.dur);
      sh.upd(k, sh.t, dt);
      if (k >= 1) {
        scene.remove(sh.mesh);
        sh.mesh.traverse((o) => { if (o.material && o.material.transparent && !o.material.isShaderMaterial) o.material.dispose(); });
        if (sh.mats) sh.mats.forEach((mm) => mm.dispose());
        shapes.splice(i, 1);
      }
    }
    // 空気中をただよう光の粒
    if (Math.random() < dt * 16) {
      camera.getWorldDirection(tmpV); const d = 5 + Math.random() * 20, mx = camera.position.x + tmpV.x * d + R(11), mz = camera.position.z + tmpV.z * d + R(11);
      if (Math.hypot(mx, mz) < lastR + 6) glow.add(mx, gAt(mx, mz) + 0.4 + Math.random() * 4.5, mz, R(0.35), 0.08 + Math.random() * 0.25, R(0.35), 3.5 + Math.random() * 2.5, 0.2, 0.1, Math.random() < 0.3 ? 0x8a7a48 : 0x6a6238, 0, 0, 0.9);
    }
    sky.position.copy(camera.position);
    glow.update(dt, camera.quaternion); smoke.update(dt, camera.quaternion); streaks.update(dt, camera.position); puffs.warm.update(dt); puffs.cold.update(dt); puffs.dark.update(dt);
  }

  let lastW = 16, lastH = 16, quality = 0;
  function resize(w, h) { lastW = w; lastH = h; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); post.setSize(w, h); }
  function render() { renderer.info.reset(); if (fxOn && quality < 3 && !fxBroken) post.render(frameDt); else { renderer.setRenderTarget(null); renderer.render(scene, camera); } }
  // 画質の段階(第18版): 0 ふつう / 1 解像度を落とす・影を粗く / 2 さらに解像度を落とし、影なし / 3 光の後処理もなし。遅い端末で game.js が自動で下げる
  function setQuality(q) {
    q = Math.max(0, Math.min(3, q | 0)); if (q === quality) return; quality = q;
    renderer.setPixelRatio(PR0 * [1, 0.75, 0.6, software ? 0.4 : 0.5][q]);
    const size = q === 0 ? 2048 : 1024; if (sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    sun.castShadow = q < 2;
    resize(lastW, lastH);
  }
  function project(x, y, z, out) {
    tmpV.set(x, y, z).project(camera);
    out.x = (tmpV.x * 0.5 + 0.5); out.y = (-tmpV.y * 0.5 + 0.5); out.vis = tmpV.z < 1 && tmpV.z > -1;
    return out;
  }
  function warm() { resetRound(null); }
  return { setQuality, get quality() { return quality; }, software, gpuName, pulse, special, fxs, setMe: (id) => { meId = id; }, setHidden: (id) => { hiddenId = id; }, setFx: (on) => { fxOn = on; }, setLessFlash: (v) => { opt.lessFlash = v; }, get fxActive() { return fxOn && !fxBroken; }, hooks, renderer, scene, camera, mages, sync, onEvent, aimPreview, resize, project, warm, render, orbPos, burstFire, explosion };
}
