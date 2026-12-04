// Three.js presentation layer. The match simulation lives in game.js and uses
// pitch coordinates: x = length (0..FL), y = width (0..FW), z = height.
// World mapping: X = x - FL/2, Y = z, Z = y - FW/2.
import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';

export function createWorld(canvas, G) {
  const { FL, FW, MID, GH, GZ, TEAM } = G;
  const HX = FL / 2;
  const W3 = (x, y, z = 0) => new THREE.Vector3(x - HX, z, y - MID);

  const gltf = new GLTFLoader();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const basePR = () => Math.min(1.5, window.devicePixelRatio || 1);
  let resScale = 1;
  renderer.setPixelRatio(basePR());
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const SKY = new THREE.Color('#0a1424');
  scene.background = SKY;
  scene.fog = new THREE.Fog(SKY, 120, 260);

  const camera = new THREE.PerspectiveCamera(24, 16 / 9, 0.15, 600);   // near 0.15: low special/clash cameras sit close to bystanders
  camera.position.set(0, 30, 70);

  // ---------- lights ----------
  const hemi = new THREE.HemisphereLight('#9fb8ff', '#2a3a2a', 0.8);
  scene.add(hemi);
  const key = new THREE.DirectionalLight('#fff4e0', 2.2);
  key.position.set(-40, 70, 45);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -62, right: 62, top: 45, bottom: -45, near: 10, far: 200 });
  key.shadow.bias = -0.0006;
  scene.add(key);
  const fill = new THREE.DirectionalLight('#bcd2ff', 0.7);
  fill.position.set(45, 50, -40);
  scene.add(fill);
  const camFill = new THREE.DirectionalLight('#ffe9d6', 0.9); scene.add(camFill); scene.add(camFill.target);
  const baseLights = { hemi: 0.8, key: 2.2, fill: 0.7 };

  // ---------- pitch ----------
  function pitchTexture() {
    const S = 20, M = 12; // px per metre, margin metres
    const c = document.createElement('canvas');
    c.width = (FL + M * 2) * S; c.height = (FW + M * 2) * S;
    const g = c.getContext('2d');
    g.fillStyle = '#1f6b36'; g.fillRect(0, 0, c.width, c.height);
    const stripe = FL / 12;
    for (let i = 0; i < 12; i++) {
      g.fillStyle = i % 2 ? '#2e8a47' : '#287c40';
      g.fillRect((M + i * stripe) * S, M * S, stripe * S, FW * S);
    }
    // subtle grain
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},0.035)`;
      g.fillRect(Math.random() * c.width, Math.random() * c.height, 2, 2);
    }
    const P = (x, y) => [(M + x) * S, (M + y) * S];
    g.strokeStyle = 'rgba(255,255,255,0.92)'; g.lineWidth = 0.13 * S; g.lineJoin = 'round';
    const rect = (x0, y0, x1, y1) => { g.beginPath(); g.moveTo(...P(x0, y0)); g.lineTo(...P(x1, y0)); g.lineTo(...P(x1, y1)); g.lineTo(...P(x0, y1)); g.closePath(); g.stroke(); };
    rect(0, 0, FL, FW);
    g.beginPath(); g.moveTo(...P(HX, 0)); g.lineTo(...P(HX, FW)); g.stroke();
    g.beginPath(); g.arc(...P(HX, MID), 8 * S, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(...P(HX, MID), 0.3 * S, 0, Math.PI * 2); g.fill();
    for (const s of [0, 1]) {
      const x0 = s ? FL : 0, d = s ? -1 : 1;
      rect(Math.min(x0, x0 + d * 15), MID - 17, Math.max(x0, x0 + d * 15), MID + 17);
      rect(Math.min(x0, x0 + d * 5), MID - 8, Math.max(x0, x0 + d * 5), MID + 8);
      g.beginPath(); g.arc(...P(x0 + d * 11, MID), 0.3 * S, 0, Math.PI * 2); g.fill();
      g.beginPath();
      const a0 = s ? Math.PI - 0.93 : -0.93, a1 = s ? Math.PI + 0.93 : 0.93;
      g.arc(...P(x0 + d * 11, MID), 9.15 * S, a0, a1); g.stroke();
    }
    for (const [x, y, a] of [[0, 0, 0], [FL, 0, Math.PI / 2], [FL, FW, Math.PI], [0, FW, -Math.PI / 2]]) {
      g.beginPath(); g.arc(...P(x, y), 1 * S, a, a + Math.PI / 2); g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return { tex: t, w: FL + M * 2, h: FW + M * 2 };
  }
  const pt = pitchTexture();
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(pt.w, pt.h), new THREE.MeshStandardMaterial({ map: pt.tex, roughness: 0.92 }));
  pitch.rotation.x = -Math.PI / 2;
  pitch.receiveShadow = true;
  scene.add(pitch);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(260, 220), new THREE.MeshStandardMaterial({ color: '#10241a', roughness: 1 }));
  apron.rotation.x = -Math.PI / 2; apron.position.y = -0.02;
  scene.add(apron);

  // ---------- goals ----------
  const nets = [];
  const white = new THREE.MeshStandardMaterial({ color: '#f4f6fa', roughness: 0.4 });
  for (const s of [0, 1]) {
    const gx = s ? FL : 0, back = s ? 2.2 : -2.2;
    const grp = new THREE.Group();
    const post = new THREE.CylinderGeometry(0.07, 0.07, GZ, 10);
    for (const yy of [MID - GH, MID + GH]) {
      const m = new THREE.Mesh(post, white); m.position.copy(W3(gx, yy, GZ / 2)); m.castShadow = true; grp.add(m);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, GH * 2, 10), white);
    bar.rotation.x = Math.PI / 2; bar.position.copy(W3(gx, MID, GZ)); bar.castShadow = true; grp.add(bar);
    const pts = [];
    const N = 14;
    for (let k = 0; k <= N; k++) {
      const yy = MID - GH + (k / N) * GH * 2;
      pts.push(W3(gx, yy, GZ), W3(gx + back, yy, GZ * 0.75), W3(gx + back, yy, GZ * 0.75), W3(gx + back, yy, 0));
    }
    for (let k = 0; k <= 6; k++) {
      const z = (k / 6) * GZ * 0.75;
      pts.push(W3(gx + back, MID - GH, z), W3(gx + back, MID + GH, z));
      pts.push(W3(gx, MID - GH, z * GZ / (GZ * 0.75)), W3(gx + back, MID - GH, z));
      pts.push(W3(gx, MID + GH, z * GZ / (GZ * 0.75)), W3(gx + back, MID + GH, z));
    }
    for (let k = 0; k <= 5; k++) {
      const f = k / 5;
      pts.push(W3(gx + back * f, MID - GH, GZ - (GZ * 0.25) * f), W3(gx + back * f, MID + GH, GZ - (GZ * 0.25) * f));
    }
    const net = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#dfe6f0', transparent: true, opacity: 0.45 }));
    grp.add(net); nets[s] = { obj: net, x0: gx - HX, t: 0 };
    scene.add(grp);
  }

  // ---------- stadium ----------
  const standMat = new THREE.MeshStandardMaterial({ color: '#1b2638', roughness: 0.9 });
  const tiers = 9;
  const crowdSeats = [], standBoxes = [];
  function addStand(cx, cz, len, alongX, outward) {
    for (let t = 0; t < tiers; t++) {
      const off = 8 + t * 1.4;
      standBoxes.push({ x: cx + (alongX ? 0 : outward * off), y: 0.45 + t * 0.9, z: cz + (alongX ? outward * off : 0), sx: alongX ? len : 1.4, sz: alongX ? 1.4 : len });
      const n = Math.floor(len / 0.75);
      for (let i = 0; i < n; i++) {
        if (Math.random() < 0.12) continue;
        const a = -len / 2 + (i + 0.5) * (len / n);
        crowdSeats.push({ x: cx + (alongX ? a : outward * off), y: 0.9 + t * 0.9 + 0.35, z: cz + (alongX ? outward * off : a), ph: Math.random() * 6.28 });
      }
    }
  }
  addStand(0, MID, FL + 16, true, 1);
  addStand(0, -MID, FL + 16, true, -1);
  addStand(HX, 0, FW + 4, false, 1);
  addStand(-HX, 0, FW + 4, false, -1);
  const stands = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.9, 1), standMat, standBoxes.length);
  standBoxes.forEach((b, i) => { stands.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(b.x, b.y, b.z), new THREE.Quaternion(), new THREE.Vector3(b.sx, 1, b.sz))); });
  stands.receiveShadow = true;
  scene.add(stands);
  const crowd = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 0.7, 0.35), new THREE.MeshLambertMaterial(), crowdSeats.length);
  const palette = ['#3d8bff', '#9cc4ff', '#ff4a4a', '#ffaaaa', '#e8e2d4', '#2b2f3a', '#ffd23d', '#6b7280'];
  const tmpM = new THREE.Matrix4(), tmpC = new THREE.Color();
  crowdSeats.forEach((s, i) => {
    // home end leans blue, away end leans red
    const side = s.x < 0 ? 0 : 1;
    const pick = Math.random() < 0.55 ? (side ? (Math.random() < 0.7 ? 2 : 3) : (Math.random() < 0.7 ? 0 : 1)) : 4 + Math.floor(Math.random() * 4);
    tmpC.set(palette[pick]).multiplyScalar(0.55 + Math.random() * 0.35);
    crowd.setColorAt(i, tmpC);
    tmpM.makeTranslation(s.x, s.y, s.z); crowd.setMatrixAt(i, tmpM);
  });
  scene.add(crowd);
  let crowdHype = 0, crowdT = 0, crowdAnim = true;

  // ad boards
  function boardTexture(text, col) {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#0b1220'; g.fillRect(0, 0, 1024, 64);
    g.fillStyle = col; g.font = '900 italic 40px "Hiragino Sans","Noto Sans JP",system-ui,sans-serif'; g.textBaseline = 'middle';
    for (let x = 20; x < 1024; x += 340) g.fillText(text, x, 34);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
  }
  const boardMats = [boardTexture('超撃フットボール', '#7fd3ff'), boardTexture('SUPER STRIKE', '#ffd23d'), boardTexture('青葉 vs 茜', '#ff8a8a')]
    .map(t => new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  const boards = [];
  for (let i = 0; i < 6; i++) {
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(FL / 6 - 0.6, 0.9), boardMats[(i + (side > 0 ? 1 : 0)) % 3]);
      m.position.set(-HX + (i + 0.5) * FL / 6, 0.45, side * (MID + 4.5));
      if (side > 0) m.rotation.y = Math.PI;
      scene.add(m); boards.push(m);
    }
  }

  // floodlight towers
  const towerMat = new THREE.MeshStandardMaterial({ color: '#2a3446', roughness: 0.7 });
  const lampMat = new THREE.MeshBasicMaterial({ color: '#fff6dd', toneMapped: false });
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'); const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); return t;
  })();
  for (const [x, z] of [[-HX - 14, -MID - 18], [HX + 14, -MID - 18], [-HX - 14, MID + 18], [HX + 14, MID + 18]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 34, 8), towerMat);
    pole.position.set(x, 17, z); scene.add(pole);
    const head = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 0.6), lampMat);
    head.position.set(x, 35, z); head.lookAt(0, 0, 0); scene.add(head);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#fff1cf', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    glow.position.set(x, 35, z); glow.scale.set(22, 22, 1); scene.add(glow);
  }

  // ---------- players ----------
  // Players: every part is baked into a few vertex-coloured meshes per bone (one shared material),
  // so 14 distinct-looking players stay cheap. Looks come from p.look (game.js LOOKS table).
  // watercolor look (from the BuggyMusic "Hinatabokko" MV): soft wobbly shadow edge glazed blue-violet,
  // uneven wash (blooms), pigment pooling at the silhouette, lifted highlight, granulation, paper-thin colour.
  // Parts flagged flat (face, hair, ink) are not shaded. aFlat 2 = outline (indigo ink).
  const figMat = new THREE.MeshToonMaterial({ vertexColors: true });
  const WC_NOISE = `
    float wcHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float wcNoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(wcHash(i), wcHash(i + vec3(1,0,0)), f.x), mix(wcHash(i + vec3(0,1,0)), wcHash(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(wcHash(i + vec3(0,0,1)), wcHash(i + vec3(1,0,1)), f.x), mix(wcHash(i + vec3(0,1,1)), wcHash(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
  figMat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aFlat;\nvarying float vFlat;\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlat = aFlat;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <gradientmap_pars_fragment>', `varying float vFlat;
      varying vec3 vWPos;
      ${WC_NOISE}
      vec3 wcScreen( vec3 c ) {   // ACES filmic (exposure 1.05) + sRGB, as the screen does, for offscreen renders
        c *= 1.05 / 0.6;
        c = mat3( 0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777 ) * c;
        c = ( c * ( c + 0.0245786 ) - 0.000090537 ) / ( c * ( 0.983729 * c + 0.4329510 ) + 0.238081 );
        c = clamp( mat3( 1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602 ) * c, 0.0, 1.0 );
        return mix( c * 12.92, 1.055 * pow( c, vec3( 1.0 / 2.4 ) ) - 0.055, step( vec3( 0.0031308 ), c ) );
      }
      vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {
        if ( vFlat > 0.5 ) return vec3( 1.0 );
        float d = dot( normal, lightDirection ) + ( wcNoise( vWPos * 7.0 ) - 0.5 ) * 0.12;   // nearly clean edge (flat drawing)
        float lit = smoothstep( -0.02, 0.06, d );
        return mix( vec3( 0.8, 0.8, 0.93 ), vec3( 1.0 ), lit );                              // one light shadow tone
      }`).replace('#include <dithering_fragment>', `#include <dithering_fragment>
      #ifndef TONE_MAPPING
      // offscreen render (cut-in portrait): do the screen's ACES + sRGB here so the paper treatment below matches the game
      gl_FragColor.rgb = wcScreen( gl_FragColor.rgb );
      #endif
      if ( vFlat < 1.5 ) {
        vec3 n = normalize( normal ), v = normalize( vViewPosition );
        float wash = 0.97 + 0.06 * wcNoise( vWPos * 3.2 + 7.0 );                               // uneven wash / blooms
        float pool = smoothstep( 0.5, 0.92, 1.0 - abs( dot( n, v ) ) );                      // pigment pooling at the edge
        vec3 c = gl_FragColor.rgb * wash; pool *= 0.0;
        #if NUM_DIR_LIGHTS > 0
        float lift = smoothstep( 0.6, 0.85, dot( n, directionalLights[ 0 ].direction ) ) * ( 1.0 - vFlat );
        c = mix( c, vec3( 0.99, 0.97, 0.93 ), lift * 0.0 );                                 // lifted highlight (paper shows)
        #endif
        float gran = step( 0.86, fract( sin( dot( floor( gl_FragCoord.xy ), vec2( 12.9898, 78.233 ) ) ) * 43758.55 ) );
        c *= 1.0 - gran * 0.03;                                                              // granulation
        gl_FragColor.rgb = mix( c, vec3( 0.99, 0.97, 0.93 ), 0.15 );                         // thin, transparent paint
      }`);
  };
  const teamCols = TEAM.map(T => ({ shirt: T.col, gk: T.gk, shorts: T.dark, socks: T.lite }));
  // Chibi proportions: head ~2x, short torso and limbs, chunky boots and hands.
  const HIPY = 0.6, HEADF = 1.95, HEADY = 0.7;
  const G_torso = new THREE.BoxGeometry(0.5, 0.42, 0.32);
  const G_hips = new THREE.BoxGeometry(0.44, 0.2, 0.28);
  const G_head = new THREE.SphereGeometry(0.14, 14, 10);
  const G_cap = new THREE.SphereGeometry(0.152, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.42);
  const G_buzz = new THREE.SphereGeometry(0.146, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const G_thigh = new THREE.CapsuleGeometry(0.085, 0.14, 4, 8); G_thigh.translate(0, -0.12, 0);
  const G_shin = new THREE.CapsuleGeometry(0.075, 0.14, 4, 8); G_shin.translate(0, -0.12, 0);
  const G_boot = new THREE.BoxGeometry(0.15, 0.1, 0.28); G_boot.translate(0, -0.26, 0.05);
  const G_arm = new THREE.CapsuleGeometry(0.065, 0.2, 4, 8); G_arm.translate(0, -0.14, 0);
  const G_sleeve = new THREE.CylinderGeometry(0.09, 0.085, 0.13, 10); G_sleeve.translate(0, -0.04, 0);
  const G_band = new THREE.CylinderGeometry(0.075, 0.075, 0.05, 10);
  const G_hand = new THREE.SphereGeometry(0.08, 8, 6);
  const G_glove = new THREE.SphereGeometry(0.105, 8, 6);
  const G_eyes = new THREE.BoxGeometry(0.13, 0.03, 0.03);
  const G_brow = new THREE.BoxGeometry(0.15, 0.022, 0.02);
  const G_cone = new THREE.ConeGeometry(0.05, 0.2, 6);
  const G_sph = new THREE.SphereGeometry(1, 10, 8);
  const G_box = new THREE.BoxGeometry(1, 1, 1);
  const G_cyl = new THREE.CylinderGeometry(1, 1, 1, 10);
  const G_torus = new THREE.TorusGeometry(0.15, 0.02, 6, 20);

  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _c = new THREE.Color();
  // bake one coloured part into a part list
  function part(list, geo, col, pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) {
    _m.compose(new THREE.Vector3(...pos), _q.setFromEuler(_e.set(...rot)), new THREE.Vector3(...scl));
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(_m);
    list.push({ g, col });
  }
  // merge part list into one mesh. line > 0 adds an inverted hull (pushed out along normals, wound
  // backwards, dark) so a single draw call shows both the body and its outline.
  function merge(list, line = 0) {
    let n = 0; for (const it of list) n += it.g.attributes.position.count * (line && !it.noLine ? 2 : 1);
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), flat = new Float32Array(n);
    let o = 0;
    for (const { g, col: c, vc, flat: fl, noLine, lineMul = 1 } of list) {
      const cnt = g.attributes.position.count, P = g.attributes.position.array, N = g.attributes.normal.array;
      pos.set(P, o * 3); nor.set(N, o * 3);
      _c.set(c).convertSRGBToLinear();
      for (let i = 0; i < cnt; i++) {
        const a = vc ? vc[i * 3] : 1, b = vc ? vc[i * 3 + 1] : 1, d = vc ? vc[i * 3 + 2] : 1;
        col[(o + i) * 3] = _c.r * a; col[(o + i) * 3 + 1] = _c.g * b; col[(o + i) * 3 + 2] = _c.b * d;
        flat[o + i] = fl ? 1 : 0; // 0 cel-shaded, 1 never shaded, 2 outline
      }
      const base = o; o += cnt;
      if (line && !noLine) {
        for (let t = 0; t < cnt; t += 3) for (let k = 0; k < 3; k++) {
          const i = t + (k === 0 ? 0 : 3 - k), q = o + t + k; // reversed winding: 0, 2, 1
          // line weight like a brush: heavier where the surface faces down or away from the key light (upper left)
          const wob = 1;   // even marker line (simple drawing)
          const w = line * lineMul * wob * 0.95;
          pos[q * 3] = P[i * 3] + N[i * 3] * w; pos[q * 3 + 1] = P[i * 3 + 1] + N[i * 3 + 1] * w; pos[q * 3 + 2] = P[i * 3 + 2] + N[i * 3 + 2] * w;
          nor[q * 3] = -N[i * 3]; nor[q * 3 + 1] = -N[i * 3 + 1]; nor[q * 3 + 2] = -N[i * 3 + 2];
          col[q * 3] = col[(base + i) * 3] * 0.06 + 0.011; col[q * 3 + 1] = col[(base + i) * 3 + 1] * 0.06 + 0.008; col[q * 3 + 2] = col[(base + i) * 3 + 2] * 0.06 + 0.03; // indigo ink
          flat[q] = 2;
        }
        o += cnt;
      }
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aFlat', new THREE.BufferAttribute(flat, 1));
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, figMat); m.castShadow = true; return m;
  }
  // hairstyles: each adds parts around a head centred at y=0.74 (chest space)
  function hair(L, style, c, hs) {
    const Y = 0.74, cap = () => part(L, G_cap, c, [0, Y + 0.01 * hs, 0], [-0.55, 0, 0], [hs, hs, hs]);
    switch (style) {
      case 'bald': break;
      case 'buzz': part(L, G_buzz, c, [0, Y + 0.005, -0.005], [-0.3, 0, 0], [hs, hs, hs]); break;
      case 'spiky':
        cap();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2, r = 0.08 * hs;
          part(L, G_cone, c, [Math.cos(a) * r, Y + 0.12 * hs, Math.sin(a) * r - 0.04], [-0.5 + Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.7], [hs, hs * (0.9 + (i % 3) * 0.2), hs]);
        }
        part(L, G_cone, c, [0, Y + 0.16 * hs, -0.02], [-0.3, 0, 0], [hs * 1.2, hs * 1.4, hs * 1.2]);
        break;
      case 'mohawk':
        part(L, G_buzz, '#2a2018', [0, Y + 0.004, -0.005], [-0.3, 0, 0], [hs, hs, hs]);
        part(L, G_box, c, [0, Y + 0.15 * hs, -0.02], [-0.2, 0, 0], [0.05 * hs, 0.11 * hs, 0.3 * hs]); break;
      case 'long':
        cap(); part(L, G_box, c, [0, Y - 0.1, -0.11 * hs], [0.1, 0, 0], [0.27 * hs, 0.32, 0.07]); break;
      case 'ponytail':
        cap(); part(L, G_cyl, c, [0, Y - 0.02, -0.19 * hs], [0.6, 0, 0], [0.04, 0.24, 0.04]);
        part(L, G_sph, c, [0, Y + 0.05, -0.15 * hs], [0, 0, 0], [0.05, 0.05, 0.05]); break;
      case 'afro': part(L, G_sph, c, [0, Y + 0.08, -0.07], [0, 0, 0], [0.2 * hs, 0.18 * hs, 0.19 * hs]); break;
      case 'curly':
        cap(); for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; part(L, G_sph, c, [Math.cos(a) * 0.1 * hs, Y + 0.1 * hs, Math.sin(a) * 0.1 * hs - 0.03], [0, 0, 0], [0.06 * hs, 0.06 * hs, 0.06 * hs]); }
        break;
      case 'bun': cap(); part(L, G_sph, c, [0, Y + 0.14 * hs, -0.11 * hs], [0, 0, 0], [0.065, 0.065, 0.065]); break;
      case 'swept':
        cap(); part(L, G_box, c, [0.02, Y + 0.1 * hs, 0.08 * hs], [0.5, 0, 0.35], [0.27 * hs, 0.05, 0.1]); break;
      default: cap();
    }
  }
  function numberTex(n, col) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'); g.fillStyle = col; g.font = '900 46px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(n), 32, 36);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const G_num = new THREE.PlaneGeometry(0.3, 0.3);

  // Spellcast3D heads (image→3D, LATO.2 retopo, baked PBR). Until a head arrives the procedural head is used.
  const HEAD_FIX = { yaw: 0, target: 0.66 }; // model facing correction (radians) and head size in chest units
  const headModels = {};
  let headsVersion = 0;
  function loadModel(name, cb) {
    gltf.load(`./assets/models/${name}.json`, g => cb(g.scene), undefined, () => {});
  }
  // the Spellcast3D heads/body parts are only a fallback now: they load only if the Blender toon kit fails
  let kitState = 'loading', heldHeads = [];
  function wantHeads(names) {
    if (kitState !== 'failed') { heldHeads.push(...names); return; }
    let pending = 0;
    for (const n of names) {
      if (!n || headModels[n]) continue;
      headModels[n] = 'loading'; pending++;
      loadModel(n, sc => {
        sc.traverse(o => { if (o.isMesh) { o.castShadow = true; if (o.material) o.material.roughness = Math.max(0.55, o.material.roughness ?? 0.6); } });
        const box = new THREE.Box3().setFromObject(sc), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
        // size by footprint, not height: spiky or tall hair should not shrink the face
        const k = 1 / Math.max((size.x + size.z) / 2, size.y * 0.7);
        const holder = new THREE.Group(); sc.position.set(-c.x, -box.min.y, -c.z); holder.add(sc); holder.userData.k = k; holder.userData.h = size.y * k;
        headModels[n] = holder; headsVersion++;
      });
    }
  }
  function headFor(lk) {
    const m = lk.model && headModels[lk.model];
    if (!m || m === 'loading') return null;
    const h = m.clone(true);
    h.scale.setScalar(HEAD_FIX.target * (lk.head || 1) * m.userData.k);
    h.rotation.y = HEAD_FIX.yaw;
    h.position.y = HEADY + 0.02 - HEAD_FIX.target * 0.5; // neck-anchored
    return h;
  }
  // Spellcast3D body parts. Texture colours are sampled per vertex so each part merges into the
  // figure's single vertex-coloured mesh. White parts (boots, hands, gloves) are tinted per player.
  const BODY_FIX = { Body_Boot: { yaw: 0 }, Body_Hand: { yaw: 0 }, Body_Glove: { yaw: 0 } };
  const bodyParts = {};
  function wantBody(names) {
    for (const n of names) {
      if (bodyParts[n]) continue;
      bodyParts[n] = 'loading';
      gltf.load(`./assets/models/${n}.json`, g => {
        const sc = g.scene; sc.updateMatrixWorld(true);
        const P = [], N = [], V = [];
        const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
        sc.traverse(o => {
          if (!o.isMesh) return;
          const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
          if (!geo.attributes.normal) geo.computeVertexNormals();
          const img = o.material.map && o.material.map.image, uv = geo.attributes.uv;
          let px = null, W = 0, H = 0;
          if (img && uv) { W = cv.width = img.width; H = cv.height = img.height; cx.drawImage(img, 0, 0); px = cx.getImageData(0, 0, W, H).data; }
          const pa = geo.attributes.position.array, na = geo.attributes.normal.array;
          for (let i = 0; i < geo.attributes.position.count; i++) {
            P.push(pa[i * 3], pa[i * 3 + 1], pa[i * 3 + 2]); N.push(na[i * 3], na[i * 3 + 1], na[i * 3 + 2]);
            if (px) {
              const u = uv.getX(i) - Math.floor(uv.getX(i)), v = uv.getY(i) - Math.floor(uv.getY(i));
              const k = (Math.min(H - 1, Math.floor(v * H)) * W + Math.min(W - 1, Math.floor(u * W))) * 4;
              _c.setRGB(px[k] / 255, px[k + 1] / 255, px[k + 2] / 255).convertSRGBToLinear(); V.push(_c.r, _c.g, _c.b);
            } else V.push(1, 1, 1);
          }
          geo.dispose();
        });
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
        // generated from three-quarter images: turn so the part sits square (thinnest depth; boots thinnest width)
        const along = /Boot/.test(n) ? 'x' : 'z';
        let best = 0, bestW = Infinity;
        for (let d = 0; d < 180; d += 3) {
          const t = d * Math.PI / 180, cs = Math.cos(t), sn = Math.sin(t);
          let lo = Infinity, hi = -Infinity;
          for (let i = 0; i < P.length; i += 9) { const x = P[i], z = P[i + 2]; const w = along === 'z' ? -x * sn + z * cs : x * cs + z * sn; if (w < lo) lo = w; if (w > hi) hi = w; }
          if (hi - lo < bestW) { bestW = hi - lo; best = t; }
        }
        geo.rotateY(best);
        const fix = BODY_FIX[n]; if (fix && fix.yaw) geo.rotateY(fix.yaw);
        geo.computeBoundingBox();
        const bb = geo.boundingBox, c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
        geo.translate(-c.x, -c.y, -c.z);
        // unseen areas of the source image bake as background white: fill them with the part's main colour
        // (jerseys keep the collar: only below the top quarter is filled)
        if (/Shorts|Jersey/.test(n)) {
          const pa = geo.attributes.position.array, yCut = /Jersey/.test(n) ? sz.y * (0.72 - 0.5) : Infinity;
          const white = i => Math.min(V[i], V[i + 1], V[i + 2]) > 0.45;
          let r = 0, g2 = 0, b2 = 0, k = 0;
          for (let i = 0; i < V.length; i += 3) if (Math.min(V[i], V[i + 1], V[i + 2]) < 0.3) { r += V[i]; g2 += V[i + 1]; b2 += V[i + 2]; k++; }
          if (k) { r /= k; g2 /= k; b2 /= k; for (let i = 0; i < V.length; i += 3) if (white(i) && pa[i + 1] < yCut) { V[i] = r; V[i + 1] = g2; V[i + 2] = b2; } }
        }
        bodyParts[n] = { geo, vc: new Float32Array(V), size: sz };
        if (n === 'Body_Jersey_GKB') deriveHue(n, 'Body_Jersey_GKA', 0.135);
        headsVersion++;
      }, undefined, () => {});
    }
  }
  // fit a body part into a w×h×d box centred at pos (part space), tinted by col
  function partModel(list, name, col, box, pos, rot = [0, 0, 0]) {
    const m = bodyParts[name];
    if (!m || m === 'loading') return false;
    _m.compose(new THREE.Vector3(...pos), _q.setFromEuler(_e.set(...rot)), new THREE.Vector3(box[0] / m.size.x, box[1] / m.size.y, box[2] / m.size.z));
    list.push({ g: m.geo.clone().applyMatrix4(_m), col, vc: m.vc });
    return true;
  }
  const hasBody = n => bodyParts[n] && bodyParts[n] !== 'loading';
  // the yellow keeper kit reuses the mint keeper jersey, hue-shifted (its own generated mesh came out torn)
  function deriveHue(src, dst, hue) {
    const m = bodyParts[src]; if (!m || m === 'loading' || hasBody(dst)) return;
    const vc = m.vc.slice(), hsl = {};
    for (let i = 0; i < vc.length; i += 3) {
      _c.setRGB(vc[i], vc[i + 1], vc[i + 2]).convertLinearToSRGB(); _c.getHSL(hsl);
      if (hsl.s > 0.12 && hsl.l > 0.12) { _c.setHSL(hue, Math.max(0.92, hsl.s), Math.min(0.6, hsl.l * 1.1)).convertSRGBToLinear(); vc[i] = _c.r; vc[i + 1] = _c.g; vc[i + 2] = _c.b; }
    }
    bodyParts[dst] = { geo: m.geo, vc, size: m.size };
  }
  // ---- Blender toon kit (tools/blender_toon_kit.py → ToonKit). Each node is a joint-local part; each
  // material is a colour slot that is filled per player, so one kit dresses all 14 players.
  const kit = {};
  let kitReady = false;
  gltf.load('./assets/models/ToonKit.json', g => {
    g.scene.traverse(o => {
      if (!o.isMesh) return;
      const name = (o.parent && o.parent.type === 'Group' && o.parent !== g.scene) ? o.parent.name : o.name;
      const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone());
      const slot = (o.material.name || '').replace(/^slot_/, '');
      const n = geo.attributes.position.count, sl = new Array(n).fill(slot);
      (kit[name] = kit[name] || []).push({ geo, sl });
    });
    for (const k in kit) {  // merge primitives of one part
      const list = kit[k];
      const n = list.reduce((t, e) => t + e.geo.attributes.position.count, 0);
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3); let o = 0;
      for (const e of list) {
        if (!e.geo.attributes.normal) e.geo.computeVertexNormals();
        P.set(e.geo.attributes.position.array, o * 3); N.set(e.geo.attributes.normal.array, o * 3); o += e.geo.attributes.position.count;
      }
      const sl = list.flatMap(e => e.sl);
      // inner lines (ink slots) become their own piece: drawn flat and without an outline of their own
      const isInk = t => t === 'ink' || t === 'hairink';
      const split = keep => {
        const idx = []; for (let i = 0; i < sl.length; i++) if (isInk(sl[i]) === keep) idx.push(i);
        if (!idx.length) return null;
        const p3 = new Float32Array(idx.length * 3), n3 = new Float32Array(idx.length * 3);
        idx.forEach((i, j) => { p3.set(P.subarray(i * 3, i * 3 + 3), j * 3); n3.set(N.subarray(i * 3, i * 3 + 3), j * 3); });
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(p3, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n3, 3));
        return { geo: g, sl: idx.map(i => sl[i]) };
      };
      const body = split(false), ink = split(true);
      kit[k] = { geo: body.geo, sl: body.sl, ink };
    }
    kitReady = true; kitState = 'ok'; headsVersion++;
  }, undefined, () => {
    kitState = 'failed';
    wantHeads(heldHeads);
    wantBody(['Jersey_A', 'Jersey_B', 'Jersey_GKB', 'Boot', 'Hand', 'Glove'].map(n => 'Body_' + n));
  });
  const _vt = new THREE.Vector3(), _vs = new THREE.Vector3();
  function kitPart(list, name, cols, pos = [0, 0, 0], scl = [1, 1, 1], opt = {}) {
    const k = kit[name]; if (!k) return;
    const vc = new Float32Array(k.sl.length * 3);
    const cache = {};
    for (let i = 0; i < k.sl.length; i++) {
      const s = k.sl[i]; let c = cache[s];
      if (!c) { _c.set(cols[s] || '#ff00ff').convertSRGBToLinear(); c = cache[s] = [_c.r, _c.g, _c.b]; }
      vc[i * 3] = c[0]; vc[i * 3 + 1] = c[1]; vc[i * 3 + 2] = c[2];
    }
    _m.compose(_vt.set(...pos), _q.identity(), _vs.set(...scl));
    list.push({ g: k.geo.clone().applyMatrix4(_m), col: '#ffffff', vc, flat: !!opt.flat, noLine: !!opt.noLine, lineMul: opt.lineMul || 1 });
    if (k.ink) {
      const iv = new Float32Array(k.ink.sl.length * 3);
      for (let i = 0; i < k.ink.sl.length; i++) { _c.set(cols[k.ink.sl[i]] || '#24160f').convertSRGBToLinear(); iv[i * 3] = _c.r; iv[i * 3 + 1] = _c.g; iv[i * 3 + 2] = _c.b; }
      list.push({ g: k.ink.geo.clone().applyMatrix4(_m), col: '#ffffff', vc: iv, flat: true, noLine: true });
    }
  }
  const lum = h => { _c.set(h); return 0.3 * _c.r + 0.59 * _c.g + 0.11 * _c.b; };
  // painted-in shadow tone: the same tinted shadow the cel shading uses, applied to a colour once
  const shade = h => { _c.set(h); _c.r *= 0.7; _c.g *= 0.62; _c.b *= 0.82; return '#' + _c.getHexString(); };
  const BROW_TILT = { dot: 0.06, sharp: 0.36, droop: -0.14, sleepy: 0.0 }; // brows follow the eye type unless a player sets their own
  const LINE = 0.026; // outline width in figure units (≈1.5 px on the broadcast camera)
  function buildToonFigure(p) {
    const lk = p.look || {}, tc = teamCols[p.team], gk = p.role === 'GK', acc = lk.acc || [];
    const skin = lk.skin || '#f0c49e', shirt = gk ? tc.gk : tc.shirt, boot = lk.boots || '#111';
    const cols = {
      shirt, trim: gk ? '#1b1b1f' : '#f4f6fa', shorts: tc.shorts, sock: tc.socks, sockband: shirt,
      boot, sole: lum(boot) > 0.55 ? '#2a2a2e' : '#f4f6fa', skin, hair: lk.hairCol || '#1b1410',
      eyewhite: '#fdf9f0', iris: lk.eyeCol || '#2a1a10', hl: '#ffffff', mouth: '#8a3b33',
      acc: lk.accCol || '#ffffff', dark: '#222226', gold: '#ffd23d', lash: '#1c1647',
      pupil: '#' + new THREE.Color(lk.eyeCol || '#2a1a10').multiplyScalar(0.45).getHexString(),
      skinshade: shade(skin), shirtshade: shade(shirt), hairshade: shade(lk.hairCol || '#1b1410'),
      ink: '#1c1647', hairink: '#' + new THREE.Color(lk.hairCol || '#1b1410').multiplyScalar(0.5).getHexString(),
      cheek: '#' + new THREE.Color(skin).lerp(new THREE.Color('#ff6f6f'), 0.35).getHexString(),
    };
    const hgt = 1 + ((lk.height || 1) - 1) * 1.6, bld = 1 + ((lk.build || 1) - 1) * 1.8, sho = 1 + ((lk.shoulders || 1) - 1) * 1.5;
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const hips = new THREE.Group(); hips.position.y = HIPY; body.add(hips);
    const HP = []; kitPart(HP, 'hips', cols); hips.add(merge(HP, LINE));
    const chest = new THREE.Group(); chest.position.y = 0.08; hips.add(chest);
    const C = []; kitPart(C, 'torso', cols, [0, 0, 0], [sho, 1, 1]);
    // head: authored around its centre at radius ≈ 0.14, scaled up as one block
    const f = HEADF * (lk.head || 1), hp = [0, HEADY, 0], hs = [f, f, f];
    kitPart(C, 'head', cols, hp, hs, { flat: true, lineMul: 1.15 }); const eyes = lk.eyes && kit['face_' + lk.eyes] ? 'face_' + lk.eyes : 'face';
    kitPart(C, eyes, cols, hp, hs, { flat: true, noLine: true });
    if (lk.hair && lk.hair !== 'bald') kitPart(C, 'hair_' + lk.hair, cols, hp, hs, { flat: true, lineMul: 1.15 });
    for (const a of ['headband', 'bandana', 'goggles', 'beard']) if (acc.includes(a)) kitPart(C, 'acc_' + a, cols, hp, hs);
    const Mh = new THREE.Matrix4().makeTranslation(...hp).multiply(new THREE.Matrix4().makeScale(f, f, f));
    for (const sx of [-1, 1]) {  // brows stay procedural so each player keeps their own tilt and weight
      const B = []; part(B, G_box, '#1c1647', [sx * 0.054, 0.074, 0.115], [0, 0, sx * -(lk.browTilt ?? BROW_TILT[lk.eyes] ?? 0.18)], [0.05, 0.011 * (lk.brow || 1) * (lk.eyes === 'dot' ? 0.75 : 1), 0.016]);
      B[0].g.applyMatrix4(Mh); B[0].flat = true; B[0].noLine = true; C.push(B[0]);
    }
    chest.add(merge(C, LINE));
    root.userData.head = { obj: chest, y: HEADY, r: 0.14 * f };   // for the special-move cut-in portrait
    const num = new THREE.Mesh(G_num, new THREE.MeshBasicMaterial({ map: numberTex(p.num, gk ? '#111' : '#fff'), transparent: true }));
    num.position.set(0, 0.22, -0.18); num.rotation.y = Math.PI; chest.add(num);
    const limbs = {};
    for (const side of [-1, 1]) {
      const th = new THREE.Group(); th.position.set(side * 0.12, -0.06, 0); hips.add(th);
      const T = []; kitPart(T, 'thigh', cols); th.add(merge(T, LINE));
      const sh = new THREE.Group(); sh.position.y = -0.24; th.add(sh);
      const S = []; kitPart(S, 'shin', cols); sh.add(merge(S, LINE));
      const ar = new THREE.Group(); ar.position.set(side * 0.31 * sho, 0.38, 0); chest.add(ar);
      const A = [];
      kitPart(A, gk || acc.includes('longsleeve') ? 'arm_long' : 'arm_short', cols);
      kitPart(A, gk ? 'glove' : 'hand', gk ? { ...cols, acc: lk.accCol || tc.socks } : cols);
      if (acc.includes('wrist')) kitPart(A, 'acc_wrist', cols);
      if (acc.includes('captain') && side < 0) kitPart(A, 'acc_captain', cols);
      ar.add(merge(A, LINE));
      limbs[side < 0 ? 'L' : 'R'] = { th, sh, ar };
    }
    root.scale.set(1.15 * bld, 1.15 * hgt, 1.15 * bld);
    scene.add(root);
    return { root, body, hips, chest, limbs, p, yaw: 0, kickPh: 0 };
  }
  function buildFigure(p) {
    if (kitReady) return buildToonFigure(p);
    const lk = p.look || {}, tc = teamCols[p.team];
    const shirt = p.role === 'GK' ? tc.gk : tc.shirt;
    const skin = lk.skin || '#f0c49e', acc = lk.acc || [];
    // exaggerate build differences: chibi silhouettes read by size first
    const hgt = 1 + ((lk.height || 1) - 1) * 1.6, bld = 1 + ((lk.build || 1) - 1) * 1.8, sho = 1 + ((lk.shoulders || 1) - 1) * 1.5;
    const root = new THREE.Group();
    const body = new THREE.Group(); root.add(body);
    const hips = new THREE.Group(); hips.position.y = HIPY; body.add(hips);
    const HP = [];
    if (!partModel(HP, `Body_Shorts_${p.team ? 'B' : 'A'}`, '#ffffff', [0.5 * bld ** 0.3, 0.3, 0.33], [0, -0.04, 0])) part(HP, G_hips, tc.shorts);
    hips.add(merge(HP));
    const chest = new THREE.Group(); chest.position.y = 0.08; hips.add(chest);
    const C = [];
    const jersey = `Body_Jersey_${p.role === 'GK' ? 'GK' : ''}${p.team ? 'B' : 'A'}`;
    if (!partModel(C, jersey, '#ffffff', [0.78 * sho, 0.5, 0.37], [0, 0.21, 0])) {
      part(C, G_torso, shirt, [0, 0.22, 0], [0, 0, 0], [sho, 1, 1]);
      part(C, G_box, tc.socks, [0, 0.42, 0.07], [0.15, 0, 0], [0.26, 0.04, 0.18]); // collar
    }
    if (acc.includes('captain')) part(C, G_box, '#ffd23d', [0.12, 0.3, 0.165], [0, 0, 0], [0.1, 0.05, 0.01]);
    // head + face + hair are authored at the old 1:1 head (centre y 0.74, r 0.14) then scaled up as one block
    const Hd = [], hs = 1, modelHead = headFor(lk);
    if (!modelHead) {
    part(Hd, G_head, skin, [0, 0.74, 0]);
    for (const sx of [-1, 1]) {
      part(Hd, G_sph, '#f4f6fa', [sx * 0.05, 0.738, 0.126], [0, 0, 0], [0.026, 0.032, 0.012]);
      part(Hd, G_sph, lk.eyeCol || '#16110d', [sx * 0.047, 0.735, 0.133], [0, 0, 0], [0.017, 0.025, 0.008]);
      part(Hd, G_sph, '#ffffff', [sx * 0.041, 0.746, 0.14], [0, 0, 0], [0.006, 0.007, 0.003]); // catch light
      part(Hd, G_box, lk.hairCol || '#222', [sx * 0.052, 0.79, 0.127], [0, 0, sx * -(lk.browTilt ?? 0.18)], [0.058, 0.014 * (lk.brow || 1), 0.012]);
    }
    part(Hd, G_box, '#7a3a30', [0, 0.69, 0.131], [0, 0, 0], [0.04, 0.01, 0.01]);
    part(Hd, G_sph, skin, [0, 0.715, 0.135], [0, 0, 0], [0.012, 0.012, 0.012]); // nose dot
    hair(Hd, lk.hair, lk.hairCol || '#1b1410', hs);
    if (acc.includes('headband')) part(Hd, G_torus, lk.accCol || '#ffffff', [0, 0.8, -0.005], [Math.PI / 2 - 0.25, 0, 0]);
    if (acc.includes('bandana')) { part(Hd, G_cap, lk.accCol || '#ffffff', [0, 0.755, 0], [-0.5, 0, 0], [1.04, 1.04, 1.04]); part(Hd, G_box, lk.accCol || '#ffffff', [0, 0.72, -0.17], [0.5, 0, 0], [0.05, 0.12, 0.02]); }
    if (acc.includes('goggles')) { part(Hd, G_box, lk.accCol || '#5ab9fc', [0, 0.8, 0.12], [-0.35, 0, 0], [0.24, 0.05, 0.03]); part(Hd, G_torus, '#222', [0, 0.79, -0.005], [Math.PI / 2 - 0.35, 0, 0], [0.98, 0.98, 0.6]); }
    if (acc.includes('beard')) part(Hd, G_box, lk.hairCol || '#222', [0, 0.655, 0.09], [0.25, 0, 0], [0.16, 0.06, 0.06]);
    const f = HEADF * (lk.head || 1), Mh = new THREE.Matrix4().makeTranslation(0, HEADY, 0).multiply(new THREE.Matrix4().makeScale(f, f, f)).multiply(new THREE.Matrix4().makeTranslation(0, -0.74, 0));
    for (const it of Hd) { it.g.applyMatrix4(Mh); C.push(it); }
    } else part(C, G_box, skin, [0, 0.47, 0], [0, 0, 0], [0.16, 0.12, 0.16]); // neck under the model head
    chest.add(merge(C));
    if (modelHead) chest.add(modelHead);
    const num = new THREE.Mesh(G_num, new THREE.MeshBasicMaterial({ map: numberTex(p.num, p.role === 'GK' ? '#111' : '#fff'), transparent: true }));
    num.position.set(0, 0.22, hasBody(jersey) ? -0.192 : -0.165); num.rotation.y = Math.PI; chest.add(num);
    const limbs = {};
    const boot = lk.boots || '#111';
    for (const side of [-1, 1]) {
      const th = new THREE.Group(); th.position.set(side * 0.12, -0.06, 0); hips.add(th);
      const T = []; part(T, G_thigh, tc.shorts); th.add(merge(T));
      const sh = new THREE.Group(); sh.position.y = -0.24; th.add(sh);
      const S = []; part(S, G_shin, tc.socks);
      if (!partModel(S, 'Body_Boot', boot, [0.17, 0.13, 0.32], [0, -0.25, 0.05])) part(S, G_boot, boot);
      sh.add(merge(S));
      const ar = new THREE.Group(); ar.position.set(side * 0.31 * sho, 0.38, 0); chest.add(ar);
      const A = [];
      const long = p.role === 'GK' || acc.includes('longsleeve');
      part(A, G_arm, long ? shirt : skin);
      if (!long) part(A, G_sleeve, shirt);
      if (p.role === 'GK') { if (!partModel(A, 'Body_Glove', lk.accCol || tc.socks, [0.2, 0.24, 0.12], [0, -0.31, 0])) part(A, G_glove, lk.accCol || tc.socks, [0, -0.29, 0]); }
      else if (!partModel(A, 'Body_Hand', skin, [0.17, 0.17, 0.16], [0, -0.29, 0])) part(A, G_hand, skin, [0, -0.29, 0]);
      if (acc.includes('wrist')) part(A, G_band, lk.accCol || '#ffffff', [0, -0.22, 0]);
      if (acc.includes('captain') && side < 0) part(A, G_band, '#ffd23d', [0, -0.06, 0], [0, 0, 0], [1.3, 1.2, 1.3]);
      ar.add(merge(A));
      limbs[side < 0 ? 'L' : 'R'] = { th, sh, ar };
    }
    root.scale.set(1.15 * bld, 1.15 * hgt, 1.15 * bld);
    scene.add(root);
    return { root, body, hips, chest, limbs, p, yaw: 0, kickPh: 0 };
  }
  let figs = new Map(); const _cv = new THREE.Vector3();
  let builtHeads = 0;
  function syncFigures(players) {
    if (builtHeads !== headsVersion) { builtHeads = headsVersion; for (const [, f] of figs) scene.remove(f.root); figs.clear(); }
    const alive = new Set(players);
    for (const [p, f] of figs) if (!alive.has(p)) { scene.remove(f.root); figs.delete(p); }
    for (const p of players) if (!figs.has(p)) { const f = buildFigure(p); figShadow(f); figs.set(p, f); }
  }
  const STEP_POSE = 1 / 12;
  const KICK_SWING = { pass: [-0.5, 0.8, 0.24], shot: [-1.15, 1.55, 0.3], loft: [-0.85, 1.75, 0.3], special: [-1.4, 2.0, 0.34] };
  const ease = t => t * t * (3 - 2 * t), clamp01 = t => Math.max(0, Math.min(1, t));
  function poseFigure(f, p, dt, view) {
    const jz = p.jumpT > 0 ? Math.sin(Math.PI * (1 - p.jumpT / 0.8)) * 1.6 : 0;
    f.root.position.copy(W3(p.x, p.y, jz));
    const tgt = Math.atan2(p.fx, p.fy);
    let d = tgt - f.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    f.yaw += d * Math.min(1, dt * 14);
    f.root.rotation.y = f.yaw;
    // limited animation (2.5D anime): limbs hold each pose for 1/12 s ("on twos"); travel and turning stay smooth
    if (STEP_POSE) {
      f.hold = (f.hold ?? 1) + dt;
      if (f.hold < STEP_POSE && p._kickId === f.lastKickSeen) return; // a new kick starts at once
      dt = f.hold; f.hold = 0; f.lastKickSeen = p._kickId;
    }
    const spd = Math.hypot(p.vx, p.vy), s01 = Math.min(1, spd / 7);
    const ph = p.anim * 1.25;
    const L = f.limbs.L, R = f.limbs.R;
    // run cycle
    const A = 0.15 + 0.75 * s01;
    let lt = Math.sin(ph) * A, rt = -Math.sin(ph) * A;
    let lk = Math.max(0, -Math.cos(ph)) * 1.2 * s01 + 0.08, rk = Math.max(0, Math.cos(ph)) * 1.2 * s01 + 0.08;
    // kick swing on the right leg
    if (p._kickId && f.lastKick !== p._kickId) { f.kickPh = 0.0001; f.lastKick = p._kickId; f.kickKind = p._kickKind || 'pass'; }
    if (f.kickPh > 0) {
      const KS = KICK_SWING[f.kickKind] || KICK_SWING.pass;   // [back-swing, follow-through, seconds]
      f.kickPh += dt / KS[2];
      const k = f.kickPh;
      rt = k < 0.35 ? lerp(0, KS[0], k / 0.35) : k < 1 ? lerp(KS[0], KS[1], (k - 0.35) / 0.65) : KS[1];
      rk = k < 0.35 ? 1.3 : lerp(1.3, 0.1, Math.min(1, (k - 0.35) / 0.4));
      if (k >= 1.2) f.kickPh = 0;
    }
    L.th.rotation.x = -lt; R.th.rotation.x = -rt;
    L.sh.rotation.x = lk; R.sh.rotation.x = rk;
    L.ar.rotation.x = rt * 0.9; R.ar.rotation.x = lt * 0.9;
    L.ar.rotation.z = -0.12; R.ar.rotation.z = 0.12;
    f.chest.rotation.set(0.06 + s01 * 0.22, 0, 0); L.th.rotation.z = R.th.rotation.z = 0;
    f.hips.position.y = HIPY - Math.abs(Math.sin(ph)) * 0.05 * s01;
    f.body.rotation.set(0, 0, 0); f.body.position.set(0, 0, 0);
    // special poses
    if (p.role === 'GK' && p.dive > 0) {
      const k = Math.min(1, (0.45 - p.dive) / 0.15 + 0.3);
      const side = (p.diveDir || 1);
      // dive sideways in pitch-y; convert to local roll using facing
      // tilt toward pitch +/-y: local X axis in world is (cos yaw, 0, -sin yaw)
      const dot = -Math.sin(f.yaw) * side;
      f.body.rotation.z = -(Math.sign(dot) || 1) * 1.25 * k;
      f.body.position.y = 0.35 * Math.sin(Math.PI * k);
      L.ar.rotation.z = -2.6 * k; R.ar.rotation.z = 2.6 * k; L.ar.rotation.x = R.ar.rotation.x = 0;
    } else if (p.slide > 0 || p.lyT > 0) {
      f.body.rotation.x = -1.25; f.body.position.y = 0.15;
      L.th.rotation.x = 1.4; R.th.rotation.x = 1.1; L.sh.rotation.x = 0.1; R.sh.rotation.x = 0.4;
      L.ar.rotation.x = -0.8; R.ar.rotation.x = -0.3;
    } else if (p.stun > 0) {
      f.chest.rotation.x = -0.25 + Math.sin(view.time * 30) * 0.05;
      L.ar.rotation.z = -0.9; R.ar.rotation.z = 0.9;
    } else if (p.jumpT > 0) {
      L.th.rotation.x = -0.9; R.th.rotation.x = 0.4; L.sh.rotation.x = 1.4; R.sh.rotation.x = 1.0;
      L.ar.rotation.z = -1.8; R.ar.rotation.z = 1.8;
    } else if (spd < 0.4 && p.role === 'GK') {
      L.ar.rotation.z = -0.5; R.ar.rotation.z = 0.5; L.ar.rotation.x = R.ar.rotation.x = -0.4;
      L.th.rotation.z = 0.12; R.th.rotation.z = -0.12; L.sh.rotation.x = R.sh.rotation.x = 0.4;
      f.chest.rotation.x = 0.35;
    } else { L.th.rotation.z = R.th.rotation.z = 0; }
    if (!(p.slide > 0 || p.lyT > 0 || (p.role === 'GK' && p.dive > 0) || p.stun > 0)) extraMotion(f, p, view, L, R);
  }
  // kick follow-through details, receiving the ball, special wind-up / finish poses, goal celebrations
  function extraMotion(f, p, view, L, R) {
    const T = view.time || time;
    if (f.kickPh > 0 && f.kickPh < 1.2) {
      const k = f.kickPh, sw = k < 0.35 ? k / 0.35 : 1 - clamp01((k - 0.35) / 0.85);
      if (f.kickKind === 'pass') { R.th.rotation.z = -0.45 * sw; f.chest.rotation.y = -0.25 * sw; }           // side-foot
      else {
        const big = f.kickKind === 'special' ? 1.4 : f.kickKind === 'shot' ? 1 : 0.8;
        f.chest.rotation.x = k < 0.35 ? -0.2 * big * sw : 0.25 * big * sw;                                      // lean back, then over the ball
        L.ar.rotation.z = -0.4 - 0.9 * big * sw; R.ar.rotation.z = 0.3 + 0.5 * big * sw; R.ar.rotation.x = 0.7 * sw;
      }
    }
    if (p._trapT > 0 && p._trap) {
      const d = p._trap === 'foot' ? 0.22 : 0.34, k = 1 - p._trapT / d, s = Math.sin(Math.PI * clamp01(k));
      if (p._trap === 'foot') { R.th.rotation.x = -0.55 * s; R.sh.rotation.x = 0.5 * s; L.ar.rotation.z = -0.5 * s; R.ar.rotation.z = 0.5 * s; }
      else if (p._trap === 'thigh') { R.th.rotation.x = -1.3 * s; R.sh.rotation.x = 1.4 * s; L.ar.rotation.z = -0.7 * s; R.ar.rotation.z = 0.7 * s; }
      else if (p._trap === 'chest') { f.chest.rotation.x = -0.4 * s; L.ar.rotation.z = -0.9 * s; R.ar.rotation.z = 0.9 * s; L.ar.rotation.x = R.ar.rotation.x = 0.5 * s; }
      else if (p._trap === 'head') { f.body.position.y = 0.3 * s; f.chest.rotation.x = k < 0.45 ? -0.35 : 0.45 * s; L.ar.rotation.z = -1.0; R.ar.rotation.z = 1.0; L.th.rotation.x = -0.5 * s; L.sh.rotation.x = 1.0 * s; }
    }
    const sp = view.special;
    if (view.state === 'special' && sp && sp.p === p) {
      const k = sp.t / sp.dur, kind = sp.kind, st = sp.tech && sp.tech.style;
      if (kind === 'shot') {
        const c = ease(clamp01(k / 0.5));
        f.hips.position.y = HIPY - 0.14 * c; f.chest.rotation.x = 0.4 * c; f.body.rotation.y = -0.6 * c;      // crouch and coil
        L.th.rotation.x = -0.45 * c; R.th.rotation.x = 0.35 * c; L.sh.rotation.x = R.sh.rotation.x = 0.9 * c;
        L.ar.rotation.z = -0.5 - 0.9 * c; R.ar.rotation.z = 0.5 + 0.9 * c; L.ar.rotation.x = R.ar.rotation.x = 0.6 * c;
        if (k > 0.5 && st !== 'straight') {                                                                  // leap (and spin for curves)
          const q = clamp01((k - 0.5) / 0.38), h = (st === 'drop' ? 2.3 : 1.5) * Math.sin(Math.PI * Math.min(1, q * 0.9 + 0.1));
          f.body.position.y = h; f.hips.position.y = HIPY; f.chest.rotation.x = st === 'drop' ? -0.6 * q : 0.1;
          f.body.rotation.y = st === 'curve' ? -0.6 + q * Math.PI * 2 : 0; L.th.rotation.x = R.th.rotation.x = -0.6; L.sh.rotation.x = R.sh.rotation.x = 1.6;
          L.ar.rotation.z = -2.4; R.ar.rotation.z = 2.4;
        } else if (k > 0.5) {                                                                                 // straight: drive the leg back
          const q = ease(clamp01((k - 0.5) / 0.4)); R.th.rotation.x = 0.35 + 0.9 * q; R.sh.rotation.x = 0.9 + 0.6 * q;
          f.chest.rotation.x = 0.4 - 0.55 * q; L.ar.rotation.x = -1.2 * q; L.ar.rotation.z = -1.4 + 0.6 * q;
        }
        if (k > 0.86) { R.th.rotation.x = 1.1; R.sh.rotation.x = 1.4; }                                     // wind-up just before the kick
      } else if (kind === 'drib') {
        const c = ease(clamp01(k / 0.4));
        f.hips.position.y = HIPY - 0.12 * c; f.chest.rotation.x = 0.55 * c; L.ar.rotation.x = R.ar.rotation.x = 1.2 * c; L.ar.rotation.z = -0.5 * c; R.ar.rotation.z = 0.5 * c;
        L.th.rotation.x = -0.5 * c; R.th.rotation.x = 0.5 * c; L.sh.rotation.x = R.sh.rotation.x = 0.8 * c;
      } else if (kind === 'block') {
        const c = ease(clamp01(k / 0.4));
        f.hips.position.y = HIPY - 0.1 * c; L.th.rotation.z = 0.3 * c; R.th.rotation.z = -0.3 * c; L.sh.rotation.x = R.sh.rotation.x = 0.5 * c;
        L.ar.rotation.x = R.ar.rotation.x = -1.4 * c; L.ar.rotation.z = 0.7 * c; R.ar.rotation.z = -0.7 * c; f.chest.rotation.x = 0.2 * c;   // arms crossed guard
      } else {
        const c = ease(clamp01(k / 0.4)); R.ar.rotation.x = -1.7 * c; R.ar.rotation.z = 0.2; f.chest.rotation.y = -0.3 * c;  // pass: point at the target
      }
      return;
    }
    if (p._finT > 0) {                                                                                       // finishing pose, held
      const st = p._finStyle, s = clamp01(p._finT / 0.25);
      if (st === 'straight' || st === 'curve' || st === 'drop') {
        R.th.rotation.x = -1.75 * s; R.sh.rotation.x = 0.1; L.ar.rotation.x = -1.5 * s; L.ar.rotation.z = -0.3; R.ar.rotation.z = 1.1 * s; f.chest.rotation.x = -0.2 * s;
      } else if (st === 'block') { L.ar.rotation.z = -0.5 * s; R.ar.rotation.z = 0.5 * s; L.ar.rotation.x = R.ar.rotation.x = -0.8 * s; f.chest.rotation.x = 0.25 * s; }
      else if (st === 'pass') { R.ar.rotation.x = -1.6 * s; }
    }
    if (p.celeb) {
      const c = p.celeb, t = c.t, ty = c.type;
      if (ty === 'arms') { L.ar.rotation.z = -2.7; R.ar.rotation.z = 2.7; L.ar.rotation.x = R.ar.rotation.x = 0; }
      else if (ty === 'plane') { L.ar.rotation.z = -1.5; R.ar.rotation.z = 1.5; L.ar.rotation.x = R.ar.rotation.x = 0; f.body.rotation.z = Math.sin(t * 3) * 0.35; }
      else if (ty === 'jump') { const j = Math.abs(Math.sin(t * 6.5)); f.body.position.y = 0.7 * j; R.ar.rotation.z = 1.2 + 1.7 * j; L.ar.rotation.z = -0.5; L.sh.rotation.x = R.sh.rotation.x = 0.9 * (1 - j); }
      else if (ty === 'point') { const q = ease(clamp01(t / 0.4)); R.ar.rotation.z = 2.9 * q; L.ar.rotation.z = -0.3; f.chest.rotation.x = -0.3 * q; L.ar.rotation.x = R.ar.rotation.x = 0; }
      else if (ty === 'slide') {
        if (t < 0.9) { L.ar.rotation.z = -1.4; R.ar.rotation.z = 1.4; }
        else {                                                                                               // knee slide, leaning back
          f.hips.position.y = HIPY - 0.33; f.body.rotation.x = 0; f.chest.rotation.x = -0.45;
          L.th.rotation.x = R.th.rotation.x = -0.25; L.sh.rotation.x = R.sh.rotation.x = 2.1; L.ar.rotation.z = -2.3; R.ar.rotation.z = 2.3; L.ar.rotation.x = R.ar.rotation.x = 0;
        }
      }
    } else if (p.cheer && Math.hypot(p.vx, p.vy) < 1.2) {
      const j = Math.abs(Math.sin(T * 7 + p.i)); f.body.position.y = 0.45 * j; L.ar.rotation.z = -2.5 * j - 0.3; R.ar.rotation.z = 2.5 * j + 0.3;
    } else if (p.slump && Math.hypot(p.vx, p.vy) < 1.5) {
      f.chest.rotation.x = 0.85; L.ar.rotation.x = R.ar.rotation.x = -0.75; L.ar.rotation.z = 0.15; R.ar.rotation.z = -0.15; L.sh.rotation.x = R.sh.rotation.x = 0.35; f.hips.position.y = HIPY - 0.05;
    }
  }
  const lerp = (a, b, t) => a + (b - a) * t;

  // controlled-player marker
  const ringMat = new THREE.MeshBasicMaterial({ color: TEAM[0].lite, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false });
  const ctrlRing = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 40), ringMat);
  ctrlRing.rotation.x = -Math.PI / 2; ctrlRing.renderOrder = 2; scene.add(ctrlRing);
  const ctrlArrow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.38, 3), ringMat);
  ctrlArrow.rotation.x = Math.PI; scene.add(ctrlArrow);

  // ---------- ball ----------
  const ballTex = (() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const g = c.getContext('2d'); g.fillStyle = '#f7f7f7'; g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#1a1a1a';
    for (let i = 0; i < 12; i++) {
      const x = (i % 6) * 43 + (i < 6 ? 0 : 21), y = i < 6 ? 36 : 92;
      g.beginPath(); for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 - Math.PI / 2; g.lineTo(x + Math.cos(a) * 13, y + Math.sin(a) * 13); } g.fill();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const BR = 0.2;
  const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BR, 20, 14), new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.45 }));
  ballMesh.castShadow = true; scene.add(ballMesh);
  // Spellcast3D ball replaces the procedural sphere once it loads (shadow stays on the sphere proxy)
  gltf.load('./assets/models/Ball.json', g => {
    const sc = g.scene, box = new THREE.Box3().setFromObject(sc), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    sc.position.sub(c); const hold = new THREE.Group(); hold.add(sc); hold.scale.setScalar(BR * 2 / Math.max(size.x, size.y, size.z));
    ballMesh.add(hold); ballMesh.material.colorWrite = false; ballMesh.material.depthWrite = false;
  }, undefined, () => {});
  const ballGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  ballGlow.visible = false; scene.add(ballGlow);
  const ballLight = new THREE.PointLight('#ffffff', 0, 14, 1.6); scene.add(ballLight);

  // ---------- particles (sim particles + trail) ----------
  const MAXP = 1600;
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 3), pSize = new Float32Array(MAXP);
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  pGeo.setAttribute('size', new THREE.BufferAttribute(pSize, 1));
  const pMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: glowTex }, scale: { value: 600 } },
    vertexShader: `attribute float size; attribute vec3 color; varying vec3 vC;
      uniform float scale;
      void main(){ vC=color; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=max(1.0,size*scale/max(1.0,-mv.z)); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform sampler2D map; varying vec3 vC;
      void main(){ vec4 t=texture2D(map,gl_PointCoord); gl_FragColor=vec4(vC*t.a*1.6,t.a); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(pGeo, pMat); points.frustumCulled = false; scene.add(points);
  const colCache = new Map();
  const toCol = s => { let c = colCache.get(s); if (!c) { c = new THREE.Color(s); colCache.set(s, c); } return c; };

  // waves (rings) and walls
  const ringPool = [], wallPool = [], ghostPool = [];
  function getRing(i) {
    if (!ringPool[i]) {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
      m.rotation.x = -Math.PI / 2; scene.add(m); ringPool[i] = m;
    }
    return ringPool[i];
  }
  function getWall(i) {
    if (!wallPool[i]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: '#fff', transparent: true }));
      m.add(e); m.userData.edge = e; scene.add(m); wallPool[i] = m;
    }
    return wallPool[i];
  }
  const ghostMat = new THREE.MeshBasicMaterial({ color: '#c9a6ff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const G_ghost = new THREE.CapsuleGeometry(0.24, 1.2, 4, 8); G_ghost.translate(0, 0.85, 0);
  function getGhost(i) {
    if (!ghostPool[i]) { const m = new THREE.Mesh(G_ghost, ghostMat.clone()); scene.add(m); ghostPool[i] = m; }
    return ghostPool[i];
  }

  // aura pillar for techniques: vertical streaks that fade toward the top
  const auraTex = (() => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 256;
    const g = c.getContext('2d');
    for (let i = 0; i < 70; i++) {
      const x = Math.random() * 128, w = 1 + Math.random() * 5, h = 80 + Math.random() * 176;
      const gr = g.createLinearGradient(0, 256, 0, 256 - h);
      gr.addColorStop(0, `rgba(255,255,255,${0.25 + Math.random() * 0.5})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(x, 256 - h, w, h);
    }
    const fade = g.createLinearGradient(0, 256, 0, 0); fade.addColorStop(0, 'rgba(255,255,255,0.12)'); fade.addColorStop(0.4, 'rgba(255,255,255,0.02)'); fade.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = fade; g.fillRect(0, 0, 128, 256);
    const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.repeat.x = 3; return t;
  })();
  const auraMat = new THREE.MeshBasicMaterial({ map: auraTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false });
  const aura = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.6, 7, 32, 1, true), auraMat); aura._glowTagged = true;
  aura.visible = false; scene.add(aura);
  const aura2 = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.0, 9, 24, 1, true), auraMat.clone()); aura2._glowTagged = true;
  aura2.visible = false; scene.add(aura2);

  // aim helpers
  const aimMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
  const aimRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.6, 32), aimMat); aimRing.rotation.x = -Math.PI / 2; aimRing.renderOrder = 3; scene.add(aimRing);
  const aimDot = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), aimMat); aimDot.rotation.x = -Math.PI / 2; scene.add(aimDot);
  const recvRing = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.85, 32), aimMat.clone()); recvRing.rotation.x = -Math.PI / 2; scene.add(recvRing);
  const aimLineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const aimLine = new THREE.Line(aimLineGeo, new THREE.LineBasicMaterial({ color: '#ffd23d', transparent: true, opacity: 0.6 }));
  scene.add(aimLine);
  const shotTarget = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 24), new THREE.MeshBasicMaterial({ color: '#ffd23d', side: THREE.DoubleSide, toneMapped: false }));
  shotTarget.rotation.y = Math.PI / 2; scene.add(shotTarget);

  // ---------- hit marks (Sakurai 130: loud, dark+light, short-lived, from the contact point) ----------
  const hitTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.translate(64, 64);
    const star = (r0, r1, n, fill) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const r = i % 2 ? r1 : r0, a = i / (n * 2) * Math.PI * 2; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fillStyle = fill; g.fill(); };
    star(62, 26, 8, 'rgba(0,0,0,0.55)'); star(54, 20, 8, '#ffffff'); star(30, 12, 8, 'rgba(255,255,255,1)');
    return new THREE.CanvasTexture(c);
  })();
  const hits = [];
  function hitmark(x, y, z, col, size) {
    let h = hits.find(q => q.t <= 0);
    if (!h) { h = { s: new THREE.Sprite(new THREE.SpriteMaterial({ map: hitTex, transparent: true, depthWrite: false, depthTest: false, fog: false })), t: 0 }; h.s.renderOrder = 5; scene.add(h.s); hits.push(h); }
    h.s.position.copy(W3(x, y, z)); h.s.material.color.set(col || '#ffffff'); h.size = size || 1.6; h.t = h.max = 0.2; h.rot = Math.random() * 6.28; h.s.visible = true;
  }
  function netBulge(side) { if (nets[side]) nets[side].t = 0.6; }
  function updateHitsNets(dt) {
    for (const h of hits) {
      if (h.t <= 0) { h.s.visible = false; continue; }
      h.t -= dt; const k = 1 - Math.max(0, h.t) / h.max;
      const sc = h.size * (0.6 + Math.sin(Math.min(1, k * 1.6) * Math.PI / 2) * 0.8);
      h.s.scale.set(sc, sc, 1); h.s.material.rotation = h.rot + k * 0.6; h.s.material.opacity = k < 0.6 ? 1 : (1 - k) / 0.4;
    }
    for (const n of nets) {
      if (!n) continue;
      n.t = Math.max(0, n.t - dt);
      const s = 1 + Math.sin(n.t / 0.6 * Math.PI) * 0.35 * (n.t > 0 ? 1 : 0);
      n.obj.scale.x = s; n.obj.position.x = n.x0 * (1 - s);
    }
  }

  // ---------- GameFX Pack sprite-sheet effects (CC0, sheets halved to 128 px cells) ----------
  const FXDEF = {
    hit_orange: { frames: 16, rows: 2, add: true }, hit_blue: { frames: 16, rows: 2, add: true },
    charge_blue: { frames: 24, rows: 3, add: true, loop: true }, charge_orange: { frames: 24, rows: 3, add: true, loop: true }, charge_purple: { frames: 24, rows: 3, add: true, loop: true },
    shockwave_blue: { frames: 16, rows: 2, add: true }, shockwave_orange: { frames: 16, rows: 2, add: true },
    stun_loop: { frames: 24, rows: 3, add: true, loop: true },
    fireball: { frames: 16, rows: 2, add: true, loop: true }, fireball_blue: { frames: 16, rows: 2, add: true, loop: true },
    dust_landing: { frames: 24, rows: 3, add: false }, smoke: { frames: 24, rows: 3, add: false },
    barrier_cyan: { frames: 32, rows: 4, add: true, loop: true },
    explosion: { frames: 24, rows: 3, add: false }, confetti: { frames: 32, rows: 4, add: false },
    magic_circle_gold: { frames: 32, rows: 4, add: true, loop: true, floor: true },
  };
  const fxTex = {}, texLoader = new THREE.TextureLoader();
  for (const id in FXDEF) texLoader.load(`./assets/fx/${id}.png`, t => { t.colorSpace = THREE.SRGBColorSpace; fxTex[id] = t; });
  const fxLive = [];
  const G_floor = new THREE.PlaneGeometry(1, 1); G_floor.rotateX(-Math.PI / 2);
  // spawn: id, pitch position, size in metres; opts: follow(() => {x,y,z}), dur (s, for loops), rot (fn returning screen angle), anchor ('center'|'ground')
  function fx(id, x, y, z, size, opts = {}) {
    const d = FXDEF[id]; if (!d || !fxTex[id]) return null; // sheet not loaded yet
    const tex = fxTex[id].clone(); tex.needsUpdate = true;
    tex.repeat.set(1 / 8, 1 / d.rows);
    const blending = d.add ? THREE.AdditiveBlending : THREE.NormalBlending;
    let obj;
    if (d.floor) {
      obj = new THREE.Mesh(G_floor, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending, toneMapped: false, fog: false })); obj._glowTagged = true;   // painted glows: no extra bloom
      obj.scale.set(size, 1, size);
    } else {
      obj = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending, toneMapped: false, fog: false })); obj._glowTagged = true;
      obj.scale.set(size, size, 1); obj.center.set(0.5, opts.anchor === 'ground' ? 0.2 : 0.5);
    }
    obj.renderOrder = 4; scene.add(obj);
    const h = { id, d, tex, obj, t: 0, x, y, z, opts, dead: false, stop() { this.dead = true; } };
    fxLive.push(h); placeFx(h); return h;
  }
  function placeFx(h) {
    const p = h.opts.follow ? h.opts.follow() : h;
    if (!p) { h.dead = true; return; }
    h.obj.position.copy(W3(p.x, p.y, (p.z ?? h.z) + (h.opts.dz || 0)));
    if (h.opts.rot) h.obj.material.rotation = h.opts.rot();
  }
  function updateFx(dt) {
    for (const h of fxLive) {
      h.t += dt;
      let i = Math.floor(h.t * 30);
      if (h.d.loop) { i %= h.d.frames; if (h.opts.dur != null && h.t > h.opts.dur) h.dead = true; }
      else if (i >= h.d.frames) h.dead = true;
      if (h.dead) continue;
      h.tex.offset.set((i % 8) / 8, 1 - (Math.floor(i / 8) + 1) / h.d.rows);
      if (h.opts.fadeIn) h.obj.material.opacity = Math.min(1, h.t / h.opts.fadeIn);
      placeFx(h);
    }
    for (let k = fxLive.length - 1; k >= 0; k--) {
      const h = fxLive[k];
      if (h.dead) { scene.remove(h.obj); h.obj.material.dispose(); h.tex.dispose(); fxLive.splice(k, 1); }
    }
  }
  // screen-space angle of a pitch-space velocity, for projectile sprites
  const _a = new THREE.Vector3(), _b = new THREE.Vector3();
  function screenAngle(x, y, z, vx, vy, vz) {
    _a.copy(W3(x, y, z)).project(camera); _b.copy(W3(x + vx * 0.05, y + vy * 0.05, z + vz * 0.05)).project(camera);
    return Math.atan2((_b.y - _a.y) * H, (_b.x - _a.x) * W);
  }

  // ---------- camera ----------
  const camPos = new THREE.Vector3(0, 30, 70), camLook = new THREE.Vector3();
  let camInit = false, fovNow = 24, time = 0;
  function updateCamera(view, dt) {
    const C = view.config;
    const { cam } = view;
    let pos, look, fov = C.cameraFov;
    const aspect = W / Math.max(1, H);
    const portrait = aspect < 1 ? 1.6 : 1;
    if (view.focus) { // debug/inspection close-up
      const p = view.focus; look = W3(p.x, p.y, 1.45);
      pos = look.clone().add(new THREE.Vector3(p.fx * 6.5, 0.25, p.fy * 6.5)); fov = 30;
    } else if (view.state === 'special' && view.special) {
      const p = view.special.p, k = view.special.t / view.special.dur;
      const ang = -0.75 + k * 1.1, r = 8.2 - k * 1.6;
      const fx = p.fx * Math.cos(ang) - p.fy * Math.sin(ang), fy = p.fx * Math.sin(ang) + p.fy * Math.cos(ang);
      look = W3(p.x, p.y, 1.25);
      pos = look.clone().add(new THREE.Vector3(fx * r, 0.5 + k * 0.6, fy * r));
      fov = 36;
    } else if (view.state === 'clash' && view.clash) {
      const g = view.clash.g, b = view.ball;
      const mid = W3((g.x + b.x) / 2, (g.y + b.y) / 2, 1.2);
      look = mid;
      const side = g.team === 1 ? -1 : 1;
      pos = mid.clone().add(new THREE.Vector3(side * 4, 2.4, 9));
      fov = 40;
    } else if (view.state === 'goal' && view.players.some(q => q.celeb)) {   // celebration close-up: the scorer runs toward this camera
      const sc = view.players.find(q => q.celeb);
      look = W3(sc.x, sc.y, 1.75);   // aim above the head: the scorer sits low in frame, clear of the GOAL banner
      pos = W3(sc.x - 1.2, sc.y + 8.5, 2.6);
      fov = 32;
    } else if (view.state === 'title') {
      const a = time * 0.06;
      look = new THREE.Vector3(0, 0, 0);
      pos = new THREE.Vector3(Math.sin(a) * 85, 34, Math.cos(a) * 85);
      fov = 34;
    } else {
      const d = C.cameraDistance * portrait / cam.zoom, h = C.cameraHeight * portrait / cam.zoom;
      look = W3(cam.x, cam.ty, 0);
      pos = new THREE.Vector3(look.x, h, look.z + d);
      look.z -= 2;
    }
    // frame-rate independent smoothing (camera-systems: 1 - exp(-rate*dt), never a fixed lerp)
    const rate = view.state === 'special' || view.state === 'clash' ? 9 : view.state === 'goal' ? 3.2 : 4.5;
    const k = camInit ? 1 - Math.exp(-rate * dt) : 1;
    camInit = true;
    camPos.lerp(pos, k); camLook.lerp(look, k); fovNow = lerp(fovNow, fov, k);
    camera.position.copy(camPos);
    const sh = view.shakeOff; // shake rides on top of the smooth follow; scaled by distance (Sakurai 047)
    const distK = camPos.distanceTo(camLook) / 40;
    if (sh) { camera.position.x += sh.x * distK; camera.position.y += sh.y * distK; }
    camera.lookAt(camLook);
    if (sh) camera.rotateZ(sh.roll);
    camFill.position.copy(camera.position).add(new THREE.Vector3(0, 6, 0)); camFill.target.position.copy(camLook);
    camera.fov = fovNow; camera.aspect = aspect; camera.updateProjectionMatrix();
  }

  let W = 1280, H = 720;
  // ---- light flashes: two pooled point lights that spike at impacts (always in the scene, so no shader recompiles) ----
  const flashes = [0, 1].map(() => { const l = new THREE.PointLight('#ffffff', 0, 14, 1.6); scene.add(l); return { l, t: 0, max: 1, i: 0 }; });
  let flashNext = 0;
  function flash(x, y, z, col, intensity = 60, dur = 0.4) {
    const f = flashes[flashNext++ % flashes.length]; f.l.position.copy(W3(x, y, z)); f.l.color.set(col || '#ffffff'); f.i = intensity; f.t = f.max = dur;
  }
  function updateFlashes(dt) { for (const f of flashes) { f.t = Math.max(0, f.t - dt); const k = f.t / f.max; f.l.intensity = f.i * k * k; } }

  // ---- selective bloom: only additive (glowing) things are re-rendered small, blurred, and added back on top ----
  const GLOW = 1, bloomScale = 0.25;
  const mkRT = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true });
  const bA = mkRT(), bB = mkRT();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quadGeo = new THREE.PlaneGeometry(2, 2);
  const blurMat = new THREE.ShaderMaterial({
    uniforms: { tex: { value: null }, dir: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tex; uniform vec2 dir; varying vec2 vUv;
      void main(){ vec3 c = texture2D(tex, vUv).rgb * 0.227;
        c += (texture2D(tex, vUv + dir * 1.385).rgb + texture2D(tex, vUv - dir * 1.385).rgb) * 0.316;
        c += (texture2D(tex, vUv + dir * 3.231).rgb + texture2D(tex, vUv - dir * 3.231).rgb) * 0.070;
        gl_FragColor = vec4(c, 1.0); }`,
  });
  const addMat = new THREE.ShaderMaterial({
    uniforms: { tex: { value: null }, amt: { value: 1.2 } }, depthTest: false, depthWrite: false, transparent: true,
    blending: THREE.AdditiveBlending, vertexShader: blurMat.vertexShader,
    fragmentShader: `uniform sampler2D tex; uniform float amt; varying vec2 vUv;
      void main(){ vec3 c = max(texture2D(tex, vUv).rgb - 0.12, 0.0) * amt; gl_FragColor = vec4(c / (1.0 + c * 0.35), 1.0); }`,
  });
  const quad = new THREE.Mesh(quadGeo, blurMat); quad.frustumCulled = false; const quadScene = new THREE.Scene(); quadScene.add(quad);
  function sizeBloom() { const pr = renderer.getPixelRatio(), w = Math.max(4, Math.round(W * pr * bloomScale)), h = Math.max(4, Math.round(H * pr * bloomScale)); bA.setSize(w, h); bB.setSize(w, h); }
  function tagGlow() {  // anything drawn additively glows; tag it once
    scene.traverse(o => { if (o._glowTagged || !o.material) return; o._glowTagged = true; const m = Array.isArray(o.material) ? o.material[0] : o.material; if (m && m.blending === THREE.AdditiveBlending) o.layers.enable(GLOW); });
  }
  let bloomOn = true, bloomAmt = 0.9;
  function bloom() {
    if (!bloomOn) return;
    tagGlow();
    const bg = scene.background, ac = renderer.autoClear, cc = renderer.getClearAlpha(), su = renderer.shadowMap.autoUpdate; renderer.getClearColor(_pc2);
    renderer.shadowMap.autoUpdate = false;   // the glow pass must not redraw the shadow map
    scene.background = null; renderer.setClearColor(0x000000, 1); camera.layers.set(GLOW);
    renderer.setRenderTarget(bA); renderer.clear(); renderer.render(scene, camera); lastStats.calls += renderer.info.render.calls + 5; lastStats.tris += renderer.info.render.triangles;
    camera.layers.set(0); scene.background = bg;
    quad.material = blurMat;
    for (const r of [1, 2.2]) {
      blurMat.uniforms.tex.value = bA.texture; blurMat.uniforms.dir.value.set(r / bA.width, 0); renderer.setRenderTarget(bB); renderer.render(quadScene, quadCam);
      blurMat.uniforms.tex.value = bB.texture; blurMat.uniforms.dir.value.set(0, r / bA.height); renderer.setRenderTarget(bA); renderer.render(quadScene, quadCam);
    }
    quad.material = addMat; addMat.uniforms.tex.value = bA.texture; addMat.uniforms.amt.value = bloomAmt;
    renderer.setRenderTarget(null); renderer.autoClear = false; renderer.render(quadScene, quadCam); renderer.autoClear = ac;
    renderer.setClearColor(_pc2, cc); renderer.shadowMap.autoUpdate = su;
  }
  const _pc2 = new THREE.Color(), lastStats = { calls: 0, tris: 0 };

  function resize(w, h) { W = w; H = h; renderer.setPixelRatio(basePR() * resScale); renderer.setSize(w, h, false); sizeBloom(); }

  // ---------- quality tiers (game.js lowers them only when the frame rate drops) ----------
  // 0: full   1: cheap shadows (players cast a simple stand-in shape)   2: + no glow pass   3: + small shadow map, still crowd
  // the stand-in writes nothing on screen (no colour, no depth) but still lands in the shadow map
  const G_proxB = new THREE.CapsuleGeometry(1, 1, 2, 6), G_proxH = new THREE.IcosahedronGeometry(1, 1), proxMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  let tier = -1, proxyShadows = false;
  function figShadow(f) {
    if (!f.proxy) {   // stand-in sized from the figure itself: a body capsule and a head ball
      const bb = new THREE.Box3().setFromObject(f.root), sc = f.root.scale, h = (bb.max.y - bb.min.y) / sc.y || 1.3;
      const g = new THREE.Group(), b = new THREE.Mesh(G_proxB, proxMat), hd = new THREE.Mesh(G_proxH, proxMat);
      b.scale.set(0.16, h * 0.2, 0.12); b.position.y = h * 0.33; hd.scale.setScalar(h * 0.19); hd.position.y = h * 0.76;
      for (const m of [b, hd]) { m.castShadow = true; m.renderOrder = -1; g.add(m); }
      f.body.add(g); f.proxy = g;
    }
    f.proxy.visible = proxyShadows;
    f.root.traverse(o => { if (o.isMesh && o.parent !== f.proxy) o.castShadow = !proxyShadows; });
  }
  function setQuality(t, res) {
    if (res != null && res !== resScale) { resScale = res; resize(W, H); }
    if (t === tier) return; tier = t;
    const size = t >= 3 ? 512 : t >= 1 ? 1024 : 2048, type = t >= 1 ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    if (key.shadow.mapSize.x !== size) { key.shadow.mapSize.set(size, size); if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; } }
    if (renderer.shadowMap.type !== type) { renderer.shadowMap.type = type; scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; }); }
    proxyShadows = t >= 1; for (const [, f] of figs) figShadow(f);
    bloomOn = t < 2; crowdAnim = t < 3;
  }

  // ---------- frame ----------
  function render(view, dt) {
    time += dt;
    syncFigures(view.players);
    for (const [p, f] of figs) poseFigure(f, p, dt, view);

    // technique dimming
    const dim = view.state === 'special' || view.state === 'clash' ? 1 : 0;
    const dk = Math.min(1, dt * 6);
    hemi.intensity = lerp(hemi.intensity, baseLights.hemi * (1 - 0.6 * dim), dk);
    key.intensity = lerp(key.intensity, baseLights.key * (1 - 0.55 * dim), dk);
    fill.intensity = lerp(fill.intensity, baseLights.fill * (1 - 0.5 * dim), dk);

    // ctrl marker
    const c = view.ctrl;
    ctrlRing.visible = ctrlArrow.visible = !!c && view.state !== 'title' && view.state !== 'end';
    if (c) {
      ctrlRing.position.copy(W3(c.x, c.y, 0.03));
      ctrlArrow.position.copy(W3(c.x, c.y, 2.25 + Math.sin(time * 6) * 0.06));
      ctrlArrow.rotation.y = time * 2;
    }

    // ball
    const b = view.ball;
    if (b) {
      ballMesh.position.copy(W3(b.x, b.y, b.z + BR));
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > 0.05) {
        const axis = new THREE.Vector3(b.vy, 0, -b.vx).normalize();
        ballMesh.rotateOnWorldAxis(axis, sp * dt / BR);
      }
      const sh = b.shot && b.shot.special, col = sh ? ((b.shot.tech && b.shot.tech.col) || TEAM[b.shot.team].col) : null;
      ballGlow.visible = !!sh; ballLight.intensity = sh ? 40 : 0;
      if (sh) {
        ballGlow.position.copy(ballMesh.position); ballGlow.material.color.set(col);
        const s = 2.6 + Math.sin(time * 40) * 0.3; ballGlow.scale.set(s, s, 1);
        ballLight.position.copy(ballMesh.position); ballLight.color.set(col);
      }
    }

    // particles + trail
    let n = 0;
    const push = (x, y, z, col, size, a) => {
      if (n >= MAXP) return;
      const v = W3(x, y, z); pPos[n * 3] = v.x; pPos[n * 3 + 1] = v.y; pPos[n * 3 + 2] = v.z;
      const cc = toCol(col); pCol[n * 3] = cc.r * a; pCol[n * 3 + 1] = cc.g * a; pCol[n * 3 + 2] = cc.b * a;
      pSize[n] = size; n++;
    };
    for (const q of view.particles) push(q.x, q.y, q.z, q.col, q.s * 2.6, Math.max(0, Math.min(1, q.l / q.max)));
    if (b) for (const t of b.trail) push(t.x, t.y, t.z + BR, t.col || '#ffffff', 1.0 * (t.l / 0.45) + 0.2, t.l / 0.45);
    // technique aura sparks
    const sp = view.special;
    if (sp) {
      for (let i = 0; i < 6; i++) {
        const a = Math.random() * Math.PI * 2, r = 0.6 + Math.random() * 1.2;
        view.particles.push({ x: sp.p.x + Math.cos(a) * r, y: sp.p.y + Math.sin(a) * r, z: Math.random() * 0.5, vx: 0, vy: 0, vz: 4 + Math.random() * 6, l: 0.6, max: 0.6, col: sp.tech.col, s: 0.18 });
      }
    }
    pGeo.setDrawRange(0, n);
    pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true; pGeo.attributes.size.needsUpdate = true;
    pMat.uniforms.scale.value = H * 0.9 / Math.tan((camera.fov * Math.PI / 180) / 2) / 2;

    // aura pillar
    const auraOn = !!sp || (view.state === 'clash' && view.clash);
    aura.visible = aura2.visible = auraOn;
    if (sp) {
      const k = sp.t / sp.dur;
      aura.position.copy(W3(sp.p.x, sp.p.y, 3.5)); aura2.position.copy(aura.position);
      auraMat.color.set(sp.tech.col); aura2.material.color.set(sp.tech.col); auraTex.offset.y = -time * 0.8;
      auraMat.opacity = 0.5 * Math.sin(Math.PI * Math.min(1, k * 1.2)); aura2.material.opacity = auraMat.opacity * 0.22; aura2.rotation.y = -time * 5;
      aura.rotation.y = time * 3; aura.scale.set(1, 0.4 + Math.min(1, k * 3) * 0.6, 1);
      aura2.scale.y = aura.scale.y; aura.position.y = 3.5 * aura.scale.y; aura2.position.y = 4.5 * aura.scale.y;
    } else if (view.state === 'clash' && view.clash) {
      const g = view.clash.g;
      aura.position.copy(W3(g.x, g.y, 3.5)); aura2.position.copy(aura.position);
      auraMat.color.set(view.clash.kcol || '#7fd3ff'); aura2.material.color.set(view.clash.kcol || '#7fd3ff');
      auraMat.opacity = 0.7 + Math.sin(time * 20) * 0.15; aura2.material.opacity = 0.4; aura.scale.set(1, 1, 1);
      aura.rotation.y = -time * 4;
    }

    // waves
    ringPool.forEach(r => (r.visible = false));
    view.waves.forEach((w, i) => {
      const r = getRing(i); r.visible = true; r.position.copy(W3(w.x, w.y, 0.08));
      r.scale.set(Math.max(0.01, w.r), Math.max(0.01, w.r), 1); r.material.color.set(w.col || TEAM[w.team].lite); r.material.opacity = 1 - w.t / 0.7;
    });
    // walls
    wallPool.forEach(m => (m.visible = false));
    view.walls.forEach((w, i) => {
      const m = getWall(i); m.visible = true;
      m.position.copy(W3(w.x, w.y, 1.15)); m.scale.set(0.9, 2.3, w.w);
      m.rotation.y = -Math.atan2(w.ny, w.nx);
      const a = Math.min(1, w.t * 2); m.material.color.set(w.col); m.material.opacity = 0.45 * a; m.userData.edge.material.opacity = a;
    });
    // phantom ghosts
    let gi = 0;
    ghostPool.forEach(m => (m.visible = false));
    for (const p of view.players) for (const g of p.ghosts) {
      if (gi > 40) break;
      const m = getGhost(gi++); m.visible = true; m.position.copy(W3(g.x, g.y, 0)); m.material.opacity = g.l / 0.35 * 0.35;
    }

    // aim helpers
    const ai = view.aim;
    aimRing.visible = aimDot.visible = recvRing.visible = aimLine.visible = shotTarget.visible = false;
    if (ai) {
      aimRing.visible = aimDot.visible = true;
      aimMat.color.set(ai.col);
      aimRing.position.copy(W3(ai.pt.x, ai.pt.y, 0.04)); aimDot.position.copy(W3(ai.pt.x, ai.pt.y, 0.045));
      if (ai.recv) { recvRing.visible = true; recvRing.position.copy(W3(ai.recv.x, ai.recv.y, 0.04)); recvRing.material.color.set(ai.col); }
      if (ai.line) {
        aimLine.visible = true;
        const a = aimLineGeo.attributes.position;
        const s0 = W3(ai.line[0].x, ai.line[0].y, 0.06), s1 = W3(ai.line[1].x, ai.line[1].y, ai.shot ? 0.9 : 0.06);
        a.setXYZ(0, s0.x, s0.y, s0.z); a.setXYZ(1, s1.x, s1.y, s1.z); a.needsUpdate = true;
        aimLine.material.color.set(ai.col);
      }
      if (ai.shot) { shotTarget.visible = true; shotTarget.position.copy(W3(ai.shot.x, ai.shot.y, 0.9)); }
    }

    // crowd
    if (view.goalFlash) crowdHype = 1;
    crowdHype = Math.max(0, crowdHype - dt * 0.25);
    const hype = 0.04 + crowdHype * 0.5 + (view.state === 'special' || view.state === 'clash' ? 0.15 : 0);
    if (crowdAnim && time - crowdT >= 1 / 20) {   // 20 updates a second is plenty for a bobbing crowd
      crowdT = time;
      for (let i = 0; i < crowdSeats.length; i++) {
        const s = crowdSeats[i];
        tmpM.makeTranslation(s.x, s.y + Math.max(0, Math.sin(time * 9 + s.ph)) * hype, s.z);
        crowd.setMatrixAt(i, tmpM);
      }
      crowd.instanceMatrix.needsUpdate = true;
    }

    updateHitsNets(dt);
    updateCamera(view, dt);
    // a bystander right in front of the lens would be cut open by the near plane: hide the whole figure instead
    for (const [, f] of figs) { f.root.getWorldPosition(_cv); _cv.y += 1.0; f.root.visible = _cv.distanceTo(camera.position) > 1.6; }
    updateFx(dt);
    updateFlashes(dt);
    renderer.render(scene, camera);
    lastStats.calls = renderer.info.render.calls; lastStats.tris = renderer.info.render.triangles;
    bloom();
  }

  const tv = new THREE.Vector3();
  function project(x, y, z = 0) {
    tv.copy(W3(x, y, z)).project(camera);
    if (tv.z > 1) return null;
    const sx = (tv.x * 0.5 + 0.5) * W, sy = (-tv.y * 0.5 + 0.5) * H;
    tv.copy(W3(x, y, z + 1)).project(camera);
    const s = Math.abs((-tv.y * 0.5 + 0.5) * H - sy);
    return { x: sx, y: sy, s };
  }
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  function groundAt(sx, sy) {
    ndc.set(sx / W * 2 - 1, -(sy / H) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    return { x: hit.x + HX, y: hit.z + MID };
  }
  function stats() {
    return { drawCalls: lastStats.calls, triangles: lastStats.tris };   // main pass (as before) + the bloom passes
  }
  function cameraOk() { return [camera.position.x, camera.position.y, camera.position.z].every(Number.isFinite); }

  // ---- cut-in portrait: the player's face close-up, rendered once into a transparent canvas ----
  const pScene = new THREE.Scene(), pCam = new THREE.PerspectiveCamera(20, 2.5, 0.05, 30);
  pScene.add(new THREE.HemisphereLight('#ffffff', '#ffffff', 1.0));
  const pKey = new THREE.DirectionalLight('#fff4e0', 1.6); pKey.position.set(-1.4, 1.8, 2.6); pScene.add(pKey);
  const portraits = new Map(), _pc = new THREE.Color(), _hc = new THREE.Vector3(), _hs = new THREE.Vector3();
  function portrait(p, w = 640, h = 256) {
    if (!kitReady) return null;
    const id = `${p.team}:${p.i}:${headsVersion}`; if (portraits.has(id)) return portraits.get(id);
    const F = buildFigure(p), f = F.root || F, hd = f.userData.head; if (!hd) return null;
    pScene.add(f); f.updateMatrixWorld(true);
    hd.obj.localToWorld(_hc.set(0, hd.y, 0)); hd.obj.getWorldScale(_hs);
    const R = hd.r * _hs.y, dist = (R * 0.82) / Math.tan(THREE.MathUtils.degToRad(10));   // brows to chin fill the frame
    pCam.aspect = w / h; pCam.updateProjectionMatrix();
    pCam.position.set(_hc.x - R * 0.3, _hc.y + R * 0.02, _hc.z + dist); pCam.lookAt(_hc.x - R * 0.12, _hc.y - R * 0.2, _hc.z);
    const rt = new THREE.WebGLRenderTarget(w, h);   // the figure shader writes display-ready sRGB here (see #ifndef TONE_MAPPING)
    const prev = renderer.getRenderTarget(), pa = renderer.getClearAlpha(); renderer.getClearColor(_pc);
    renderer.setClearColor(0x000000, 0); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(pScene, pCam);
    const buf = new Uint8Array(w * h * 4); renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf);
    renderer.setRenderTarget(prev); renderer.setClearColor(_pc, pa); rt.dispose(); pScene.remove(f);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'), img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) img.data.set(buf.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);  // GL rows are bottom-up
    g.putImageData(img, 0, 0); portraits.set(id, cv); return cv;
  }
  return { _scene: scene, setQuality, quality: () => ({ tier, res: resScale, pr: renderer.getPixelRatio() }), flash, setBloom: (on, amt) => { bloomOn = on; if (amt != null) bloomAmt = amt; }, _figs: () => figs, portrait, render, resize, project, groundAt, stats, cameraOk, renderer, hitmark, netBulge, fx, screenAngle, wantHeads, fxCount: () => fxLive.length, fxLoaded: () => Object.keys(fxTex).length };
}

// watercolor paper tile for #paper (made once; multiplied over the 3D view by CSS)
(function paperTile() {
  const el = typeof document !== 'undefined' && document.getElementById('paper'); if (!el) return;
  const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), img = g.createImageData(N, N), d = img.data;
  const h = (x, y, k) => { let v = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); };
  const G = 16, grid = []; for (let i = 0; i <= G; i++) for (let j = 0; j <= G; j++) grid.push(h(i % G, j % G, 7));
  const at = (i, j) => grid[(i % G) * (G + 1) + (j % G)], sm = t => t * t * (3 - 2 * t);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const fx = x / N * G, fy = y / N * G, ix = Math.floor(fx), iy = Math.floor(fy), tx = sm(fx - ix), ty = sm(fy - iy);
    const n = (at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx) * (1 - ty) + (at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx) * ty;
    const grain = h(x, y, 3) * 0.6 + h(x >> 1, y >> 1, 5) * 0.4;
    const v = 1 - 0.04 * n - 0.07 * grain, i = (y * N + x) * 4;
    d[i] = 255 * v; d[i + 1] = 252 * v; d[i + 2] = 244 * v; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  el.style.setProperty('--paper', `url(${cv.toDataURL('image/png')})`);
})();
