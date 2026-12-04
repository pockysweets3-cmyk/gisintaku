'use strict';
/* コース: 地形パーツをランダムに並べた一本道(スタート→ゴール)。空に浮かぶ道で、宙返り・ねじれ・巨大生物の背中がある。 */

const STEP = 2;
const TH = {
  meadow: { road: [0xB79B6E, 0xAB8F63], edge: 0x6FA844, under: 0x8A6C4A, kerb: [0xE8413C, 0xFFFFFF], dash: 1, accent: 0x4CB944 },
  rainbow: { road: null, edge: 0xFFFFFF, under: 0x2E86DE, kerb: [0xFFE23F, 0xFFFFFF], dash: 0, accent: 0xFF4F9A },
  whale: { road: [0x5E87B4, 0x557DAA], edge: 0x4F78A8, under: 0x4F78A8, kerb: [0x4F78A8, 0x4F78A8], dash: 1, accent: 0x4F78A8, thick: 0.5 },
  snake: { road: [0x58AE5B, 0x4C9F50], edge: 0xF4D44D, under: 0xEDE08C, kerb: [0xF4D44D, 0xF4D44D], dash: 0, accent: 0x57B05A, round: 5.5 },
  tongue: { road: [0xF0504A, 0xDD3F3A], edge: 0xC9302C, under: 0xB52A26, kerb: [0xC9302C, 0xC9302C], dash: 0, accent: 0xF0504A, thick: 0.8 },
  volcano: { road: [0x5E5050, 0x524545], edge: 0xFF7A1A, under: 0x3A2C2C, kerb: [0xFF7A1A, 0x2A2020], dash: 0, accent: 0xFF5A1A },
  desert: { road: [0xD2A66A, 0xC6995E], edge: 0xB98444, under: 0x9A6A3E, kerb: [0x2E86DE, 0xFFFFFF], dash: 1, accent: 0xF2994A },
};
for (const k in TH) { const t = TH[k]; if (t.road) t.road = t.road.map(hex); for (const f of ['edge', 'under', 'accent']) t[f] = hex(t[f]); t.kerb = t.kerb.map(hex); }
function hsv(h, s, v) { const f = (n) => { const k = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return [f(5), f(3), f(1)]; }

let TRK = null;

function genLayout(rng) {
  const S = { P: [], T: [], R: [], U: [], W: [], rail: [], th: [], gap: [], part: [] };
  const F = { pads: [], ramps: [], boxes: [], apples: [], geysers: [], zones: [], tornados: [], gaps: [], props: [], gates: [], lines: [] };
  let psi = 0, theta = 0, roll = 0, P = [0, 0, 0], partIdx = 0;
  const cur = () => S.P.length * STEP;
  function seg(len, o) {
    o = o || {}; const n = Math.max(1, Math.round(len / STEP)), s0 = cur();
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n, e = o.lin ? 1 : 2 * Math.sin(Math.PI * u) ** 2;
      const dpsi = ((o.dpsi || 0) / n) * e, dth = ((o.dth || 0) / n) * e, dro = ((o.droll || 0) / n) * e;
      const ct = Math.cos(theta), T = [Math.sin(psi) * ct, Math.sin(theta), Math.cos(psi) * ct], R0 = [Math.cos(psi), 0, -Math.sin(psi)], U0 = V3.cross(T, R0);
      const phi = roll + clamp(-(dpsi / STEP) * 15, -0.42, 0.42), c = Math.cos(phi), s = Math.sin(phi);
      S.P.push(P); S.T.push(T); S.R.push(V3.add(V3.scale(R0, c), V3.scale(U0, s))); S.U.push(V3.add(V3.scale(R0, -s), V3.scale(U0, c)));
      S.W.push(o.W || 11); S.rail.push(o.rail ? 1 : 0); S.th.push(o.th || 'meadow'); S.gap.push(o.gap ? 1 : 0); S.part.push(partIdx);
      P = V3.add(V3.mad(P, T, STEP), V3.scale(R0, (o.shift || 0) * STEP));
      psi += dpsi; theta += dth; roll += dro;
    }
    if (o.gap) F.gaps.push({ s0, s1: cur() });
    return s0;
  }
  const apples = (s0, s1, x0, x1, y, every) => { for (let s = s0; s <= s1; s += every || 7) F.apples.push({ s, x: lerp(x0, x1, (s - s0) / (s1 - s0 || 1)), y: y || 0 }); };
  const boxRow = (s, W) => { for (const x of [-0.62, -0.21, 0.21, 0.62]) F.boxes.push({ s, x: x * (W || 11), t: 0 }); };
  const pad = (s, x) => F.pads.push({ s, x: x || 0 });
  const gate = (th) => F.gates.push({ s: cur() + 4, th });
  const ramp = (s1, len, h, vy) => F.ramps.push({ s0: s1 - len, s1, h, vy });
  const sign = () => (rng() < 0.5 ? -1 : 1);

  const parts = {
    sCurve() {
      const d = sign(); gate('meadow');
      seg(40, { rail: 1 }); const b = seg(110, { dpsi: 1.15 * d, rail: 1 }); boxRow(b + 6); apples(b + 30, b + 100, 6.5 * d, 7.5 * d);
      const c = seg(150, { dpsi: -2.05 * d, rail: 1 }); apples(c + 35, c + 125, -7.5 * d, -7.5 * d);
      const e = seg(110, { dpsi: 0.9 * d, rail: 1 }); pad(e + 92, 0);
    },
    hairpin() {
      const d = sign(); gate('desert');
      const a = seg(50, { th: 'desert', rail: 1 }); boxRow(a + 20);
      const b = seg(160, { dpsi: Math.PI * 0.94 * d, dth: -0.05, th: 'desert', rail: 1 }); apples(b + 30, b + 135, 7.5 * d, 7.5 * d);
      const c = seg(50, { th: 'desert', dth: 0.05, rail: 1 }); pad(c + 20, -4 * d);
    },
    loop() {
      const d = sign(); gate('rainbow');
      const a = seg(64, { th: 'rainbow', rail: 1 }); pad(a + 18, 0); pad(a + 44, 0);
      const b = seg(190, { dth: Math.PI * 2, lin: 1, shift: 0.19 * d, th: 'rainbow', rail: 1 }); apples(b + 20, b + 170, 0, 0, 0, 9);
      const c = seg(50, { th: 'rainbow', rail: 1 }); boxRow(c + 24);
    },
    corkscrew() {
      const d = sign(); gate('rainbow');
      const a = seg(36, { th: 'rainbow', rail: 1, W: 10 }); pad(a + 14, 0);
      const b = seg(230, { droll: Math.PI * 2 * d, th: 'rainbow', rail: 1, W: 10 });
      for (let s = b + 14; s < b + 220; s += 8) F.apples.push({ s, x: Math.sin((s - b) / 22) * 6, y: 0 });
      const c = seg(36, { th: 'rainbow', rail: 1, W: 10 }); boxRow(c + 14, 10);
    },
    whale() {
      gate('whale');
      const a = seg(44, { dth: 0.16, rail: 1 }); boxRow(a + 14);
      const b = seg(200, { dth: -0.32, lin: 1, th: 'whale', W: 15 });
      F.props.push({ kind: 'whale', s: b + 100 });
      const gx = [-6, 5, -3]; [44, 100, 156].forEach((o, i) => { F.geysers.push({ s: b + o, x: gx[i], ph: i * 0.9 }); F.apples.push({ s: b + o, x: gx[i], y: 9 }, { s: b + o + 6, x: gx[i], y: 12 }, { s: b + o + 12, x: gx[i], y: 9 }); });
      apples(b + 20, b + 180, 9, 9, 0, 12);
      seg(44, { dth: 0.16, rail: 1 });
    },
    snake() {
      const d = sign(); gate('snake');
      const a = seg(30, { th: 'snake', W: 12 }); F.props.push({ kind: 'snakeTail', s: a + 2 }); boxRow(a + 16, 12);
      const b = seg(84, { dpsi: 0.85 * d, dth: 0.07, th: 'snake', W: 12 }); apples(b + 14, b + 70, 5 * d, 6 * d);
      const c = seg(90, { dpsi: -1.5 * d, dth: -0.14, th: 'snake', W: 12 }); apples(c + 14, c + 76, -6 * d, -6 * d);
      const e = seg(84, { dpsi: 1.3 * d, dth: 0.14, th: 'snake', W: 12 }); apples(e + 14, e + 70, 6 * d, 6 * d);
      seg(64, { dpsi: -0.65 * d, dth: -0.07, th: 'snake', W: 12 });
      const h = seg(40, { th: 'snake', W: 12 }); F.props.push({ kind: 'snakeHead', s: h + 22 }); pad(h + 8, 0);
      const t = seg(18, { th: 'tongue', W: 8 }); ramp(t + 18, 14, 3.2, 19);
      const g = seg(44, { gap: 1, dth: -0.1 }); apples(g + 6, g + 38, 0, 0, 7, 8);
      const l = seg(64, { dth: 0.1, rail: 1 }); boxRow(l + 30);
    },
    jump() {
      gate('meadow');
      const a = seg(60, { rail: 1 }); pad(a + 20, 0); ramp(a + 60, 14, 3.4, 19);
      const g = seg(46, { gap: 1, dth: -0.12 }); apples(g + 4, g + 42, -5, -5, 7, 8); apples(g + 4, g + 42, 5, 5, 7, 8);
      const l = seg(50, { dth: 0.12, rail: 1 }); pad(l + 30, 0); ramp(l + 50, 14, 3.4, 19);
      const g2 = seg(46, { gap: 1, dth: -0.12 }); apples(g2 + 4, g2 + 42, 0, 0, 7, 8);
      const l2 = seg(70, { dth: 0.12, rail: 1 }); boxRow(l2 + 40);
    },
    meteor() {
      const d = sign(); gate('volcano');
      const a = seg(60, { dpsi: -0.25 * d, th: 'volcano', rail: 1, W: 13 }); boxRow(a + 20, 13);
      const b = seg(210, { dpsi: 0.75 * d, th: 'volcano', rail: 1, W: 13 }); apples(b + 20, b + 190, -4, 4, 0, 10);
      F.zones.push({ type: 'meteor', s0: a + 30, s1: b + 200 });
    },
    tornado() {
      const d = sign(); gate('desert');
      const a = seg(250, { dpsi: 0.8 * d, th: 'desert', rail: 1, W: 12 }); boxRow(a + 20, 12);
      [70, 130, 190].forEach((o, i) => F.tornados.push({ s: a + o, amp: 8, w: 0.9 + i * 0.25, ph: i * 2.1 }));
      apples(a + 50, a + 210, 0, 0, 0, 10); F.zones.push({ type: 'tornado', s0: a + 40, s1: a + 220 });
    },
    spiral() {
      const d = sign(); gate('rainbow');
      const a = seg(34, { dth: -0.15, th: 'rainbow', rail: 1 }); pad(a + 10, 0);
      const b = seg(290, { dpsi: 5.9 * d, lin: 1, th: 'rainbow', rail: 1 }); apples(b + 20, b + 270, 7.5 * d, 7.5 * d, 0, 9); boxRow(b + 150); pad(b + 260, 6 * d);
      seg(34, { dth: 0.15, th: 'rainbow', rail: 1 });
    },
  };
  // スタート
  const a0 = seg(190, { rail: 1, W: 12 }); const startS = a0 + 44; apples(a0 + 100, a0 + 160, 0, 0, 0, 10); F.lines.push({ s: startS + 3, goal: 0 });
  // 並び: クジラ + 宙返り系 + ほか5つ
  const flips = ['loop', 'corkscrew'], f1 = rng.pick(flips);
  let pool = ['sCurve', 'hairpin', 'snake', 'jump', 'meteor', 'tornado', 'spiral', f1 === 'loop' ? 'corkscrew' : 'loop'];
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  let order = ['whale', f1, ...pool.slice(0, 5)];
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const info = [];
  for (const name of order) { partIdx++; const s0 = cur(); parts[name](); info.push({ name, s0, s1: cur() }); }
  // ゴール
  partIdx++; gate('meadow'); const z = seg(90, { rail: 1, W: 12 }); const goalS = z + 60; F.lines.push({ s: goalS, goal: 1 }); pad(z + 10, 0);
  seg(220, { rail: 1, W: 12 });
  const n = S.P.length; S.kappa = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) S.kappa[i] = V3.dot(V3.sub(S.T[i + 1], S.T[i]), S.R[i]) / STEP;
  const W2 = S.W.slice(); for (let i = 3; i < n - 3; i++) { let a = 0; for (let k = -3; k <= 3; k++) a += W2[i + k]; S.W[i] = a / 7; }
  return { S, F, n, len: (n - 1) * STEP, startS, goalS, info, order };
}

function selfHit(t) {
  const P = t.S.P, n = t.n;
  for (let i = 0; i < n; i += 2) for (let j = i + 44; j < n; j += 2) {
    const dx = P[i][0] - P[j][0], dy = P[i][1] - P[j][1], dz = P[i][2] - P[j][2];
    if (dx * dx + dy * dy + dz * dz < 30 * 30) return true;
  }
  return false;
}

function buildTrack(seed) {
  if (TRK) { TRK.chunks.forEach((c) => { GFX.free(c.mesh); GFX.free(c.cmesh); }); }
  let t = null;
  for (let k = 0; k < 60; k++) { t = genLayout(RNG((seed * 9973 + k * 7919) >>> 0)); if (!selfHit(t)) break; }
  const S = t.S, F = t.F, n = t.n, rng = RNG(seed + 5);
  t.seed = seed;
  t.frame = (s) => {
    const f = clamp(s / STEP, 0, n - 1.001), i = f | 0, u = f - i;
    return { P: V3.lerp(S.P[i], S.P[i + 1], u), T: V3.norm(V3.lerp(S.T[i], S.T[i + 1], u)), R: V3.norm(V3.lerp(S.R[i], S.R[i + 1], u)), U: V3.norm(V3.lerp(S.U[i], S.U[i + 1], u)) };
  };
  t.pos = (s, x, y) => { const f = t.frame(s); return V3.mad(V3.mad(f.P, f.R, x), f.U, y); };
  t.idx = (s) => clamp(Math.round(s / STEP), 0, n - 1);
  t.W = (s) => { const f = clamp(s / STEP, 0, n - 1.001), i = f | 0; return lerp(S.W[i], S.W[i + 1], f - i); };
  t.kappa = (s) => { const f = clamp(s / STEP, 0, n - 1.001), i = f | 0; return lerp(S.kappa[i], S.kappa[i + 1], f - i); };
  t.rail = (s) => S.rail[t.idx(s)];
  t.gapAt = (s) => { for (const g of F.gaps) if (s > g.s0 - 0.5 && s < g.s1 - 0.5) return g; return null; };
  t.rampAt = (s) => { for (const r of F.ramps) if (s >= r.s0 && s <= r.s1) return r; return null; };
  t.groundH = (s) => { const r = t.rampAt(s); return r ? (r.h * (s - r.s0)) / (r.s1 - r.s0) : 0; };
  t.zoneAt = (s, type) => { for (const z of F.zones) if (z.type === type && s >= z.s0 && s <= z.s1) return z; return null; };
  t.themeAt = (s) => S.th[t.idx(s)];

  const pt = (i, x, y) => V3.mad(V3.mad(S.P[i], S.R[i], x), S.U[i], y);
  const fm = (i) => M4.basis(S.R[i], S.U[i], S.T[i], S.P[i]);
  const MAT = { meadow: 1, desert: 1, rainbow: 7, whale: 5, snake: 6, tongue: 5, volcano: 8 }, SIDE = { meadow: 3, desert: 3, rainbow: 7, whale: 5, snake: 6, tongue: 5, volcano: 8 };
  /* 空の飾り(なめらかな陰影) */
  const island = (g, c, r) => {
    const m = T_(c[0], c[1], c[2]);
    g.mat = 2; g.sphere(1, hex(0x6DB44A), MM(m, S_(r, r * 0.22, r)), 12, 5);
    g.mat = 3; g.cyl(0.05 * r, r * 0.92, r * 1.3, hex(0x9A7A58), MM(m, T_(0, -r * 1.3, 0)), 10); g.cyl(0.02 * r, r * 0.4, r * 0.8, hex(0x8A6C4E), MM(m, T_(r * 0.3, -r * 1.75, r * 0.1)), 7);
    const k = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < k; i++) {
      const a = rng() * 6.28, d = rng() * r * 0.55, h = rng.range(3, 6.5), tm = MM(m, T_(Math.cos(a) * d, r * 0.15, Math.sin(a) * d));
      g.mat = 3; g.cyl(0.42, 0.26, h, hex(0x6E4A2C), tm, 6);
      g.mat = 2; const fc = rng() < 0.25 ? hex(0xE58BA8) : hex(0x2F8A3E);
      for (let q = 0; q < 3; q++) g.sphere(1, fc, MM(tm, T_(Math.cos(q * 2.1) * h * 0.2, h + 0.6 + (q === 0 ? h * 0.25 : 0), Math.sin(q * 2.1) * h * 0.2), S_(h * 0.38, h * 0.36, h * 0.38)), 8, 5);
    }
  };
  const cloud = (g, c, r) => { g.mat = 4; const k = 4 + Math.floor(rng() * 3); for (let i = 0; i < k; i++) { const q = r * rng.range(0.6, 1.05); g.sphere(1, WHITE, MM(T_(c[0] + (i - k / 2) * r * 0.7, c[1] + rng.range(-0.15, 0.25) * r, c[2] + rng.range(-0.5, 0.5) * r), S_(q, q * 0.62, q * rng.range(0.8, 1.1))), 10, 6); } g.sphere(1, WHITE, MM(T_(c[0], c[1] - r * 0.22, c[2]), S_(r * k * 0.42, r * 0.3, r * 0.9)), 10, 5); };
  const spire = (g, c, h) => { const m = T_(c[0], c[1], c[2]); g.mat = 8; g.cyl(h * 0.22, h * 0.05, h, hex(0x4A3A3A), m, 7); g.cyl(h * 0.2, 0.01, h * 0.6, hex(0x3A2C2C), MM(m, RX(Math.PI)), 7); g.sphere(1, hex(0xFF7A1A), MM(m, T_(0, h, 0), S_(h * 0.07, h * 0.07, h * 0.07)), 6, 4); };
  const mesa = (g, c, r) => { const m = T_(c[0], c[1], c[2]); g.mat = 3; g.cyl(r, r * 0.8, r * 0.7, hex(0xC97B44), m, 9); g.cyl(r * 0.75, r * 0.6, r * 0.5, hex(0xD9924F), MM(m, T_(0, r * 0.7, 0)), 9); g.cyl(0.1 * r, r, r, hex(0xA9623A), MM(m, T_(0, -r, 0)), 9);
    g.mat = 2; const cm = MM(m, T_(r * 0.3, r * 1.2, 0)); g.cyl(0.5, 0.45, 4, hex(0x3C8A44), cm, 7); g.cyl(0.35, 0.3, 1.8, hex(0x3C8A44), MM(cm, T_(0.5, 1.5, 0), RZ(-0.9)), 6); };

  const clearOf = (c, rad) => { const r2 = rad * rad; for (let k = 0; k < n; k += 3) { const q = S.P[k], dx = q[0] - c[0], dy = q[1] - c[1], dz = q[2] - c[2]; if (dx * dx + dy * dy + dz * dz < r2) return false; } return true; };
  const CH = 50; t.chunks = [];
  for (let i0 = 0; i0 < n - 1; i0 += CH) {
    const g = new Geo(), cg = new Geo(), i1 = Math.min(n - 1, i0 + CH); g.smooth = true; cg.smooth = true;
    for (let i = i0; i < i1; i++) {
      const j = i + 1, name0 = S.th[i], th = TH[name0], Wi = S.W[i], Wj = S.W[j], rail = S.rail[i], Ui = S.U[i], Uj = S.U[j];
      if (!S.gap[i]) {
        const lane = th.road ? th.road[(i >> 2) & 1] : hsv(((i * 0.021) % 1 + 1) % 1, 0.55, 1);
        const edge = rail ? th.kerb[(i >> 1) & 1] : th.edge, mid = th.dash && (i % 4) < 2 ? hex(0xF2EEE0) : lane;
        const xs = [-1, -1 + 1.3 / Wi, -0.3 / Wi, 0.3 / Wi, 1 - 1.3 / Wi, 1], cs = [edge, lane, mid, lane, edge];
        for (let k = 0; k < 5; k++) { g.mat = (k === 0 || k === 4) && rail ? 9 : MAT[name0]; g.quadN(pt(i, xs[k] * Wi, 0), pt(i, xs[k + 1] * Wi, 0), pt(j, xs[k + 1] * Wj, 0), pt(j, xs[k] * Wj, 0), Ui, Ui, Uj, Uj, cs[k]); }
        const inC = pt(i, 0, -0.6); g.mat = SIDE[name0];
        if (th.round) {
          const dp = th.round; let pa = [-1, 0];
          const nr = (k, q) => V3.norm(V3.add(V3.scale(S.R[k], q[0]), V3.scale(S.U[k], q[1] - 0.15)));
          for (let k = 1; k <= 8; k++) { const a = (k / 8) * Math.PI, pb = [-Math.cos(a), -Math.sin(a)]; g.quadN(pt(i, pa[0] * Wi, pa[1] * dp), pt(j, pa[0] * Wj, pa[1] * dp), pt(j, pb[0] * Wj, pb[1] * dp), pt(i, pb[0] * Wi, pb[1] * dp), nr(i, pa), nr(j, pa), nr(j, pb), nr(i, pb), k <= 2 || k >= 7 ? th.road[1] : th.under); pa = pb; }
        } else {
          const tk = th.thick || 1.3;
          for (const sd of [-1, 1]) g.quad(pt(i, sd * Wi, 0), pt(j, sd * Wj, 0), pt(j, sd * Wj, -tk), pt(i, sd * Wi, -tk), th.under, inC);
          g.quad(pt(i, -Wi, -tk), pt(i, Wi, -tk), pt(j, Wj, -tk), pt(j, -Wj, -tk), V3.scale(th.under, 0.8), inC);
        }
        if (rail) { g.mat = 9; for (const sd of [-1, 1]) {
          const c = (i >> 1) & 1 ? th.kerb[0] : th.kerb[1], ins = pt(i, sd * (Wi + 0.3), 0.4);
          g.quad(pt(i, sd * Wi, 0), pt(j, sd * Wj, 0), pt(j, sd * Wj, 1), pt(i, sd * Wi, 1), c, ins);
          g.quad(pt(i, sd * Wi, 1), pt(j, sd * Wj, 1), pt(j, sd * (Wj + 0.6), 1), pt(i, sd * (Wi + 0.6), 1), hex(0xECE8DC), ins);
          g.quad(pt(i, sd * (Wi + 0.6), -0.4), pt(j, sd * (Wj + 0.6), -0.4), pt(j, sd * (Wj + 0.6), 1), pt(i, sd * (Wi + 0.6), 1), c, ins);
        } }
      }
      // 飾り
      if (i % 6 === 0) {
        const name = S.th[i];
        for (const sd of [-1, 1]) {
          if (name === 'meadow' && rng() < 0.6) { const c = V3.add(pt(i, sd * (Wi + rng.range(22, 70)), 0), [0, rng.range(-26, 4), 0]), r = rng.range(7, 15); if (clearOf(c, r + 14)) island(g, c, r); }
          if (name === 'desert' && rng() < 0.55) { const c = V3.add(pt(i, sd * (Wi + rng.range(24, 70)), 0), [0, rng.range(-30, -4), 0]), r = rng.range(6, 12); if (clearOf(c, r + 14)) mesa(g, c, r); }
          if (name === 'volcano' && rng() < 0.7) { const c = V3.add(pt(i, sd * (Wi + rng.range(10, 50)), 0), [0, rng.range(-30, -8), 0]), h = rng.range(14, 34); if (clearOf(V3.add(c, [0, h * 0.5, 0]), h * 0.5 + 12)) spire(g, c, h); }
          if (rng() < 0.5) { const c = V3.add(pt(i, sd * rng.range(80, 260), 0), [0, rng.range(-90, 60), 0]), r = rng.range(9, 22); if (clearOf(c, r * 3.2 + 30)) cloud(cg, c, r); }
        }
        if (name === 'rainbow' && i % 12 === 0) { g.mat = 7; for (let k = 0; k < 12; k++) { const a = (k / 12) * 6.283, rr = Wi + 9; g.box(1.6, 1.6, 1.6, hsv((k / 12 + i * 0.01) % 1, 0.6, 1), MM(fm(i), T_(Math.cos(a) * rr, Math.sin(a) * rr + 2, 0), RZ(a), RX(0.7))); } }
      }
    }
    g.mat = 9;
    // 門
    for (const gt of F.gates) { const i = t.idx(gt.s); if (i >= i0 && i < i1) { const W = S.W[i], m = fm(i), c = TH[gt.th].accent;
      for (const sd of [-1, 1]) g.box(1.8, 15, 1.8, c, MM(m, T_(sd * (W + 1.8), 7, 0)));
      g.box(W * 2 + 5.4, 2.6, 1.8, c, MM(m, T_(0, 15.5, 0))); for (let k = -3; k <= 3; k++) g.box(1.2, 1.2, 2.0, k % 2 ? hex(0xECE8DC) : hex(0xF2C230), MM(m, T_(k * W * 0.27, 15.5, 0), RZ(0.78))); } }
    // スタートとゴールの線
    for (const ln of F.lines) { const i = t.idx(ln.s); if (i >= i0 && i < i1) { const W = S.W[i], m = fm(i);
      for (let r = 0; r < 2; r++) for (let k = 0; k < 16; k++) g.box((W * 2) / 16, 0.06, 1.4, (k + r) % 2 ? hex(0xECE8DC) : BLACK, MM(m, T_(-W + ((k + 0.5) * W * 2) / 16, 0.04, r * 1.4)));
      if (ln.goal) { for (const sd of [-1, 1]) g.box(2, 20, 2, hex(0xD8382F), MM(m, T_(sd * (W + 2), 10, 0)));
        for (let r = 0; r < 3; r++) for (let k = 0; k < 18; k++) g.box((W * 2 + 6) / 18, 1.5, 0.6, (k + r) % 2 ? hex(0xECE8DC) : BLACK, MM(m, T_(-W - 3 + ((k + 0.5) * (W * 2 + 6)) / 18, 16.5 + r * 1.5, 0))); } } }
    // ジャンプ台
    for (const rp of F.ramps) { const i = t.idx(rp.s0); if (i >= i0 && i < i1) { const K = 4; let pa = t.frame(rp.s0);
      for (let k = 1; k <= K; k++) { const sb = lerp(rp.s0, rp.s1, k / K), pb = t.frame(sb), ha = (rp.h * (k - 1)) / K, hb = (rp.h * k) / K, W = t.W(sb) - 0.2;
        const A = (f, x, y) => V3.mad(V3.mad(f.P, f.R, x), f.U, y), ins = A(pa, 0, -1);
        for (let q = 0; q < 6; q++) { const x0 = -W + (q * W) / 3, x1 = x0 + W / 3; g.quad(A(pa, x0, ha + 0.03), A(pa, x1, ha + 0.03), A(pb, x1, hb + 0.03), A(pb, x0, hb + 0.03), (q + k) % 2 ? hex(0xF08A24) : hex(0xF2C230), ins); }
        for (const sd of [-1, 1]) g.quad(A(pa, sd * W, 0), A(pb, sd * W, 0), A(pb, sd * W, hb), A(pa, sd * W, ha), hex(0xB85E1C), A(pa, 0, 0));
        if (k === K) g.quad(A(pb, -W, -1), A(pb, W, -1), A(pb, W, hb), A(pb, -W, hb), hex(0xB85E1C), A(pa, 0, 0));
        pa = pb; } } }
    // 潮吹きの穴
    g.mat = 5; for (const gy of F.geysers) { const i = t.idx(gy.s); if (i >= i0 && i < i1) g.cyl(2.6, 2.2, 0.3, hex(0x2A466C), MM(fm(i), T_(gy.x, 0, 0)), 12); }
    const mid = S.P[Math.min(n - 1, i0 + (CH >> 1))];
    t.chunks.push({ mesh: GFX.mesh(g), cmesh: GFX.mesh(cg), c: mid, i0, i1 });
  }
  /* 巨大生物 */
  t.props = F.props.map((p) => {
    const f = t.frame(p.s);
    if (p.kind === 'whale') return { mesh: MODELS.whale, m: M4.basis(f.R, f.U, f.T, V3.mad(f.P, f.U, -22.6)), c: f.P };
    if (p.kind === 'snakeHead') return { mesh: MODELS.snakeHead, m: M4.basis(f.R, f.U, f.T, f.P), c: f.P };
    return { mesh: MODELS.snakeTail, m: M4.basis(f.R, f.U, f.T, f.P), c: f.P };
  });
  let minY = 1e9; for (const p of S.P) minY = Math.min(minY, p[1]); t.minY = minY;
  TRK = t; return t;
}

function buildWorldModels() {
  const skin = hex(0x46709E), belly = hex(0xD8E2EC), dark = hex(0x365A86);
  const w = new Geo(); w.smooth = true; w.mat = 5;
  ell(w, [0, 0, 0], [30, 22, 117], (p) => (p[1] < -0.25 ? belly : p[1] > 0.93 ? dark : skin), 28, 18);
  ell(w, [0, 4, -112], [7, 7, 20], skin, 10, 6); ell(w, [15, 9, -132], [17, 2.2, 10], dark, 10, 5, RY(0.45)); ell(w, [-15, 9, -132], [17, 2.2, 10], dark, 10, 5, RY(-0.45));
  ell(w, [34, -10, 36], [17, 2.2, 9], dark, 10, 5, RZ(-0.5)); ell(w, [-34, -10, 36], [17, 2.2, 9], dark, 10, 5, RZ(0.5));
  w.mat = 7; eye(w, [25.5, -2, 84], 2.6, [0.8, 0, 0.5]); eye(w, [-25.5, -2, 84], 2.6, [-0.8, 0, 0.5]);
  w.mat = 5; for (let i = 0; i < 7; i++) bx(w, [0, -19.5 + Math.abs(i - 3) * 0.6, 70 + i * 6], [(7 - Math.abs(i - 3)) * 5, 0.5, 0.9], hex(0xB4C4D6));
  MODELS.whale = GFX.mesh(w);
  const G = hex(0x4FA653), Yb = hex(0xE4D680), sh = new Geo(); sh.smooth = true; sh.mat = 6;
  ell(sh, [0, -7.4, 6], [16.5, 7.2, 25], (p) => (p[1] < -0.2 ? Yb : G), 20, 12);
  sh.mat = 7; for (const sd of [-1, 1]) { ell(sh, [sd * 12.5, -2.2, 16], [3.4, 3.4, 3.4], hex(0xF2D230), 10, 7); bx(sh, [sd * 14.6, -1.6, 17.8], [0.9, 4.2, 1.6], BLACK, RY(sd * 0.6)); ell(sh, [sd * 5, -3.2, 29.5], [0.9, 0.7, 0.6], BLACK, 6, 4); }
  MODELS.snakeHead = GFX.mesh(sh);
  const st = new Geo(); st.smooth = true; st.mat = 6; st.cyl(11, 0.3, 70, G, MM(T_(0, -6, 0), RX(-Math.PI / 2 - 0.25)), 14); MODELS.snakeTail = GFX.mesh(st);
  const sky = new Geo(); sky.sphere(1, WHITE, null, 16, 12); MODELS.sky = GFX.mesh(sky);
  const sea = new Geo(); sea.mat = 10; sea.quadN([-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1], [0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0], WHITE); MODELS.sea = GFX.mesh(sea);
}
