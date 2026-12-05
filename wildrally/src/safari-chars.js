// Wild Rally players modelled the way 暴走サファリGP builds its animals (gisintaku/safarigp/js/models.js):
// low-segment ellipsoids, boxes and tapered cylinders with flat facets, colours painted per vertex
// (one mesh per body part), spots scattered over the surface, and big googly eyes with an offset pupil.
// Same part layout as the old code animals so every animation in main.js keeps working.
import * as THREE from '../vendor/three.module.min.js';

// ---- small matrix kit (column-major, as in safarigp/js/gl.js) ----
const M4 = {
  mul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; },
  mulN(...ms) { let o = ms[0]; for (let i = 1; i < ms.length; i++) o = M4.mul(o, ms[i]); return o; },
  trans: (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1],
  scale: (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1],
  rotX(a) { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; },
  rotY(a) { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; },
  rotZ(a) { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; },
  point: (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]],
};
const T_ = M4.trans, S_ = M4.scale, RX = M4.rotX, RY = M4.rotY, RZ = M4.rotZ, MM = M4.mulN;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const hex = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }; // into three's linear working space

function RNG(seed) {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  return f;
}

// flat-faceted triangle soup with a colour per vertex
class Geo {
  constructor() { this.p = []; this.n = []; this.c = []; }
  tri(a, b, c, col, inside) {
    let n = cross(sub(b, a), sub(c, a));
    if (inside && dot(n, sub(a, inside)) < 0) { const t = b; b = c; c = t; n = [-n[0], -n[1], -n[2]]; }
    n = norm(n);
    for (const q of [a, b, c]) { this.p.push(q[0], q[1], q[2]); this.n.push(n[0], n[1], n[2]); this.c.push(col[0], col[1], col[2]); }
  }
  quad(a, b, c, d, col, inside) { this.tri(a, b, c, col, inside); this.tri(a, c, d, col, inside); }
  box(w, h, d, col, m) {
    const x = w / 2, y = h / 2, z = d / 2;
    const P = [[-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z], [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]].map((q) => (m ? M4.point(m, q) : q));
    const c = m ? M4.point(m, [0, 0, 0]) : [0, 0, 0];
    for (const f of [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]]) this.quad(P[f[0]], P[f[1]], P[f[2]], P[f[3]], col, c);
    return this;
  }
  // latitude/longitude sphere; col is a colour or (local unit position) => colour
  sphere(r, col, m, seg = 8, rings = 6) {
    const c = m ? M4.point(m, [0, 0, 0]) : [0, 0, 0], fn = typeof col === 'function' ? col : null;
    const pt = (i, j) => { const th = (i / seg) * Math.PI * 2, ph = (j / rings) * Math.PI; return [r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)]; };
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
      const L = [pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1)];
      const k = fn ? fn([(L[0][0] + L[2][0]) / 2 / r, (L[0][1] + L[2][1]) / 2 / r, (L[0][2] + L[2][2]) / 2 / r]) : col;
      const W = m ? L.map((q) => M4.point(m, q)) : L;
      if (j > 0) this.tri(W[0], W[1], W[2], k, c);
      if (j < rings - 1) this.tri(W[0], W[2], W[3], k, c);
    }
    return this;
  }
  // tapered cylinder from y=0 to y=h
  cyl(r0, r1, h, col, m, seg = 8) {
    const c = m ? M4.point(m, [0, h / 2, 0]) : [0, h / 2, 0];
    const P = (r, y, i) => { const a = (i / seg) * Math.PI * 2, q = [r * Math.cos(a), y, r * Math.sin(a)]; return m ? M4.point(m, q) : q; };
    const b0 = m ? M4.point(m, [0, 0, 0]) : [0, 0, 0], b1 = m ? M4.point(m, [0, h, 0]) : [0, h, 0];
    for (let i = 0; i < seg; i++) {
      this.quad(P(r0, 0, i), P(r0, 0, i + 1), P(r1, h, i + 1), P(r1, h, i), col, c);
      if (r0 > 0) this.tri(b0, P(r0, 0, i), P(r0, 0, i + 1), col, c);
      if (r1 > 0) this.tri(b1, P(r1, h, i), P(r1, h, i + 1), col, c);
    }
    return this;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}
const ell = (g, c, r, col, seg, rings, rot) => g.sphere(1, col, rot ? MM(T_(c[0], c[1], c[2]), rot, S_(r[0], r[1], r[2])) : MM(T_(c[0], c[1], c[2]), S_(r[0], r[1], r[2])), seg || 8, rings || 6);
const bx = (g, c, s, col, rot) => g.box(s[0], s[1], s[2], col, rot ? MM(T_(c[0], c[1], c[2]), rot) : T_(c[0], c[1], c[2]));
const WHITE = hex(0xffffff), BLACK = hex(0x1b1b22);
function eye(g, c, r, look) { // googly eye: white ball, black pupil pushed toward `look`
  ell(g, c, [r, r, r], WHITE, 6, 4);
  ell(g, [c[0] + look[0] * r * 0.55, c[1] + look[1] * r * 0.55, c[2] + look[2] * r * 0.55], [r * 0.58, r * 0.58, r * 0.58], BLACK, 6, 4);
}
function spots(g, rng, c, r, col, n, size, yMin = -0.2, yMax = 0.95, zMin = -1) { // scatter spots over an ellipsoid
  for (let i = 0; i < n; i++) {
    const th = rng.range(0, Math.PI * 2), y = rng.range(yMin, yMax), q = Math.sqrt(1 - y * y), d = [q * Math.cos(th), y, q * Math.sin(th)];
    if (d[2] < zMin) { i--; continue; }
    const s = size * rng.range(0.7, 1.25);
    ell(g, [c[0] + d[0] * r[0] * 0.96, c[1] + d[1] * r[1] * 0.96, c[2] + d[2] * r[2] * 0.96], [s, s, s], col, 5, 3);
  }
}

// ---- materials: one vertex-coloured material per part kind, shared by every player ----
const MATS = {};
function mat(name) {
  if (!MATS[name]) { MATS[name] = new THREE.MeshStandardMaterial({ name, color: 0xffffff, vertexColors: true, roughness: 0.62, flatShading: true }); }
  return MATS[name];
}
function mesh(parent, g, name = 'skin') { const m = new THREE.Mesh(g.geometry(), mat(name)); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; }
const teamMats = {};
function teamMat(c) { return teamMats[c] || (teamMats[c] = new THREE.MeshStandardMaterial({ name: 'top', color: c, roughness: 0.7, flatShading: true })); }

// ---- the animals: palette + what makes each one itself ----
// Every builder fills: head (Geo, head-local, centre ~ y 0), eyes (Geo), body extras, arm/leg colours, tail (Geo or null).
const SPEC = {
  mike: { W: 1.0, fur: 0xfaf6ee, dark: 0x2b2522, acc: 0xf08a2e, paw: 0xfff3e6, foot: 0xfff3e6 },
  pyon: { W: 0.95, fur: 0xfbf8f2, dark: 0xd8cfc4, acc: 0xf5a3b8, paw: 0xfbf8f2, foot: 0xfbf8f2 },
  goro: { W: 1.18, fur: 0x8a5a36, dark: 0x5e3b22, acc: 0xe3c49a, paw: 0x5e3b22, foot: 0x5e3b22 },
  penta: { W: 1.06, fur: 0x2e3550, dark: 0x1f2438, acc: 0xfdfdf6, paw: 0x2e3550, foot: 0xff9d2e },
  kon: { W: 1.0, fur: 0xf07a2c, dark: 0x3a2a22, acc: 0xfff3e0, paw: 0x3a2a22, foot: 0x3a2a22 },
  kame: { W: 1.12, fur: 0x9cc46a, dark: 0x2c6a44, acc: 0x3f8f5a, paw: 0x9cc46a, foot: 0x9cc46a },
  kero: { W: 1.06, fur: 0x6ccb3a, dark: 0x3f8f2a, acc: 0xe4f5b0, paw: 0x6ccb3a, foot: 0x3f8f2a },
  pao: { W: 1.18, fur: 0x93a9c6, dark: 0x7e94b2, acc: 0xf2a9b8, paw: 0x7e94b2, foot: 0x7e94b2 },
  hacchi: { W: 1.0, fur: 0x3ec1c9, dark: 0x2a9aa3, acc: 0xd8fbf7, paw: 0x3ec1c9, foot: 0x2a9aa3 },
  pokke: { W: 1.0, fur: 0xce8c4e, dark: 0x8a552c, acc: 0xf6ddb4, paw: 0x8a552c, foot: 0x8a552c },
};

function headOf(id, S, rng) {
  const F = hex(S.fur), D = hex(S.dark), A = hex(S.acc), head = new Geo(), eyes = new Geo(), ears = [];
  const pink = hex(0xff8fa3), nose = BLACK;
  switch (id) {
    case 'mike': { // calico cat: cream muzzle, orange and black patches, pointed ears, whiskers
      ell(head, [0, 0, 0], [0.4, 0.36, 0.37], F, 10, 7);
      ell(head, [-0.2, 0.17, 0.12], [0.2, 0.17, 0.22], A, 7, 5); ell(head, [0.17, 0.22, -0.12], [0.17, 0.14, 0.2], D, 7, 5); // calico patches, clear of the eyes
      ell(head, [0.05, 0.12, -0.3], [0.14, 0.12, 0.1], A, 6, 4);
      ell(head, [0, -0.1, 0.27], [0.18, 0.13, 0.13], hex(0xfffaf2), 6, 4); ell(head, [0, -0.04, 0.38], [0.05, 0.04, 0.03], pink, 5, 3);
      for (const s of [-1, 1]) {
        head.cyl(0.13, 0.02, 0.24, s < 0 ? A : F, MM(T_(s * 0.22, 0.24, -0.02), RZ(-s * 0.3)), 5);
        for (const k of [-1, 1]) bx(head, [s * 0.3, -0.08 + k * 0.03, 0.27], [0.18, 0.012, 0.012], D, RZ(s * k * 0.14));
        eye(eyes, [s * 0.15, 0.06, 0.31], 0.08, [s * 0.15, 0, 1]);
      }
      break;
    }
    case 'pyon': { // rabbit: long ears with pink insides, pink nose, buck teeth
      ell(head, [0, 0, 0], [0.37, 0.35, 0.35], F, 10, 7);
      ell(head, [0, -0.1, 0.26], [0.17, 0.12, 0.12], hex(0xffffff), 6, 4); ell(head, [0, -0.04, 0.36], [0.05, 0.04, 0.03], pink, 5, 3);
      bx(head, [0, -0.19, 0.31], [0.08, 0.08, 0.03], WHITE);
      for (const s of [-1, 1]) {
        const ear = new Geo(); ell(ear, [0, 0.3, 0], [0.1, 0.34, 0.07], F, 7, 5); ell(ear, [0, 0.3, 0.04], [0.065, 0.28, 0.04], hex(S.acc), 6, 4);
        ears.push({ g: ear, at: [s * 0.15, 0.24, -0.02], rz: -s * 0.16 });
        eye(eyes, [s * 0.15, 0.06, 0.29], 0.08, [s * 0.2, 0, 1]);
        ell(head, [s * 0.24, -0.08, 0.24], [0.05, 0.03, 0.02], pink, 5, 3);
      }
      break;
    }
    case 'goro': { // bear: round ears, tan muzzle, big black nose, thick brow
      ell(head, [0, 0, 0], [0.43, 0.39, 0.4], F, 10, 7);
      ell(head, [0, -0.11, 0.3], [0.2, 0.15, 0.14], A, 7, 5); ell(head, [0, -0.04, 0.42], [0.08, 0.06, 0.05], nose, 5, 3);
      bx(head, [0, -0.17, 0.43], [0.02, 0.08, 0.02], D);
      for (const s of [-1, 1]) {
        ell(head, [s * 0.3, 0.3, -0.03], [0.13, 0.13, 0.08], F, 7, 5); ell(head, [s * 0.3, 0.3, 0.02], [0.08, 0.08, 0.05], A, 6, 4);
        eye(eyes, [s * 0.15, 0.04, 0.34], 0.075, [s * 0.1, 0, 1]);
      }
      break;
    }
    case 'penta': { // penguin (safarigp): white face below the eyes, orange cone beak, yellow cheek tufts
      ell(head, [0, 0, 0], [0.4, 0.38, 0.39], (p) => (p[2] > 0.3 && p[1] < 0.35 ? hex(0xfdfdf6) : F), 10, 7);
      head.cyl(0.11, 0.01, 0.24, hex(0xff9d2e), MM(T_(0, -0.06, 0.32), RX(Math.PI / 2)), 6);
      for (const s of [-1, 1]) {
        eye(eyes, [s * 0.17, 0.1, 0.31], 0.075, [0, 0, 1]);
        ell(head, [s * 0.3, -0.02, 0.15], [0.07, 0.12, 0.12], hex(0xffd84a), 5, 3);
      }
      break;
    }
    case 'kon': { // fox: cream lower face, pointed snout, tall black-tipped ears
      ell(head, [0, 0, 0], [0.38, 0.35, 0.36], (p) => (p[1] < -0.15 && p[2] > 0.1 ? A : F), 10, 7);
      ell(head, [0, -0.1, 0.33], [0.13, 0.11, 0.2], A, 7, 5); ell(head, [0, -0.07, 0.53], [0.05, 0.04, 0.04], nose, 5, 3);
      for (const s of [-1, 1]) {
        head.cyl(0.13, 0.02, 0.32, F, MM(T_(s * 0.2, 0.22, 0), RZ(-s * 0.25)), 5);
        head.cyl(0.05, 0.01, 0.1, hex(S.dark), MM(T_(s * (0.2 + 0.24 * Math.sin(0.25)), 0.22 + 0.24 * Math.cos(0.25), 0), RZ(-s * 0.25)), 5);
        eye(eyes, [s * 0.15, 0.05, 0.29], 0.07, [s * 0.3, 0, 1]);
        bx(head, [s * 0.18, -0.05, 0.3], [0.03, 0.12, 0.02], D, RZ(s * 0.3));
      }
      break;
    }
    case 'kame': { // turtle (safarigp): snout head with a smile line
      ell(head, [0, -0.02, 0.06], [0.34, 0.32, 0.38], F, 9, 6);
      bx(head, [0, -0.13, 0.42], [0.22, 0.025, 0.04], hex(0x3b4a2a));
      for (const s of [-1, 1]) eye(eyes, [s * 0.16, 0.1, 0.33], 0.08, [s * 0.3, 0, 1]);
      break;
    }
    case 'kero': { // frog: wide flat head, eyes sitting on top, long smile, pale chin
      ell(head, [0, -0.04, 0.02], [0.45, 0.3, 0.38], (p) => (p[1] < -0.35 && p[2] > -0.2 ? A : F), 10, 7);
      bx(head, [0, -0.1, 0.38], [0.4, 0.025, 0.04], D);
      for (const s of [-1, 1]) {
        ell(head, [s * 0.2, 0.22, 0.12], [0.15, 0.14, 0.15], F, 7, 5);
        eye(eyes, [s * 0.2, 0.25, 0.2], 0.11, [s * 0.15, 0.1, 1]);
        ell(head, [s * 0.3, -0.1, 0.27], [0.06, 0.035, 0.03], pink, 5, 3);
      }
      break;
    }
    case 'pao': { // elephant (safarigp): big head, flappy ears with pink insides, ridged trunk, ivory tusks
      ell(head, [0, 0, 0.04], [0.42, 0.4, 0.4], F, 10, 7);
      for (const s of [-1, 1]) {
        const ear = new Geo(); ell(ear, [s * 0.22, 0, 0], [0.26, 0.33, 0.04], D, 8, 6); ell(ear, [s * 0.22, 0, 0.025], [0.19, 0.25, 0.03], A, 8, 6);
        ears.push({ g: ear, at: [s * 0.3, 0.04, -0.04], ry: -s * 0.35 });
        eye(eyes, [s * 0.2, 0.1, 0.36], 0.075, [s * 0.3, 0, 1]);
        head.cyl(0.04, 0.008, 0.26, hex(0xfff6e0), MM(T_(s * 0.17, -0.2, 0.3), RX(1.9), RZ(s * 0.25)), 6);
      }
      head.cyl(0.12, 0.1, 0.24, F, MM(T_(0, -0.1, 0.36), RX(2.6)), 8); // trunk: down and forward, then curls up
      head.cyl(0.1, 0.08, 0.2, F, MM(T_(0, -0.3, 0.46), RX(2.95)), 8);
      head.cyl(0.08, 0.07, 0.14, F, MM(T_(0, -0.49, 0.48), RX(-0.6 + Math.PI)), 8);
      for (let i = 0; i < 4; i++) bx(head, [0, -0.15 - i * 0.08, 0.45 + i * 0.015], [0.16, 0.015, 0.03], D);
      break;
    }
    case 'hacchi': { // octopus: tall dome head, pale spots, little tube mouth
      ell(head, [0, 0.14, -0.06], [0.39, 0.5, 0.42], F, 10, 7);
      spots(head, rng, [0, 0.14, -0.06], [0.39, 0.5, 0.42], A, 9, 0.05, -0.1, 0.9, -0.3);
      head.cyl(0.06, 0.08, 0.12, A, MM(T_(0, -0.14, 0.3), RX(Math.PI / 2)), 7);
      for (const s of [-1, 1]) eye(eyes, [s * 0.16, 0.04, 0.32], 0.085, [s * 0.1, 0, 1]);
      break;
    }
    case 'pokke': { // kangaroo (safarigp): long cream muzzle, black nose, tall ears
      ell(head, [0, 0, 0], [0.36, 0.34, 0.36], F, 10, 7);
      ell(head, [0, -0.1, 0.3], [0.19, 0.17, 0.24], A, 7, 5); ell(head, [0, -0.05, 0.53], [0.07, 0.05, 0.04], nose, 5, 3);
      for (const s of [-1, 1]) {
        const ear = new Geo(); ear.cyl(0.11, 0.03, 0.42, F, null, 5); ell(ear, [0, 0.17, 0.04], [0.05, 0.14, 0.03], hex(0xf2b8a0), 5, 3);
        ears.push({ g: ear, at: [s * 0.17, 0.24, -0.04], rz: -s * 0.22 });
        eye(eyes, [s * 0.17, 0.08, 0.29], 0.075, [s * 0.3, 0, 1]);
      }
      break;
    }
  }
  return { head, eyes, ears };
}

function bodyOf(id, S, rng, team) {
  const F = hex(S.fur), D = hex(S.dark), A = hex(S.acc), W = S.W;
  const g = new Geo(), shirt = new Geo();
  const belly = { mike: 0xfffaf2, penta: 0xfdfdf6, kon: S.acc, kero: S.acc, pokke: S.acc, goro: S.acc };
  const bc = belly[id] !== undefined ? hex(belly[id]) : null;
  ell(g, [0, 0.8, 0], [0.4 * W, 0.47, 0.36 * W], bc ? (p) => (p[2] > 0.45 && p[1] < 0.6 ? bc : F) : F, 10, 7);
  // the team top: a faceted tube with a collar, in the team colour (its own material)
  shirt.cyl(0.385 * W, 0.405 * W, 0.36, WHITE, MM(T_(0, 0.58, 0), S_(1, 1, 0.92)), 10);
  shirt.cyl(0.405 * W, 0.3 * W, 0.08, WHITE, MM(T_(0, 0.94, 0), S_(1, 1, 0.92)), 10);
  let tail = null;
  switch (id) {
    case 'mike': tail = new Geo(); for (let i = 0; i < 6; i++) ell(tail, [0, 0.06 + i * 0.07, -0.04 - Math.sin(i * 0.45) * 0.1], [0.06, 0.06, 0.06], i % 2 ? hex(S.acc) : F, 6, 4); break;
    case 'pyon': tail = new Geo(); ell(tail, [0, 0, -0.06], [0.11, 0.11, 0.1], WHITE, 7, 5); break;
    case 'goro': tail = new Geo(); ell(tail, [0, 0, -0.04], [0.07, 0.07, 0.06], D, 6, 4); break;
    case 'kon': tail = new Geo(); ell(tail, [0, 0.12, -0.24], [0.15, 0.15, 0.3], F, 8, 6, RX(0.5)); ell(tail, [0, 0.27, -0.47], [0.1, 0.1, 0.12], A, 6, 4); break;
    case 'penta': break;
    case 'kame': { // shell on the back (safarigp turtle): dome, darker plates, yellow rim, and a yellow plastron in front
      ell(g, [0, 0.86, -0.18], [0.46 * W, 0.5, 0.32], hex(0x3f8f5a), 10, 7);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; ell(g, [Math.cos(a) * 0.22, 0.88 + Math.sin(a) * 0.24, -0.43], [0.11, 0.11, 0.05], hex(0x2c6a44), 6, 3); }
      ell(g, [0, 0.86, -0.18], [0.49 * W, 0.53, 0.12], hex(0xe6d27a), 10, 4, RX(0));
      ell(g, [0, 0.8, 0.2], [0.3, 0.38, 0.12], hex(0xe6d27a), 8, 5);
      tail = new Geo(); tail.cyl(0.06, 0.01, 0.18, F, RX(-1.9), 5); break;
    }
    case 'kero': break;
    case 'pao': tail = new Geo(); bx(tail, [0, -0.12, 0], [0.04, 0.24, 0.04], D); ell(tail, [0, -0.25, 0], [0.05, 0.07, 0.05], BLACK, 5, 3); break;
    case 'hacchi': { // six more arms curling out round the hips (the two legs make eight)
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + 0.52;
        let p = [Math.sin(a) * 0.3, 0.36, Math.cos(a) * 0.27], rr = 0.075;
        for (let i = 0; i < 5; i++) {
          ell(g, p, [rr, rr, rr], i % 2 ? hex(S.dark) : F, 6, 4);
          if (i > 0) ell(g, [p[0], p[1] - rr * 0.7, p[2]], [rr * 0.35, rr * 0.2, rr * 0.35], A, 5, 3); // suckers
          const out = 0.06 + i * 0.012; p = [p[0] + Math.sin(a) * out, p[1] - 0.06 + i * 0.022, p[2] + Math.cos(a) * out]; rr *= 0.84;
        }
      }
      break;
    }
    case 'pokke': { // pouch with a joey peeking out (safarigp kangaroo), and the thick tail
      ell(g, [0, 0.64, 0.31], [0.24, 0.17, 0.1], hex(S.acc), 8, 5);
      bx(g, [0, 0.74, 0.37], [0.36, 0.03, 0.05], D);
      ell(g, [0, 0.8, 0.36], [0.09, 0.08, 0.08], F, 6, 4); ell(g, [0, 0.79, 0.43], [0.04, 0.035, 0.03], BLACK, 5, 3);
      for (const s of [-1, 1]) ell(g, [s * 0.045, 0.84, 0.43], [0.02, 0.02, 0.02], BLACK, 4, 3), bx(g, [s * 0.05, 0.89, 0.36], [0.025, 0.07, 0.02], F);
      tail = new Geo(); tail.cyl(0.13, 0.03, 0.85, F, MM(T_(0, 0.05, 0), RX(-2.1)), 6); break;
    }
  }
  return { g, shirt, tail };
}

function legOf(id, S) {
  const g = new Geo(), F = hex(S.fur), Ft = hex(S.foot);
  if (id === 'hacchi') { // two of the eight arms are the legs: a tapering coil ending in a curled tip
    let p = [0, -0.04, 0], rr = 0.11; for (let i = 0; i < 5; i++) { ell(g, p, [rr, rr, rr], i % 2 ? hex(S.dark) : F, 6, 4); p = [0, p[1] - 0.085, p[2] + 0.025 * i]; rr *= 0.9; }
    ell(g, [0, -0.38, 0.12], [0.08, 0.05, 0.13], hex(S.acc), 6, 4); return g;
  }
  ell(g, [0, -0.13, 0], [0.13, 0.19, 0.13], F, 7, 5);
  if (id === 'pokke') { bx(g, [0, -0.33, 0.14], [0.17, 0.1, 0.5], Ft); return g; }          // long hopping feet
  if (id === 'kero') { bx(g, [0, -0.36, 0.12], [0.3, 0.06, 0.32], Ft); return g; }          // webbed flippers
  if (id === 'penta') { bx(g, [0, -0.37, 0.12], [0.24, 0.07, 0.34], Ft); return g; }
  if (id === 'pao') { g.cyl(0.15, 0.16, 0.18, F, T_(0, -0.42, 0), 8); for (let i = -1; i <= 1; i++) ell(g, [i * 0.08, -0.38, 0.15], [0.035, 0.03, 0.025], hex(0xfff6e0), 5, 3); return g; }
  bx(g, [0, -0.35, 0.06], [0.2, 0.12, 0.3], Ft);
  if (id === 'goro') for (let i = -1; i <= 1; i++) ell(g, [i * 0.06, -0.31, 0.21], [0.03, 0.025, 0.02], hex(0xe3c49a), 4, 3);
  return g;
}
function armOf(id, S) {
  const g = new Geo(), F = hex(S.fur), P = hex(S.paw);
  if (id === 'penta') { ell(g, [0, -0.2, 0], [0.07, 0.25, 0.13], F, 6, 4); return g; }        // flipper
  if (id === 'hacchi') { let p = [0, -0.04, 0], rr = 0.085; for (let i = 0; i < 5; i++) { ell(g, p, [rr, rr, rr], i % 2 ? hex(S.dark) : F, 6, 4); p = [0, p[1] - 0.085, 0]; rr *= 0.9; } return g; }
  bx(g, [0, -0.19, 0], [0.13, 0.36, 0.13], F);
  ell(g, [0, -0.41, 0.01], [0.09, 0.09, 0.09], P, 6, 4);
  return g;
}

// build one player: { root, parts } with the same parts as characters.js' old code animals.
// `racket` is attached to the right arm by the caller.
export function buildSafari(id, teamColor, hand = 1) {
  const S = SPEC[id] || SPEC.mike, W = S.W, rng = RNG(77 + id.length * 13 + id.charCodeAt(0));
  const root = new THREE.Group(), fit = new THREE.Group(), body = new THREE.Group();
  root.name = 'char_' + id; body.name = 'body'; fit.add(body); root.add(fit);
  const P = { body, fit };
  const b = bodyOf(id, S, rng, teamColor);
  mesh(body, b.g, 'skin');
  const shirt = new THREE.Mesh(b.shirt.geometry(), teamMat(teamColor)); shirt.castShadow = true; body.add(shirt);
  for (const s of [-1, 1]) {
    const leg = new THREE.Group(); leg.name = 'leg' + s; leg.position.set(s * 0.18 * W, 0.42, 0); body.add(leg);
    mesh(leg, legOf(id, S), 'skin'); P['leg' + s] = leg;
  }
  const head = new THREE.Group(); head.name = 'head'; head.position.set(0, 1.38, 0); body.add(head); P.head = head;
  const h = headOf(id, S, rng);
  mesh(head, h.head, 'skin'); mesh(head, h.eyes, 'eyes');
  h.ears.forEach((e, i) => {
    const ear = new THREE.Group(); ear.position.set(...e.at); ear.rotation.set(0, e.ry || 0, e.rz || 0); head.add(ear);
    mesh(ear, e.g, 'skin'); P['ear' + (i ? 1 : -1)] = ear;
  });
  const armR = new THREE.Group(); armR.name = 'armR'; armR.position.set(hand * 0.44 * W, 1.02, 0); body.add(armR); mesh(armR, armOf(id, S), 'skin');
  const armL = new THREE.Group(); armL.name = 'armL'; armL.position.set(-hand * 0.44 * W, 1.02, 0); body.add(armL); mesh(armL, armOf(id, S), 'skin');
  Object.assign(P, { armR, armL });
  if (b.tail) { const tail = new THREE.Group(); tail.name = 'tail'; tail.position.set(0, 0.5, -0.32); body.add(tail); mesh(tail, b.tail, 'skin'); P.tail = tail; }
  return { root, parts: P };
}
