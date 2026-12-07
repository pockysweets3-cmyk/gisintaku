'use strict';
/* 見せ方: カメラ・描画・画面の表示(HUD)・入力・起動。 */

const ENV = { light: V3.norm([0.52, 0.6, 0.36]), fogD: 1 / 1700, exp: 0.4 };
const FXT = {}, ICON = {}, $ = (id) => document.getElementById(id);
const TOUCH = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
/* 画質の段階。重いときは1段ずつ下げ、余裕が続けば1段戻す */
const QL = [[1, 1, 1], [0.85, 1, 1], [0.85, 0, 1], [0.7, 0, 1], [0.7, 0, 0], [0.55, 0, 0], [0.42, 0, 0]];
const Q = { lv: 0, scale: 1, shadow: true, lock: false, t: 0, low: 0, hi: 0, floor: 0 };
function setQ(lv) { Q.lv = clamp(lv, 0, QL.length - 1); const q = QL[Q.lv]; Q.scale = q[0]; Q.shadow = !!q[1]; GFX.detail = q[2]; }
const REDUCE = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = { giraffe: 3, elephant: 5, cheetah: 1, kangaroo: 3, penguin: 2, gorilla: 4, rhino: 2, turtle: 4, chameleon: 3, ostrich: 1 };
const ITEM_SVG = {
  carrot: '<svg viewBox="0 0 48 48"><path d="M9 40 29 13l8 7z" fill="#FF8A1E"/><path d="m30 14 1-9 4 7 6-5-2 8 7 1-8 5z" fill="#4CB944"/></svg>',
  dung: '<svg viewBox="0 0 48 48"><ellipse cx="24" cy="37" rx="16" ry="7" fill="#7A4E24"/><ellipse cx="24" cy="27" rx="11" ry="6" fill="#855628"/><ellipse cx="24" cy="18" rx="7" ry="5" fill="#8F5E2C"/><circle cx="27" cy="12" r="3" fill="#8F5E2C"/></svg>',
  hive: '<svg viewBox="0 0 48 48"><ellipse cx="24" cy="25" rx="15" ry="18" fill="#FFD23F"/><path d="M10 19h28M9 26h30M12 33h24" stroke="#E9A21A" stroke-width="3"/><circle cx="24" cy="31" r="4.5" fill="#1b1b22"/></svg>',
  meteor: '<svg viewBox="0 0 48 48"><path d="m5 6 28 16-13 9z" fill="#FFB84A"/><circle cx="30" cy="30" r="12" fill="#FF6A1A"/><circle cx="27" cy="27" r="4" fill="#4a3636"/><circle cx="34" cy="34" r="2.5" fill="#4a3636"/></svg>',
  shield: '<svg viewBox="0 0 48 48"><path d="m24 5 16 6v13c0 10-7 17-16 20C15 41 8 34 8 24V11z" fill="#5BB8FF" stroke="#fff" stroke-width="3"/></svg>',
};

function rootAt(s, x, y, al) {
  const f = TRK.frame(s), ca = Math.cos(al), sa = Math.sin(al);
  return M4.basis(V3.sub(V3.scale(f.R, ca), V3.scale(f.T, sa)), f.U, V3.add(V3.scale(f.T, ca), V3.scale(f.R, sa)), V3.mad(V3.mad(f.P, f.R, x), f.U, y));
}

/* ---------- カメラ ---------- */
function camCompute(dt) {
  const p = G.player, mdl = MODELS[p.def.id], C = G.cam || (G.cam = { x: p.x, y: 0, d: TUNE.camDist, fov: TUNE.fov, look: 0, eye: null, at: null, up: [0, 1, 0] });
  const k = (r) => Math.min(1, r * dt); let fovT = TUNE.fov;
  if (G.mode === 'title' || (G.mode === 'result' && G.resultT > 0.9)) {
    const f = TRK.frame(p.s), h = mdl.h, a = G.t * 0.32 + 0.5, d = 6.5 + h * 1.55;
    const base = V3.mad(V3.mad(f.P, f.R, p.x), f.U, p.y + h * 0.52);
    const eyeT = V3.mad(V3.mad(V3.mad(base, f.T, Math.cos(a) * d), f.R, Math.sin(a) * d), f.U, h * 0.2 + 1.2);
    C.eye = C.eye ? V3.lerp(C.eye, eyeT, k(3.5)) : eyeT; C.at = C.at ? V3.lerp(C.at, base, k(5)) : base; C.up = f.U; fovT = 46;
  } else {
    const onA = p.state === 'ride' || p.state === 'fall' || p.state === 'rescue';
    const fs = onA ? p.s : p.rs, fx2 = onA ? p.x : p.rx, fy = Math.max(-6, onA ? p.y : p.ry);
    C.x += (fx2 - C.x) * k(8); C.y += (fy - C.y) * k(6);
    const strato = p.ab && p.ab.k === 'strato';
    C.d += (TUNE.camDist * (strato ? 1.5 : 1) + mdl.h * 0.35 - C.d) * k(4);
    C.look += ((onA ? p.al * 5 + p.in.steer * 1.6 : 0) - C.look) * k(5);
    const fb = TRK.frame(fs - C.d), ff = TRK.frame(fs + 14);
    C.eye = V3.mad(V3.mad(fb.P, fb.R, C.x * 0.86), fb.U, TUNE.camH + mdl.h * 0.3 + C.y * 0.75);
    C.at = V3.lerp(TRK.pos(fs, C.x, 2.6 + C.y * 0.85), V3.mad(V3.mad(ff.P, ff.R, C.x + C.look), ff.U, 2.4 + C.y * 0.8), 0.42);
    C.up = V3.norm(V3.lerp(fb.U, ff.U, 0.5));
    const fast = onA && (p.boostT > 0 || (p.ab && p.ab.speed));
    fovT = REDUCE ? TUNE.fov : fast ? TUNE.fovBoost : TUNE.fov + clamp(p.v / 40, 0, 1) * 6;
  }
  C.fov += (fovT - C.fov) * k(5);
  G.trauma = Math.max(0, G.trauma - dt * 1.7); G.flash = Math.max(0, G.flash - dt * 2.5);
  let eye = C.eye;
  if (!REDUCE && G.trauma > 0) { const a = G.trauma * G.trauma * 0.9, t = performance.now() / 1000; eye = V3.add(eye, [Math.sin(t * 61) * a, Math.sin(t * 79 + 1) * a, Math.sin(t * 53 + 2) * a * 0.6]); }
  return { eye, at: C.at, up: C.up, fov: C.fov };
}

/* ---------- 描画 ---------- */
const IDENT = M4.ident();
function drawRacer(r) {
  const id = r.def.id, mdl = MODELS[id], onA = r.state === 'ride' || r.state === 'fall' || r.state === 'rescue';
  const blink = r.invT > 0 && Math.sin(G.t * 42) > 0;
  let o = blink ? { add: [0.36, 0.36, 0.36] } : r.boostT > 0 ? { add: [0.14, 0.09, 0] } : undefined;
  const ab = r.ab, stealth = ab && ab.k === 'tongue' && ab.swapped && ab.t < 3.0, hidden = r.def.ret.hide && !onA && !r.call; // カメレオンは姿を消す / 乗り手がいないと景色にまぎれる
  if (stealth || hidden) o = { alpha: stealth ? (r.isPlayer ? 0.42 : 0.16) : 0.3, add: o && o.add };
  const yaw = r.al + r.vyaw + (r.drift.on ? r.drift.dir * 0.42 : 0) + (r.faceBack ? Math.PI : 0);
  const hopY = r.call && r.def.ret.hop ? Math.abs(Math.sin(r.ph * 0.5)) * 2.6 : 0, q = r.squash;
  let root = MM(rootAt(r.s, r.x, r.y + hopY, yaw), RZ(-r.lean), S_(1 + q * 0.22, 1 - q * 0.28, 1 + q * 0.22));
  if (r.state === 'fall') root = MM(root, T_(0, mdl.h * 0.5, 0), RX(r.fallT * 6), T_(0, -mdl.h * 0.5, 0));
  const sp = clamp(r.v / r.def.top, 0, 1.25), neck = r.ab && r.ab.k === 'neck';
  drawAnimal(id, root, { ph: r.ph, sp, air: r.air, t: G.t, slide: r.slide, spray: r.ab && r.ab.k === 'flood', neckHide: neck, charge: ab && ab.k === 'charge', shell: ab && ab.k === 'shell', chest: (r.call && r.call.chest > 0) || (r.ab && r.ab.k === 'throw' && r.ab.done) }, o);
  if (neck) {
    const a = r.ab, L = Math.max(1.5, a.len), n = Math.max(1, Math.ceil(L / 6)), g = MODELS.giraffe; let pa = TRK.pos(r.s + 1.1, r.x, r.y + 3.5);
    for (let i = 1; i <= n; i++) {
      const u = i / n, pb = TRK.pos(r.s + 1.1 + L * u, r.x, r.y + lerp(3.5, 2.4, u) + Math.sin(u * Math.PI) * 1.2);
      const Z = V3.sub(pb, pa), len = V3.len(Z) || 1, Zn = V3.scale(Z, 1 / len), f = TRK.frame(r.s + L * u), X = V3.norm(V3.cross(f.U, Zn)), Y = V3.cross(Zn, X);
      GFX.draw(g.seg, M4.basis(X, Y, V3.scale(Zn, len), pa), o); if (i === n) GFX.draw(g.head, MM(M4.basis(X, Y, Zn, pb), T_(0, -0.2, 0.1)), o); pa = pb;
    }
  }
  if (ab && ab.k === 'tongue' && !ab.swapped && ab.tg) { // 舌をのばす
    const u = smooth(clamp(ab.t / 0.3, 0, 1)), tg = ab.tg, m = MODELS.chameleon, pa = TRK.pos(r.s + 2.6, r.x, r.y + 2.0), pt = TRK.pos(ridS(tg), ridX(tg), (tg.y || 0) + 2.2), pb = V3.lerp(pa, pt, u);
    const Z = V3.sub(pb, pa), len = V3.len(Z) || 0.01, Zn = V3.scale(Z, 1 / len), f = TRK.frame(r.s), X = V3.norm(V3.cross(f.U, Zn)), Y = V3.cross(Zn, X);
    GFX.draw(m.tongue, M4.basis(X, Y, V3.scale(Zn, len), pa)); GFX.draw(m.tip, T_(pb[0], pb[1], pb[2]));
  }
  const SC = S_(1.3, 1.3, 1.3);
  if (onA) {
    let seat = mdl.seat, bob = Math.abs(Math.sin(r.ph)) * 0.14 * sp;
    if (id === 'penguin') seat = V3.lerp(seat, [0, 1.75, -0.4], r.slide);
    if (id === 'kangaroo') bob = r.air ? 0 : Math.abs(Math.sin(r.ph * 0.5)) * 0.9 * sp;
    if (ab && ab.k === 'shell') { seat = [0, 1.9, 0]; bob = 0; }
    drawRider(MM(root, T_(seat[0], seat[1] + bob, seat[2]), SC), r.col, 'sit', r.ph, G.t, o);
  } else if (r.state === 'thrown') drawRider(MM(rootAt(r.rs, r.rx, r.ry, 0), T_(0, 0.9, 0), RX(G.t * 13), SC), r.col, 'fly', 0, G.t);
  else drawRider(MM(rootAt(r.rs, r.rx, 0, r.fdir < 0 ? Math.PI : 0), T_(0, 0.86, 0), r.washT > 0 ? RX(1.3) : IDENT, SC), r.col, r.footT < 0.45 ? 'fly' : 'run', r.fph, G.t);
}

function drawMeshes(eye, center) {
  const sp = GFX.depthPass, ref = sp ? center : eye, p = G.player, cs = ridS(p), F = TRK.F, t = G.t, near = (s, a, b) => s > cs - (a || 60) && s < cs + (b || 320);
  for (const c of TRK.chunks) { const d = V3.len(V3.sub(c.c, ref)); if (d < (sp ? 340 : 1700)) GFX.draw(c.mesh, IDENT); if (!sp && d < 2100) GFX.draw(c.cmesh, IDENT); }
  for (const q of TRK.props) if (V3.len(V3.sub(q.c, ref)) < (sp ? 520 : 2100)) GFX.draw(q.mesh, q.m);
  if (!sp) for (const pd of F.pads) if (near(pd.s)) GFX.draw(MODELS.pad, rootAt(pd.s, pd.x, 0.08, 0), { unlit: 1, tint: Math.sin(t * 14 + pd.s) > 0 ? [1, 0.95, 0.6] : [1, 0.55, 0.12] });
  for (const b of F.boxes) if (b.t <= 0 && near(b.s)) GFX.draw(MODELS.box, MM(rootAt(b.s, b.x, 1.9 + Math.sin(t * 3 + b.x) * 0.25, 0), RY(t * 1.8), RX(0.62), RZ(0.62)), { tint: hsv((t * 0.25 + b.x * 0.05) % 1, 0.55, 1), unlit: 0.3 });
  for (const a of F.apples) if (!a.taken && near(a.s, 30, sp ? 150 : 240)) GFX.draw(MODELS.apple, MM(rootAt(a.s, a.x, a.y + 1.2 + Math.sin(t * 4 + a.s) * 0.15, 0), RY(t * 3), S_(1.15, 1.15, 1.15)));
  if (!sp) for (const g of F.geysers) if (near(g.s)) { const u = (G.raceT * 0.38 + g.ph) % 1; if (u < 0.36) { const hh = 4 + Math.sin((u / 0.36) * Math.PI) * 15; GFX.draw(MODELS.column, MM(rootAt(g.s, g.x, 0, 0), S_(2.3, hh, 2.3)), { tint: [0.7, 0.9, 1], unlit: 0.5, alpha: 0.6 }); if (!g.on) { g.on = true; fx('splash', { s: g.s, x: g.x, size: 15, mode: 'up' }); if (Math.abs(g.s - cs) < 90) sndAt('geyser', g.s); } } else g.on = false; }
  for (const d of G.dungs) GFX.draw(MODELS.dung, MM(rootAt(d.s, d.x, 0, 0), S_(1.15, 1.15, 1.15)));
  for (const hv of G.hives) GFX.draw(MODELS.hive, MM(rootAt(hv.s, hv.x, 1.9, 0), RY(t * 12)));
  for (const m of G.meteors) { const u = 1 - m.t / m.T, f = TRK.frame(m.s), pos = V3.mad(V3.mad(V3.mad(f.P, f.R, m.x + u * 34), f.U, 1 + u * 120), f.T, -u * 20); GFX.draw(MODELS.meteor, MM(T_(pos[0], pos[1], pos[2]), RX(t * 5), RY(t * 3), S_(3.4, 3.4, 3.4)), { add: [0.5, 0.14, 0] }); if (!sp && Math.random() < 0.7) puff(pos, [rand(-3, 3), rand(4, 10), rand(-3, 3)], { life: 0.5, size: 3.2, col: [1, 0.55, 0.15, 0.8] }); }
  for (const r of G.racers) { if (!sp && !r.isPlayer && G.mode !== 'title' && V3.len(V3.sub(TRK.pos(ridS(r), ridX(r), 2), eye)) < 6.5) continue; drawRacer(r); }
  if (sp) return;
  for (const wv of G.waves) GFX.draw(MODELS.wave, MM(rootAt(wv.s, 0, 0, 0), S_(TRK.W(wv.s) * 2 + 2, 1.25, 1)), { alpha: 0.82, unlit: 0.3 });
  for (const ic of G.ices) GFX.draw(ic.mesh, IDENT, { alpha: 0.55 * clamp((ic.life - ic.t) * 2, 0, 1) });
}
function render(dt) {
  const cv = GFX.canvas, px0 = Math.max(1, cv.clientWidth * cv.clientHeight), dpr = Math.min(window.devicePixelRatio || 1, 1.5, GFX.soft ? Math.sqrt(2.2e6 / px0) : 9) * Q.scale, w = Math.max(2, Math.round(cv.clientWidth * dpr)), h = Math.max(2, Math.round(cv.clientHeight * dpr)); // GPUを使っていないときだけ、描く点の数を約220万までにする
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const cam = camCompute(dt), eye = cam.eye, close = G.mode === 'title' || (G.mode === 'result' && G.resultT > 0.9);
  // 1回目: 太陽から見た深さを描いて影の地図をつくる
  const fwd = V3.norm(V3.sub(cam.at, eye)), R = close ? 42 : TOUCH ? 64 : 100, center = close ? cam.at : V3.mad(eye, fwd, TOUCH ? 46 : 70);
  if (Q.shadow && GFX.shadowBegin(center, ENV.light, R)) { drawMeshes(eye, center); GFX.shadowEnd(); } else GFX.shOn = false;
  const asp = w / h; let fovY = (cam.fov * Math.PI) / 180; if (asp < 1.25) fovY = Math.min(1.72, Math.max(fovY, 2 * Math.atan(Math.tan(0.56) / asp))); // 縦持ちでも左右が見えるように広げる
  // 2回目: 画面
  GFX.begin(M4.lookAt(eye, cam.at, cam.up), M4.persp(fovY, asp, 0.5, 7000), eye, ENV);
  GFX.drawSky(MODELS.sky, MM(T_(eye[0], eye[1], eye[2]), S_(3000, 3000, 3000)));
  GFX.draw(MODELS.sea, MM(T_(eye[0], TRK.minY - 170, eye[2]), S_(6000, 1, 6000)), { noCast: true });
  drawMeshes(eye, center);
  const p = G.player, cs = ridS(p), F = TRK.F, t = G.t, near = (s, a, b) => s > cs - (a || 60) && s < cs + (b || 320);

  /* 板ポリの効果(影・エフェクト・粒) */
  const dot = FXT.dot, cr = GFX.camRight, cu = GFX.camUp, cf = GFX.camFwd;
  const sheet = (name, f, pos, right, up, size, col, tt, forceAdd) => {
    const d = FXD[name], tex = FXT[name]; if (!tex) return; let i = Math.floor(tt * 30); if (d.loop) i %= d.frames; else if (i >= d.frames) return;
    const uv = [(i % 8) / 8, Math.floor(i / 8) / d.rows, 1 / 8, 1 / d.rows];
    if (d.add || forceAdd) { GFX.sprite(tex, pos, right, up, size, size, uv, [col[0], col[1], col[2], col[3] * 0.85], 0); GFX.sprite(tex, pos, right, up, size, size, uv, [col[0], col[1], col[2], col[3] * 0.55], 1); }
    else GFX.sprite(tex, pos, right, up, size, size, uv, col, 0);
  };
  const W1 = [1, 1, 1, 1];
  const place = (name, mode, s, x, y, size, col, tt) => {
    const f = TRK.frame(s), base = V3.mad(V3.mad(f.P, f.R, x), f.U, y);
    if (mode === 'ground') sheet(name, null, V3.mad(base, f.U, 0.1), f.R, f.T, size, col, tt);
    else if (mode === 'up') sheet(name, null, V3.mad(base, f.U, size * 0.3), V3.norm(V3.cross(cf, f.U)), f.U, size, col, tt);
    else sheet(name, null, base, cr, cu, size, col, tt);
  };
  for (const tn of F.tornados) if (near(tn.s, 80, 400)) { const X = tn.amp * Math.sin(tn.w * G.raceT + tn.ph); place('tornado_loop', 'up', tn.s, X, 0, 22, [0.72, 0.78, 0.86, 1], t); place('tornado_loop', 'up', tn.s, X, 0, 22, [0.9, 0.95, 1, 0.5], t + 0.3); if (Math.random() < 0.5) puff(TRK.pos(tn.s + rand(-2, 2), X + rand(-2, 2), 0.5), [rand(-9, 9), rand(5, 16), rand(-9, 9)], { life: 0.8, size: 0.6, col: [0.8, 0.65, 0.4, 0.9], add: 0 }); }
  for (const m of G.meteors) place('target_marker_loop', 'ground', m.s, m.x, 0.05, 7 + (m.t / m.T) * 9, W1, t);
  for (const r of G.racers) {
    const h = MODELS[r.def.id].h, onA = r.state === 'ride';
    if (r.ab && r.ab.k === 'strato' && r.air) place('target_marker_loop', 'ground', r.s + r.v * 0.2, r.x, 0.05, 20, W1, t);
    if (onA && r.gauge >= 1 && !r.ab) place('aura_gold', 'bill', r.s, r.x, r.y + h * 0.5, h * 1.9, [1, 1, 1, 0.75], t + r.id);
    if (onA && r.shieldT > 0) place('barrier_cyan', 'bill', r.s, r.x, r.y + h * 0.5, h * 1.7, W1, t);
    if (r.state === 'foot' && r.footT < 0.9) place('stun_loop', 'bill', r.rs, r.rx, 2.3, 3.4, W1, t);
  }
  for (const f of G.fx) { if (f.delay > 0) continue; place(f.name, f.mode, f.s, f.x, f.y, f.size, f.col || W1, f.t); }
  if (dot) for (const q of G.parts) { const a = 1 - q.t / q.life, c = [q.col[0], q.col[1], q.col[2], q.col[3] * a]; if (q.st) { const ax = V3.norm(q.v); GFX.sprite(dot, q.p, ax, V3.norm(V3.cross(ax, cf)), q.size * q.st, q.size * 0.16, null, c, q.add); } else GFX.sprite(dot, q.p, cr, cu, q.size, q.size, null, c, q.add); }
  // 速さの線
  if ((G.mode === 'race' || G.mode === 'result') && p.state === 'ride' && !REDUCE && (p.boostT > 0 || (p.ab && p.ab.speed))) { const f = TRK.frame(p.s); for (let i = 0; i < 3; i++) puff(V3.add(V3.add(V3.mad(eye, cf, rand(16, 46)), V3.scale(cr, rand(-13, 13))), V3.scale(cu, rand(-6, 8))), V3.scale(f.T, -70), { life: 0.22, size: 1, st: 7, col: [1, 1, 1, 0.5] }); }
  GFX.end();
}

/* ---------- 画面の表示 ---------- */
const HUD = { rank: 0, item: '', mode: '', dots: [] };
const fmtT = (t) => { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2); };
function hudInit() {
  const pr = $('prog'); HUD.dots = ANIMALS.map((a) => { const d = document.createElement('b'); d.className = 'dot'; d.style.backgroundImage = `url(${ICON[a.id]})`; pr.appendChild(d); return d; });
}
function showCard() {
  const a = ANIMALS[G.sel]; $('aname').textContent = a.name; $('aab').textContent = a.ability;
  const lv = (v, lo, hi) => clamp(Math.round(1 + ((v - lo) / (hi - lo)) * 4), 1, 5); // 実際の数値から5段階にする
  const rows = [['速さ', lv(a.top, 31.6, 35)], ['加速', lv(a.acc, 13, 18)], ['曲がり', lv(a.turn, 1.3, 1.95)], ['呼び戻し', EASE[a.id]]];
  $('stats').innerHTML = rows.map(([n, v]) => `<span>${n}</span><i>${[1, 2, 3, 4, 5].map((k) => `<b${k <= v ? ' class="on"' : ''}></b>`).join('')}</i>`).join('');
}
function hudUpdate(dt) {
  const m = G.mode, p = G.player;
  if (m !== HUD.mode) {
    HUD.mode = m; $('title').hidden = m !== 'title'; $('hud').hidden = m === 'title'; $('pause').hidden = m !== 'pause'; if (m !== 'result') { $('result').hidden = true; HUD.res = false; HUD.resKey = ''; }
    if (m === 'count') { HUD.rank = 0; HUD.item = null; $('slots').hidden = false; $('rank').hidden = false; HUD.dots.forEach((d, i) => { d.classList.toggle('me', i === p.id); const q = G.racers.find((r) => r.id === i); d.hidden = !q; d.classList.toggle('hu', !!q && NET.on && q.owner >= 0 && !q.isPlayer); }); $('gauge').querySelector('.ring div').style.backgroundImage = `url(${ICON[p.def.id]})`; }
  }
  if (m === 'title') return;
  const span = TRK.goalS - TRK.startS;
  for (const r of G.racers) { const d = HUD.dots[r.id]; d.style.left = clamp(((r.fin ? TRK.goalS : ridS(r)) - TRK.startS) / span, 0, 1) * 100 + '%'; d.classList.toggle('off', r.state === 'foot' || r.state === 'thrown'); }
  $('time').textContent = fmtT(p.fin ? p.finT : G.raceT);
  if (p.rank !== HUD.rank) { HUD.rank = p.rank; const e = $('rank'); e.firstElementChild.textContent = p.rank; e.lastElementChild.textContent = '/' + G.racers.length; e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop'); }
  const it = p.itemRoll > 0 ? ITEMS[Math.floor(G.t * 14) % 5] : p.item || '';
  if (it !== HUD.item) { HUD.item = it; $('item').classList.toggle('empty', !p.item); $('item').querySelector('.ico').innerHTML = it ? ITEM_SVG[it] : ''; }
  const ge = $('gauge'), off = (p.state === 'foot' || p.state === 'thrown') && m === 'race'; ge.style.setProperty('--g', Math.round(p.gauge * 100)); ge.classList.toggle('full', p.gauge >= 1 && p.state === 'ride'); ge.classList.toggle('call', off);
  $('drift').classList.toggle('on', !!G.keys.drift); { const live = m === 'race' || m === 'count'; $('stick').hidden = !live; $('pbtn').hidden = !live; }
  const ce = $('count');
  if (m === 'count') { ce.hidden = false; ce.className = ''; ce.textContent = Math.min(3, Math.ceil(G.cd / 0.7)); }
  else if (m === 'race' && G.raceT < 0.7) { ce.hidden = false; ce.className = 'go'; ce.textContent = 'GO!'; } else ce.hidden = true;
  const be = $('banner');
  if (G.banner) { if (G.banner.t === 0) { be.hidden = false; be.querySelector('i').style.backgroundImage = `url(${ICON[ANIMALS[G.banner.id].id]})`; be.querySelector('span').textContent = G.banner.text; } G.banner.t += dt; if (G.banner.t > 0.95) { G.banner = null; be.hidden = true; } } else be.hidden = true;
  const te = $('toast');
  if (G.toast) { if (G.toast.t === 0) { te.hidden = false; te.querySelector('i').style.backgroundImage = `url(${ICON[ANIMALS[G.toast.id].id]})`; te.querySelector('span').textContent = G.toast.text; } G.toast.t += dt; if (G.toast.t > 1.7) { G.toast = null; te.hidden = true; } } else te.hidden = true;
  $('call').hidden = !((p.state === 'foot' || p.state === 'thrown') && m === 'race');
  $('flash').style.opacity = REDUCE ? 0 : G.flash * 0.6;
  $('sand').style.opacity = clamp(G.sandT / 1.2, 0, 1) * 0.85;
  if (m === 'result' && G.resultT > 1.3) {
    const key = G.racers.map((r) => r.rank + (r.fin ? 'f' : '')).join(); // ほかの人がゴールしたら表を更新する
    if (key !== HUD.resKey) { HUD.resKey = key; $('rpos').textContent = p.rank; $('rows').classList.toggle('many', G.racers.length > 6);
      $('rows').innerHTML = G.racers.slice().sort((a, b) => a.rank - b.rank).map((r) => `<div${r.isPlayer ? ' class="me"' : ''}><b>${r.rank}</b><i style="background-image:url(${ICON[r.def.id]})"></i><span>${escH(pname(r) || r.def.name)}</span><span>${r.fin ? fmtT(r.finT) : '走行中'}</span></div>`).join(''); }
    if (!HUD.res) { HUD.res = true; $('result').hidden = false; if (!$('again').hidden) $('again').focus(); $('slots').hidden = true; $('rank').hidden = true; }
  }
}

/* ---------- 入力 ---------- */
const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ShiftLeft: 'drift', ShiftRight: 'drift', KeyJ: 'drift' };
function pickAnimal(d) {
  SND.init(); SND.play('ui');
  if (NET.on) { const a = NET.nextFree(G.sel, d); NET.pick(a); UI.setAnimal(NET.host ? G.sel : a); return; } // 部屋では、ほかの人が選んだ動物を飛ばす
  UI.setAnimal((G.sel + d + ANIMALS.length) % ANIMALS.length);
}
/* 部屋まわりの表示 */
const MPERR = { lib: '通信の部品を読み込めませんでした', taken: 'もう一度「部屋をつくる」を押してください', noroom: 'その番号の部屋が見つかりません', timeout: 'つながりませんでした', webrtc: 'このブラウザでは通信が使えません', net: '通信サーバーにつながりませんでした', full: '部屋が満員です', lost: '接続が切れました' };
const UI = {
  room() {
    const on = NET.on, host = NET.host; $('room').hidden = !on; document.body.classList.toggle('mp', on);
    if (on) { $('rcode').textContent = NET.code; $('rmem').innerHTML = NET.mem.slice().sort((x, y) => x.id - y.id).map((m) => `<span class="${m.id === NET.me ? 'me' : 'hu'}"><i style="background-image:url(${ICON[ANIMALS[m.animal].id]})"></i><b>${escH(m.name || m.id + 1 + 'P')}</b></span>`).join(''); }
    const go = $('go'); go.disabled = on && !host;
    go.textContent = !on ? 'レースを始める' : host ? (NET.mem.length > 1 ? NET.mem.length + '人でレースを始める' : 'レースを始める') : NET.phase === 'race' ? 'レース中(次から参加)' : '開始を待っています';
    $('mp').hidden = on || !NET.supported();
    heartbeat(on);
    $('again').hidden = $('newc').hidden = $('back').hidden = on && !host; $('rwait').hidden = $('rleave2').hidden = !(on && !host);
  },
  msg(t) { const e = $('note'); e.textContent = t; e.hidden = false; clearTimeout(UI.nt); UI.nt = setTimeout(() => { e.hidden = true; }, 3500); },
  setAnimal(a) { G.sel = a; newRace(G.sel, G.seed); G.mode = 'title'; showCard(); },
  leave() { if (NET.on || NET.tr) NET.close(); toTitle(); UI.room(); },
  leaveRace() { toTitle(); UI.room(); },
  startNet(seed, ro) {
    SND.init(); SND.play('ok'); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); if (!SND.bgm) SND.startBgm();
    $('mpp').hidden = true; G.keys = {}; const me = ro.find((e) => e.o === NET.me); newRace(me ? me.a : G.sel, seed, false, ro);
  },
  panel(open, text) { $('mpp').hidden = !open; $('mpst').textContent = text || ''; if (open) $('pname').value = NET.name; },
  busy(b) { $('mkroom').disabled = $('joinroom').disabled = b; },
  saveName() { NET.name = cleanName($('pname').value) || NET.name; $('pname').value = NET.name; try { localStorage.setItem('safarigp_name', NET.name); } catch (e) {} if (!NET.name) { $('mpst').textContent = 'なまえを入れてください'; $('pname').focus(); return false; } return true; },
  create() { if (!UI.saveName()) return; SND.init(); UI.busy(true); $('mpst').textContent = '部屋をつくっています…'; NET.create((err) => { UI.busy(false); if (err) { $('mpst').textContent = MPERR[err] || MPERR.net; return; } UI.panel(false); UI.setAnimal(G.sel); UI.room(); }); },
  join(code) { if (!UI.saveName()) return; SND.init(); code = (code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (code.length < 5) { $('mpst').textContent = '5文字の番号を入れてください'; return; } UI.busy(true); $('mpst').textContent = 'つないでいます…'; NET.join(code, (err) => { UI.busy(false); if (err) { $('mpst').textContent = MPERR[err] || MPERR.net; return; } UI.panel(false); UI.room(); }); },
  link() { return location.origin + location.pathname + '?room=' + NET.code + (NET.mock() ? '&net=bc' : ''); },
};
function startGame(newSeed) { if (NET.on) { if (NET.host) NET.start(newSeed); return; } SND.init(); SND.play('ok'); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); if (!SND.bgm) SND.startBgm(); if (newSeed) G.seed = (Math.random() * 1e6) | 0; G.keys = {}; newRace(G.sel, G.seed, false); }
function pname(r) { if (!NET.on || r.owner < 0) return ''; const m = NET.mem.find((x) => x.id === r.owner); return m ? m.name || r.owner + 1 + 'P' : ''; } // マルチで人が乗っている動物の名前
/* 名札: マルチでほかの人の動物の頭の上に名前を出す */
const TAGS = {};
function tagsUpdate() {
  const box = $('tags'), on = NET.on && (G.mode === 'race' || G.mode === 'count' || G.mode === 'result') && GFX.vp, seen = {};
  if (on) {
    const vp = GFX.vp, W = box.clientWidth, H = box.clientHeight, me = G.player, ms = me ? ridS(me) : 0;
    for (const r of G.racers) {
      if (r.isPlayer || r.owner < 0) continue; const d = ridS(r) - ms; if (d < -60 || d > 260) continue;
      const p = TRK.pos(ridS(r), ridX(r), (r.y || 0) + (MODELS[r.def.id].h || 3) * 1.3 + 2.2);
      const cx = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12], cy = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13], cw = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
      if (cw < 0.5) continue; const sx = (cx / cw * 0.5 + 0.5) * W, sy = (0.5 - cy / cw * 0.5) * H; if (sx < -80 || sx > W + 80 || sy < -40 || sy > H + 40) continue;
      let el = TAGS[r.id]; if (!el) { el = TAGS[r.id] = document.createElement('b'); box.appendChild(el); }
      const nm = pname(r); if (el.textContent !== nm) el.textContent = nm; el.style.setProperty('--c', '#' + r.def.color.toString(16).padStart(6, '0'));
      el.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px) translate(-50%,-100%)`; el.style.opacity = d > 180 ? 0.5 : 1; el.hidden = false; seen[r.id] = 1;
    }
  }
  for (const k in TAGS) if (!seen[k]) TAGS[k].hidden = true;
}
function toTitle() { newRace(G.sel, G.seed); G.mode = 'title'; showCard(); }
function backToPick() { if (NET.on) { if (NET.host) NET.lobby(); } else toTitle(); }
function bindInput() {
  window.addEventListener('keydown', (e) => {
    const c = e.code, m = G.mode;
    if (e.target && e.target.tagName === 'INPUT') { if (c === 'Enter') { if ($('code').value.trim().length === 5) $('joinroom').click(); else if (e.target.id === 'pname' && NET.name === '' && cleanName($('pname').value)) UI.saveName(); } return; }
    if (!$('help').hidden) { if (c === 'Escape' || c === 'KeyH' || c === 'Enter') { e.preventDefault(); helpShow(false); } return; }
    if (c === 'KeyH' && !e.repeat && (m === 'title' || m === 'pause' || m === 'result')) { helpShow(true); return; }
    if (!$('mpp').hidden) { if (c === 'Escape') UI.panel(false); return; }
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(c)) e.preventDefault();
    if (c === 'KeyM' && !e.repeat) { toggleMute(); return; }
    if (c === 'KeyF' && !e.repeat) { perfOn = !perfOn; $('perf').hidden = !perfOn; return; }
    if (m === 'title') { if (e.repeat) return; if (c === 'ArrowLeft' || c === 'KeyA') pickAnimal(-1); else if (c === 'ArrowRight' || c === 'KeyD') pickAnimal(1); else if (c === 'Enter' || c === 'Space') { e.preventDefault(); startGame(); } return; }
    if (m === 'result') { if (e.repeat) return; if (c === 'KeyR' || c === 'Enter') { e.preventDefault(); startGame(); } else if (c === 'KeyN') startGame(true); else if (c === 'Escape') backToPick(); return; }
    if (m === 'pause') { if (e.repeat) return; if (c === 'Escape' || c === 'KeyP') G.mode = G.prevMode; else if (c === 'KeyR') startGame(); else if (c === 'KeyT') toTitle(); return; }
    const k = KEYMAP[c];
    if (k) { if (G.touch && k !== 'drift') { G.touch = false; document.body.classList.remove('touch'); } G.keys[k] = true; if (k === 'left') G.keys.right = false; if (k === 'right') G.keys.left = false; if (k === 'up') G.keys.down = false; if (k === 'down') G.keys.up = false; }
    if (e.repeat) return;
    if (c === 'Space') G.press.ability = true; else if (c === 'KeyE' || c === 'KeyX') G.press.item = true;
    else if ((c === 'Escape' || c === 'KeyP') && !NET.on) { G.prevMode = m; G.mode = 'pause'; } // みんなで遊ぶときは止められない
  });
  window.addEventListener('keyup', (e) => { const k = KEYMAP[e.code]; if (k) G.keys[k] = false; });
  const clear = () => { const d = G.keys.drift; G.keys = { drift: d }; };
  window.addEventListener('blur', clear); document.addEventListener('visibilitychange', () => { if (document.hidden) { clear(); if (G.mode === 'race' && !NET.on) { G.prevMode = 'race'; G.mode = 'pause'; } } });
  $('prev').onclick = () => pickAnimal(-1); $('next').onclick = () => pickAnimal(1); $('go').onclick = () => startGame();
  $('again').onclick = () => startGame(); $('newc').onclick = () => startGame(true); $('back').onclick = backToPick;
  $('mp').onclick = () => UI.panel(true); $('mpclose').onclick = () => { if (NET.tr && !NET.on) NET.close(); UI.busy(false); UI.panel(false); };
  $('mkroom').onclick = () => UI.create(); $('joinroom').onclick = () => UI.join($('code').value);
  $('rleave').onclick = $('rleave2').onclick = () => UI.leave();
  $('rcopy').onclick = () => { const u = UI.link(); const ok = () => UI.msg('招待リンクをコピーしました'), ng = () => UI.msg(u); try { navigator.clipboard.writeText(u).then(ok, ng); } catch (e) { ng(); } };
  $('resume').onclick = () => { G.mode = G.prevMode; }; $('retry').onclick = () => startGame(); $('quit').onclick = toTitle;
  $('mute').onclick = toggleMute; window.addEventListener('pointerdown', () => SND.init());
  appInit();
  $('helpb').onclick = () => helpShow(true); $('phelp').onclick = () => helpShow(true); $('hclose').onclick = () => helpShow(false);
  $('pbtn').onclick = () => { if (!NET.on && (G.mode === 'race' || G.mode === 'count')) { G.prevMode = G.mode; G.mode = 'pause'; } };
  /* タッチ操作: 画面のどこでも触って左右に動かすと曲がる。右下のボタンでドリフト・能力・アイテム */
  const setTouch = (on) => { if (G.touch !== on) { G.touch = on; document.body.classList.toggle('touch', on); } };
  setTouch(TOUCH);
  const st = $('stick'), knob = st.firstElementChild, ST = { id: null, x: 0, y: 0 }, RAD = 56;
  const stickEnd = () => { ST.id = null; G.axis.x = 0; G.axis.y = 0; G.axis.on = false; st.classList.remove('on'); st.style.left = ''; st.style.top = ''; knob.style.transform = ''; };
  $('c').addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return; setTouch(true); e.preventDefault();
    if (ST.id !== null || (G.mode !== 'race' && G.mode !== 'count')) return;
    ST.id = e.pointerId; ST.x = e.clientX; ST.y = e.clientY; G.axis.on = true; st.classList.add('on'); st.style.left = e.clientX + 'px'; st.style.top = e.clientY + 'px';
  });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerId !== ST.id) return; let dx = (e.clientX - ST.x) / RAD, dy = (e.clientY - ST.y) / RAD; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
    G.axis.x = dx; G.axis.y = dy; knob.style.transform = `translate(${dx * RAD}px,${dy * RAD}px)`;
  });
  const up = (e) => { if (e.pointerId === ST.id) stickEnd(); };
  window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up); window.addEventListener('blur', stickEnd);
  const tap = (id, fn) => $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); if (e.pointerType !== 'mouse') setTouch(true); fn(e); });
  tap('gauge', () => { G.press.ability = true; }); tap('item', () => { G.press.item = true; });
  const dr = $('drift'), drOff = () => { G.keys.drift = false; };
  tap('drift', (e) => { G.keys.drift = true; try { dr.setPointerCapture(e.pointerId); } catch (_) {} });
  dr.addEventListener('pointerup', drOff); dr.addEventListener('pointercancel', drOff); dr.addEventListener('lostpointercapture', drOff);
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  for (const ev of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false }); // iPhoneで2本指を拡大の操作と取られて指の入力が切れないようにする
}
/* 全画面と、ホーム画面に追加 */
const STANDALONE = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone === true;
let installEv = null;
function fsOn() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
function fsToggle() {
  const d = document, e = d.documentElement;
  if (fsOn()) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
  else { const f = e.requestFullscreen || e.webkitRequestFullscreen; if (f) { const p = f.call(e, { navigationUI: 'hide' }); if (p && p.catch) p.catch(() => {}); } }
}
function appInit() {
  const e = document.documentElement, canFs = !!(e.requestFullscreen || e.webkitRequestFullscreen) && document.fullscreenEnabled !== false;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  $('fs').hidden = !canFs || STANDALONE; document.body.classList.toggle('nofs', $('fs').hidden);
  $('fs').onclick = fsToggle;
  const sync = () => $('fs').classList.toggle('on', fsOn()); document.addEventListener('fullscreenchange', sync); document.addEventListener('webkitfullscreenchange', sync);
  if (!STANDALONE && ios && TOUCH) $('home').hidden = false; // iPhone・iPad は共有メニューから追加する
  window.addEventListener('beforeinstallprompt', (ev) => { ev.preventDefault(); installEv = ev; if (!STANDALONE) $('home').hidden = false; });
  window.addEventListener('appinstalled', () => { $('home').hidden = true; $('hometip').hidden = true; });
  $('home').onclick = () => {
    if (installEv) { installEv.prompt(); installEv.userChoice.then(() => { installEv = null; $('home').hidden = true; }); return; }
    $('hometip').hidden = !$('hometip').hidden; clearTimeout(appInit.t); appInit.t = setTimeout(() => ($('hometip').hidden = true), 6000);
  };
  try { if ('serviceWorker' in navigator && window.isSecureContext && window.top === window) navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (err) {}
}
function helpShow(on) { $('help').hidden = !on; }
function toggleMute() { SND.init(); SND.setMute(!SND.muted); $('mute').classList.toggle('off', SND.muted); }

/* ---------- 起動 ---------- */
function makeIcons() {
  const cv = GFX.canvas; cv.width = cv.height = 144;
  for (const a of ANIMALS) {
    const h = MODELS[a.id].h, c = hex(a.color), bg = V3.lerp(c, [1, 1, 1], 0.45), at = [0, h * 0.62, 0.9], eye = [h * 0.75, h * 0.72, h * 1.25 + 1.5];
    GFX.begin(M4.lookAt(eye, at, [0, 1, 0]), M4.persp(0.62, 1, 0.3, 200), eye, { light: ENV.light, clear: bg, fogD: 0, noShadow: true, exp: 0.4 });
    drawAnimal(a.id, IDENT, { ph: 0.6, sp: 0, air: false, t: 0, slide: 0 }); GFX.end();
    ICON[a.id] = cv.toDataURL('image/png');
  }
}
function loadFx() {
  for (const n in FXD) { const im = new Image(); im.onload = () => { FXT[n] = GFX.tex(im); }; im.src = 'fx/' + n + '.png'; }
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); FXT.dot = GFX.tex(c);
}
let lastT = 0, accT = 0, fpsA = 60, lastF = 0, hb = null;
/* 時間を進める(描画なし)。画面が裏に回って描画が止まっても、部屋にいる間は合図用の時計で進め続ける */
function advance(now) {
  const real = Math.min(NET.on ? 0.25 : 0.05, (now - lastT) / 1000 || 0.016); lastT = now; // みんなで遊ぶときは時計をそろえるため、重い端末でも時間を遅らせない
  const H = 1 / 120; accT += real * G.timeScale; let n = 0;
  while (accT >= H && n < (NET.on ? 40 : 8) * G.timeScale) { step(H); accT -= H; n++; } if (accT > H * 4) accT = 0;
  SND.tick(); NET.tick(real);
}
function heartbeat(on) {
  if (on && !hb) { try { hb = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),50)'], { type: 'text/javascript' }))); hb.onmessage = () => { const now = performance.now(); if (NET.on && now - lastT > 120) advance(now); }; } catch (e) { hb = null; } }
  else if (!on && hb) { hb.terminate(); hb = null; }
}
let perfOn = false, perfT = 0;
function perfShow(real) { perfT += real; if (perfT < 0.5) return; perfT = 0; const g = (GFX.gpu.match(/(GeForce|Radeon|Intel|Arc|Apple|Mali|Adreno|SwiftShader|Basic Render)[^,(]*/i) || [GFX.gpu || '?'])[0]; $('perf').textContent = Math.round(fpsA) + ' fps  ' + GFX.canvas.width + '×' + GFX.canvas.height + '  ' + Q.lv + '  ' + g.trim(); }
function loop() {
  const now = performance.now(), real = Math.min(0.25, (now - lastF) / 1000 || 0.016); lastF = now; fpsA += (1 / Math.max(real, 0.001) - fpsA) * 0.05;
  if (!Q.lock && G.mode === 'race' && G.raceT > 1.5 && !document.hidden && real < 0.2) {
    Q.t += real; if (real > 1 / 36) Q.low += real; if (real < 1 / 75) Q.hi += real;
    if (Q.t > 2) { if (Q.low / Q.t > 0.6) { setQ(Q.lv + 1); Q.floor = Q.lv; } else if (Q.hi / Q.t > 0.9 && Q.lv > Q.floor) setQ(Q.lv - 1); Q.t = Q.low = Q.hi = 0; }
  }
  if (perfOn) perfShow(real);
  tagsUpdate();
  const rc = G.mode === 'race' || G.mode === 'count' || G.mode === 'result'; if (document.body.classList.contains('racing') !== rc) document.body.classList.toggle('racing', rc);
  const gw = !(GFX.soft && G.mode === 'title'); if ($('gpuw').hidden !== gw) $('gpuw').hidden = gw;
  advance(now);
  const p = G.player; if (G.mode === 'race' || G.mode === 'result') { SND.drive(p.state === 'ride' ? clamp(p.v / 50, 0, 1) : 0.1, p.drift.on && !p.air ? 1 + p.drift.lvl * 0.3 : 0); SND.level = (ridS(p) - TRK.startS) / (TRK.goalS - TRK.startS) > 0.75 ? 2 : 1; } else SND.drive(0, 0);
  const rd = Math.min(real, 0.05); render(rd); hudUpdate(rd);
  requestAnimationFrame(loop);
}
window.addEventListener('load', () => {
  GFX.SH = TOUCH ? 1024 : 2048;
  if (!GFX.init($('c'))) { $('err').hidden = false; return; }
  setQ(GFX.soft ? 4 : 0); Q.floor = 0; // ブラウザがGPUを使っていないときは最初から軽くする
  buildModels(); buildWorldModels(); loadFx(); makeIcons(); hudInit();
  G.seed = (Math.random() * 1e6) | 0; newRace(0, G.seed); G.mode = 'title'; showCard(); bindInput(); UI.room();
  const rm = /[?&]room=([A-Za-z0-9]{5})/.exec(location.search); if (rm && NET.supported()) { $('code').value = rm[1].toUpperCase(); UI.panel(true); if (NET.name) UI.join(rm[1]); else { $('mpst').textContent = 'なまえを入れて「部屋に入る」'; $('pname').focus(); } } // 招待リンクから来たら、名前があればそのまま部屋に入る
  requestAnimationFrame(loop); window.__ready = true;
});

/* 確認用の入口(状態を読む・操作を送る・自己点検) */
window.__omGame = {
  getState() { const p = G.player; return { mode: G.mode, t: +G.raceT.toFixed(2), seed: G.seed, order: TRK.order, len: TRK.len, goal: TRK.goalS, player: { animal: p.def.id, state: p.state, s: +p.s.toFixed(1), rs: +p.rs.toFixed(1), x: +p.x.toFixed(2), y: +p.y.toFixed(2), v: +p.v.toFixed(1), rank: p.rank, gauge: +p.gauge.toFixed(2), item: p.item, fin: p.fin, finT: p.finT, ab: p.ab && p.ab.k }, racers: G.racers.map((r) => ({ a: r.def.id, st: r.state, s: Math.round(ridS(r)), rank: r.rank, fin: r.fin, finT: +r.finT.toFixed(2) })), ev: G.ev.reduce((m, e) => { m[e.type] = (m[e.type] || 0) + 1; return m; }, {}) }; },
  getStats() { return { fps: Math.round(fpsA), drawCalls: GFX.stats.draws, triangles: Math.round(GFX.stats.tris), entities: G.racers.length + G.fx.length + G.parts.length, fxLoaded: Object.keys(FXT).length, q: { lv: Q.lv, scale: Q.scale, shadow: Q.shadow, detail: GFX.detail }, gpu: GFX.gpu, soft: GFX.soft, touch: G.touch }; },
  sendAction(name, a) {
    a = a || {};
    if (name === 'start') { if (a.animal !== undefined) G.sel = a.animal; if (a.seed !== undefined) G.seed = a.seed; newRace(G.sel, G.seed, !!a.auto); }
    else if (name === 'title') { if (a.animal !== undefined) G.sel = a.animal; toTitle(); }
    else if (name === 'key') G.keys[a.k] = !!a.down;
    else if (name === 'ability') { const p = G.player; p.gauge = 1; if (G.auto) { if (p.state === 'ride' && !p.ab) useAbility(p); } else G.press.ability = true; }
    else if (name === 'item') { G.player.item = a.it; G.player.itemRoll = 0; G.press.item = true; }
    else if (name === 'throw') throwOff(G.racers[a.id === undefined ? G.player.id : a.id] && G.racers.find((r) => r.id === (a.id === undefined ? G.player.id : a.id)), null, 5);
    else if (name === 'warp') { const p = G.player; p.s = a.s; p.x = a.x || 0; p.y = 0; p.air = false; p.vy = 0; p.onRamp = null; p.state = 'ride'; }
    else if (name === 'scale') G.timeScale = a.v;
    else if (name === 'quality') { if (a.lv !== undefined) setQ(a.lv); Object.assign(Q, a); return Q; }
    else if (name === 'auto') G.auto = !!a.on;
    else if (name === 'aiAbility') { const r = G.racers.find((q) => q.def.id === a.animal); if (r) { r.gauge = 1; r.ai.abT = 0.01; } }
    return this.getState();
  },
  runSelfTests() {
    const out = [], S = TRK.S; let maxStep = 0, bad = 0;
    for (let i = 1; i < TRK.n; i++) { const d = V3.len(V3.sub(S.P[i], S.P[i - 1])); maxStep = Math.max(maxStep, d); if (!isFinite(d)) bad++; const o = Math.abs(V3.dot(S.T[i], S.R[i])) + Math.abs(V3.dot(S.T[i], S.U[i])) + Math.abs(V3.dot(S.R[i], S.U[i])); if (o > 0.02) bad++; }
    out.push({ name: '道のつながり', ok: bad === 0 && maxStep < 2.2, detail: maxStep.toFixed(3) });
    out.push({ name: '道が自分と重ならない', ok: !selfHit(TRK) });
    out.push({ name: 'すきまの前にジャンプ台', ok: TRK.F.gaps.every((g) => TRK.F.ramps.some((r) => Math.abs(r.s1 - g.s0) < 1)) });
    out.push({ name: 'パーツの数', ok: TRK.order.length === 7 && TRK.order.includes('whale'), detail: TRK.order.join(',') });
    out.push({ name: 'エフェクト画像', ok: Object.keys(FXT).length === Object.keys(FXD).length + 1, detail: Object.keys(FXT).length });
    return out;
  },
};
