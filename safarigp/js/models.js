'use strict';
/* 動物・乗り手・小物の形。すべてコードで組み立てる(+Zが前、+Yが上、足元がy=0)。 */

const T_ = M4.trans, S_ = M4.scale, RX = M4.rotX, RY = M4.rotY, RZ = M4.rotZ, MM = M4.mulN;
const ell = (g, c, r, col, seg, rings, rot) => g.sphere(1, col, rot ? MM(T_(c[0], c[1], c[2]), rot, S_(r[0], r[1], r[2])) : MM(T_(c[0], c[1], c[2]), S_(r[0], r[1], r[2])), seg || 8, rings || 6);
const bx = (g, c, s, col, rot) => g.box(s[0], s[1], s[2], col, rot ? MM(T_(c[0], c[1], c[2]), rot) : T_(c[0], c[1], c[2]));
const WHITE = hex(0xffffff), BLACK = hex(0x1b1b22);
function eye(g, c, r, look) { // look: 瞳をずらす向き
  ell(g, c, [r, r, r], WHITE, 6, 4);
  ell(g, [c[0] + look[0] * r * 0.55, c[1] + look[1] * r * 0.55, c[2] + look[2] * r * 0.55], [r * 0.58, r * 0.58, r * 0.58], BLACK, 6, 4);
}
/* 楕円体の表面に斑点を散らす */
function spots(g, rng, c, r, col, n, size, yMin) {
  for (let i = 0; i < n; i++) {
    const th = rng.range(0, Math.PI * 2), y = rng.range(yMin === undefined ? -0.2 : yMin, 0.95), q = Math.sqrt(1 - y * y);
    const d = [q * Math.cos(th), y, q * Math.sin(th)];
    const s = size * rng.range(0.7, 1.25);
    ell(g, [c[0] + d[0] * r[0] * 0.96, c[1] + d[1] * r[1] * 0.96, c[2] + d[2] * r[2] * 0.96], [s, s, s], col, 5, 3);
  }
}
const part = (g, pivot) => ({ mesh: GFX.mesh(g), pivot });

const MODELS = {};
const ANIMALS = [
  { id: 'giraffe', name: 'キリン', ability: 'ロングネック・ストライク', color: 0xF2B93B, top: 34.5, acc: 15, turn: 1.45, weight: 1.0, stat: [3, 3, 2],
    ret: { speed: 21, over: 7, lat: 7, err: 1.5 } },
  { id: 'elephant', name: 'ゾウ', ability: '大放水', color: 0x7F9BC0, top: 33.2, acc: 12, turn: 1.3, weight: 2.2, stat: [2, 1, 2],
    ret: { speed: 13, over: 0, lat: 9, err: 0 } },
  { id: 'cheetah', name: 'チーター', ability: 'マッハ', color: 0xF08A2E, top: 35.2, acc: 20, turn: 1.6, weight: 0.7, stat: [5, 5, 3],
    ret: { speed: 52, over: 30, lat: 2.5, err: 4.5 } },
  { id: 'kangaroo', name: 'カンガルー', ability: '成層圏ジャンプ', color: 0xC9824A, top: 33.5, acc: 19, turn: 1.95, weight: 0.9, stat: [3, 4, 5],
    ret: { speed: 22, over: 9, lat: 6, err: 2, hop: true } },
  { id: 'penguin', name: 'ペンギン', ability: '氷河期', color: 0x3E4A6B, top: 32, acc: 16, turn: 1.75, weight: 0.8, stat: [2, 3, 4],
    ret: { speed: 27, over: 20, lat: 3, err: 3 } },
  { id: 'gorilla', name: 'ゴリラ', ability: 'ライバル投げ', color: 0x4A4A58, top: 33.5, acc: 14, turn: 1.5, weight: 1.9, stat: [3, 2, 3],
    ret: { speed: 18, over: 0, lat: 8, err: 0, chest: true } },
];

function buildModels() {
  const rng = RNG(77);
  /* ---- 乗り手 ---- */
  {
    const skin = hex(0xF6C9A0);
    const torso = new Geo(); bx(torso, [0, 0.42, 0], [0.56, 0.7, 0.4], WHITE); // 色はtintでつける
    const head = new Geo(); ell(head, [0, 0.3, 0], [0.36, 0.36, 0.36], skin, 8, 6);
    eye(head, [0.14, 0.32, 0.3], 0.07, [0, 0, 1]); eye(head, [-0.14, 0.32, 0.3], 0.07, [0, 0, 1]);
    const helmet = new Geo(); helmet.sphere(1, WHITE, MM(T_(0, 0.56, -0.03), S_(0.42, 0.28, 0.44)), 8, 4);
    bx(helmet, [0, 0.47, 0.36], [0.5, 0.06, 0.22], WHITE);
    const arm = new Geo(); bx(arm, [0, -0.24, 0], [0.16, 0.5, 0.16], WHITE); ell(arm, [0, -0.52, 0], [0.1, 0.1, 0.1], skin, 5, 3);
    const leg = new Geo(); bx(leg, [0, -0.27, 0], [0.2, 0.56, 0.2], hex(0x39415a)); bx(leg, [0, -0.58, 0.07], [0.22, 0.12, 0.36], hex(0x26262e));
    MODELS.rider = { torso: GFX.mesh(torso), head: GFX.mesh(head), helmet: GFX.mesh(helmet), arm: GFX.mesh(arm), leg: GFX.mesh(leg) };
  }
  /* ---- キリン ---- */
  {
    const Y = hex(0xF4C752), B = hex(0x9A5A22), D = hex(0x5b3a1c), C = hex(0xFBE7B0);
    const body = new Geo(); ell(body, [0, 3.0, 0], [0.85, 0.8, 1.5], Y); spots(body, rng, [0, 3.0, 0], [0.85, 0.8, 1.5], B, 22, 0.24, -0.5);
    const leg = () => { const g = new Geo(); bx(g, [0, -1.15, 0], [0.3, 2.3, 0.3], Y); bx(g, [0, -2.32, 0], [0.36, 0.26, 0.38], D); bx(g, [0.16, -0.8, 0], [0.06, 0.4, 0.3], B); return g; };
    const neck = new Geo(); bx(neck, [0, 0.5, 0], [0.56, 1, 0.56], Y);
    for (let i = 0; i < 9; i++) { const s = i % 4, y = 0.1 + (i / 9) * 0.82; const o = [[0.29, 0], [-0.29, 0], [0, 0.29], [0, -0.29]][s]; bx(neck, [o[0], y, o[1]], o[0] ? [0.05, 0.07, 0.3] : [0.3, 0.07, 0.05], B); }
    const seg = new Geo(); bx(seg, [0, 0, 0.5], [0.56, 0.56, 1], Y); bx(seg, [0.29, 0, 0.3], [0.05, 0.3, 0.3], B); bx(seg, [-0.29, 0, 0.7], [0.05, 0.3, 0.3], B); bx(seg, [0, 0.29, 0.5], [0.3, 0.05, 0.3], B);
    const head = new Geo(); bx(head, [0, 0.2, 0.3], [0.62, 0.6, 1.1], Y); bx(head, [0, 0.08, 0.95], [0.5, 0.4, 0.4], C);
    head.cyl(0.07, 0.07, 0.4, B, T_(0.17, 0.48, 0)); head.cyl(0.07, 0.07, 0.4, B, T_(-0.17, 0.48, 0));
    ell(head, [0.17, 0.92, 0], [0.11, 0.11, 0.11], D, 5, 3); ell(head, [-0.17, 0.92, 0], [0.11, 0.11, 0.11], D, 5, 3);
    bx(head, [0.42, 0.42, -0.1], [0.34, 0.16, 0.08], Y, RZ(0.3)); bx(head, [-0.42, 0.42, -0.1], [0.34, 0.16, 0.08], Y, RZ(-0.3));
    eye(head, [0.32, 0.3, 0.5], 0.13, [0.5, 0, 0.8]); eye(head, [-0.32, 0.3, 0.5], 0.13, [-0.5, 0, 0.8]);
    const tail = new Geo(); bx(tail, [0, -0.5, 0], [0.1, 1.0, 0.1], Y); ell(tail, [0, -1.05, 0], [0.14, 0.2, 0.14], D, 5, 3);
    MODELS.giraffe = { body: GFX.mesh(body), legs: [[0.55, 2.4, 1.05], [-0.55, 2.4, 1.05], [0.55, 2.4, -1.05], [-0.55, 2.4, -1.05]].map((p) => part(leg(), p)),
      neck: GFX.mesh(neck), seg: GFX.mesh(seg), head: GFX.mesh(head), tail: GFX.mesh(tail), seat: [0, 3.78, -0.15], h: 6.8 };
  }
  /* ---- ゾウ ---- */
  {
    const G = hex(0x93A9C6), G2 = hex(0x7E94B2), P = hex(0xF2A9B8), I = hex(0xFFF6E0);
    const body = new Geo(); ell(body, [0, 2.6, 0], [1.75, 1.6, 2.4], G, 10, 7);
    const leg = () => { const g = new Geo(); g.cyl(0.55, 0.6, 1.7, G2, T_(0, -1.7, 0)); for (let i = -1; i <= 1; i++) ell(g, [i * 0.3, -1.62, 0.5], [0.13, 0.12, 0.1], I, 5, 3); return g; };
    const head = new Geo(); ell(head, [0, 0, 0.5], [1.25, 1.2, 1.2], G, 10, 7);
    eye(head, [0.75, 0.25, 1.35], 0.2, [0.3, 0, 1]); eye(head, [-0.75, 0.25, 1.35], 0.2, [-0.3, 0, 1]);
    head.cyl(0.16, 0.03, 1.5, I, MM(T_(0.55, -0.6, 1.2), RX(1.9), RZ(0.25))); head.cyl(0.16, 0.03, 1.5, I, MM(T_(-0.55, -0.6, 1.2), RX(1.9), RZ(-0.25)));
    const ear = (sx) => { const g = new Geo(); ell(g, [sx * 0.9, 0, 0], [1.0, 1.3, 0.14], G2, 8, 6); ell(g, [sx * 0.9, 0, 0.08], [0.72, 0.98, 0.1], P, 8, 6); return g; };
    const trunk = new Geo(); trunk.cyl(0.42, 0.34, 0.9, G, T_(0, -0.9, 0)); for (let i = 0; i < 3; i++) bx(trunk, [0, -0.2 - i * 0.28, 0.34], [0.5, 0.05, 0.1], G2);
    const tail = new Geo(); bx(tail, [0, -0.6, 0], [0.12, 1.2, 0.12], G2); ell(tail, [0, -1.25, 0], [0.16, 0.22, 0.16], BLACK, 5, 3);
    MODELS.elephant = { body: GFX.mesh(body), legs: [[1.0, 1.7, 1.4], [-1.0, 1.7, 1.4], [1.0, 1.7, -1.4], [-1.0, 1.7, -1.4]].map((p) => part(leg(), p)),
      head: GFX.mesh(head), earL: GFX.mesh(ear(-1)), earR: GFX.mesh(ear(1)), trunk: GFX.mesh(trunk), tail: GFX.mesh(tail), seat: [0, 4.2, -0.2], h: 4.6 };
  }
  /* ---- チーター ---- */
  {
    const O = hex(0xF4B048), C = hex(0xFFF0CC), K = BLACK;
    const body = new Geo(); ell(body, [0, 1.5, 0], [0.55, 0.58, 1.5], (p) => (p[1] < -0.45 ? C : O)); spots(body, rng, [0, 1.5, 0], [0.55, 0.58, 1.5], K, 26, 0.1, -0.3);
    const leg = () => { const g = new Geo(); bx(g, [0, -0.62, 0], [0.22, 1.25, 0.24], O); bx(g, [0, -1.24, 0.07], [0.26, 0.16, 0.36], C); return g; };
    const head = new Geo(); ell(head, [0, 0.1, 0.25], [0.5, 0.46, 0.5], O); ell(head, [0, -0.05, 0.66], [0.26, 0.2, 0.22], C, 6, 4); ell(head, [0, 0.03, 0.86], [0.08, 0.06, 0.05], K, 5, 3);
    head.cyl(0.14, 0.02, 0.26, O, T_(0.3, 0.42, 0.1), 5); head.cyl(0.14, 0.02, 0.26, O, T_(-0.3, 0.42, 0.1), 5);
    eye(head, [0.24, 0.2, 0.6], 0.11, [0.2, 0, 1]); eye(head, [-0.24, 0.2, 0.6], 0.11, [-0.2, 0, 1]);
    bx(head, [0.2, 0.02, 0.68], [0.04, 0.26, 0.04], K, RZ(0.15)); bx(head, [-0.2, 0.02, 0.68], [0.04, 0.26, 0.04], K, RZ(-0.15)); // 涙の線
    const tail = new Geo(); bx(tail, [0, 0, -0.75], [0.14, 0.14, 1.5], O); for (let i = 0; i < 3; i++) bx(tail, [0, 0, -0.5 - i * 0.4], [0.16, 0.16, 0.12], K); ell(tail, [0, 0, -1.55], [0.12, 0.12, 0.14], C, 5, 3);
    MODELS.cheetah = { body: GFX.mesh(body), legs: [[0.36, 1.25, 1.0], [-0.36, 1.25, 1.0], [0.36, 1.25, -1.0], [-0.36, 1.25, -1.0]].map((p) => part(leg(), p)),
      head: GFX.mesh(head), tail: GFX.mesh(tail), seat: [0, 2.02, -0.15], h: 2.6 };
  }
  /* ---- カンガルー ---- */
  {
    const Br = hex(0xCE8C4E), C = hex(0xF6DDB4), D = hex(0x8A552C);
    const body = new Geo(); ell(body, [0, 2.0, 0.1], [0.72, 1.15, 0.8], (p) => (p[2] > 0.35 && p[1] < 0.5 ? C : Br), 8, 6, RX(0.35));
    ell(body, [0, 1.75, 0.82], [0.26, 0.24, 0.22], Br, 6, 4); // 袋の子ども
    eye(body, [0.1, 1.82, 1.0], 0.06, [0, 0, 1]); eye(body, [-0.1, 1.82, 1.0], 0.06, [0, 0, 1]);
    bx(body, [0.14, 2.02, 0.84], [0.07, 0.22, 0.05], Br); bx(body, [-0.14, 2.02, 0.84], [0.07, 0.22, 0.05], Br);
    const leg = () => { const g = new Geo(); ell(g, [0, -0.35, 0.05], [0.34, 0.62, 0.5], Br, 6, 4); bx(g, [0, -1.0, 0.1], [0.2, 0.7, 0.22], Br); bx(g, [0, -1.33, 0.55], [0.28, 0.16, 1.3], D); return g; };
    const arm = () => { const g = new Geo(); bx(g, [0, -0.3, 0.12], [0.15, 0.62, 0.15], Br, RX(-0.5)); ell(g, [0, -0.55, 0.32], [0.1, 0.1, 0.1], D, 5, 3); return g; };
    const head = new Geo(); ell(head, [0, 0.1, 0.1], [0.44, 0.42, 0.46], Br); ell(head, [0, -0.02, 0.56], [0.24, 0.22, 0.34], C, 6, 4); ell(head, [0, 0.03, 0.9], [0.09, 0.07, 0.06], BLACK, 5, 3);
    head.cyl(0.16, 0.04, 0.8, Br, MM(T_(0.22, 0.4, -0.05), RZ(-0.2)), 5); head.cyl(0.16, 0.04, 0.8, Br, MM(T_(-0.22, 0.4, -0.05), RZ(0.2)), 5);
    eye(head, [0.26, 0.2, 0.4], 0.1, [0.3, 0, 1]); eye(head, [-0.26, 0.2, 0.4], 0.1, [-0.3, 0, 1]);
    const tail = new Geo(); tail.cyl(0.34, 0.08, 2.2, Br, RX(-1.9), 6);
    MODELS.kangaroo = { body: GFX.mesh(body), legs: [[0.5, 1.42, -0.15], [-0.5, 1.42, -0.15]].map((p) => part(leg(), p)), arms: [[0.55, 2.55, 0.55], [-0.55, 2.55, 0.55]].map((p) => part(arm(), p)),
      head: GFX.mesh(head), tail: GFX.mesh(tail), seat: [0, 2.95, -0.62], h: 4.2 };
  }
  /* ---- ペンギン ---- */
  {
    const N = hex(0x2E3550), Wt = hex(0xFDFDF6), Or = hex(0xFF9D2E), Yl = hex(0xFFD84A);
    const body = new Geo(); ell(body, [0, 1.75, 0], [1.1, 1.7, 1.0], (p) => (p[2] > 0.25 ? Wt : N), 10, 7);
    const foot = () => { const g = new Geo(); bx(g, [0, -0.1, 0.3], [0.5, 0.18, 0.9], Or); return g; };
    const flip = (sx) => { const g = new Geo(); ell(g, [sx * 0.1, -0.75, 0], [0.14, 0.9, 0.42], N, 6, 4); return g; };
    const head = new Geo(); ell(head, [0, 0.25, 0], [0.82, 0.78, 0.8], (p) => (p[2] > 0.3 && p[1] < 0.35 ? Wt : N), 10, 7);
    head.cyl(0.26, 0.02, 0.6, Or, MM(T_(0, 0.12, 0.7), RX(Math.PI / 2)), 6);
    eye(head, [0.36, 0.42, 0.62], 0.15, [0, 0, 1]); eye(head, [-0.36, 0.42, 0.62], 0.15, [0, 0, 1]);
    ell(head, [0.6, 0.2, 0.3], [0.18, 0.3, 0.3], Yl, 5, 3); ell(head, [-0.6, 0.2, 0.3], [0.18, 0.3, 0.3], Yl, 5, 3);
    MODELS.penguin = { body: GFX.mesh(body), legs: [[0.48, 0.2, 0.1], [-0.48, 0.2, 0.1]].map((p) => part(foot(), p)), flipL: GFX.mesh(flip(-1)), flipR: GFX.mesh(flip(1)),
      head: GFX.mesh(head), seat: [0, 2.9, -0.95], h: 4.3 };
  }
  /* ---- ゴリラ ---- */
  {
    const K = hex(0x41414F), K2 = hex(0x32323E), Sv = hex(0xA9B2C2), F = hex(0x6C6C78);
    const body = new Geo(); ell(body, [0, 2.15, 0.15], [1.25, 1.1, 1.4], (p) => (p[1] > 0.35 && p[2] < 0.2 ? Sv : K), 10, 7, RX(-0.35));
    ell(body, [0, 2.2, 1.05], [0.9, 0.7, 0.5], F, 8, 5);
    const arm = () => { const g = new Geo(); ell(g, [0, -0.3, 0], [0.5, 0.6, 0.5], K, 6, 4); g.cyl(0.36, 0.42, 1.7, K2, T_(0, -2.2, 0), 6); ell(g, [0, -2.3, 0.1], [0.44, 0.3, 0.5], F, 6, 4); return g; };
    const leg = () => { const g = new Geo(); g.cyl(0.36, 0.44, 1.1, K2, T_(0, -1.15, 0), 6); bx(g, [0, -1.15, 0.2], [0.5, 0.2, 0.8], F); return g; };
    const head = new Geo(); ell(head, [0, 0.15, 0], [0.74, 0.8, 0.74], K); ell(head, [0, 0.72, -0.1], [0.5, 0.42, 0.5], K, 6, 4);
    ell(head, [0, -0.12, 0.55], [0.5, 0.42, 0.36], F, 8, 5); bx(head, [0, 0.36, 0.56], [1.05, 0.2, 0.3], K2);
    eye(head, [0.26, 0.2, 0.66], 0.1, [0, 0, 1]); eye(head, [-0.26, 0.2, 0.66], 0.1, [0, 0, 1]);
    bx(head, [0.1, -0.05, 0.9], [0.07, 0.07, 0.05], BLACK); bx(head, [-0.1, -0.05, 0.9], [0.07, 0.07, 0.05], BLACK);
    MODELS.gorilla = { body: GFX.mesh(body), arms: [[1.2, 2.75, 0.9], [-1.2, 2.75, 0.9]].map((p) => part(arm(), p)), legs: [[0.62, 1.25, -0.85], [-0.62, 1.25, -0.85]].map((p) => part(leg(), p)),
      head: GFX.mesh(head), seat: [0, 3.25, -0.3], h: 4.3 };
  }
  /* ---- 小物 ---- */
  {
    const g = new Geo(); // アイテム箱(色はtint)
    g.box(1.7, 1.7, 1.7, WHITE); for (const s of [-1, 1]) { bx(g, [0, 0, s * 0.87], [0.5, 1.0, 0.06], hex(0x2a2a34)); bx(g, [s * 0.87, 0, 0], [0.06, 1.0, 0.5], hex(0x2a2a34)); }
    MODELS.box = GFX.mesh(g);
    const a = new Geo(); ell(a, [0, 0, 0], [0.5, 0.48, 0.5], hex(0xE8322E), 7, 5); bx(a, [0, 0.52, 0], [0.07, 0.24, 0.07], hex(0x5b3a1c)); ell(a, [0.18, 0.6, 0], [0.2, 0.06, 0.12], hex(0x4CB944), 5, 3);
    MODELS.apple = GFX.mesh(a);
    const c = new Geo(); c.cyl(0.02, 0.32, 1.3, hex(0xFF8A1E), RX(Math.PI / 2), 7); for (let i = 0; i < 3; i++) bx(c, [(i - 1) * 0.14, 0.1, 1.5], [0.08, 0.1, 0.5], hex(0x4CB944), RX(-0.3));
    MODELS.carrot = GFX.mesh(c);
    const d = new Geo(); ell(d, [0, 0.3, 0], [0.8, 0.34, 0.8], hex(0x7A4E24), 8, 4); ell(d, [0, 0.72, 0], [0.56, 0.3, 0.56], hex(0x855628), 8, 4); ell(d, [0, 1.08, 0], [0.32, 0.26, 0.32], hex(0x8F5E2C), 7, 4); d.cyl(0.14, 0, 0.3, hex(0x8F5E2C), T_(0.05, 1.25, 0), 5);
    MODELS.dung = GFX.mesh(d);
    const h = new Geo(); for (let i = 0; i < 5; i++) ell(h, [0, (i - 2) * 0.34, 0], [0.86 - Math.abs(i - 2) * 0.2, 0.22, 0.86 - Math.abs(i - 2) * 0.2], i % 2 ? hex(0xE9A21A) : hex(0xFFD23F), 8, 4); ell(h, [0, -0.1, 0.72], [0.2, 0.24, 0.12], BLACK, 5, 3);
    MODELS.hive = GFX.mesh(h);
    const m = new Geo(); m.sphere(1, (p) => ((Math.sin(p[0] * 7) + Math.sin(p[1] * 9 + 2) + Math.sin(p[2] * 8 + 4)) > 0.5 ? hex(0xFF6A1A) : hex(0x4a3636)), null, 7, 5);
    MODELS.meteor = GFX.mesh(m);
    const p = new Geo(); // ダッシュ板の矢印
    for (let i = 0; i < 3; i++) { const z = i * 2.1; p.quad([-2.6, 0, z], [0, 0, z + 1.5], [0, 0, z + 2.5], [-2.6, 0, z + 1.0], hex(0xFFE23F), [0, -1, z]); p.quad([2.6, 0, z], [0, 0, z + 1.5], [0, 0, z + 2.5], [2.6, 0, z + 1.0], hex(0xFFE23F), [0, -1, z]); }
    MODELS.pad = GFX.mesh(p);
    const w = new Geo(); // 洪水の壁(幅1、tintで色)
    for (let i = 0; i < 12; i++) { const x0 = -0.5 + i / 12, x1 = x0 + 1 / 12, h0 = 4.2 + Math.sin(i * 1.9) * 1.1, h1 = 4.2 + Math.sin((i + 1) * 1.9) * 1.1;
      w.quad([x0, 0, 2.5], [x1, 0, 2.5], [x1, h1, 0], [x0, h0, 0], hex(0x5BB8FF), [0, 0, 10]); w.quad([x0, 0, -4], [x1, 0, -4], [x1, h1, 0], [x0, h0, 0], hex(0x3D8FE8), [0, 0, -10]); w.quad([x0, h0 + 0.1, 0.6], [x1, h1 + 0.1, 0.6], [x1, h1, 0], [x0, h0, 0], WHITE, [0, -5, 0]); }
    MODELS.wave = GFX.mesh(w);
    const sh = new Geo(); sh.sphere(1, WHITE, null, 12, 8); MODELS.ball = GFX.mesh(sh);
    const q = new Geo(); q.cyl(1, 0.7, 1, WHITE, null, 10); MODELS.column = GFX.mesh(q);
  }
}

/* ---- 動物を描く ---- root: 動物の基準行列。st: {ph(歩きの位相), sp(0..1速さ), air, t, slide, chest, neckHide, squash} */
function drawAnimal(id, root, st, o) {
  const m = MODELS[id], ph = st.ph, sp = st.sp, D = (mesh, mat) => GFX.draw(mesh, M4.mul(root, mat), o);
  const sw = (off, amp) => Math.sin(ph + off) * amp * (0.25 + sp * 0.75);
  if (id === 'giraffe' || id === 'elephant' || id === 'cheetah') {
    const amp = id === 'cheetah' ? 1.05 : id === 'giraffe' ? 0.7 : 0.5;
    const bob = Math.abs(Math.sin(ph)) * (id === 'cheetah' ? 0.22 : 0.14) * sp;
    const pit = Math.sin(ph * 1 + 0.6) * (id === 'cheetah' ? 0.09 : 0.04) * sp + (st.air ? -0.12 : 0);
    const B = MM(T_(0, bob, 0), RX(pit));
    D(m.body, B);
    const offs = id === 'cheetah' ? [0, 0.5, 2.6, 3.1] : [0, Math.PI, Math.PI, 0];
    m.legs.forEach((L, i) => D(L.mesh, MM(B, T_(L.pivot[0], L.pivot[1], L.pivot[2]), RX(st.air ? (i < 2 ? -0.7 : 0.7) : sw(offs[i], amp)))));
    if (id === 'giraffe') {
      if (!st.neckHide) {
        const na = 0.32 + Math.sin(ph * 2) * 0.05 * sp;
        const N = MM(B, T_(0, 3.45, 1.15), RX(na));
        D(m.neck, MM(N, S_(1, 3.1, 1))); D(m.head, MM(N, T_(0, 3.1, 0), RX(-na + 0.1)));
      }
      D(m.tail, MM(B, T_(0, 3.3, -1.45), RX(-0.35 + Math.sin(ph * 2) * 0.2)));
    } else if (id === 'elephant') {
      const H = MM(B, T_(0, 3.0, 2.2), RX(Math.sin(ph * 2) * 0.04));
      D(m.head, H);
      const fl = 0.35 + Math.sin(st.t * 7) * 0.3 * (0.3 + sp);
      D(m.earL, MM(H, T_(-0.75, 0.3, 0.2), RY(fl))); D(m.earR, MM(H, T_(0.75, 0.3, 0.2), RY(-fl)));
      let J = MM(H, T_(0, -0.35, 1.55));
      for (let i = 0; i < 4; i++) { J = MM(J, RX(st.spray ? -0.6 : -0.14 + Math.sin(st.t * 4 + i) * 0.1)); D(m.trunk, MM(J, S_(1 - i * 0.12, 1, 1 - i * 0.12))); J = MM(J, T_(0, -0.86, 0)); }
      D(m.tail, MM(B, T_(0, 3.0, -2.35), RX(-0.3 + Math.sin(ph * 2) * 0.25)));
    } else {
      D(m.head, MM(B, T_(0, 1.95, 1.5), RX(-pit * 1.5)));
      D(m.tail, MM(B, T_(0, 1.65, -1.4), RX(0.35 + Math.sin(ph) * 0.2), RY(Math.sin(ph * 0.5) * 0.3)));
    }
  } else if (id === 'kangaroo') {
    const hop = st.air ? 0.5 : Math.abs(Math.sin(ph * 0.5)), hy = st.air ? 0 : hop * 0.9 * sp;
    const B = MM(T_(0, hy, 0), RX(0.1 + (st.air ? 0.5 : sp * 0.25)));
    D(m.body, B); D(m.head, MM(B, T_(0, 3.25, 0.75), RX(-0.2)));
    const la = st.air ? -1.0 : (0.5 - hop) * 1.3 * sp;
    m.legs.forEach((L) => D(L.mesh, MM(B, T_(L.pivot[0], L.pivot[1], L.pivot[2]), RX(la))));
    m.arms.forEach((L) => D(L.mesh, MM(B, T_(L.pivot[0], L.pivot[1], L.pivot[2]), RX(Math.sin(ph) * 0.3))));
    D(m.tail, MM(B, T_(0, 1.3, -0.65), RX((hop - 0.5) * 0.5 * sp)));
  } else if (id === 'penguin') {
    const sl = st.slide || 0, wad = Math.sin(ph) * 0.16 * sp * (1 - sl);
    const B = MM(T_(0, -sl * 0.6, sl * 0.5), RX(sl * 1.45), RZ(wad));
    D(m.body, B); D(m.head, MM(B, T_(0, 3.5, 0.1), RX(-sl * 1.2)));
    m.legs.forEach((L, i) => D(L.mesh, MM(B, T_(L.pivot[0], L.pivot[1], L.pivot[2]), RX(sl * 1.6 + (i ? 1 : -1) * Math.sin(ph) * 0.5 * sp * (1 - sl)))));
    const fa = 0.25 + sl * 1.2 + Math.abs(Math.sin(ph * 2)) * 0.3 * sp;
    D(m.flipL, MM(B, T_(-1.0, 2.6, 0), RZ(-fa))); D(m.flipR, MM(B, T_(1.0, 2.6, 0), RZ(fa)));
  } else if (id === 'gorilla') {
    const bob = Math.abs(Math.sin(ph)) * 0.18 * sp;
    const B = MM(T_(0, bob, 0), RX(st.chest ? -0.5 : 0));
    D(m.body, B); D(m.head, MM(B, T_(0, 3.3, 1.05), RX(st.chest ? -0.3 : 0)));
    m.arms.forEach((L, i) => {
      const a = st.chest ? MM(RX(-1.9 + Math.sin(st.t * 30 + i * Math.PI) * 0.5), RZ((i ? -1 : 1) * 0.6)) : RX(st.air ? -2.4 : sw(i * Math.PI, 0.7));
      D(L.mesh, MM(B, T_(L.pivot[0], L.pivot[1], L.pivot[2]), a));
    });
    m.legs.forEach((L, i) => D(L.mesh, MM(B, T_(L.pivot[0], L.pivot[1], L.pivot[2]), RX(st.air ? 0.6 : sw(i * Math.PI + Math.PI, 0.6)))));
  }
}

/* ---- 乗り手を描く ---- mode: 'sit' | 'run' | 'fly' */
function drawRider(root, col, mode, ph, t, o) {
  const m = MODELS.rider, tint = { tint: col, add: o && o.add, alpha: o && o.alpha }, D = (mesh, mat, oo) => GFX.draw(mesh, M4.mul(root, mat), oo || o);
  const lean = mode === 'sit' ? 0.25 : mode === 'run' ? 0.3 : 0;
  const B = RX(lean);
  D(m.torso, B, tint); D(m.head, MM(B, T_(0, 0.86, 0))); D(m.helmet, MM(B, T_(0, 0.86, 0)), tint);
  const sw = Math.sin(ph) * 1.1;
  const armA = mode === 'sit' ? [-1.1, -1.1] : mode === 'run' ? [sw, -sw] : [-2.6 + Math.sin(t * 20) * 0.5, -2.6 - Math.sin(t * 20) * 0.5];
  const legA = mode === 'sit' ? [-1.2, -1.2] : mode === 'run' ? [-sw, sw] : [Math.sin(t * 17) * 0.8, -Math.sin(t * 17) * 0.8];
  const spread = mode === 'sit' ? 0.5 : 0;
  D(m.arm, MM(B, T_(0.36, 0.68, 0), RX(armA[0])), tint); D(m.arm, MM(B, T_(-0.36, 0.68, 0), RX(armA[1])), tint);
  D(m.leg, MM(T_(0.17, 0.1, 0), RZ(spread), RX(legA[0]))); D(m.leg, MM(T_(-0.17, 0.1, 0), RZ(-spread), RX(legA[1])));
}
